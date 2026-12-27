// Run: claude plugin test .   (Claude Code 2.1.330 or later)
//
// Nothing here starts Word, a browser or PDF Scholar: each test's own hooks
// stand for the engine beneath the plugin, and `process.run` is answered with
// what the lookup script (scripts/show.ps1) or PDF Scholar's server would say.
// What the script itself does is checked by hand on a Windows machine with
// Office — see the README.
import { expect, test } from 'claude-code/testing'

const TOOL = 'mcp__show-your-work__show_source'

const ANSWER = { plugin: 'show-your-work', component: 'AssistantMessage' } as const

const PANE = {
  plugin: 'show-your-work',
  component: 'Pane',
  requestId: 'sources',
  props: {
    title: 'Sources',
    isFocused: false,
    bodyColumns: 60,
    placement: 'dock',
    scroll: { offset: 0, bodyRows: 30 },
    view: {},
  },
} as const

const REPORT = 'C:\\work\\report.docx'
const MODEL = 'C:\\work\\model.xlsx'
const PAPER = 'C:\\work\\paper.pdf'

/** A test's own `on`: its hooks stand for the engine beneath the plugin */
type On = Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[1]

type Run = { argv: readonly string[]; request: Record<string, unknown>; stdin: string }

/** The tools the plugin has registered, by name, in every test of this file's run */
const registered: string[] = []

/** What the session's own record holds of earlier calls; a test sets it */
let transcript: { role: 'assistant'; text: string; toolUses: { tool_use_id: string; tool: string; input: Record<string, unknown>; text: string }[] }[] = []

/** The panes the plugin has opened, and how */
const opened: string[] = []
const openedWith: { columns?: number }[] = []

/** The commands the plugin has registered */
const commands: string[] = []

/** …and what each told the model about itself */
const described: string[] = []

/** A program that ran and wrote this */
const ran = (stdout: string) => ({
  value: { exitCode: 0, stdout, stderr: '', isStdoutTruncated: false, isStderrTruncated: false },
})

/** The machine beneath the plugin. `script` answers a lookup by its request;
 *  PDF Scholar's server answers every passage as found on the page cited. */
function machine(
  on: On,
  script: (request: Record<string, unknown>) => Record<string, unknown> = () => ({ found: true, page: 3 }),
  sysname = 'Windows_NT',
  reader?: string,
): Run[] {
  const runs: Run[] = []

  on('session.messages', () => ({ value: transcript as never }))
  on('session.machine', () => ({
    value: { sysname, release: '10.0.26100', machine: 'x86_64', packageManagers: [], runtimes: [] },
  }))
  on('session.start', (_, e) => ({ cwd: e.cwd }))
  on('tool.register', (_, e) => {
    registered.push(e.name)
    described.push(e.description)

    return { value: { tool: TOOL } }
  })
  on('command.register', (_, e) => {
    commands.push(e.name)

    return { value: { command: 'sources' } }
  })
  on('ui.open', (_, e) => {
    opened.push(e.id)
    openedWith.push(e as unknown as { columns?: number })

    return { value: { isPlaced: true } }
  })
  on('ui.toast', () => ({ value: undefined }))
  on('process.hookEnv', () => ({ value: { CLAUDE_PLUGIN_ROOT: 'C:\\plugins\\show-your-work' } }))
  // What each system's environment holds, and no more
  on('env.get', (_, e) => ({
    value:
      sysname === 'Windows_NT'
        ? e.name === 'LOCALAPPDATA' || e.name === 'APPDATA'
          ? `C:\\Users\\reader\\${e.name}`
          : undefined
        : e.name === 'HOME'
          ? sysname === 'Darwin'
            ? '/Users/reader'
            : '/home/reader'
          : undefined,
  }))
  // On Linux PDF Scholar is an AppImage somewhere, and says where itself
  on('fs.read', (_, e) => {
    if (String(e.path).replaceAll('\\', '/').endsWith('/.claude-plugin/plugin.json')) {
      return { value: JSON.stringify({ version: '2.3.4' }) as never }
    }
    if (sysname === 'Linux' && String(e.path).endsWith('command.json')) {
      return { value: JSON.stringify({ command: '/home/reader/Apps/PDF-Scholar.AppImage' }) as never }
    }

    throw new Error('no such file')
  })
  on('fs.exists', (_, e) => ({ value: !String(e.path).startsWith('/opt/') && !String(e.path).startsWith('/usr/') }))
  on('process.run', (_, e) => {
    const env = e.init?.env ?? {}
    const request = JSON.parse(env.SYW_REQUEST ?? '{}') as Record<string, unknown>
    const stdin = e.init?.stdin ?? ''

    runs.push({ argv: e.argv, request, stdin })

    if (e.argv[0] !== 'powershell.exe' && e.argv[0] !== '/bin/sh') {
      const call = stdin
        .split('\n')
        .filter(line => line !== '')
        .map(line => JSON.parse(line) as { id?: number; params?: { arguments?: { page?: number; number?: number } } })
        .find(one => one.id === 2)
      const text = reader ?? `[${call?.params?.arguments?.number ?? 1}] Found word for word on page ${call?.params?.arguments?.page ?? 1}. It is in the user’s list of references in PDF Scholar.`

      // Electron writes a line break before any code runs: the answer is
      // found by its id, not by its place
      return ran(
        `\r\n${JSON.stringify({ jsonrpc: '2.0', id: 1, result: {} })}\n${JSON.stringify({ jsonrpc: '2.0', id: 2, result: { content: [{ type: 'text', text }] } })}\n`,
      )
    }

    return ran(`${JSON.stringify(script(request))}\n`)
  })

  return runs
}

