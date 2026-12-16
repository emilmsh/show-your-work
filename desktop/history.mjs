import { createHash, randomBytes } from 'node:crypto'
import { linkSync, mkdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

export const validThread = id => typeof id === 'string' &&
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
export const validAnswerContext = context => context && typeof context.turn === 'string' &&
  context.turn.length > 0 && context.turn.length <= 128 &&
  Array.isArray(context.excerpts) && context.excerpts.length > 0 && context.excerpts.length <= 6 &&
  context.excerpts.every(text => typeof text === 'string' && text.trim() && text.length <= 4000)
export const defaultHistoryDir = process.env.SYW_HISTORY_DIR || join(
  process.env.LOCALAPPDATA || process.env.XDG_DATA_HOME || join(homedir(), '.local', 'share'),
  'ShowYourWork', 'history',
)

export function openHistory(directory, thread, root) {
  if (!validThread(thread)) throw Error('Invalid Codex conversation ID.')
  const key = createHash('sha256').update(thread.toLowerCase() + '\0' + root).digest('hex')
  const path = join(directory, key + '.json')
  let state
  try { state = JSON.parse(readFileSync(path, 'utf8')) }
  catch (error) { if (error.code !== 'ENOENT') throw error }
  if (state && (state.version !== 1 || state.root !== root ||
      state.thread !== thread.toLowerCase() || !Number.isInteger(state.port) ||
      state.port < 1024 || state.port > 65535 || !/^[a-f0-9]{48}$/.test(state.cardsToken) ||
      !/^[a-f0-9]{48}$/.test(state.secret) || !Array.isArray(state.items) ||
      (state.legacyTokens && Object.entries(state.legacyTokens).some(([n,token]) =>
        !/^[1-9]\d*$/.test(n) || !/^[a-f0-9]{48}$/.test(token))))) {
    throw Error('Show your work history has an invalid format.')
  }
  let created = Boolean(state)
  state ||= {version:1, thread:thread.toLowerCase(), root, port:0,
    cardsToken:randomBytes(24).toString('hex'), secret:randomBytes(24).toString('hex'), items:[], editors:{}}

  return {
    state,
    save(port, items, editors) {
      mkdirSync(directory, {recursive:true,mode:0o700})
      const snapshot = {...state, port, items:items.map(item => {
        const {n,path,claim,quote,cell,page,requestedPage,status,notes,contexts} = item
        return {n,path,claim,quote,cell,page,requestedPage,status,notes,contexts}
      }), editors}
      const temp = path + '.' + randomBytes(8).toString('hex') + '.tmp'
      try {
        writeFileSync(temp, JSON.stringify(snapshot), {flag:'wx',mode:0o600})
        if (created) renameSync(temp, path)
        else {
          // A second process trying to initialize the same chat must not
          // replace the first process's stable address.
          linkSync(temp, path)
          created = true
        }
        state = snapshot
      } finally { rmSync(temp, {force:true}) }
    },
  }
}
