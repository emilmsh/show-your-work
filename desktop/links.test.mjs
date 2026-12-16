import test from 'node:test'
import assert from 'node:assert/strict'
import { mkdtemp, rm } from 'node:fs/promises'
import { spawn } from 'node:child_process'
import { get } from 'node:http'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { citationExcerpts, deliverStopContext } from './codex-stop.mjs'
import { linkStateDir, startLinks } from './links.mjs'

test('extracts the message paragraph, not nearby text or fenced examples', () => {
  const url = 'http://127.0.0.1:1234/source/' + 'a'.repeat(48)
  const body = '# Findings\n\nFirst unrelated paragraph.\n\n- Actual claim [3](' + url +
    ').\n  Actual qualifier.\n- Unrelated item.\n\n```\nFake [3](' + url + ')\n```\n\n' +
    '`[3](' + url + ')` is an example.\n\n![3](' + url + ')\n\n\\[3](' + url + ')'
  assert.deepEqual([...citationExcerpts(body).values()][0].excerpts, ['- Actual claim [3].\n  Actual qualifier.'])
})

test('Stop excerpts attach only to the matching chat and reference number', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'syw-stop-thread-'))
  const thread = '01a273af-bab2-7cf2-b37a-a8ee8d4fcd32'
  const otherThread = '01a273af-bab2-7cf2-b37a-a8ee8d4fcd33'
  const results = []
  const own = await startLinks({stateDir,thread,activate:()=>true,addContext:(...args)=>results.push(args)})
  const other = await startLinks({stateDir,thread:otherThread,activate:()=>true,addContext:()=>assert.fail('Cross-chat delivery')})
  try {
    const answer = 'Right paragraph [2](' + own.url(2) + ').\n\nWrong chat [2](' + other.url(2) +
      ').\n\nWrong number [7](' + own.url(2) + ').'
    const base = {hook_event_name:'Stop',turn_id:'turn-1',last_assistant_message:answer}
    assert.deepEqual(await deliverStopContext(base,stateDir), Array.from({length:3},()=>({status:'fulfilled',value:false})))
    const delivered = await deliverStopContext({...base,session_id:thread},stateDir)
    assert.deepEqual(delivered.map(item=>item.value), [true,false,false])
    assert.deepEqual(results, [[2,'turn-1',['Right paragraph [2].']]])
  } finally {
    other.close()
    own.close()
    await rm(stateDir, {recursive:true,force:true})
  }
})

test('links select the right card, ignore prefetch and accept context only from the local hook', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'syw-test-'))
  const activated = []
  const contexts = []
  const links = await startLinks({
    stateDir,
    activate: n => { activated.push(n); return true },
    addContext: (...args) => contexts.push(args),
  })
  try {
    const first = links.url(1)
    const second = links.url(7)
    assert.equal(second, links.url(7))
    assert.equal((await fetch(second, { headers: { 'Sec-Purpose': 'prefetch' } })).status, 404)
    assert.equal((await fetch(first, { method: 'HEAD' })).status, 404)
    assert.deepEqual(activated, [])
    const navigation = await new Promise((resolve, reject) => {
      get(second, { headers:{'Sec-Fetch-Mode':'navigate','Sec-Fetch-User':'?1'} }, response => {
        response.resume()
        resolve(response.statusCode)
      }).on('error', reject)
    })
    assert.equal(navigation, 204)
    assert.deepEqual(activated, [7])
    assert.equal((await fetch(second.replace('/source/', '/context/'), {
      method:'POST', body:JSON.stringify({turn:'abc',excerpts:['Forged']}),
    })).status, 404)
    assert.deepEqual(await deliverStopContext({
      hook_event_name:'Stop', turn_id:'abc',
      last_assistant_message:'First document [1](' + first + ').\n\nSecond paragraph [7](' + second + ').',
    }, stateDir), [{status:'fulfilled',value:true},{status:'fulfilled',value:true}])
    assert.deepEqual(contexts, [
      [1, 'abc', ['First document [1].']], [7, 'abc', ['Second paragraph [7].']],
    ])
  } finally {
    links.close()
    await rm(stateDir, {recursive:true,force:true})
  }
})

test('the optional browser page asks to close only when there is no back history', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'syw-close-tab-'))
  const activated = []
  const links = await startLinks({stateDir, closeTab:true,
    activate:n => { activated.push(n); return n === 2 }, addContext:() => {}})
  try {
    const getPage = number => new Promise((resolve, reject) => {
      get(links.url(number), response => {
        let body = ''
        response.setEncoding('utf8')
        response.on('data', chunk => { body += chunk })
        response.on('end', () => resolve({status:response.statusCode, headers:response.headers, body}))
      }).on('error', reject)
    })
    const page = await getPage(2)
    assert.equal(page.status, 200)
    assert.deepEqual(activated, [2])
    const nonce = /'nonce-([^']+)'/.exec(page.headers['content-security-policy'])[1]
    assert.ok(page.body.includes('nonce="' + nonce + '"'))
    assert.match(page.body, /Card 2 is highlighted/)
    assert.match(page.body, /if \(history\.length === 1\) window\.close\(\)/)
    const missing = await getPage(3)
    assert.equal(missing.status, 503)
    assert.match(missing.body, /could not show card 3/)
    assert.doesNotMatch(missing.body, /window\.close/)
  } finally {
    links.close()
    await rm(stateDir, {recursive:true,force:true})
  }
})