/** The tool as the model calls it: its answer's text, or why it was refused */
async function cite(
  $: Parameters<Extract<Parameters<typeof test>[1], (...args: never[]) => unknown>>[0],
  input: Record<string, unknown>,
): Promise<string> {
  const answer = (await $.tool.run({ tool: TOOL, ...input } as never)) as { result?: unknown; deny?: unknown }

  return String(answer.result ?? `DENIED: ${String(answer.deny)}`)
}

test('a citation is looked up in the file, numbered and answered', async ($, on) => {
  const runs = machine(on, request => (request.quote === 'not in the file' ? { found: false } : { found: true, page: 3 }))

  await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

  expect(await cite($, { source: REPORT, quote: 'The main finding holds' })).toBe(
    '[1] Found word for word, p. 3 of report.docx.',
  )
  expect(await cite($, { source: REPORT, quote: 'not in the file' })).toMatch(/^\[2\] NOT FOUND: these words are not in report\.docx\./)
  // The same words in the same file again are the same citation
  expect(await cite($, { source: REPORT, quote: 'The main finding holds' })).toMatch(/^\[1\] /)
  expect(await cite($, { source: 'C:\\work\\notes.md', quote: 'a third' })).toMatch(/^\[3\] Found word for word, line 3 of notes\.md\./)

  // What went to the script: the kind by the file's extension, and never
  // «show» unless the model asked for it
  expect(runs.map(run => [run.request.kind, run.request.show])).toEqual([
    ['word', false],
    ['word', false],
    ['word', false],
    ['text', false],
  ])
})

test('Excel is cited by cell, row, column or sheet, and a web page is never called checked', async ($, on) => {
  machine(on, request => {
    if (request.kind === 'web') return { found: false }
    if (request.cell === 'Results!B2') return { found: true, text: '95376000,0', formula: '=A1*48000' }
    if (request.cell === 'Results!B3') return { found: false, text: '12' }
    if (request.cell === 'Results!5:5') return { found: true, whole: 'range', text: '71 %', at: 'D5' }

    return { found: true, whole: 'sheet' }
  })

  expect(await cite($, { source: MODEL, cell: 'Results!B2', quote: '95 376 000' })).toBe(
    '[1] Results · B2 of model.xlsx shows «95376000,0» (formula =A1*48000): matches the value cited.',
  )
  expect(await cite($, { source: MODEL, cell: 'Results!B3', quote: '13' })).toMatch(/does NOT match the value cited\.$/)
  expect(await cite($, { source: MODEL, cell: 'Results!5:5', quote: '71 %' })).toBe(
    '[3] Results · row 5 of model.xlsx holds «71 %» in D5.',
  )
  expect(await cite($, { source: MODEL, cell: 'Assumptions!', quote: 'Assumptions' })).toBe(
    '[4] sheet Assumptions of model.xlsx is a sheet of the workbook.',
  )
  expect(await cite($, { source: 'https://example.org/report', quote: 'some words' })).toMatch(/^\[5\] Noted, NOT checked/)
})

test('a source the plugin cannot open is refused with what to give', async ($, on) => {
  const runs = machine(on)

  expect(await cite($, { source: 'C:\\work\\picture.png', quote: 'words' })).toMatch(/^DENIED: Give `source`/)
  expect(await cite($, { source: REPORT, quote: '  ' })).toMatch(/^DENIED: Give `source`/)
  expect(await cite($, { source: MODEL, quote: '12' })).toMatch(/^DENIED: For an Excel file give `cell`/)
  expect(runs.length).toBe(0)
})

test('a lookup that fails is told as unverified, never as found', async ($, on) => {
  machine(on, () => ({ error: 'no such sheet or cell' }))

  expect(await cite($, { source: MODEL, cell: 'Missing!A1', quote: '1' })).toBe(
    '[1] Could not be checked (no such sheet or cell). Treat the claim as unverified and tell the user.',
  )
})

