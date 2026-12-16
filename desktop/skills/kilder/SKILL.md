---
name: kilder
description: Open the live Show your work source list or source settings for the current Codex conversation.
---

Read the current `CODEX_THREAD_ID` from the local shell environment. Pass it as
`conversation` to the Show your work MCP tool `show_sources` with
`view: "sources"`, or `view: "settings"` for source settings. If the environment
does not supply an ID, let the MCP host provide it. Return the link exactly
as supplied. When the host provides an action for opening a URL in the
current chat's browser pane, use it to open that exact URL beside the chat
and leave a clickable link in the reply. Match the requested view.
If the tool has no `conversation` argument, that connection still
uses the older implementation and needs a restart to recover saved cards.

If the tool is unavailable, say that this conversation needs the Show your
work MCP connection with support for `show_sources`. Do not substitute a
different conversation's URL or send the reader to a demo.
