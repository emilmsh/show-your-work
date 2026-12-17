const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g,
  character => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[character])

export function cardRows(items, url, nb) {
  const words = nb
    ? {open:'Åpne fil', openAt:'Åpne originalkilden ved', value:'Celleverdi', context:'Fra agentsvaret',
      suppliedQuote:'Oppgitt sitat', suppliedValue:'Oppgitt verdi',
      found:'Bekreftet', missing:'Sitat eller verdi ikke bekreftet',
      uncertain:'Usikkert sted', checking:'Sjekker …', error:'Kunne ikke sjekke', word:'Side', pdf:'Side', powerpoint:'Lysbilde', text:'Linje',
      openError:'Originalfilen kunne ikke åpnes.', pdfOpenError:'PDF Scholar fikk ikke vist sitatet.'}
    : {open:'Open file', openAt:'Open original source at', value:'Cell value', context:'From the agent response',
      suppliedQuote:'Supplied quote', suppliedValue:'Supplied value',
      found:'Verified', missing:'Quote or value unverified',
      uncertain:'Location uncertain', checking:'Checking …', error:'Could not verify', word:'Page', pdf:'Page', powerpoint:'Slide', text:'Line',
      openError:'Could not open the original file.', pdfOpenError:'PDF Scholar could not display the passage.'}
  return items.map(item => {
    const place = item.kind === 'excel' ? item.cell : item.page && words[item.kind] + ' ' + item.page
    const found = item.status === 'found'
    const status = words[item.status] || words.error
    const excerpt = item.contexts?.at(-1)?.excerpts?.join('\n\n')
    const note = item.openFailed ? (item.kind === 'pdf' ? words.pdfOpenError : words.openError) :
      item.fileOnly && (nb ? 'Filen ble sendt til programmet uten linjehopp.' : 'The file was sent to the app without a line jump.')
    const quote = escapeHtml(item.quote)
    const evidence = item.kind === 'excel'
      ? `<p class="source-value"><strong>${found ? words.value : words.suppliedValue}:</strong> <code>${quote}</code></p>`
      : `<blockquote>${found ? '' : '<strong>' + words.suppliedQuote + ':</strong> '}«${quote}»</blockquote>`
    const destination = found && place ? place : words.open
    const openLabel = found && place ? words.openAt + ' ' + place + ' · ' + item.name : words.open + ' · ' + item.name
    const html = `<article data-number="${item.n}"><header><span class="file-ref"><span class="reference-number">[${escapeHtml(item.n)}]</span> ${escapeHtml(item.name)}</span>
<a class="source-link" href="${escapeHtml(url(item.n))}" target="_blank" rel="noopener noreferrer" aria-label="${escapeHtml(openLabel)}" title="${escapeHtml(openLabel)}">${escapeHtml(destination)} <span aria-hidden="true">↗</span></a></header>
${found ? '' : '<p class="card-status">' + escapeHtml(status) + '</p>'}
<h2>${escapeHtml(item.claim)}</h2>
<div class="card-evidence">${evidence}</div>
${note ? '<p class="card-note">' + note + '</p>' : ''}
${excerpt ? '<details class="answer-context"><summary>' + words.context + '</summary><p>' + escapeHtml(excerpt) + '</p></details>' : ''}</article>`
    return {n:item.n, name:item.name, path:item.path, kind:item.kind, status:item.status,
      page:item.page || 0, cell:item.cell || '', search:`[${item.n}] ${item.name} ${item.path} ${item.claim} ${item.quote} ${place || ''} ${status} ${excerpt || ''}`, html}
  })
}

