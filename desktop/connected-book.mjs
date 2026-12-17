import { session } from './session.mjs'
import { startLinks } from './links.mjs'

export async function connectedBook(root, {linkDemo, smoke, headless, nb, history, thread, version}) {
  let links
  const opening = new Set()
  const book = session(root, items => {
    if (history && links) history.save(links.port, items, book.editorSettings())
  }, undefined, history?.state, thread)

  function openLinkedSource(number) {
    if (opening.has(number)) return
    // Give the receipt time to close so it does not restore focus over the editor.
    setTimeout(async () => {
      try {
        const result = await book.open(number)
        if (linkDemo) console.error(result || 'Source is already being checked.')
      } catch (error) {
        console.error('Could not open source:', error.message)
      } finally {
        opening.delete(number)
      }
    }, 400)
    opening.add(number)
  }

  if (!smoke && !headless) {
    try {
      links = await startLinks({
        openSource: openLinkedSource,
        addContext: (n, turn, excerpts) => book.addContext(n, turn, excerpts),
        getCards: book.items,
        getEditors: book.editorSettings,
        setEditor: (ext, editor) => book.setEditorFor(ext, editor),
        closeTab: process.env.SYW_LINK_PAGE !== 'silent',
        nb, version, address:history?.state, thread, keepAlive:linkDemo,
      })
      if (history) history.save(links.port, book.items(), book.editorSettings())
    } catch (error) {
      links?.close()
      if (history) {
        if (error.code === 'EADDRINUSE') throw Error('This conversation’s saved address is in use. Close its other Show your work connection and retry.')
        throw error
      }
      links = undefined
      console.error('Show your work links are unavailable:', error.message)
    }
  }
  return {
    async cite(args) {
      const text = await book.cite(args)
      const match = /^\[(\d+)\]/.exec(text)
      return match && links ? text + '\nCite verbatim: ' + match[0] + '(' + links.url(Number(match[1])) + ')' : text
    },
    cardsUrl:links?.cardsUrl,
    close() {
      links?.close()
    },
  }
}