test('an intentional citation click opens the original after sending the receipt', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'syw-direct-link-'))
  const opened = []
  const links = await startLinks({stateDir, closeTab:true,
    activate:() => false, openSource:n => opened.push(n), addContext:() => {}})
  try {
    const url = links.url(2)
    assert.equal((await fetch(url, {headers:{'Sec-Purpose':'prefetch'}})).status, 404)
    assert.deepEqual(opened, [])
    const status = await new Promise((resolve, reject) => {
      get(url, response => {
        response.resume()
        response.on('end', () => resolve(response.statusCode))
      }).on('error', reject)
    })
    assert.equal(status, 200)
    assert.deepEqual(opened, [2])
  } finally {
    links.close()
    await rm(stateDir, {recursive:true,force:true})
  }
})

test('the browser view uses the same citation target and safely displays document text', async () => {
  const stateDir = await mkdtemp(join(tmpdir(), 'syw-cards-page-'))
  const cards = [{n:2,name:'test.md',path:'test.md',status:'found',kind:'text',page:3,
    claim:'A claim',quote:'<script>untrusted</script>',contexts:[{excerpts:['Actual answer [2].']}]}]
  const editors = {}
  const link = await startLinks({stateDir, activate:() => true, addContext:() => {},
    getCards:() => cards, getEditors:() => editors,
    setEditor:(extension,editor) => { editors[extension] = editor; return true }})
  try {
    const response = await fetch(link.cardsUrl)
    assert.equal(response.status, 200)
    const page = await response.text()
    assert.ok(page.includes(link.url(2)))
    assert.match(page, /Line 3/)
    assert.match(page, /<blockquote>«&lt;script&gt;untrusted&lt;\/script&gt;»<\/blockquote>/)
    assert.match(page, />Line 3 <span aria-hidden="true">↗<\/span><\/a>/)
    assert.match(page, /Actual answer \[2\]\./)
    assert.doesNotMatch(page, /<script>untrusted/)
    const client = await fetch(link.cardsUrl + '/client.mjs')
    assert.equal(client.status, 200)
    assert.match(await client.text(), /setInterval\(refresh/)
    const state = async () => (await fetch(link.cardsUrl + '/state')).json()
    assert.equal((await state()).cards.length, 1)
    cards.push({n:3,name:'test.xlsx',path:'test.xlsx',status:'found',kind:'excel',
      cell:'Assumptions!B3',claim:'The annual cost is 4800.',quote:'4800'})
    const updated = await state()
    assert.equal(updated.cards.length, 2)
    assert.match(updated.cards[1].html, /<strong>Cell value:<\/strong> <code>4800<\/code>/)
    assert.match(updated.cards[1].html, />Assumptions!B3 <span aria-hidden="true">↗<\/span><\/a>/)
    cards[1].status = 'missing'
    assert.match((await state()).cards[1].html, /<strong>Supplied value:<\/strong> <code>4800<\/code>/)
    const selectEditor = origin => fetch(link.cardsUrl + '/editor', {
      method:'POST', headers:{Origin:origin,'Content-Type':'application/json'},
      body:JSON.stringify({extension:'.md', editor:'typora'}),
    })
    assert.equal((await selectEditor('http://example.com')).status, 404)
    assert.deepEqual(editors, {})
    assert.equal((await selectEditor(new URL(link.cardsUrl).origin)).status, 204)
    assert.equal((await state()).editors['.md'], 'typora')
  } finally {
    link.close()
    await rm(stateDir, {recursive:true,force:true})
  }
})

test('the Stop handler delivers a paragraph from real Codex final output', {
  skip: process.env.SYW_TEST_CODEX !== '1', timeout: 85000,
}, async () => {
  const received = []
  const links = await startLinks({
    stateDir:linkStateDir, activate:() => {},
    addContext:(...args) => received.push(args),
  })
  try {
    const target = 'The tool checked the attendance sentence [7](' + links.url(7) + ').'
    const child = spawn('codex', ['--no-daemon','exec','--ephemeral','--sandbox','read-only',
      '--skip-git-repo-check','--ignore-user-config',
      '--model',process.env.SYW_TEST_MODEL || 'gpt-6-sol',
      'Reply with exactly this sentence, as Markdown, without any code fence: ' + target],
    {stdio:['ignore','pipe','pipe'], windowsHide:true, timeout:75000})
    let output = ''
    let stderr = ''
    child.stdout.on('data', chunk => { output += chunk })
    child.stderr.on('data', chunk => { stderr += chunk })
    const exit = await new Promise((resolve,reject) => {
      child.on('error', reject)
      child.on('close', resolve)
    })
    assert.equal(exit, 0, stderr.slice(-2600))
    assert.equal(output.trim(), target)
    // Feed the actual final answer in the documented event format. This
    // test does not install a hook or verify that Desktop dispatches it.
    const hook = spawn(process.execPath, [fileURLToPath(new URL('codex-stop.mjs', import.meta.url))],
      {stdio:['pipe','pipe','inherit'],windowsHide:true})
    hook.stdin.end(JSON.stringify({hook_event_name:'Stop',turn_id:'cli-test',last_assistant_message:output}))
    let reply = ''
    hook.stdout.on('data', chunk => { reply += chunk })
    const hookExit = await new Promise((resolve, reject) => {
      hook.on('error', reject)
      hook.on('close', resolve)
    })
    assert.equal(hookExit, 0)
    assert.deepEqual(JSON.parse(reply), {})
    assert.equal(received.length, 1, stderr.slice(-2600))
    assert.equal(received[0][0], 7)
    assert.deepEqual(received[0][2], ['The tool checked the attendance sentence [7].'])
  } finally {
    links.close()
  }
})