export function cardsPage(rows, nb, nonce, base, version) {
  const label = nb ? {title:'Kilder', search:'Søk i kilder', view:'Visning', settings:'Innstillinger',
    type:'Filtype', status:'Status', sort:'Sorter', group:'Grupper', extension:'Filendelse', editor:'Åpne i',
    empty:'Ingen kildehenvisninger i økten.'} :
    {title:'Sources', search:'Search sources', view:'View', settings:'Settings',
      type:'File type', status:'Status', sort:'Sort', group:'Group', extension:'File extension', editor:'Open in',
      empty:'No sources in this session.'}
  const cards = rows.map(row => row.html).join('')
  return `<!doctype html><html lang="${nb ? 'nb' : 'en'}"><meta charset="utf-8"><meta name="viewport" content="width=device-width">
<title>${label.title} · Show your work</title><style nonce="${nonce}">
:root{color-scheme:light dark;--page:#f7f7f9;--card:#fff;--text:#1d1d1f;--muted:#6e6e73;--accent:#2f6f7b;--border:#dedee1;--warning:#91450a;
  --card-width:320px;--card-gap:12px}
@media(prefers-color-scheme:dark){:root{--page:#262624;--card:#30302e;--text:#eeece2;--muted:#a4a29a;--accent:#8aa6ae;--border:#484846;--warning:#e5a376}}
body{margin:0 auto;padding:clamp(12px,2vw,20px);max-width:1340px;background:var(--page);color:var(--text);font:14px/1.5 'Segoe UI Variable Text','Segoe UI',system-ui,sans-serif}
h1{margin:0 0 16px;font-size:22px;font-weight:600}
main,.group-list{display:grid;grid-template-columns:repeat(auto-fill,minmax(min(100%,var(--card-width)),1fr));gap:var(--card-gap);align-items:start}
article{min-width:0;background:var(--card);border:1px solid var(--border);border-radius:8px;padding:13px;overflow-wrap:anywhere}
header{display:flex;align-items:baseline;justify-content:space-between;flex-wrap:wrap;gap:3px 12px;color:var(--muted);font-size:12px}
.reference-number{font-variant-numeric:tabular-nums;margin-inline-end:3px}
.source-link{color:var(--accent);font-weight:600;text-underline-offset:2px}
.source-link span{font-weight:400;margin-inline-start:2px}
h2{font-size:15px;font-weight:600;margin:0}article h2{margin-top:8px}
.card-evidence{margin-top:6px;padding:2px 0 2px 9px;border-inline-start:2px solid color-mix(in srgb,var(--accent) 45%,transparent);color:var(--muted)}
blockquote{margin:0;white-space:pre-wrap}article p{white-space:pre-wrap;margin:4px 0 0}
article .source-value{margin:0}.card-evidence strong{font-weight:600}
.source-value code{font:inherit;font-family:ui-monospace,Consolas,monospace;color:var(--text)}
.card-note,.card-status{font-size:12px}.card-note{color:var(--muted)}.card-status{color:var(--warning)}
article h2,article blockquote,article p{max-inline-size:64ch}
.answer-context{margin-top:9px;padding-top:7px;border-top:1px solid var(--border);color:var(--muted);font-size:13px}
.answer-context summary{cursor:pointer;display:flex;align-items:center;gap:8px;list-style:none;width:fit-content}
.answer-context summary::-webkit-details-marker{display:none}
.answer-context summary::before{content:'';width:5px;height:5px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(-45deg)}
.answer-context[open] summary::before{transform:rotate(45deg)}
.answer-context p{color:var(--text);margin-top:6px}
.toolbar{border-bottom:1px solid var(--border);margin-bottom:14px;padding-bottom:11px}
.headline,.search-row{display:flex;align-items:center;justify-content:space-between;gap:8px}.headline h1{margin:0 0 8px}
.headline span,#connection{color:var(--muted);font-size:12px}
.search-row input{flex:1;min-width:85px}.toolbar details{margin-top:7px}.toolbar summary{cursor:pointer;color:var(--muted)}
input,select{font:inherit;color:var(--text);background:var(--card);border:1px solid var(--border);border-radius:6px;padding:4px 7px}
input:focus-visible,select:focus-visible,summary:focus-visible,a:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
.options{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,130px),1fr));gap:8px;margin-top:7px}
.options label{display:grid;color:var(--muted);font-size:12px;gap:3px}.options select{min-width:0}
.group{grid-column:1/-1}.group>h2{margin:4px 0 6px;color:var(--muted)}
</style><div class="toolbar"><div class="headline"><h1>${label.title}</h1><span id="count" aria-live="polite"></span></div>
<div class="search-row"><input id="query" type="search" placeholder="${label.search}" aria-label="${label.search}"></div>
<details id="view"><summary>${label.view}</summary><div class="options">
<label>${label.type}<select id="type"></select></label><label>${label.status}<select id="status"></select></label>
<label>${label.sort}<select id="sort"></select></label><label>${label.group}<select id="group"></select></label>
</div></details>
<details id="settings"><summary>${label.settings}</summary><div class="options">
<label>${label.extension}<select id="extension"></select></label><label>${label.editor}<select id="editor"></select></label>
</div><p id="save-state" role="status"></p>
${version ? '<small>Show your work ' + escapeHtml(version) + '</small>' : ''}</details>
<span id="connection" role="status"></span></div><main>${cards || '<p>' + label.empty + '</p>'}</main>
<script nonce="${nonce}" src="${escapeHtml(base + '/client.mjs')}" type="module"></script></html>`
}
