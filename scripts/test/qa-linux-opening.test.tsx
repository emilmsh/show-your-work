import { execFileSync } from 'node:child_process'
import { existsSync, readFileSync } from 'node:fs'
import { expect, test } from 'claude-code/testing'

test('the installed Claude PDF route displays the original in a real Linux reader', async ($, on) => {
  const executable = process.env.QA_PDF_EXE!
  const path = process.env.QA_PDF_PATH!
  let readerResult = ''
  on('session.machine', () => ({
    value: { sysname: 'Linux', release: '6', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('env.get', (_, e) => ({value:process.env[e.name]}))
  on('fs.exists', (_, e) => ({value:existsSync(String(e.path))}))
  on('fs.read', (_, e) => ({value:readFileSync(String(e.path), 'utf8') as never}))
  on('process.run', (_, e) => {
    const stdin = String(e.stdin || '')
    const records = stdin.trim().split('\n').map(line => JSON.parse(line))
    expect(records[2].params.arguments.show).toBe(true)
    const data = String(e.argv[1])
    const stdout = execFileSync(executable, [data, '--client', 'claude', '--session', 'linux-rc2-qa'],
      {encoding:'utf8',input:stdin,env:{...process.env,ELECTRON_RUN_AS_NODE:'1'},timeout:80000})
    readerResult = stdout.trim().split('\n').map(line => JSON.parse(line)).find(record=>record.id===2).result.content[0].text
    return {value:{exitCode:0,stdout,stderr:'',isStdoutTruncated:false,isStderrTruncated:false}}
  })
  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })
  const reply = await $.tool.run({
    tool:'mcp__show-your-work__show_source',source:path,page:1,
    quote:'School and year fixed effects are included in every specification.',
    claim:'The model uses school and year fixed effects.',show:true,
  } as never)
  expect(String((reply as {result:unknown}).result)).toMatch(/Found word for word, p\. 1/)
  expect(readerResult).toMatch(/PDF Scholar is showing it to the user/)
})
