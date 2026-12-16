import { readFile, stat } from 'node:fs/promises'
import { join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { linkStateDir } from './links.mjs'
import { validThread } from './history.mjs'

// Recognize only rendered citation links. Code spans and image/link examples
// in escaped Markdown must not attach text to a real citation.
const sourceLink = /(?<code>(?<ticks>`+)[\s\S]*?\k<ticks>(?!`))|(?<![\\!])\[(?<number>[1-9]\d*)\]\((?<url>http:\/\/127\.0\.0\.1:(?<port>[0-9]{1,5})\/source\/(?<token>[a-f0-9]{48}))\)/g

export function citationExcerpts(answer) {
  const references = new Map()
  let fence
  let lines = []
  function finishParagraph() {
    const paragraph = lines.join('\n').trim()
    lines = []
    if (!paragraph || paragraph.length > 4000) return
    const excerpt = paragraph.replace(sourceLink, (...args) => args.at(-1).number ? '[' + args.at(-1).number + ']' : args[0])
    for (const match of paragraph.matchAll(sourceLink)) {
      const {number, url, port, token} = match.groups
      const n = Number(number)
      if (!url || !Number.isSafeInteger(n)) continue
      const key = number + ':' + url
      const record = references.get(key) || { number:n, port, token, excerpts: [] }
      if (!record.excerpts.includes(excerpt) && record.excerpts.length < 6) record.excerpts.push(excerpt)
      references.set(key, record)
    }
  }
  for (const line of answer.split(/\r?\n/)) {
    const marker = /^ {0,3}(`{3,}|~{3,})/.exec(line)?.[1]
    if (marker) {
      finishParagraph()
      if (!fence) fence = marker
      else if (marker[0] === fence[0] && marker.length >= fence.length) fence = undefined
    } else if (!fence) {
      // List items are separate excerpts even without a blank line between them.
      if (!line.trim() || /^\s*(?:[-*+] |\d+[.)] |#{1,6} )/.test(line)) finishParagraph()
      if (line.trim()) lines.push(line)
    }
  }
  finishParagraph()
  return references
}

export async function deliverStopContext(event, stateDir = linkStateDir) {
  if (event.hook_event_name !== 'Stop' || typeof event.last_assistant_message !== 'string' ||
      typeof event.turn_id !== 'string' || !event.turn_id || event.turn_id.length > 128) return []
  if (event.session_id !== undefined && !validThread(event.session_id)) return []
  const thread = event.session_id?.toLowerCase()
  const registrations = new Map()
  return Promise.allSettled([...citationExcerpts(event.last_assistant_message).values()].map(async record => {
    if (!registrations.has(record.port)) {
      registrations.set(record.port, (async () => {
        const path = join(stateDir, record.port + '.json')
        if ((await stat(path)).size > 512) throw Error('Invalid local session registration.')
        return JSON.parse(await readFile(path, 'utf8'))
      })())
    }
    const registration = await registrations.get(record.port)
    const { secret, pid } = registration
    if (registration.thread !== thread || !/^[a-f0-9]{48}$/.test(secret) ||
        !Number.isSafeInteger(pid) || pid < 1) return false
    process.kill(pid, 0)
    const result = await fetch('http://127.0.0.1:' + record.port + '/context/' + record.token, {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(1600),
      headers: {'Content-Type':'application/json', 'X-SYW-Session':secret},
      body: JSON.stringify({thread, number:record.number, turn:event.turn_id, excerpts:record.excerpts}),
    })
    return result.status === 204
  }))
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const threadIndex = process.argv.indexOf('--thread', 2)
  const onlyThread = threadIndex < 0 ? undefined : process.argv[threadIndex + 1]
  if (threadIndex >= 0 && !validThread(onlyThread)) {
    process.stderr.write('Expected a Codex thread UUID after --thread.\n')
    process.exit(1)
  }
  if (process.argv[2] === '--config') {
    const path = fileURLToPath(import.meta.url)
    let command = process.platform === 'win32' ? 'node "' + path + '"' :
      "node '" + path.replaceAll("'", "'\\''") + "'"
    if (onlyThread) command += ' --thread ' + onlyThread.toLowerCase()
    process.stdout.write(JSON.stringify({hooks:{Stop:[{hooks:[{type:'command',command,timeout:5}]}]}},null,2) + '\n')
  } else {
    let input = ''
    for await (const chunk of process.stdin.setEncoding('utf8')) {
      input += chunk
      if (input.length > 2_000_000) break
    }
    try {
      const event = JSON.parse(input)
      if (!onlyThread || event.session_id?.toLowerCase() === onlyThread.toLowerCase()) await deliverStopContext(event)
    } catch { /* Keep the final answer unchanged. */ }
    process.stdout.write('{}\n')
  }
}