test('a lookup that fails is not listed as not found', async ($, on) => {
  // 2026-12-11: PDF Scholar answered late, and eight quotes that were in
  // their files stood in the pane as «not found». A failure says nothing
  // about the words: the source is unchecked, never missing.
  machine(on, request => (request.quote === 'busy' ? { error: 'the program did not answer in a minute' } : { found: false }))

  expect(await cite($, { source: REPORT, quote: 'busy' })).toMatch(/^\[1\] Could not be checked/)
  expect(await cite($, { source: REPORT, quote: 'gone' })).toMatch(/^\[2\] NOT FOUND/)

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = (await ui.findAll({ type: 'Button' }))
    .filter(button => button.key !== 'mode-info')
    .map(button => String(button.props.label))

  expect(labels).toEqual(['report.docx', '✗ report.docx'])
  await ui.select({ key: 'filter', value: 'missing' })
  expect((await ui.findAll({ type: 'Button' })).filter(button => button.key !== 'mode-info').map(button => button.key)).toEqual(['source-2'])
  // The filter is kept: put it back for the next look
  await ui.select({ key: 'filter', value: 'all' })
  await ui.unmount()

  // …and read back the same from the transcript, as a resumed session does
  transcript = [
    {
      role: 'assistant',
      text: '',
      toolUses: [
        {
          tool_use_id: 't1',
          tool: TOOL,
          input: { source: PAPER, quote: 'late', page: 4 },
          text: '[7] Could not be checked (PDF Scholar did not answer). Treat the claim as unverified and tell the user.',
        },
      ],
    },
  ]
  try {
    const again = await $.ui.mount({ ...PANE, surface: 'desktop' })
    const read = (await again.findAll({ type: 'Button' }))
      .filter(button => button.key !== 'mode-info')
      .map(button => String(button.props.label))

    // The transcript's PDF, on its page and with no ✗
    expect(read).toContain(read.find(label => /^(p|s)\. 4$/.test(label)))
    expect(read.filter(label => label.startsWith('✗'))).toEqual(['✗ report.docx'])
    await again.unmount()
  } finally {
    transcript = []
  }
})

test('the number in an answer is drawn as a link that reads as the place', async ($, on) => {
  const runs = machine(on, request => (request.quote === 'gone' ? { found: false } : { found: true, page: 7 }))

  await cite($, { source: REPORT, quote: 'first' })
  await cite($, { source: REPORT, quote: 'gone' })

  for (const surface of ['terminal', 'desktop'] as const) {
    const ui = await $.ui.mount({
      ...ANSWER,
      surface,
      props: {
        // [9] is no source of ours; «[1]» is talked about, not cited; a
        // paper's own [17–19] and a markdown link are left alone
        text: 'One claim [1]. Another [2]. Not ours [9], nor «[1]», [17–19] or [1](https://example.org).',
        isFirstOfReply: true,
      },
    })
    const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

    // «p. 7» on an English machine, «s. 7» on a Norwegian one; the number is gone
    expect(text).toMatch(/^One claim \[report, (p|s)\. 7\]\(https:\/\/source\.invalid\/1 "C:\/work\/report\.docx"\)\. /)
    expect(text).toMatch(/Another \[✗ report\.docx\]\(https:\/\/source\.invalid\/2 "C:\/work\/report\.docx"\)\./)
    expect(text).toMatch(/Not ours \[9\], nor «\[1\]», \[17–19\] or \[1\]\(https:\/\/example\.org\)\.$/)

    await ui.press({ key: 'answer', link: { href: 'https://source.invalid/1' } })
    await ui.unmount()
  }

  // A press asks the script to SHOW, the same source, once per surface
  expect(runs.filter(run => run.request.show === true).map(run => run.request.quote)).toEqual(['first', 'first'])
})

test('a link always names its file, a long name by its head and tail, with the path as its title', async ($, on) => {
  machine(on)

  await cite($, { source: 'C:\\work\\Evaluation of the school meals pilot 2025 final v3.docx', quote: 'words' })
  await cite($, { source: 'https://example.org/report', quote: 'some words' })

  const ui = await $.ui.mount({ ...ANSWER, surface: 'desktop', props: { text: 'A [1] and B [2].', isFirstOfReply: true } })
  const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

  expect(text).toMatch(
    /^A \[Evaluation of the…final v3, (p|s)\. 3\]\(https:\/\/source\.invalid\/1 "C:\/work\/Evaluation of the school meals pilot 2025 final v3\.docx"\) and B \[example\.org\]\(https:\/\/source\.invalid\/2\)\.$/,
  )
  await ui.unmount()
})

test('an answer that rests on several files names the file in each link', async ($, on) => {
  machine(on)

  await cite($, { source: REPORT, quote: 'first' })
  await cite($, { source: MODEL, cell: 'Results!C:C', quote: '12' })

  const ui = await $.ui.mount({
    ...ANSWER,
    surface: 'desktop',
    props: { text: 'A [1] and B [2].', isFirstOfReply: true },
  })
  const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

  expect(text).toMatch(/^A \[report, (p|s)\. 3\]\(https:\/\/source\.invalid\/1 "[^"]+"\) and B \[model, (column|kolonne) C\]\(https:\/\/source\.invalid\/2 "[^"]+"\)\.$/)
  await ui.unmount()
})

