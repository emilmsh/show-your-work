import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto'
import { createServer } from 'node:http'
import { mkdirSync, writeFileSync, readFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { cardsPage, cardRows } from './cards-page.mjs'
import { validAnswerContext } from './history.mjs'

export const linkStateDir = join(tmpdir(), 'show-your-work-links')
const responseHeaders = {
  'Cache-Control': 'no-store',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}

function authorized(value, secret) {
  return typeof value === 'string' && value.length === secret.length &&
    Buffer.byteLength(value) === secret.length && timingSafeEqual(Buffer.from(value), Buffer.from(secret))
}

const cardsClient = readFileSync(new URL('./cards-client.mjs', import.meta.url))

export async function startLinks({ activate, openSource, addContext, getCards, getEditors, setEditor, keepAlive, version,
  stateDir = linkStateDir, closeTab = false, nb = false, address, thread = address?.thread }) {
  const sources = new Map()
  const tokens = new Map()
  const secret = randomBytes(24).toString('hex')
  const cardsPath = '/cards/' + (address?.cardsToken || randomBytes(24).toString('hex'))
  let authority
  function url(number) {
    if (!tokens.has(number)) {
      const token = address?.legacyTokens?.[number] || (address ?
        createHmac('sha256', address.secret).update('source:' + number).digest('hex').slice(0,48) :
        randomBytes(24).toString('hex'))
      tokens.set(number, token)
      sources.set(token, number)
    }
    return 'http://' + authority + '/source/' + tokens.get(number)
  }
  const server = createServer(async (request, response) => {
    const reply = (status, extra) => response.writeHead(status, {...responseHeaders, ...extra})
    const headers = request.headers
    if (headers.host !== authority) return reply(404).end()
    if (getCards && request.url.startsWith(cardsPath)) {
      if (request.method === 'GET' && (!headers.origin || headers.origin === 'http://' + authority)) {
        if (request.url === cardsPath + '/client.mjs') {
          return reply(200, {'Content-Type':'text/javascript; charset=utf-8'}).end(cardsClient)
        }
        if (request.url === cardsPath + '/state') {
          return reply(200, {'Content-Type':'application/json; charset=utf-8'}).end(JSON.stringify({
            cards:cardRows(getCards(), url, nb), editors:getEditors?.() || {},
          }))
        }
        if (request.url === cardsPath) {
          const nonce = randomBytes(18).toString('base64')
          return reply(200, {'Content-Type':'text/html; charset=utf-8',
            'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; connect-src 'self'; style-src 'nonce-" +
              nonce + "'; script-src 'nonce-" + nonce + "'",
          }).end(cardsPage(cardRows(getCards(), url, nb), nb, nonce, cardsPath, version))
        }
      }
      if (setEditor && request.method === 'POST' && request.url === cardsPath + '/editor' &&
          headers.origin === 'http://' + authority && /^application\/json(?:;|$)/i.test(headers['content-type'] || '')) {
        try {
          let input = ''
          for await (const bytes of request) {
            input += bytes
            if (input.length > 1024) return reply(413).end()
          }
          const {extension, editor} = JSON.parse(input)
          return reply(setEditor(extension, editor) ? 204 : 400).end()
        } catch {
          return reply(400).end()
        }
      }
      return reply(404).end()
    }
    const route = /^\/(source|context)\/([a-f0-9]{48})$/.exec(request.url)
    const source = route && sources.get(route[2])
    if (!source) return reply(404).end()

    if (route[1] === 'source' && request.method === 'GET' &&
        !headers.origin && !headers.purpose && !headers['sec-purpose'] &&
        (!headers['sec-fetch-mode'] || headers['sec-fetch-mode'] === 'navigate') &&
        (!headers['sec-fetch-user'] || headers['sec-fetch-user'] === '?1')) {
      let revealed = false
      if (activate) {
        try { revealed = await activate(source) === true } catch { /* Report failure on the receipt. */ }
      }
      const accepted = revealed || Boolean(openSource)
      if (openSource) response.once('finish', () => openSource(source))
      if (closeTab) {
        const nonce = randomBytes(18).toString('base64')
        const message = openSource ? (nb ? '&Aring;pner originalkilden for kort ' + source + '.' : 'Opening the original source for card ' + source + '.')
          : revealed
          ? (nb ? 'Kort ' + source + ' er markert i Show your work.' : 'Card ' + source + ' is highlighted in Show your work.')
          : (nb ? 'Show your work fikk ikke vist kort ' + source + '.' : 'Show your work could not show card ' + source + '.')
        const next = openSource ? (nb ? 'Hvis filen ikke kommer fram, finner du kortet i Kilder.' : 'If the file does not appear, look for the card in Sources.')
          : revealed
          ? (nb ? 'Bytt til kildevinduet hvis det ligger bak nettleseren. Klikk kortet for &aring; &aring;pne originalfilen.'
            : 'Switch to the Sources window if it is behind the browser. Click the card to open the original file.')
          : (nb ? 'Sjekk at kildevinduet er &aring;pent, og pr&oslash;v lenken igjen.'
            : 'Check that the Sources window is available, then try the link again.')
        return reply(accepted ? 200 : 503, {
          'Content-Type':'text/html; charset=utf-8',
          'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; script-src 'nonce-" + nonce + "'",
        }).end('<!doctype html><html lang="' + (nb ? 'nb' : 'en') + '"><meta charset="utf-8"><title>Show your work</title>' +
          '<h1>' + message + '</h1><p>' + next + '</p>' +
          (accepted ? '<script nonce="' + nonce + '">if (history.length === 1) window.close()</script>' : ''))
      }
      // A 204 keeps an existing page in place. A browser that created a new
      // tab before the request can still leave that tab behind.
      return reply(accepted ? 204 : 503).end()
    }

    if (route[1] !== 'context' || request.method !== 'POST' ||
        headers.origin || !authorized(headers['x-syw-session'], secret)) return reply(404).end()
    try {
      const chunks = []
      let size = 0
      for await (const bytes of request) {
        size += bytes.length
        if (size > 98304) return reply(413).end()
        chunks.push(bytes)
      }
      const input = JSON.parse(Buffer.concat(chunks).toString('utf8'))
      const { excerpts, turn, number } = input
      if (input.thread !== thread || number !== source) return reply(404).end()
      if (!validAnswerContext({turn, excerpts})) return reply(400).end()
      try { addContext(source, turn, excerpts) }
      catch (error) {
        console.error('Could not save source context:', error.code || error.name)
        return reply(500).end()
      }
      reply(204).end()
    } catch {
      if (!response.headersSent) reply(400).end()
    }
  })
  await new Promise((resolve, reject) => {
    server.once('error', reject)
    server.listen(address?.port || 0, '127.0.0.1', resolve)
  })
  if (!keepAlive) server.unref()
  const { port } = server.address()
  authority = '127.0.0.1:' + port
  for (const card of getCards?.() || []) url(card.n)
  const registration = join(stateDir, port + '.json')
  try {
    mkdirSync(stateDir, { recursive: true, mode: 0o700 })
    writeFileSync(registration, JSON.stringify({secret,pid:process.pid,thread}), {mode:0o600})
  } catch (error) {
    server.close()
    throw error
  }
  const cleanup = () => {
    try {
      if (JSON.parse(readFileSync(registration, 'utf8')).secret === secret) rmSync(registration, {force:true})
    } catch (error) {
      if (error.code !== 'ENOENT') console.error('Could not remove link registration:', error.message)
    }
  }
  process.once('exit', cleanup)
  return {
    url,
    port,
    cardsUrl: getCards ? 'http://' + authority + cardsPath : undefined,
    close() {
      process.removeListener('exit', cleanup)
      cleanup()
      server.close()
    },
  }
}
