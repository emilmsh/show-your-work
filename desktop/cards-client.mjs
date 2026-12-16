const nb = document.documentElement.lang === 'nb'
const word = (no, en) => nb ? no : en
const main = document.querySelector('main')
const byId = id => document.getElementById(id)
const query = byId('query')
const type = byId('type')
const status = byId('status')
const sort = byId('sort')
const group = byId('group')
const extension = byId('extension')
const editor = byId('editor')
const base = location.pathname
const kinds = {word:'Word', powerpoint:'PowerPoint', excel:'Excel', pdf:'PDF', text:word('Tekst og kode','Text and code')}
const statusOptions = {
  all:word('Alle statuser','All statuses'), found:word('Bekreftet','Matched'),
  unverified:word('Ikke bekreftet','Unverified'), missing:word('Sitat eller verdi mangler','Quote or value missing'),
  uncertain:word('Usikkert sted','Location uncertain'), error:word('Kunne ikke sjekke','Check failed'),
  checking:word('Sjekker','Checking'),
}
const editors = {
  auto:word('Automatisk','Automatic'), code:'Visual Studio Code', notepad:word('Notisblokk','Notepad'),
  positron:'Positron', rstudio:word('RStudio (bare fil)','RStudio (file only)'),
}
const names = new Intl.Collator(nb ? 'nb' : 'en', {numeric:true, sensitivity:'base'})
let cards = []
let preferences = {}
let lastResponse
let saving = false
let rendered = ''

function options(select, entries, selected = select.value) {
  const pairs = Object.entries(entries)
  if (pairs.length !== select.options.length || pairs.some(([value,label], index) =>
    value !== select.options[index].value || label !== select.options[index].text)) {
    select.replaceChildren(...pairs.map(([value,label]) => new Option(label,value)))
  }
  if (Object.hasOwn(entries, selected) && select.value !== selected) select.value = selected
}
options(type, {all:word('Alle filtyper','All file types'), ...kinds})
options(status, statusOptions)
options(sort, {cited:word('Siteringsrekkefølge','Citation order'), file:word('Etter fil','By file'),
  kind:word('Etter filtype','By type'), place:word('Etter kildested','By location')})
options(group, {none:word('Ingen gruppering','No grouping'), file:word('Etter fil','By file'),kind:word('Etter filtype','By type')})