test('an answer that cites nothing of ours is left to the engine', async ($, on) => {
  machine(on)
  on('ui.render', ($, e) => {
    const { Text } = $.ui.resolve(e)

    return <Text>engine</Text>
  })

  const ui = await $.ui.mount({
    ...ANSWER,
    surface: 'desktop',
    props: { text: 'A paper cites [3] and [4].', isFirstOfReply: true },
  })

  expect((await ui.find({ type: 'Text', text: /engine/ }))?.text).toBe('engine')
  expect(await ui.find({ type: 'Markdown', key: 'answer' })).toBe(undefined)
  await ui.unmount()
})

test('the pane lists every source, and sorts and filters them', async ($, on) => {
  const runs = machine(on, request => (request.quote === 'gone' ? { found: false } : { found: true, page: 2 }))

  await cite($, { source: REPORT, quote: 'in the report', claim: 'The report says so' })
  await cite($, { source: MODEL, cell: 'Results!B2', quote: 'gone' })
  await cite($, { source: 'C:\\work\\appendix.docx', quote: 'in the appendix' })

  const ui = await $.ui.mount({ ...PANE, surface: 'desktop' })
  const labels = async (): Promise<string[]> =>
    (await ui.findAll({ type: 'Button' })).filter(button => button.key !== 'mode-info').map(button => String(button.props.label))

  // In the order cited, the missing one marked
  expect(await labels()).toEqual([expect.stringMatching(/^(p|s)\. 2$/), '✗ Results · B2', expect.stringMatching(/^(p|s)\. 2$/)])
  expect((await ui.find({ type: 'Text', text: /The report says so/ }))?.text).toBe('The report says so')
  expect((await ui.find({ type: 'Text', text: /«in the report»/ }))?.text).toBe('«in the report»')

  await ui.select({ key: 'filter', value: 'missing' })
  expect(await labels()).toEqual(['✗ Results · B2'])

  await ui.select({ key: 'filter', value: 'word' })
  await ui.select({ key: 'sort', value: 'file' })
  // appendix.docx before report.docx
  expect((await ui.findAll({ type: 'Button' })).filter(button => button.key !== 'mode-info').map(button => button.key)).toEqual(['source-3', 'source-1'])

  // Grouped: a heading per file with its count, files by name, and a row
  // under its file's heading no longer repeats the file's name
  await ui.select({ key: 'filter', value: 'all' })
  await ui.select({ key: 'group', value: 'file' })
  expect((await ui.findAll({ type: 'Text', text: /\(\d\)$/ })).map(heading => heading.text)).toEqual([
    'appendix.docx (1)',
    'model.xlsx (1)',
    'report.docx (1)',
  ])
  expect((await ui.findAll({ type: 'Button' })).filter(button => button.key !== 'mode-info').map(button => button.key)).toEqual(['source-3', 'source-2', 'source-1'])
  expect(await ui.find({ type: 'Text', text: /^report\.docx$/ })).toBe(undefined)

  await ui.select({ key: 'group', value: 'kind' })
  expect((await ui.findAll({ type: 'Text', text: /\(\d\)$/ })).map(heading => heading.text)).toEqual([
    'Word (2)',
    'Excel (1)',
  ])

  await ui.press({ key: 'source-3' })
  expect(runs.at(-1)?.request).toEqual({
    kind: 'word',
    path: 'C:\\work\\appendix.docx',
    quote: 'in the appendix',
    cell: '',
    show: true,
  })
  await ui.unmount()
})

test('a PDF goes to PDF Scholar: one session, and this plugin’s own numbers', async ($, on) => {
  const runs = machine(on)

  await cite($, { source: REPORT, quote: 'first' })
  expect(await cite($, { source: PAPER, page: 6, quote: 'we use sine and cosine functions', claim: 'Sinusoids' })).toBe(
    '[2] Found word for word, p. 6 of paper.pdf.',
  )
  await cite($, { source: PAPER, page: 7, quote: 'self-attention layers are faster' })

  const reader = runs.filter(run => run.argv[0] !== 'powershell.exe')
  const call = (run: Run): { name: string; arguments: Record<string, unknown> } =>
    (JSON.parse(run.stdin.split('\n')[2] ?? '{}') as { params: { name: string; arguments: Record<string, unknown> } }).params

  // PDF Scholar's own executable in Node mode on its own server script, as
  // the tool «claude», for ONE named session across both processes
  expect(reader.length).toBe(2)
  expect(reader[0]?.argv.slice(0, 4)).toEqual([
    'C:\\Users\\reader\\LOCALAPPDATA\\Programs\\pdfx\\PDF Scholar.exe',
    'C:\\Users\\reader\\APPDATA\\PDF Scholar\\mcp\\pdf-scholar-mcp.cjs',
    '--client',
    'claude',
  ])
  expect(reader[0]?.argv[4]).toBe('--session')
  expect(reader[0]?.argv[5]).toMatch(/^[0-9a-f]{16}$/)
  expect(reader[1]?.argv[5]).toBe(reader[0]?.argv[5])

  // The citation's number here is the card's number there
  expect(call(reader[0] as Run)).toEqual({
    name: 'show_passage',
    arguments: { path: PAPER, page: 6, quote: 'we use sine and cosine functions', claim: 'Sinusoids', number: 2, show: false },
  })
  expect(call(reader[1] as Run).arguments.number).toBe(3)
})

