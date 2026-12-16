import { expect, test } from 'claude-code/testing'
import { fixture } from './qa-linux-data'

test('the installed Claude PDF route issues the Linux viewer request', async ($, on) => {
  on('session.start', (_, e) => ({cwd:e.cwd}))
  on('session.messages', () => ({value:[] as never}))
  on('command.register', () => ({value:{command:'sources'}}))
  on('tool.register', () => ({value:{tool:'mcp__show-your-work__show_source'}}))
  on('tool.call', () => ({result:'ok'}))
  on('ui.open', () => ({value:{isPlaced:true}}))
  on('ui.toast', () => ({value:undefined}))
  on('session.machine', () => ({
    value: { sysname: 'Linux', release: '6', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('env.get', (_, e) => ({value:e.name==='HOME'?fixture.home:e.name==='XDG_CONFIG_HOME'?fixture.config:undefined}))
  on('fs.exists', () => ({value:true}))
  on('fs.read', () => ({value:JSON.stringify({command:fixture.exe}) as never}))
  on('process.run', (_, e) => {
    const records = String(e.init?.stdin || '').trim().split('\n').map(line => JSON.parse(line))
    const args=records[2].params.arguments
    expect(e.argv[0]).toBe(fixture.exe)
    expect(e.argv[1]).toBe(fixture.config+'/PDF Scholar/mcp/pdf-scholar-mcp.cjs')
    expect(records[2].params.name).toBe('show_passage')
    expect(args.path).toBe(fixture.path)
    expect(args.show).toBe(true)
    expect(args.page).toBe(1)
    expect(args.quote).toBe('School and year fixed effects are included in every specification.')
    return {value:{exitCode:0,stdout:fixture.stdout,stderr:'',isStdoutTruncated:false,isStderrTruncated:false}}
  })
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  const reply = await $.tool.run({
    tool:'mcp__show-your-work__show_source',source:fixture.path,page:1,
    quote:'School and year fixed effects are included in every specification.',
    claim:'The model uses school and year fixed effects.',show:true,
  } as never)
  expect(String((reply as {result:unknown}).result)).toMatch(/Found word for word, p\. 1/)
})