function render() {
  const terms = query.value.toLocaleLowerCase().trim().split(/\s+/).filter(Boolean)
  const shown = cards.filter(card =>
    (type.value === 'all' || type.value === card.kind) &&
    (status.value === 'all' || status.value === card.status ||
      (status.value === 'unverified' && ['missing','uncertain','error'].includes(card.status))) &&
    terms.every(term => card.search.toLocaleLowerCase().includes(term)),
  )
  const byName = (a,b) => names.compare(a.name,b.name)
  const byKind = (a,b) => Object.keys(kinds).indexOf(a.kind) - Object.keys(kinds).indexOf(b.kind)
  shown.sort((a,b) => {
    if (sort.value === 'file') return byName(a,b) || a.n - b.n
    if (sort.value === 'kind') return byKind(a,b) || byName(a,b) || a.n - b.n
    if (sort.value === 'place') return byName(a,b) || names.compare(a.path,b.path) ||
      a.page - b.page || names.compare(a.cell,b.cell) || a.n - b.n
    return a.n - b.n
  })
  byId('count').textContent = word(shown.length + ' av ' + cards.length, shown.length + ' of ' + cards.length)
  byId('view').querySelector('summary').textContent = word('Visning','View') +
    (type.value !== 'all' || status.value !== 'all' || sort.value !== 'cited' || group.value !== 'none' ? ' •' : '')
  const signature = JSON.stringify([group.value, shown.map(card => card.html)])
  if (signature === rendered) return
  rendered = signature
  const open = new Set(Array.from(main.querySelectorAll('details[open]'), details => details.closest('article').dataset.number))
  const focused = document.activeElement?.closest('article')?.dataset.number
  const focusedControl = document.activeElement?.matches('summary') ? 'summary' : 'a'
  if (!shown.length) {
    const empty = document.createElement('p')
    empty.textContent = cards.length ? word('Ingen kilder passer med søket og filtrene.','No sources match your search and filters.')
      : word('Ingen kildehenvisninger i økten.','No sources in this session.')
    main.replaceChildren(empty)
    return
  }
  const template = document.createElement('template')
  if (group.value === 'none') {
    template.innerHTML = shown.map(card => card.html).join('')
    main.replaceChildren(template.content)
  } else {
    const by = group.value
    const groups = Map.groupBy(shown, card => by === 'kind' ? card.kind : card.path)
    const sorted = [...groups].sort(([,a],[,b]) => by === 'kind' ? byKind(a[0],b[0]) :
      byName(a[0],b[0]) || names.compare(a[0].path,b[0].path))
    const sections = sorted.map(([key, members]) => {
      const section = document.createElement('section')
      section.className = 'group'
      const heading = document.createElement('h2')
      heading.textContent = (by === 'kind' ? kinds[key] : members[0].name) + ' (' + members.length + ')'
      if (by === 'file') heading.title = key
      const list = document.createElement('div')
      list.className = 'group-list'
      template.innerHTML = members.map(card => card.html).join('')
      list.append(template.content)
      section.append(heading,list)
      return section
    })
    main.replaceChildren(...sections)
  }
  for (const article of main.querySelectorAll('article')) {
    const details = article.querySelector('details')
    if (details) details.open = open.has(article.dataset.number)
    if (article.dataset.number === focused) article.querySelector(focusedControl)?.focus({preventScroll:true})
  }
}

function renderPreferences() {
  const discovered = cards.filter(card => card.kind === 'text')
    .map(card => /\.[a-z0-9]+$/i.exec(card.name)?.[0].toLowerCase()).filter(Boolean)
  const extensions = [...new Set(['.md','.markdown',...Object.keys(preferences),...discovered])].sort(names.compare)
  if ([...extension.options].map(option => option.value).join() !== extensions.join()) {
    options(extension, Object.fromEntries(extensions.map(ext => [ext,ext])))
  }
  const choices = {...editors}
  if (['.md','.markdown'].includes(extension.value)) choices.typora = 'Typora'
  options(editor, choices, preferences[extension.value] || 'auto')
}

async function refresh() {
  if (saving) return
  try {
    const response = await fetch(base + '/state')
    if (!response.ok) throw Error('Source session unavailable.')
    const snapshot = await response.text()
    byId('connection').textContent = ''
    if (saving || snapshot === lastResponse) return
    const state = JSON.parse(snapshot)
    lastResponse = snapshot
    cards = state.cards
    preferences = state.editors
    render()
    renderPreferences()
  } catch {
    byId('connection').textContent = word('Mistet forbindelsen med kildeøkten. Prøver igjen …','Lost connection to the source session. Retrying …')
  }
}

query.addEventListener('input', render)
for (const control of [type,status,sort,group]) control.addEventListener('change',render)
extension.addEventListener('change',renderPreferences)
editor.addEventListener('change', async () => {
  saving = true
  editor.disabled = true
  const ext = extension.value
  const selected = editor.value
  const notice = byId('save-state')
  try {
    const response = await fetch(base + '/editor', {method:'POST',
      headers:{'Content-Type':'application/json'}, body:JSON.stringify({extension:ext,editor:selected})})
    if (!response.ok) throw Error('Preference rejected.')
    preferences[ext] = selected
    notice.textContent = word('Lagret for denne økten.','Saved for this session.')
  } catch {
    notice.textContent = word('Kunne ikke lagre programvalget.','Could not save the editor preference.')
  } finally {
    saving = false
    editor.disabled = false
    renderPreferences()
    lastResponse = undefined
    void refresh()
  }
})
renderPreferences()
if (location.hash === '#settings') byId('settings').open = true
void refresh()
setInterval(refresh, 1600)
