import {spawn} from 'node:child_process'
import {createInterface} from 'node:readline'
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs'
import {join} from 'node:path'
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
const timer=setTimeout(()=>{ console.error('Timed out',logs); child.kill(); process.exit(1) },35000)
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
  const word=await call('show_source',{source:join(root,'report.docx'),claim:'Pilot schools were compared with controls.',quote:'The sample is 40 pilot schools and 120 matched control schools.',show:true})
  const pdf=await call('show_source',{source:join(root,'appendix.pdf'),claim:'The PDF appendix has a source passage.',quote:'Schools',page:2,show:true})
  const {cards}=await(await fetch(url+'/state')).json()
  assert.equal(cards.length,2)
  assert.deepEqual(cards.map(card=>card.kind),['word','pdf'])
  console.log(JSON.stringify({platform:process.platform,skill:'kilder',mcp:mcp.name,panel:true,cards:cards.map(card=>({kind:card.kind,status:card.status})),originals:{word:word.split('\n')[0],pdf:pdf.split('\n')[0]}}))
} catch(error){console.error(error.message,logs);process.exitCode=1}
finally{clearTimeout(timer);child.stdin.end(); setTimeout(()=>child.kill(),1500).unref()}
