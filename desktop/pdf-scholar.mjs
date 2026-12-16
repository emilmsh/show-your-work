import { execFile } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { homedir } from 'node:os'
import { promisify } from 'node:util'

const run = promisify(execFile)

export async function pdfScholarLookup({path, page, requestedPage, quote, claim, n}, show, session) {
  const home = homedir()
  const settings = {
    win32: process.env.APPDATA || join(home, 'AppData', 'Roaming'),
    darwin: join(home, 'Library', 'Application Support'),
    linux: process.env.XDG_CONFIG_HOME || join(home, '.config'),
  }[process.platform]
  if (!settings) return {error:'PDF Scholar is not available on this platform.'}
  const directory = join(settings, 'PDF Scholar', 'mcp')
  const server = join(directory, 'pdf-scholar-mcp.cjs')
  if (!existsSync(server)) return {error:'Enable Read together and the Codex tools in PDF Scholar.'}

  let command
  try { command = JSON.parse(readFileSync(join(directory, 'command.json'), 'utf8')).command }
  catch { /* Older reader installations use the default executable path. */ }
  const fallbacks = {
    win32: [join(process.env.LOCALAPPDATA || join(home, 'AppData', 'Local'), 'Programs', 'pdfx', 'PDF Scholar.exe')],
    darwin: ['/Applications/PDF Scholar.app/Contents/MacOS/PDF Scholar',
      join(home, 'Applications', 'PDF Scholar.app', 'Contents', 'MacOS', 'PDF Scholar')],
    linux: ['/opt/PDF Scholar/pdf-scholar', '/usr/bin/pdf-scholar'],
  }[process.platform]
  const exe = [command, ...fallbacks].find(candidate => typeof candidate === 'string' && existsSync(candidate))
  if (!exe) return {error:'PDF Scholar is not installed.'}

  const options = {windowsHide:true, timeout:90000, env:{...process.env, ELECTRON_RUN_AS_NODE:'1'}}
  const request = [
    {jsonrpc:'2.0', id:1, method:'initialize',
      params:{protocolVersion:'2025-06-18', capabilities:{}, clientInfo:{name:'show-your-work', version:'1'}}},
    {jsonrpc:'2.0', method:'notifications/initialized'},
    {jsonrpc:'2.0', id:2, method:'tools/call', params:{name:'show_passage', arguments:{
      path, page:page || requestedPage || 1, quote, claim, number:n, show,
    }}},
  ]
  const child = run(exe, [server, '--client', 'codex', '--session', session], options)
  child.child.stdin.on('error', () => {}) // The process result reports startup and pipe failures.
  child.child.stdin.end(request.map(record => JSON.stringify(record)).join('\n') + '\n', 'utf8')
  const {stdout} = await child
  const response = stdout.split(/\r?\n/).filter(line => line.startsWith('{'))
    .map(line => JSON.parse(line)).find(record => record.id === 2)
  const message = response?.result?.content?.find(block => block.type === 'text')?.text
  if (!message || response.result.isError) return {error:message || 'PDF Scholar did not answer.'}
  const exact = /^\[\d+\] Found word for word on page (\d+)\b/.exec(message)
  if (exact) return {found:true, page:Number(exact[1]), shown:show && message.endsWith('PDF Scholar is showing it to the user.')}
  if (/^\[\d+\] (?:NOT FOUND:|Only part of the quote)/.test(message)) {
    return {found:false}
  }
  return {error:'PDF Scholar returned an unrecognized passage result.'}
}
