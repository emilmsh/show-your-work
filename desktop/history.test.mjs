import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { mkdtempSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { get } from 'node:http'
import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'
import { openHistory, validThread } from './history.mjs'
import { demoRoot, session } from './session.mjs'
import { startLinks } from './links.mjs'
import { deliverStopContext } from './codex-stop.mjs'

const firstId = '01a273af-bab2-7cf2-b37a-a8ee8d4fcd32'
const secondId = '01a273af-bab2-7cf2-b37a-a8ee8d4fcd33'
const note = {source:join(demoRoot,'notes.md'),claim:'Attendance records cover 160 schools.',
  quote:'We have attendance records for all 160 schools'}
const another = {...note,claim:'The effect was largest for pupils from low-income families.',
  quote:'Attendance rose most among pupils from low-income families.'}

test('stored cards, panel and source URLs survive listener restart and remain chat-scoped', async () => {
  const directory = mkdtempSync(join(tmpdir(),'syw-history-'))
  const opened = []
  let links
  const open = async id => {
    const history = openHistory(directory,id,demoRoot)
    const book = session(demoRoot, () => {}, async()=>({found:true,page:7}), history.state)
    links = await startLinks({stateDir:directory,address:history.state,getCards:book.items,
      activate:async n => { opened.push(n); return true }, addContext:()=>{}})
    const save = () => history.save(links.port,book.items(),book.editorSettings())
    save()
    return {book,save}
  }
  try {
    assert.equal(validThread('../another-chat'), false)
    let connection = await open(firstId)
    assert.match(await connection.book.cite(note), /^\[1\]/)
    connection.book.addContext(1,'turn1',['Test excerpt from this chat.'])
    connection.book.setEditorFor('.md','typora')
    connection.save()
    const oldPanel = links.cardsUrl
    const oldSource = links.url(1)
    links.close()
    links = undefined

    connection = await open(secondId)
    assert.equal(connection.book.items().length,0)
    assert.notEqual(links.cardsUrl,oldPanel)
    assert.match(await connection.book.cite(another), /^\[1\]/)
    connection.save()
    links.close()
    links = undefined

    connection = await open(firstId)
    assert.equal(links.cardsUrl,oldPanel)
    assert.equal(links.url(1),oldSource)
    assert.deepEqual(connection.book.items()[0].contexts,[
      {turn:'turn1',excerpts:['Test excerpt from this chat.']},
    ])
    assert.equal(connection.book.editorSettings()['.md'],'typora')
    assert.match(await connection.book.cite(note), /^\[1\]/)
    assert.match(await connection.book.cite(another), /^\[2\]/)
    assert.equal((await (await fetch(oldPanel + '/state')).json()).cards.length,2)
    const status = await new Promise((resolve,reject) => {
      get(oldSource,response => { response.resume(); resolve(response.statusCode) }).on('error',reject)
    })
    assert.equal(status,204)
    assert.deepEqual(opened,[1])
  } finally {
    links?.close()
    await rm(directory,{recursive:true,force:true})
  }
})

function startProcess(directory) {
  const child = spawn(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url))],
    {env:{...process.env,SYW_HISTORY_DIR:directory,SYW_HISTORY:'on',SYW_ROOT:demoRoot},stdio:['pipe','pipe','inherit'],windowsHide:true})
  const waiting = new Map()
  let id = 0
  createInterface({input:child.stdout}).on('line',line => {
    const message = JSON.parse(line)
    waiting.get(message.id)?.resolve(message)
    waiting.delete(message.id)
  })
  const exit = new Promise(resolve => child.once('close',resolve))
  child.on('close', () => {
    for (const pending of waiting.values()) pending.reject(Error('MCP server stopped.'))
  })
  return {
    call(name, args, threadId) {
      const number = ++id
      const response = new Promise((resolve,reject)=>waiting.set(number,{resolve,reject}))
      child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:number,method:'tools/call',
        params:{name,arguments:args,_meta:{threadId}}}) + '\n')
      return response.then(result => {
        assert.ok(result.result && !result.result.isError, JSON.stringify(result))
        return result.result.content[0].text
      })
    },
    close() { child.stdin.end(); return exit },
  }
}

test('show_sources restores excerpts on the same card and chat across two MCP server processes', {
  skip:process.env.SYW_LIVE_HISTORY !== '1',timeout:90000,
}, async () => {
  const directory = await mkdtemp(join(tmpdir(),'syw-process-history-'))
  let process
  try {
    process = startProcess(directory)
    const first = await process.call('show_source',note,firstId)
    assert.match(first,/^\[1\] Quote matched/)
    assert.match(await process.call('show_source',another,firstId),/^\[2\]/)
    const panel = await process.call('show_sources',{view:'sources'},firstId)
    assert.match(await process.call('show_source',another,secondId),/^\[1\]/)
    const otherPanel = await process.call('show_sources',{view:'sources',conversation:secondId})
    assert.notEqual(panel,otherPanel)
    const url = panel.match(/\((http[^)]+)\)/)[1]
    const otherUrl = otherPanel.match(/\((http[^)]+)\)/)[1]
    const paragraph = 'The agent writes this paragraph. ' + first.split('Cite verbatim: ')[1]
    const last_assistant_message = 'Unrelated paragraph.\n\n' + paragraph
    const delivered = await deliverStopContext({hook_event_name:'Stop', session_id:firstId, turn_id:'test',
      last_assistant_message})
    assert.equal(delivered[0].value,true)
    assert.equal(await process.close(),0)
    process = startProcess(directory)
    assert.equal(await process.call('show_sources',{view:'sources',conversation:firstId}),panel)
    assert.equal(await process.call('show_sources',{view:'sources',conversation:secondId}),otherPanel)
    const state = await (await fetch(url + '/state')).json()
    assert.deepEqual(state.cards.map(card=>card.n),[1,2])
    assert.match(state.cards[0].html, /The agent writes this paragraph\. \[1\]/)
    assert.doesNotMatch(state.cards[0].html, /Unrelated paragraph/)
    assert.doesNotMatch(state.cards[1].html, /The agent writes this paragraph/)
    const otherState = await (await fetch(otherUrl + '/state')).json()
    assert.deepEqual(otherState.cards.map(card=>card.n),[1])
    assert.doesNotMatch(otherState.cards[0].html, /The agent writes this paragraph/)
    assert.equal(await process.call('show_source',note,firstId),first)
    assert.equal(await process.close(),0)
    process = undefined
  } finally {
    await process?.close()
    await rm(directory,{recursive:true,force:true})
  }
})
