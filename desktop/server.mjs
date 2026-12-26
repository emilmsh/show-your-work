import { createInterface } from 'node:readline'
import { homedir } from 'node:os'
import { readFileSync, realpathSync } from 'node:fs'
import { isAbsolute, join } from 'node:path'
import { demoRoot, tool } from './session.mjs'
import { connectedBook } from './connected-book.mjs'
import { defaultHistoryDir, openHistory, validThread } from './history.mjs'

const linkDemo = process.argv.includes('--link-demo') || process.argv.includes('--demo')
const smoke = process.argv.includes('--smoke')
const headless = process.argv.includes('--headless')
function bundledSourceRoot() {
  const directory = process.env.PLUGIN_DATA || (process.platform === 'linux'
    ? join(process.env.XDG_CONFIG_HOME || join(homedir(), '.config'), 'ShowYourWork')
    : undefined)
  if (!directory) return undefined
  const settings = join(directory, 'sources.json')
  try {
    const {root} = JSON.parse(readFileSync(settings, 'utf8'))
    if (typeof root !== 'string' || !isAbsolute(root)) throw Error('Set root to an absolute directory path.')
    return root
  } catch (error) {
    if (error.code !== 'ENOENT') throw Error('Could not read Show your work sources.json: ' + error.message)
  }
}
const root = realpathSync.native(linkDemo || smoke ? demoRoot : process.env.SYW_ROOT || bundledSourceRoot() || demoRoot)
const nb = /^(nb|no|nn)\b/i.test(Intl.DateTimeFormat().resolvedOptions().locale)
const books = new Map()

function pluginVersion() {
  for (const path of ['../plugin.json', '../.codex-plugin/plugin.json', '../.claude-plugin/plugin.json']) {
    try {
      const {version} = JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'))
      if (typeof version === 'string' && version) return version
    } catch { /* An unpacked checkout or a different package format. */ }
  }
}

const version = pluginVersion()
const sourcesTool = {
  name:'show_sources',
  description:'Return the live Sources panel for this conversation. For Codex, pass conversation from CODEX_THREAD_ID. Set view to settings to open preferences.',
  inputSchema:{type:'object',additionalProperties:false,properties:{
    view:{enum:['sources','settings']},
    conversation:tool.inputSchema.properties.conversation,
  }},
}

function bookFor(conversation) {
  const key = conversation || ''
  if (!books.has(key)) {
    const history = key && !headless && process.env.SYW_HISTORY !== 'off'
      ? openHistory(defaultHistoryDir,key,root) : undefined
    const book = connectedBook(root,{linkDemo,smoke,headless,nb,history,thread:conversation,version})
    books.set(key,book)
    book.catch(() => books.delete(key))
  }
  return books.get(key)
}

function conversationFor(params) {
  const own = params?._meta?.threadId
  const given = params?.arguments?.conversation
  if ((given !== undefined && !validThread(given)) ||
      (validThread(own) && given && own.toLowerCase() !== given.toLowerCase())) {
    throw Error('Pass the current Codex conversation ID from CODEX_THREAD_ID.')
  }
  return (validThread(own) ? own : given)?.toLowerCase()
}

async function handle({id,method,params}) {
  if (id == null) return
  const reply = body => process.stdout.write(JSON.stringify({jsonrpc:'2.0',id,...body}) + '\n')
  switch (method) {
    case 'initialize': {
      const versions = ['2025-11-25','2025-06-18','2025-03-26','2024-11-05']
      return reply({result:{protocolVersion:versions.includes(params?.protocolVersion) ? params.protocolVersion : versions[0],
        capabilities:{tools:{}},serverInfo:{name:'show-your-work',version:version || 'development'},
        instructions:'In Codex, read the CODEX_THREAD_ID environment variable and pass it as conversation to show_source and show_sources. This keeps citations and links tied to the current chat after restart. Use show_source with files under ' + root + '. Copy the exact Markdown citation, or [n] if no link is supplied. SYW written by the user at a citation or claim, as in "Halseth et al. (2023)SYW", asks for the basis of exactly that: find the cited work, read the passage that carries the claim and cite it with show_source. If the work cannot be found or does not support the claim, say so. SYW is a mark to you, not part of the text.'}})
    }
    case 'ping': return reply({result:{}})
    case 'tools/list': return reply({result:{tools:headless ? [tool] : [tool,sourcesTool]}})
    case 'tools/call': {
      if (params?.name !== tool.name && (headless || params?.name !== sourcesTool.name)) {
        return reply({error:{code:-32602,message:'Unknown tool'}})
      }
      try {
        const book = await bookFor(conversationFor(params))
        if (params.name === sourcesTool.name) {
          if (!book.cardsUrl) throw Error('The local Sources panel is unavailable.')
          const settings = params.arguments?.view === 'settings'
          const label = nb ? (settings ? 'Kildeinnstillinger' : 'Kilder') : (settings ? 'Source settings' : 'Sources')
          return reply({result:{content:[{type:'text',text:'[' + label + '](' + book.cardsUrl + (settings ? '#settings' : '') + ')'}]}})
        }
        const {conversation, ...source} = params.arguments || {}
        const text = await book.cite(source)
        return reply({result:{content:[{type:'text',text}]}})
      } catch (e) {
        return reply({result:{isError:true,content:[{type:'text',text:e.code ? 'File or history unavailable.' : e.message}]}})
      }
    }
    default: return reply({error:{code:-32601,message:'Method not found'}})
  }
}

if (linkDemo || smoke) {
  const samples = [
    ['notes.md','We have attendance records for all 160 schools','160 skoler inngår i datagrunnlaget.','Attendance records cover 160 schools.'],
    ['report.docx','The sample is 40 pilot schools and 120 matched control schools.','40 skoler ble sammenlignet med 120 kontrollskoler.','40 pilot schools were compared with 120 controls.'],
    ['model.xlsx','4800','Kostnaden var 4 800 kroner per elev i året.','Annual cost per pupil was NOK 4,800.','Assumptions!B3']
  ]
  const selection = linkDemo ? [samples[0], ['notes.md', 'Attendance rose most among pupils from low-income families.',
    'Oppmøtet økte mest blant elever fra lavinntektsfamilier.', 'Attendance rose most among pupils from low-income families.'],
    ['analysis.R', 'data = filter(panel, year != 2023), cluster = ~school)', 'Robusthetsanalysen utelater 2023.',
      'The robustness analysis excludes 2023.'], samples[2]] :
    samples.slice(0,smoke ? 1 : 3)
  const book = await bookFor()
  if (linkDemo && book.cardsUrl) console.error('Kilder: ' + book.cardsUrl)
  for (const [name,quote,no,en,cell] of selection) {
    const answer = await book.cite({source:join(root,name),quote,claim:nb ? no : en,...(cell ? {cell} : {})})
    console.error(answer)
    if (smoke && answer.includes('UNVERIFIED')) process.exitCode = 1
  }
} else {
  const input = createInterface({input:process.stdin})
  const pending = new Set()
  for await (const line of input) {
    let msg
    try { msg = JSON.parse(line) } catch {
      process.stdout.write('{"jsonrpc":"2.0","id":null,"error":{"code":-32700,"message":"Parse error"}}\n')
      continue
    }
    const job = handle(msg ?? {})
    pending.add(job)
    job.finally(() => pending.delete(job))
  }
  await Promise.allSettled(pending)
  for (const book of await Promise.allSettled(books.values())) {
    if (book.status === 'fulfilled') book.value.close()
  }
}
