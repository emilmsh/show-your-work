import test from 'node:test'
import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { session, demoRoot } from './session.mjs'

const note = {source:join(demoRoot,'notes.md'),quote:'We have attendance records for all 160 schools',claim:'160 skoler.'}
const word = {...note,source:join(demoRoot,'report.docx')}
const excel = {...note,source:join(demoRoot,'model.xlsx'),cell:'Assumptions!B3',quote:'4800'}
const pdf = {source:join(demoRoot,'appendix.pdf'),page:2,
  quote:'Standard errors are clustered at the school level, since attendance is correlated among pupils of the same school.',
  claim:'Standardfeilene grupperes på skolenivå.'}
test('parallel requests, retries, multiple claims and rechecking on click', async () => {
  let running = false
  const calls = []
  let cards
  const s = session(demoRoot, items => {cards = structuredClone(items)}, async (item,show) => {
    assert.equal(running,false)
    running = true
    await new Promise(resolve => setTimeout(resolve,4))
    calls.push([item.n, show])
    running = false
    return {found:!show,page:7}
  })
  const answers = await Promise.all([note,excel,note,{...note,claim:'Another claim'}].map(a=>s.cite(a)))
  assert.deepEqual(answers.map(x=>x.split(' ')[0]),['[1]','[2]','[1]','[3]'])
  assert.match(answers[1],/Assumptions!B3/)
  assert.equal(cards[0].claim,note.claim)
  assert.equal(cards[0].quote,note.quote)
  assert.match(await s.open(1),/^\[1\] UNVERIFIED/)
  assert.deepEqual(calls,[[1,false],[2,false],[1,false],[3,false],[1,true]])
  assert.equal(cards[0].status,'missing')
  assert.equal(cards.length,3)
})
test('a missing, approximate or failed lookup never says matched', async () => {
  for (const result of [{found:false},{found:true,page:3,exact:false},{error:'busy'},{}]) {
    const s = session(demoRoot, undefined, async()=>result)
    assert.match(await s.cite(word),/^\[1\] UNVERIFIED/)
  }
})
test('invalid inputs never reach the system adapter', async () => {
  let count = 0
  const s = session(demoRoot,undefined,()=>{count++})
  for (const args of [{...note,quote:''},{...note,claim:''},{...note,source:'notes.md'},
    {...note,source:join(demoRoot,'../README.md')},{...note,page:2},{...pdf,page:1.5},
    {...excel,cell:''},{...note,show:'true'},{...note,n:5}]) await assert.rejects(s.cite(args))
  assert.equal(count,0)
})
test('PDF cards retain their number and pass the located page to the source opener', async () => {
  const calls = []
  const s = session(demoRoot, undefined, async (item, show) => {
    calls.push([item.kind, item.requestedPage, item.page, item.n, show])
    return {found:true,page:2,shown:show}
  })
  assert.match(await s.cite({...pdf,page:1}), /^\[1\] Quote matched.*page 2/)
  await s.open(1)
  assert.match(await s.cite({...pdf,page:1}), /^\[1\]/)
  assert.match(await s.cite(pdf), /^\[2\]/)
  assert.deepEqual(calls.slice(0,2),[['pdf',1,0,1,false],['pdf',1,2,1,true]])
})
test('installed PDF Scholar verifies an exact passage and rejects changed wording', {
  skip:process.env.SYW_LIVE_PDF !== '1', timeout:180000
}, async () => {
  const s = session(demoRoot)
  assert.match(await s.cite({...pdf,page:1}), /^\[1\] Quote matched.*page 2/)
  assert.match(await s.cite({...pdf,quote:'This sentence is absent from the technical appendix.'}),
    /^\[2\] UNVERIFIED \(missing\)/)
})
test('editor choice applies to one extension and cannot be set through MCP', async () => {
  const calls = []
  const s = session(demoRoot, undefined, async (item, show) => {
    calls.push([item.editor, show])
    return {found:true,page:7}
  })
  await s.cite(note)
  s.setEditor(1, 'positron')
  await s.open(1)
  await s.cite({...note, claim:'Another claim', show:true})
  await s.cite({...note, source:join(demoRoot,'analysis.R'), show:true})
  await assert.rejects(s.cite({...note, editor:'rstudio'}))
  assert.deepEqual(calls, [['auto',false],['positron',true],['positron',true],['auto',true]])
})
test('reports a file-only launch only when the opener used it', async () => {
  let fileOnly = true
  const s = session(demoRoot, undefined, async (_, show) => ({
    found:true, page:7, ...(show && {editor:'typora', fileOnly})
  }))
  await s.cite(note)
  await s.open(1)
  assert.equal(s.items()[0].fileOnly, 'typora')
  fileOnly = false
  await s.open(1)
  assert.equal(s.items()[0].fileOnly, undefined)
})
test('Windows sends the Markdown position to Typora without changing the source path', {
  skip:process.platform !== 'win32'
}, t => {
  const folder = mkdtempSync(join(tmpdir(), 'syw-typora-'))
  t.after(() => rmSync(folder, {recursive:true, force:true}))
  const path = join(folder, 'note & %PATH% ! [1].md')
  const capture = join(folder, 'args.json')
  const recorder = join(folder, 'record.cjs')
  writeFileSync(path, 'Heading\r\nprefix Exact match\r\n**Bold** text\r\n')
  writeFileSync(recorder, "require('node:fs').writeFileSync(process.env.SYW_TEST_CAPTURE, JSON.stringify(process.argv.slice(2)))")
  writeFileSync(join(folder, 'typora.cmd'), '@echo off\r\n"%SYW_TEST_NODE%" "%SYW_TEST_RECORDER%" %*\r\n')
  const script = fileURLToPath(new URL('../scripts/show.ps1', import.meta.url))
  for (const [quote, args] of [
    ['Exact match', ['--line', '2', '--column', '8']],
    ['Bold text', ['--line', '3', '--column', '1']]
  ]) {
    const child = spawnSync('powershell.exe', ['-NoProfile','-NonInteractive','-File',script], {
      windowsHide:true, encoding:'utf8', timeout:15000,
      env:{...process.env, PATH:folder + ';' + process.env.PATH, SYW_TEST_CAPTURE:capture,
        SYW_TEST_NODE:process.execPath, SYW_TEST_RECORDER:recorder,
        SYW_REQUEST:JSON.stringify({kind:'text',path,quote,show:true,editor:'typora'})}
    })
    assert.equal(child.status, 0, child.stderr)
    const result = JSON.parse(child.stdout)
    assert.equal(result.editor, 'typora', result.openError)
    assert.equal(result.fileOnly, false)
    assert.deepEqual(JSON.parse(readFileSync(capture, 'utf8')), ['open', ...args, path])
  }
})
test('MCP stdio initialization, discovery, invalid input and optional real lookup', () => {
  const messages = [
    ['initialize',{protocolVersion:'2025-06-18'}],['tools/list',{}],
    ['tools/call',{name:'show_source',arguments:{}}]
  ]
  if(process.env.SYW_LIVE) {
    for(const args of [note,{...note,quote:note.quote.replace('160','170')}])
      messages.push(['tools/call',{name:'show_source',arguments:args}])
  }
  const input = messages.map(([method,params],id)=>JSON.stringify({jsonrpc:'2.0',id,method,params})).join('\n')+'\n'
  const child = spawnSync(process.execPath,[fileURLToPath(new URL('server.mjs',import.meta.url)),'--headless'],
    {input,encoding:'utf8',timeout:35000,env:{...process.env,SYW_ROOT:demoRoot}})
  assert.equal(child.status,0,child.stderr)
  const rows = child.stdout.trim().split('\n').map(line=>JSON.parse(line)).sort((a,b)=>a.id-b.id)
  assert.equal(rows.length,messages.length)
  assert.equal(rows[0].result.protocolVersion,'2025-06-18')
  assert.equal(rows[1].result.tools[0].name,'show_source')
  assert.equal(rows[2].result.isError,true)
  if(process.env.SYW_LIVE) {
    assert.match(rows[3].result.content[0].text,/^\[1\] Quote matched .*line 7/)
    assert.match(rows[4].result.content[0].text,/^\[2\] UNVERIFIED \(missing\)/)
  }
})
