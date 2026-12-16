import {spawn,execFileSync} from 'node:child_process'
import {createInterface} from 'node:readline'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
import {pathToFileURL} from 'node:url'
import assert from 'node:assert/strict'
const [cli,profile,root,phase]=process.argv.slice(2)
const env={...process.env,CODEX_HOME:profile,SYW_HISTORY_DIR:join(profile,'history')}
delete env.CODEX_THREAD_ID
const child=spawn(cli,['app-server'],{env,stdio:['pipe','pipe','pipe'],windowsHide:true})
const pending=new Map()
let n=0
let logs=''
child.stderr.on('data',chunk=>logs=(logs+chunk).slice(-6000))
createInterface({input:child.stdout}).on('line',line=>{
  const msg=JSON.parse(line)
  if (pending.has(msg.id)) {
    const [resolve,reject]=pending.get(msg.id)
    pending.delete(msg.id)
    if(msg.error) reject(Error(JSON.stringify(msg.error)))
    else resolve(msg.result)
  }
})
function rpc(method,params){
  return new Promise((resolve,reject)=>{
    pending.set(++n,[resolve,reject])
    child.stdin.write(JSON.stringify({jsonrpc:'2.0',id:n,method,params})+'\n')
  })
}
const timer=setTimeout(()=>{ console.error('Timed out',logs); child.kill(); process.exit(1) },120000)
try {
  await rpc('initialize',{clientInfo:{name:'syw-release-test',version:'1'},capabilities:{experimentalApi:true}})
  child.stdin.write(JSON.stringify({jsonrpc:'2.0',method:'initialized'})+'\n')
  const previous=phase==='after'?JSON.parse(readFileSync(join(profile,'baseline.json'),'utf8')):null
  const {thread}=await (previous?rpc('thread/resume',{threadId:previous.id}):rpc('thread/start',{cwd:root}))
  const id=thread.id
  if(phase==='before') {
    await rpc('thread/inject_items',{threadId:id,items:[{type:'message',role:'user',content:[{type:'input_text',text:'Store this isolated test chat across a plugin update.'}]}]})
  }
  const skills=await rpc('skills/list',{cwds:[root]})
  assert.ok(JSON.stringify(skills).includes('kilder'),JSON.stringify(skills).slice(0,1200))
  const listed=await rpc('mcpServerStatus/list',{threadId:id})
  const mcp=listed.data.find(server=>Object.keys(server.tools??{}).includes('show_sources'))
  assert.ok(mcp,JSON.stringify(listed).slice(0,1800))
  const call=async (tool,args)=>{
    const result=await rpc('mcpServer/tool/call',{threadId:id,server:mcp.name,tool,arguments:{conversation:id,...args}})
    assert.ok(!result.isError,JSON.stringify(result))
    return result.content.map(i=>i.text).join('\n')
  }
  const url=(await call('show_sources',{view:'sources'})).match(/http[^)]+/)[0]
  assert.ok((await fetch(url)).ok)
  const text=await call('show_source',{source:join(root,'notes.md'),claim:'The source covers 160 schools.',
    quote:'We have attendance records for all 160 schools',show:true})
  assert.match(text,/Quote matched in "notes\.md", line 7\./)
  if(process.env.QA_EDITOR_RECORD){
    const args=readFileSync(process.env.QA_EDITOR_RECORD,'utf8').trim().split('\n')
    assert.deepEqual(args,['--goto',join(root,'notes.md')+':7'])
  }
  if(process.env.QA_CODE_BIN){
    let appeared=false
    for(let attempt=0;attempt<20;attempt++){
      try { execFileSync('xdotool',['search','--onlyvisible','--name','notes.md'],{stdio:'ignore'}); appeared=true; break }
      catch { await new Promise(resolve=>setTimeout(resolve,750)) }
    }
    assert.ok(appeared,'VS Code never showed notes.md')
    await new Promise(resolve=>setTimeout(resolve,1500))
    execFileSync('ffmpeg',['-nostdin','-hide_banner','-loglevel','error','-y','-f','x11grab',
      '-video_size','1440x900','-i',process.env.DISPLAY,'-frames:v','1',join(process.env.QA_CAPTURE_DIR,'vscode-source.png')])
  }
  const pdf=await call('show_source',{source:join(root,'appendix.pdf'),claim:'The estimates use fixed effects.',
    quote:'School and year fixed effects are included in every specification.',page:1,show:true})
  assert.match(pdf,/Quote matched in "appendix\.pdf", page 1\./)
  const {cards}=await(await fetch(url+'/state')).json()
  assert.deepEqual(cards.map(c=>[c.kind,c.status,c.page]),[['text','found',7],['pdf','found',1]])
  assert.ok(cards.every(c=>!c.html.includes('could not display')&&!c.html.includes('Could not open')))
  if(process.env.QA_PLAYWRIGHT && process.env.QA_CAPTURE_DIR){
    const {chromium}=await import(pathToFileURL(process.env.QA_PLAYWRIGHT).href)
    const browser=await chromium.launch()
    try {
      const page=await browser.newPage({viewport:{width:800,height:620},deviceScaleFactor:1})
      await page.goto(url)
      await page.getByText('The estimates use fixed effects.',{exact:true}).waitFor()
      await page.screenshot({path:join(process.env.QA_CAPTURE_DIR,'sources-panel.png'),fullPage:true})
    } finally { await browser.close() }
  }
  console.log(JSON.stringify({platform:process.platform,markingInPdfScholar:true,panel:true,textLine:7,pdfPage:1,
    linuxEditor:process.env.QA_EDITOR_RECORD?'recorded CLI target':undefined, macOpenedDefaultEditor:process.platform==='darwin'}))
} catch(error){console.error(error.message,logs);process.exitCode=1}
finally{clearTimeout(timer);child.stdin.end(); setTimeout(()=>child.kill(),1500).unref()}
