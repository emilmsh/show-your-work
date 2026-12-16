import { execFile } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { promisify } from 'node:util'
import { realpathSync, statSync } from 'node:fs'
import { resolve, relative, isAbsolute, extname, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { askedOf, kindOf, nameOf } from '../hooks/source.ts'
import { validAnswerContext } from './history.mjs'
import { pdfScholarLookup } from './pdf-scholar.mjs'

export const demoRoot = fileURLToPath(new URL('../demo/', import.meta.url))
const windowsScript = fileURLToPath(new URL('../scripts/show.ps1', import.meta.url))
const documentScript = fileURLToPath(new URL('../scripts/show.js', import.meta.url))
const supportedFiles = new Set(['.docx', '.xlsx', '.pptx', '.pdf'])
const editors = new Set(['auto', 'code', 'notepad', 'positron', 'rstudio', 'typora'])
const markdown = new Set(['.md', '.markdown'])

export const tool = {
  name: 'show_source',
  description: 'Before answering, cite each material document claim with its exact words. Immediately after the claim, copy the exact Markdown citation returned by the tool. If there is no link, copy [n]. Never invent a link or number. If unverified, say so. A match confirms the quoted text or value only. Use show only when asked to open the source.',
  inputSchema: {
    type: 'object', additionalProperties: false, required: ['source', 'quote', 'claim'],
    properties: {
      source: {type:'string', description:'Absolute path under the configured root. PDF, DOCX, XLSX, PPTX, text or code.'},
      quote: {type:'string', description:'Verbatim words or the Excel value.'},
      claim: {type:'string', description:'One claim in the reader’s language.'},
      cell: {type:'string', description:'Excel only. Include sheet and cell, e.g. Assumptions!B3.'},
      page: {type:'integer', minimum:1, description:'PDF only. Page in the file, starting at 1. Give the page when known.'},
      show: {type:'boolean', description:'Open at this passage now.'},
      conversation: {type:'string', description:'Current Codex thread UUID from the CODEX_THREAD_ID environment variable, when the host does not supply it.'}
    }
  }
}

function allowed(root, path) {
  const rel = relative(root, path)
  return rel && !isAbsolute(rel) && rel !== '..' && !rel.startsWith('..' + sep)
}

function parse(root, args) {
  if (!args || typeof args !== 'object' || Object.entries(args).some(([key, val]) =>
    !Object.hasOwn(tool.inputSchema.properties, key) ||
    (key === 'show' ? typeof val !== 'boolean' : key === 'page' ? !Number.isSafeInteger(val) || val < 1
      : typeof val !== 'string' || val.length > 4096))) {
    throw Error('Invalid fields. Use the show_source input schema.')
  }
  const ref = askedOf(args)
  if (!ref?.claim || !isAbsolute(ref.path) || !allowed(root, resolve(ref.path))) {
    throw Error('Provide claim, quote and an absolute file path under the configured root.')
  }
  const path = realpathSync.native(ref.path)
  if (!allowed(root, path) || !statSync(path).isFile() ||
      (ref.kind !== 'text' && !supportedFiles.has(extname(path).toLowerCase())) ||
      extname(path).toLowerCase() !== extname(ref.path).toLowerCase()) throw Error('Unsupported source.')
  if (ref.kind === 'excel' ? !/^[^!\r\n]+!\$?[A-Za-z]{1,3}\$?[1-9]\d{0,6}$/.test(ref.cell) : ref.cell) {
    throw Error('Only Excel uses cell. Give a single address such as Results!B4.')
  }
  if (args.page !== undefined && ref.kind !== 'pdf') throw Error('Only PDF sources use page.')
  return {...ref, page:0, requestedPage:ref.kind === 'pdf' ? args.page || 1 : undefined, path, name:nameOf(path)}
}

const run = promisify(execFile)
async function runSourceScript(command, args, request) {
  const {stdout} = await run(command, args, {
    windowsHide:true, timeout:60000,
    env:{...process.env, SYW_REQUEST:JSON.stringify(request)}
  })
  return JSON.parse(stdout.trim())
}

async function platformSource(request) {
  switch (process.platform) {
    case 'win32':
      return runSourceScript('powershell.exe', ['-NoProfile','-NonInteractive','-File',windowsScript], request)
    case 'darwin': {
      const result = await runSourceScript('/usr/bin/osascript', ['-l','JavaScript',documentScript], request)
      if (result.editor === 'default, without the place') return {...result, fileOnly:true}
      return result
    }
    case 'linux': {
      if (request.kind !== 'text') return {error:'On Linux, Codex supports PDF and text or code sources.'}
      const result = await runSourceScript(process.execPath, [documentScript], {...request, show:false})
      if (!request.show || result.error) return result
      if (result.found && (request.editor === 'auto' || request.editor === 'code')) {
        try {
          await run('code', ['--goto', request.path + ':' + result.page], {timeout:12000})
          return result
        } catch { /* Open the file in the desktop's default app if the editor is unavailable. */ }
      }
      try {
        await run('xdg-open', [request.path], {timeout:12000})
        return {...result, editor:'default', fileOnly:true}
      } catch {
        return {...result, openError:true}
      }
    }
    default:
      return {error:'Opening sources is unavailable on this platform.'}
  }
}

export async function sourceLookup(item, show, readerSession) {
  const {kind, path, quote, cell, editor} = item
  if (kind !== 'pdf') return platformSource({kind,path,quote,cell,show,editor})
  const result = await pdfScholarLookup(item, show, readerSession)
  if (result.shown && process.platform !== 'linux') {
    await platformSource({kind:'raise', process:'PDF Scholar'}).catch(() => {})
  }
  return result
}

export function session(root = demoRoot, publish = () => {}, locate = sourceLookup, history, thread = history?.thread) {
  root = realpathSync.native(root)
  const readerSession = thread?.replaceAll('-', '') || randomBytes(16).toString('hex')
  const preferredEditors = new Map(Object.entries(history?.editors || {}).filter(([extension,editor]) =>
    kindOf('source' + extension) === 'text' && editors.has(editor) &&
    (editor !== 'typora' || markdown.has(extension))))
  const items = (history?.items || []).map((item, index) => {
    const kind = kindOf(item.path)
    if (item.n !== index + 1 || !isAbsolute(item.path) || !allowed(root, resolve(item.path)) ||
      (kind !== 'text' && !supportedFiles.has(extname(item.path).toLowerCase())) ||
      typeof item.claim !== 'string' || typeof item.quote !== 'string') throw Error('Invalid card in saved history.')
    const status = ['found','missing','uncertain','error'].includes(item.status) ? item.status : 'uncertain'
    const contexts = Array.isArray(item.contexts) ? item.contexts.filter(validAnswerContext).slice(-5) : []
    return {...item, contexts:contexts.length ? contexts : undefined, kind, status,
      name:nameOf(item.path), editor:preferredEditors.get(extname(item.path).toLowerCase()) || 'auto'}
  })
  // Office automation must not race another request closing the same document.
  let tail = Promise.resolve()
  function check(item, show) {
    const run = tail.then(async () => {
      let lookupError
      item.status = 'checking'
      item.openFailed = false
      item.fileOnly = false
      publish(items)
      try {
        const currentPath = realpathSync.native(item.path)
        if (!allowed(root, currentPath) || kindOf(currentPath) !== item.kind) throw Error('Source moved outside root or changed type')
        const result = await locate({...item,path:currentPath}, show, readerSession)
        lookupError = result.error
        item.page = result.page || 0
        item.notes = result.where === 'notes'
        item.openFailed = Boolean(result.openError || (show && item.kind === 'pdf' &&
          (result.error || (result.found && !result.shown))))
        item.fileOnly = result.fileOnly === true ? result.editor : undefined
        item.status = result.error || typeof result.found !== 'boolean' ? 'error'
          : !result.found ? 'missing'
          : result.selectError || (item.kind === 'word' && !result.exact) || (item.kind !== 'excel' && !item.page) ? 'uncertain'
          : 'found'
      } catch {
        item.status = 'error'
      }
      publish(items)
      const label = '[' + item.n + '] '
      if (item.status !== 'found') return label + 'UNVERIFIED (' + item.status + '). Tell the reader. Do not present this as established.' +
        (lookupError ? ' ' + lookupError : '')
      const place = item.cell || ({text:'line',word:'page',pdf:'page',powerpoint:'slide'})[item.kind] + ' ' + item.page
      return label + 'Quote matched in ' + JSON.stringify(item.name) + ', ' + place + (item.notes ? ' (speaker notes)' : '') + '.'
    })
    tail = run.catch(() => {})
    return run
  }
  return {
    items() { return items },
    async cite(args) {
      const next = parse(root, args)
      let item = items.find(old => ['path','cell','quote','claim','requestedPage'].every(k => old[k] === next[k]))
      if (!item) {
        item = {...next, n:items.length + 1, status:'checking'}
        if (item.kind === 'text') item.editor = preferredEditors.get(extname(item.path).toLowerCase()) || 'auto'
        items.push(item)
      }
      return check(item, args.show === true)
    },
    open(n) {
      const item = items[n-1]
      if (item) return check(item, true)
    },
    addContext(n, turn, excerpts) {
      const item = items[n - 1]
      if (!item) return
      const previous = item.contexts
      const contexts = [...(previous || [])]
      const index = contexts.findIndex(context => context.turn === turn)
      contexts[index < 0 ? contexts.length : index] = {turn, excerpts}
      item.contexts = contexts.slice(-5)
      try { publish(items) }
      catch (error) {
        item.contexts = previous
        throw error
      }
    },
    setEditor(n, editor) {
      const item = items[n-1]
      return item?.kind === 'text' && this.setEditorFor(extname(item.path).toLowerCase(), editor)
    },
    editorSettings() { return Object.fromEntries(preferredEditors) },
    setEditorFor(extension, editor) {
      if (typeof extension !== 'string' || !/^\.[a-z0-9]+$/.test(extension) ||
          kindOf('source' + extension) !== 'text' || !editors.has(editor) ||
          (editor === 'typora' && !markdown.has(extension))) return false
      preferredEditors.set(extension, editor)
      for (const card of items) {
        if (card.kind === 'text' && extname(card.path).toLowerCase() === extension) card.editor = editor
      }
      publish(items)
      return true
    }
  }
}
