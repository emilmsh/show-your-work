# Show your work

Make the path from an AI claim to its evidence as short and precise as possible.
Aim for one press in the answer. Always design for a reader who wants to return
to the evidence later, even if the client cannot render a link.

## What the reader can expect us to work towards

1. **Precision.** Select the passage or cell when possible. If only the slide,
   page or file can be located, say how far we got.
2. **Verification.** Look up the words or value in the source. A match is
   evidence of what is written. The reader judges whether it supports the claim.
3. **Traceability.** Keep the claim, quote, original source, location and outcome
   together. Preserve distinct claims about the same passage.
4. **Honesty.** Distinguish missing words, uncertain locations and a failed
   check. Never promote a failed check to a match.
5. **Return visits.** Let the reader revisit a citation without another model
   turn. Recheck it when opened. Flag changes instead of silently moving it.
6. **Consistency.** Opening the same reference from the answer, an embedded
   pane or the independent window should reach the same evidence.

## Model contract

The agent calls `show_source` once per material claim with `source` (absolute
path), `quote` (verbatim) and `claim` (one sentence in the reader's language).
Supply `cell` for Excel and `page` for PDF where supported. Set `show: true`
only when asked to open it immediately. The tool owns numbering.

- `SYW` written by the reader at a citation or claim ("Halseth et al.
  (2023)SYW") asks for the basis of exactly that one, in every citing mode.
  Find the cited work and its passage, cite it, and say if either is missing.
  Released in 0.6.2. In a draft, 0.6.1 called the marks leftovers to
  remove (2 of 2 runs, Opus 5.6). With this wording given in the system prompt
  they were recognized (2 of 2). The installed
  0.6.2 no longer called them leftovers (2 of 2). Not tried live in Codex.
- `title` (Claude Code, released in 0.6.3): author and year of the published
  work IN the file, which then names the link. It is the model's word, so the
  file's path stays on hover. A work the file only discusses is never its title.
  Not yet tried with a live model.
- A scanned PDF is «not checked», never «not found», and its link opens the
  page the model gave (released in 0.6.3; until 0.6.2 the model was told the
  words were missing). PDF Scholar 0.97.1 and older report a scan only when
  NO page has text; 0.97.2 judges the cited page. A scanned page that is
  open in PDF Scholar is read there, and its words are then checked
  (2026-12-27, the real app on Linux).
- Links are for checking an answer when it is given. Keeping them alive after
  a file is moved or deleted is not a goal (2026-12-27): ask Claude to
  cite again.
- Copy the exact leading marker after the supported claim, e.g.
  “The sample included 40 pilot schools. [2]” Use separate markers for
  multiple sources, e.g. `[2] [5]`. Never form a range or invent a link.
- If the tool reports an unverified result, state the limitation. An input
  error without a marker gets no citation. Never infer success from a number.
- The client renders the marker. A client with a native link API can turn it
  into a named link. A plain client leaves the number visible for the window.
  Model output must never determine a shell command or a protocol URL.

## Release candidate · 0.6.0

The two clients have a native entry point and share the source-opening
programs where possible. Claude Code uses `/sources` and Codex uses
`$kilder`. The Codex build is distributed as a local marketplace ZIP for
Windows, macOS and Linux.

Verified on Windows, Intel macOS and Ubuntu 24.04: packaged plugin load,
local source panel, and a PDF Scholar passage displayed in the original PDF.
The macOS and Ubuntu tests retained logs and screenshots. Linux text
navigation was also checked by recording the requested VS Code line.
Licensed Office automation on macOS remains unverified. The LibreOffice
probe selected a Writer quote, a Calc cell and an Impress slide, without a
released plugin route to it.

## Handoff · 2026-12-14

| Surface | Current behavior | Evidence and gaps |
| --- | --- | --- |
| Claude Code | Native links, Sources pane and prompt controls. | See `hooks/register.test.tsx` and the README platform matrix. The Windows prerelease tracks a separate GitHub branch. The stable marketplace continues to track main. |
| Codex mode in ChatGPT Desktop on Windows | Local HTTP citations open at the source location. The browser panel beside the chat shows live cards, search, filters, sorting, grouping and editor preferences. The `show_sources` tool links to the panel or its settings, and the `$kilder` skill invokes it. | The user confirmed direct selection in Notepad and PDF Scholar. Automatic Stop dispatch depends on a trusted hook. |
| Codex CLI on this Windows machine | Global stdio server registered as show-your-work with SYW_ROOT limited to demo/. | Real tool calls verified below. No permanent model change. |
| OpenCode | Optional reuse of the Codex MCP server and browser panel. | The local OpenCode CLI did not discover the MCP server in a configuration trial. No dedicated integration is planned for this release. |

The old `prototype/` experiments are diagnostic fixtures only. Do not install
file associations or register protocols as part of normal use.

**Codex CLI trial (2026-12-14):** Ephemeral read-only sessions, gpt-6-sol,
project instructions disabled. Asked in Norwegian how many schools supplied
attendance records and which group improved most. When shell access failed,
the agent tried a translated keyword instead of a verbatim quote (correctly
rejected). With notes.md supplied inline and a request to make the answer
checkable, it quoted the text without using MCP. Naming Show Your Work
elicited two correct calls and inline [1] and [2] for lines 7 and 12 without
syntax hints. One example per condition, not a reliability estimate.

**Verified in Codex Desktop:** after reconnecting, `show_sources` returned
the current conversation's panel. Replaying the recorded tool calls restored
all 18 cards with their original numbers. The browser layout was tested at
320, 760, 1120 and 1500 pixels with one through four columns and no horizontal
overflow.

**History:** the Codex conversation ID and source root identify the local
history. It saves the existing reference numbers and loopback address, and
opens that address again on the first tool call after reconnect. Tests
restart the MCP process and check the original panel and reference URLs,
while keeping a different chat's [1] separate. The same local history
stores up to five sets of linked answer excerpts per card, without saving
uncited paragraphs or the rest of the answer.

**Stop:** the project hook takes only paragraphs with actual citation links
in the final answer and matches both the Codex session ID and citation
number before delivery. It updates the card in the browser panel.
Verified automatic dispatch in the existing Codex Desktop chat after the
project hook was trusted and Desktop restarted. The live browser panel
received the complete paragraph from the final answer on card 19.
An isolated copy of this same conversation restored the exact paragraph on
card 19 after restarting the MCP process.

**PDF:** Codex citations use PDF Scholar's public `show_passage` tool for
verification and direct highlighting. They use the same chat history and
the same link handling as other cards. Clicking card 20 in the live Codex
panel opened `appendix.pdf` at page 2 and highlighted the full quoted
sentence in PDF Scholar. An altered quote was rejected in the live adapter
test.

**Product scope:** two maintained host integrations, Claude Code and
ChatGPT, with Windows, macOS and Linux as the platform targets. ChatGPT
support has been tested in Codex mode on Windows. Other ChatGPT surfaces
and the Mac and Linux Codex adapters need their own validation. Keep the
Claude Sources pane and the ChatGPT/Codex browser panel as the entrypoints.
The retired Windows tray prototype remains under `prototype/`.

For every adapter, test the same source, claim, marker, location and failure
cases. Record what was verified in the actual host separately from simulated
tests. Update this table, the relevant tests and public copy when behavior changes.

**Windows Word lookup.** A closed document is verified read-only in a Word
instance owned by the lookup. An open document is found by path in the
Running Object Table where possible, so unsaved changes stay visible to
the verifier. Word completes pagination before the citation page is read.
The release candidate passed the fixture's 11 marked passages, six
overlapping lookups and selection of unsaved words in an open Word document.
**Codex platform adapters.** The candidate reuses Claude Code's macOS script.
On Linux it checks text and code using the shared verifier, opens exact lines
with VS Code when available, and otherwise uses the system's default app.
PDF Scholar discovery uses its published MCP settings and standard install
paths on each operating system. LibreOffice navigation remains a separate
test and implementation task. The release gate still includes a click in
the signed-in ChatGPT desktop app on each platform.

**Mac and Linux routing.** Keep citation links, response excerpts and verification
results independent of the desktop shell. Reuse the Claude Code Mac adapter
for Word, Excel, PowerPoint, VS Code and the browser, and verify Office on a
licensed Mac. On Linux, start with PDF Scholar and line/column jumps in VS Code
and Positron. Then test LibreOffice UNO for Writer text selection, Calc cell
selection and Impress slide navigation on Ubuntu and Fedora. Keep file-only
opening available when an editor has no tested navigation target. Record the
precision of each adapter in the UI.

The Windows MCP prototype uses the Typora CLI for Markdown line jumps when
available. Typora 1.14.18 on the test machine has no such launcher. Its
file-only route opened the demo Markdown file successfully. Windows RStudio
still opens the file. Posit documents line and
column arguments from inside RStudio on macOS and Linux.

Aim for the Office navigation targets on Linux with LibreOffice: marked text
in Writer, the selected cell or range in Calc, and the cited slide in Impress.
Verify the destination for each supported format and report partial navigation
accurately. Where the host supports an integrated source viewer, make opening
the passage beside the answer the default. Keep a way to open the original
document from the viewer. Clients without an integrated panel can use the
same browser page when their local MCP connection supports it.