test('a scanned PDF is not checked, never not found: the link opens the page and says so', async ($, on) => {
  // 2026-12-27: the words of a scanned working paper came back as NOT FOUND,
  // and the answer had no link. The text is PDF Scholar's own (mcp-server.ts).
  const runs = machine(
    on,
    undefined,
    'Windows_NT',
    '[1] The quote could not be checked: PDF Scholar has no text for this document (a scan it has not read yet). The reference is listed, marked as not found. Tell the user the claim is unverified.',
  )
  const answer = await cite($, { source: PAPER, page: 12, quote: 'on a page that is a picture' })

  expect(answer).toMatch(/^\[1\] NOT checked, p\. 12 of paper\.pdf: PDF Scholar has no text/)
  expect(answer).not.toMatch(/NOT FOUND/)
  // Without a page there is nowhere for the link to go
  expect(await cite($, { source: PAPER, quote: 'no page given' })).toMatch(/^\[2\] NOT checked, paper\.pdf: .*Call again with `page`/)

  const drawn = async (): Promise<string> => {
    const ui = await $.ui.mount({ ...ANSWER, surface: 'desktop', props: { text: 'A [1].', isFirstOfReply: true } })
    const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

    await ui.press({ key: 'answer', link: { href: 'https://source.invalid/1' } })
    await ui.unmount()

    return text
  }

  expect(await drawn()).toMatch(/^A \[paper, (p|s)\. 12, (not checked|ikke kontrollert)\]/)
  expect(runs.some(run => /"page":12.*"show":true/.test(run.stdin))).toBe(true)
})

test('a published work names its link, and the file stays on hover', async ($, on) => {
  machine(on)
  const fetched = 'C:\\work\\webfetch-1798261100998-jf4nhr.pdf'

  // The model is answered with the file's name; the reader sees the work
  expect(await cite($, { source: fetched, page: 4, quote: 'one', title: 'Hanemann mfl. (2024)' })).toBe(
    '[1] Found word for word, p. 4 of webfetch-1798261100998-jf4nhr.pdf.',
  )
  // Named once, named in every citation of the file
  await cite($, { source: fetched, page: 9, quote: 'two' })
  // Nothing in a name may end the link or draw anything of its own
  await cite($, { source: PAPER, page: 1, quote: 'three', title: 'A](https://x.example) *b*\n`c`' })
  // A web page is its host, whatever it is said to be
  await cite($, { source: 'https://example.org/report', quote: 'four', title: 'Reuters (2026)' })

  const ui = await $.ui.mount({ ...ANSWER, surface: 'desktop', props: { text: 'A [1] B [2] C [3] D [4].', isFirstOfReply: true } })
  const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

  expect(text).toMatch(/^A \[Hanemann mfl\. \(2024\), (p|s)\. 4\]\(https:\/\/source\.invalid\/1 "C:\/work\/webfetch-1798261100998-jf4nhr\.pdf"\)/)
  expect(text).toMatch(/B \[Hanemann mfl\. \(2024\), (p|s)\. 9\]/)
  expect(text).toMatch(/C \[A\(https:\/\/x\.example\) b c, (p|s)\. 1\]/)
  expect(text).toMatch(/D \[example\.org\]/)
  await ui.unmount()

  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect(await pane.find({ type: 'Text', text: /^Hanemann mfl\. \(2024\)$/ })).not.toBe(undefined)
  await pane.unmount()
})

test('a number the transcript holds is never given again', async ($, on) => {
  // An update that changes what is kept starts it empty in a live session
  machine(on)
  transcript = [
    {
      role: 'assistant',
      text: '',
      toolUses: [
        { tool_use_id: 'a', tool: TOOL, input: { source: REPORT, quote: 'old' }, text: '[7] Found word for word, p. 3 of report.docx.' },
      ],
    },
  ]
  try {
    expect(await cite($, { source: REPORT, quote: 'new' })).toMatch(/^\[8\] /)
  } finally {
    transcript = []
  }
})

test('on a system it has no way on, the plugin offers nothing and starts nothing', async ($, on) => {
  const runs = machine(on, undefined, 'FreeBSD')

  registered.length = 0
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })

  // No tool for the model to call and be let down by
  expect(registered).toEqual([])
  // …and one that is called all the same says why, and touches no program
  expect(await cite($, { source: REPORT, quote: 'words' })).toMatch(/^DENIED: Show your work runs on Windows and macOS/)
  expect(runs.length).toBe(0)
})

