# Sources in Codex

Requires Node 24+ with built-in TypeScript support. The browser panel is served
on loopback. Windows uses PowerShell and desktop Office. macOS uses the same
Apple Events adapter as Claude Code and requires Office for navigation in its
documents. On Linux, Codex supports PDF Scholar, text and code sources. When
available, VS Code opens text and code at the cited line. The default desktop
opener offers file-only navigation. Linux Office navigation remains pending.

```powershell
node desktop/server.mjs --demo
```

The demo prints a Sources URL. Click the location on a card to open the
original file at the evidence. Stop the demo with Ctrl+C.

## Install in Codex

Download the ZIP for your platform from the [GitHub releases](https://github.com/emilmsh/show-your-work/releases)
and extract it to a directory you can keep. Use `show-your-work-codex.zip` on
Windows and macOS and `show-your-work-codex-linux.zip` on Linux. Node.js 24 or later must be on PATH.
Point Codex to the extracted marketplace directory that contains
`.agents/plugins/marketplace.json`.

```text
codex plugin marketplace add "<path-to-extracted-show-your-work-codex>"
codex plugin add show-your-work@show-your-work-local
```

Start a new session in Codex mode. Type `$kilder`, select the **kilder** skill,
and send it to open your current chat's panel. Existing users of the standalone
MCP setup can use the packaged plugin in a fresh profile first to keep the two
registrations distinct.

The Sources panel shows the installed version under **Settings**.

## Which systems

- **Windows:** PDF Scholar and the native Office and text or code adapters.
- **macOS:** PDF Scholar, text and code. Office routes are available through
  Apple Events, with navigation in licensed Office still awaiting verification.
- **Linux:** PDF Scholar, text and code. LibreOffice navigation is being
  evaluated separately. VS Code can jump to the cited line. The system's
  default app can open the original file when a line jump is unavailable.

## Local stdio MCP

To build a local Codex marketplace containing the MCP server and `$kilder`
skill, run `node desktop/package-codex.mjs <new-marketplace-directory> <version>`
from the repository. Add the output directory as a Codex marketplace and
install **Show your work**. Add `--linux` when building the Linux package so
Codex can pass through the graphical session. Both packages require Node 24
or later on PATH.

For a local marketplace update, publish the new build to the same
marketplace directory with a higher plugin version, then run
`codex plugin add show-your-work@show-your-work-local` again and reopen
the session. Restarting alone left the local plugin at its installed version
in the Windows upgrade test.

For ordinary documents, set an absolute source directory via `SYW_ROOT` or
put `{"root":"C:/path/to/sources"}` in `sources.json` in the installed plugin's
writable data directory (`PLUGIN_DATA`). This directory is separate from the
versioned plugin files. For the Linux package, use
`$XDG_CONFIG_HOME/ShowYourWork/sources.json` (or
`~/.config/ShowYourWork/sources.json`) or set `SYW_ROOT` in the environment
before starting Codex. Use the same source directory after an upgrade to
keep its chat history and link addresses. The bundled demo is the default.

Use this server definition in a client that supports local stdio. Substitute
the absolute path to your checkout. The default root is its demo directory.
Use a separate session from the Claude plugin to avoid duplicate tools.

```json
{
  "mcpServers": {
    "show-your-work": {
      "command": "node",
      "args": ["C:/path/to/show-your-work/desktop/server.mjs"]
    }
  }
}
```

For a local client that uses TOML, the equivalent server entry is

```toml
[mcp_servers.show-your-work]
command = "node"
args = ["C:/path/to/show-your-work/desktop/server.mjs"]
```

Try asking the agent from the demo folder:

> Read notes.md. How many schools supplied attendance records? Use
> show_source to check the words, then cite the result. Check whether
> the notes instead say “We have attendance records for all 170 schools”.

Expect a match on line 7 and an explicit failure for 170. Numbers follow
call order. Check that each number in the answer agrees with the window.
The tool checks quotes supplied by the agent. It does not read whole
documents for the agent.

**Tip:** write `SYW` right after a citation or claim, as in
"… as shown by Halseth et al. (2023)SYW", to ask for the basis of that one.
The agent looks for the cited work under the source root and cites the passage.

## Links in Codex answers

The server returns a Markdown citation such as `[2](http://127.0.0.1:…/source/…)`.
Copy it as supplied. The link marks the matching card and opens the original
source at the cited location. The endpoint
listens on loopback only.

By default the local page reports that the source is opening and tries to
close its own tab if there is no back history. The browser decides whether
to allow that. `SYW_LINK_PAGE=silent` returns HTTP 204 on success, so the
destination does not load a page. A browser can still create a blank tab
before it receives the response.
Use `node desktop/server.mjs --link-demo` to get two live demo links.
The demo also prints a **Kilder** URL for the browser panel next to the
chat. The panel refreshes from the current session every 1.6 seconds, keeps
its search and view selections, and uses the same type and status filters,
sort orders and grouping. **Settings** in the panel sets per-extension editor preferences.

### Open the source panel in Codex

With the Show your work MCP server connected and the [kilder skill](skills/kilder/SKILL.md)
installed, type `$kilder` in the Codex composer, select **kilder** from the
suggestions and send it. This opens the source panel for the current conversation,
the counterpart to `/sources` in Claude Code. An existing panel link can also
be opened directly.

The skill passes the current `CODEX_THREAD_ID` as `conversation` to
`show_sources`. Use `view: "settings"` for a link with Settings already
expanded. Pass the same conversation ID to `show_source` when adding
citations. The explicit argument is optional when the host supplies thread metadata.

### History after restart

When the server has a conversation ID, it stores the cards, numbers, editor
preferences and link address for that conversation and source root. On the
first tool call for the chat after a restart, such as `$kilder`, the panel
binds the same local address and old citation links work again. A port
conflict produces a clear error, so Show your work never issues replacement
links that silently invalidate older ones. Connections without a conversation
ID stay in memory and their links expire when the connection ends.

On Windows the history is under `%LOCALAPPDATA%/ShowYourWork/history`.
It contains the source paths, quoted values or text, claims, lookup results
and the five most recent sets of linked answer excerpts per card. Set
`SYW_HISTORY=off` to disable history or `SYW_HISTORY_DIR` to choose another
local folder. With the server stopped, deleting a chat's history file also
invalidates its saved links.

### Context from the answer

Generate the optional Stop configuration with
`node desktop/codex-stop.mjs --config`. Add it to a trusted Codex project's
`.codex/hooks.json`, merging with any existing hooks. Review and trust the
command in Codex. There is no global hook installation.

```json
{
  "hooks": {
    "Stop": [
      {
        "hooks": [
          {
            "type": "command",
            "command": "node \"C:/path/to/show-your-work/desktop/codex-stop.mjs\"",
            "timeout": 5
          }
        ]
      }
    ]
  }
}
```

The hook reads the final assistant message from the event, keeps paragraphs
containing exact Show your work links, and sends them only to the matching
local connection and citation number. A real Codex Stop event must contain
the owning session ID. When the link points to a different chat, the number
and the link disagree, or the link is shown as code, no excerpt is attached.
The hook does not read the rest of the chat or write out an answer.
The card displays the excerpts from the most recent answer associated
with it. The link text remains visible in the excerpts and the transport URL
is omitted. The card shows the filename and a clickable source location
above the claim. Passages use quotation marks and spreadsheet values use a
short inline label. The answer context in the browser panel expands on demand. CLI tests can feed
actual Codex output in the documented event format without installing or
trusting a hook.

Only set the server environment variable `SYW_ROOT` to a trusted directory
whose files you want the agent to access. The agent can ask to open files
there. Supported inputs are DOCX, PPTX, XLSX (one sheet-qualified cell), PDF,
and the text/code extensions in `hooks/source.ts`. Web sources are unavailable.
The script uses local programs. Keep the source files trusted.

PDF citations use PDF Scholar's `show_passage` tool. Enable Codex and Read
together in PDF Scholar's AI settings. Pass the PDF file's page number,
starting at one, when known. A regular citation verifies the quote without
showing it. Clicking its link rechecks it, opens the matched page and
highlights the passage. Partial and missing matches remain unverified.

Use the source panel settings to select an app for each text or code extension.
Automatic uses VS Code for code when available and Notepad
otherwise. Positron and VS Code open at the matched line and column. Typora
uses its command-line launcher for Markdown line jumps when `typora.cmd` is on
PATH or beside Typora.exe. It uses the start of the line when the quote only
matches after stripping Markdown formatting. Older Typora installations and
RStudio on Windows open the file. Office cards use Word, Excel or PowerPoint.

On Windows, Typora 1.14.18 was tested with `demo/notes.md`. The installation
had no `typora.cmd`, so the file opened in Typora without jumping to line 12.

The Sources panel uses PDF Scholar's day and night colors and follows the
browser's light or dark preference.

Search by reference number, filename, path, claim, quote or location. Open
**View** for filters, sorting and grouping. Type and verification status
filters can be combined with search. Sort by citation
order, filename, file type or location within each file. Group by file or file
type. Citation numbers stay the same in every view.

An unverified quote or value is a failed match. The card stays available
for rechecking and opening the source, including the specified Excel cell.
The host may retain its own chat and tool history. Multiple
connections have separate panels. A match confirms the lookup, not
whether Windows gave the program focus or whether the inference is valid.

## Verification

```powershell
node --test desktop/session.test.mjs
node --test desktop/links.test.mjs
$env:SYW_LIVE_HISTORY='1'
node --test desktop/history.test.mjs
Remove-Item Env:SYW_LIVE_HISTORY
$env:SYW_LIVE='1'
node --test desktop/session.test.mjs
Remove-Item Env:SYW_LIVE
node desktop/server.mjs --smoke
```

The first command uses mock lookups and a real JSON-RPC exchange.
The live pass adds positive and negative checks through the Windows script.
The smoke command checks a sample source and exits. Check actual Office
selection with the browser demo. The `--headless` switch is for protocol tests.