test('on a Mac the same request goes to the Mac’s script, and PDF Scholar is found where a Mac has it', async ($, on) => {
  const runs = machine(on, () => ({ found: true, page: 4 }), 'Darwin')

  registered.length = 0
  described.length = 0
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(registered).toEqual(['show_source'])
  // Every kind, as on Windows
  expect(described[0]).toMatch(/a Word, PowerPoint or Excel file, a PDF/)

  expect(await cite($, { source: '/Users/reader/work/report.docx', quote: 'The main finding holds' })).toBe(
    '[1] Found word for word, p. 4 of report.docx.',
  )
  // The request is the one Windows' script gets: only the program that reads it differs
  expect(runs[0]?.argv).toEqual([
    '/bin/sh',
    '-c',
    'exec /usr/bin/osascript -l JavaScript "$CLAUDE_PLUGIN_ROOT/scripts/show.js"',
  ])
  expect(runs[0]?.request).toEqual({
    kind: 'word',
    path: '/Users/reader/work/report.docx',
    quote: 'The main finding holds',
    cell: '',
    show: false,
  })

  expect(await cite($, { source: '/Users/reader/work/paper.pdf', page: 6, quote: 'sine and cosine' })).toBe(
    '[2] Found word for word, p. 6 of paper.pdf.',
  )
  expect(runs[1]?.argv.slice(0, 4)).toEqual([
    '/Applications/PDF Scholar.app/Contents/MacOS/PDF Scholar',
    '/Users/reader/Library/Application Support/PDF Scholar/mcp/pdf-scholar-mcp.cjs',
    '--client',
    'claude',
  ])
})

test('on Linux a PDF is the one kind shown, by the program PDF Scholar names itself', async ($, on) => {
  const runs = machine(on, undefined, 'Linux')

  on('tool.call', () => ({ result: 'ok' }))
  registered.length = 0
  described.length = 0
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  expect(registered).toEqual(['show_source'])
  // The model is offered PDFs, and nothing it would be refused
  expect(described[0]).toMatch(/what a PDF says/)
  expect(described[0]).not.toMatch(/Excel/)

  expect(await cite($, { source: '/home/reader/work/report.docx', quote: 'words' })).toMatch(
    /^DENIED: On Linux Show your work shows PDFs only/,
  )
  expect(runs.length).toBe(0)

  expect(await cite($, { source: '/home/reader/work/paper.pdf', page: 6, quote: 'sine and cosine', show: true })).toBe(
    '[1] Found word for word, p. 6 of paper.pdf.',
  )
  // An AppImage is wherever the reader put it: PDF Scholar says where, in
  // command.json beside its server script. Nothing else is run - Linux has
  // no script, so no window is raised by one.
  expect(runs.map(run => run.argv.slice(0, 2))).toEqual([
    ['/home/reader/Apps/PDF-Scholar.AppImage', '/home/reader/.config/PDF Scholar/mcp/pdf-scholar-mcp.cjs'],
  ])

  // A Word file that a turn reads is not offered sources for; a PDF is
  // (in a turn of its own: this one has cited)
  await $.session.start({ cwd: '/', surface: 'terminal', isInteractive: true })
  await $.tool.call({ tool: 'Read', file_path: '/home/reader/work/report.docx' } as never)
  await $.tool.call({ tool: 'Read', file_path: '/home/reader/work/paper.pdf' } as never)

  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })

  expect((await ui.find({ type: 'Text', text: /paper\.pdf/ }))?.text).toMatch(/paper\.pdf/)
  expect(await ui.find({ type: 'Text', text: /report\.docx/ })).toBe(undefined)
  await ui.unmount()
})

const BAND = {
  plugin: 'show-your-work',
  component: 'AbovePrompt',
  props: {
    hasSurvey: false,
    isCollapsed: false,
    isWorking: false,
    maxRows: 4,
    bodyColumns: 80,
    scroll: { offset: 0, bodyRows: 4 },
    view: {},
  },
} as const

/** The reader's choice of when Claude cites, as the store across sessions holds it */
function chosen(on: On, mode: () => string | undefined, submitted: string[] = []): void {
  on('store.get', () => ({ value: mode() }))
  on('store.set', () => ({ value: undefined }))
  on('prompt.compose', () => ({ sections: [{ id: 'core', text: 'You are Claude.', scope: 'shared' as const }] }))
  on('prompt.submit', (_, e) => {
    submitted.push(e.text)

    return { text: e.text, context: [] } as never
  })
  on('tool.call', () => ({ result: 'ok' }))
}

test('citing is the default: the tool says when to call it, unless the reader turned it down', async ($, on) => {
  let mode: string | undefined
  machine(on)
  chosen(on, () => mode)

  const start = async (): Promise<string | undefined> => {
    registered.length = 0
    described.length = 0
    await $.session.start({ cwd: '/', surface: 'desktop', isInteractive: true })

    return described[0]
  }

  // Nothing chosen yet: Claude cites by itself
  const eager = await start()
  expect(eager).toMatch(/^USE THIS WHENEVER you tell the user what a document says/)
  // «SYW» on a citation is a request, so both modes explain it
  expect(eager).toMatch(/«SYW»/)
  mode = 'asked'
  const waiting = await start()
  expect(waiting).toMatch(/^Use this when the user asks where something is said/)
  expect(waiting).toMatch(/«SYW»/)
  // Off: no tool at all, and one called all the same refuses and starts nothing
  mode = 'off'
  commands.length = 0
  expect(await start()).toBe(undefined)
  // …but /sources stays: the pane is where Cite is turned on again
  expect(commands).toEqual(['sources'])
  expect(await cite($, { source: REPORT, quote: 'words' })).toMatch(/^DENIED: The user has turned Show your work off/)
})

test('a turn that read documents and cited none is offered its sources in one press', async ($, on) => {
  const asked: string[] = []
  machine(on)
  chosen(on, () => 'asked', asked)

  const offer = async (): Promise<string | undefined> => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const text = (await ui.find({ type: 'Text', text: /report\.docx/ }))?.text

    await ui.unmount()

    return text
  }

  // Code and notes are read all day and offered nothing
  await $.tool.call({ tool: 'Read', file_path: 'C:\\work\\main.ts' } as never)
  expect(await offer()).toBe(undefined)

  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  await $.tool.call({ tool: 'Bash', command: 'python read.py "C:\\work\\model.xlsx"' } as never)
  expect(await offer()).toMatch(/report\.docx (and|og) 1 (more|til)\?/)
  // …but not while the turn is still running
  const working = await $.ui.mount({ ...BAND, props: { ...BAND.props, isWorking: true }, surface: 'desktop' })
  expect(await working.find({ type: 'Button', key: 'cite' })).toBe(undefined)
  await working.unmount()

  // One press asks for the sources, as the reader's own words
  const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await ui.press({ key: 'cite' })
  await ui.unmount()
  expect(asked.at(-1)).toMatch(/(cite them|siter dem) (with|med) show_source/)
  expect(await offer()).toBe(undefined)

  // «Not now» puts it away for this turn
  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  const later = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await later.press({ key: 'not-now' })
  await later.unmount()
  expect(await offer()).toBe(undefined)

  // And a turn that cites is offered nothing — not even for what it reads
  // after the citation (the answer to the press reads the files again)
  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  await cite($, { source: REPORT, quote: 'words' })
  expect(await offer()).toBe(undefined)
  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  expect(await offer()).toBe(undefined)

  // The next turn starts afresh
  await $.prompt.submit({ text: 'next' } as never)
  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  expect(await offer()).toMatch(/report\.docx/)
})

test('a source nobody noted is read from the transcript: the link is drawn all the same', async ($, on) => {
  // The first session with the plugin installed (2026-11-25): eight sources
  // cited and checked, nothing in the session's state when the answer was
  // drawn, and the answer shown with its bare numbers.
  machine(on)
  transcript = [
    {
      role: 'assistant',
      text: '',
      toolUses: [
        { tool_use_id: 'a', tool: 'Bash', input: { command: 'ls' }, text: '[1] not ours' },
        {
          tool_use_id: 'b',
          tool: TOOL,
          input: { source: REPORT, quote: 'Attendance rose by 4.2 percentage points' },
          text: '[1] Found word for word, p. 3 of report.docx.',
        },
        {
          tool_use_id: 'c',
          tool: TOOL,
          input: { source: MODEL, cell: 'Results!B2', quote: '12 000 000' },
          text: '[2] Results · B2 of model.xlsx shows «9537600»: does NOT match the value cited.',
        },
      ],
    },
  ]

  const ui = await $.ui.mount({
    ...ANSWER,
    surface: 'desktop',
    props: { text: 'Attendance rose [1]. It cost twelve million [2].', isFirstOfReply: true },
  })
  const text = String((await ui.find({ type: 'Markdown', key: 'answer' }))?.props.text)

  expect(text).toMatch(/^Attendance rose \[report, (p|s)\. 3\]\(https:\/\/source\.invalid\/1 "[^"]+"\)\. /)
  expect(text).toMatch(/It cost twelve million \[✗ model, B2\]\(https:\/\/source\.invalid\/2 "[^"]+"\)\.$/)
  await ui.unmount()

  // The pane lists them too
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  expect((await pane.findAll({ type: 'Button' })).filter(button => button.key !== 'mode-info').map(button => button.key)).toEqual(['source-1', 'source-2'])
  await pane.unmount()
  transcript = []
})

test('the pane: Cite explained at a press, labelled pills side by side only when all fit, and a width of its own', async ($, on) => {
  machine(on)
  opened.length = 0

  await cite($, { source: REPORT, quote: 'in the report' })
  await cite($, { source: MODEL, cell: 'Results!B2', quote: 'in the model' })
  // The pane asks for a narrow dock of its own
  expect(openedWith.at(-1)?.columns).toBe(56)

  const wide = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 120 }, surface: 'desktop' })
  const tip = () => wide.findAll({ type: 'Text', text: /^(By itself|Av seg selv): / })
  const version = () => wide.find({ type: 'Text', text: 'Show your work 2.3.4' })

  // Folded until asked, then what the three choices do; a second press folds it
  expect(await tip()).toHaveLength(0)
  await wide.press({ key: 'mode-info' })
  expect(await tip()).toHaveLength(1)
  expect(await version()).toBeDefined()
  await wide.press({ key: 'mode-info' })
  expect(await tip()).toHaveLength(0)
  // Each pill has its label in front
  expect((await wide.findAll({ type: 'Text', text: /^(Sort|Show|Group|Sorter|Vis|Grupper)$/ })).length).toBe(3)
  expect((await wide.find({ type: 'Box', key: 'view' }))?.props.flexDirection).toBe('row')
  await wide.unmount()

  // Too narrow for all three: one under the other, never two and one
  const narrow = await $.ui.mount({ ...PANE, props: { ...PANE.props, bodyColumns: 40 }, surface: 'desktop' })

  expect((await narrow.find({ type: 'Box', key: 'view' }))?.props.flexDirection).toBe('column')
  await narrow.unmount()
})

test('the desktop’s right-click menu has a row that opens the pane, whatever Cite is set to', async ($, on) => {
  let mode: string | undefined = 'off'

  machine(on)
  chosen(on, () => mode)

  const menu = await $.ui.mount({ plugin: 'show-your-work', component: 'ContextMenu', props: {}, surface: 'desktop' })
  const row = await menu.find({ type: 'Button', key: 'open-sources' })

  opened.length = 0

  expect(String(row?.props.label)).toMatch(/^(Show the Sources pane|Vis kildepanelet)$/)
  await menu.press({ key: 'open-sources' })
  expect(opened).toEqual(['sources'])
  // Elsewhere than on an answer of ours, no Copy: the desktop has its own
  expect(await menu.find({ type: 'Button', key: 'copy-answer' })).toBe(undefined)
  await menu.unmount()
  mode = undefined
})

test('on an answer the plugin drew, the menu copies it, and the selection in it', async ($, on) => {
  const copied: string[] = []
  machine(on)
  chosen(on, () => 'always')
  on('ui.copy', (_, e) => {
    copied.push(e.text)

    return { value: { isCopied: true as const } }
  })

  await cite($, { source: REPORT, quote: 'first' })

  const answer = await $.ui.mount({
    ...ANSWER,
    requestId: 'reply-1',
    surface: 'desktop',
    props: { text: 'One claim [1].', isFirstOfReply: true },
  })
  const row = { component: 'AssistantMessage', requestId: 'reply-1' } as const
  const menu = await $.ui.mount({
    plugin: 'show-your-work',
    component: 'ContextMenu',
    props: { row, selection: { text: 'One claim', requestId: 'reply-1' } },
    surface: 'desktop',
  })

  await menu.press({ key: 'copy' })
  await menu.press({ key: 'copy-answer' })
  // The link is written as what it reads, never the plugin's own address
  expect(copied[0]).toBe('One claim')
  expect(copied[1]).toMatch(/^One claim \[report, (p|s)\. \d+\]\.$/)
  await menu.unmount()
  await answer.unmount()
})

test('the suggestion above the prompt can be turned off, and on again in the pane', async ($, on) => {
  const kept = new Map<string, unknown>()
  machine(on)
  on('store.get', (_, e) => ({ value: kept.get(e.key) as never }))
  on('store.set', (_, e) => {
    kept.set(e.key, e.value)

    return { value: undefined }
  })
  on('tool.call', () => ({ result: 'ok' }))

  const offered = async (): Promise<boolean> => {
    const ui = await $.ui.mount({ ...BAND, surface: 'desktop' })
    const found = (await ui.find({ type: 'Button', key: 'cite' })) !== undefined

    await ui.unmount()

    return found
  }

  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  expect(await offered()).toBe(true)

  const band = await $.ui.mount({ ...BAND, surface: 'desktop' })
  await band.press({ key: 'turn-off' })
  await band.unmount()
  expect(kept.get('offers')).toBe(false)

  // Off: a later turn that read a document is offered nothing
  await $.tool.call({ tool: 'Read', file_path: REPORT } as never)
  expect(await offered()).toBe(false)

  // The pane turns it back on
  const pane = await $.ui.mount({ ...PANE, surface: 'desktop' })
  await pane.select({ key: 'offers', value: 'on' })
  await pane.unmount()
  expect(await offered()).toBe(true)
})
