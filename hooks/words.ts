// The reader's language: every word the plugin shows, in English and
// Norwegian. The model is always answered in English (see tell.ts).
import type { Kind, Mode, View } from '../types'

export type Words = {
  page: (n: number) => string
  line: (n: number) => string
  slide: (n: number) => string
  rows: (span: string) => string
  columns: (span: string) => string
  sheet: (name: string) => string
  pane: string
  none: string
  noneFit: string
  count: (shown: number, all: number) => string
  sort: string
  sorts: Record<View['sort'], string>
  group: string
  groups: Record<View['group'], string>
  filter: string
  all: string
  missing: string
  unchecked: string
  kinds: Record<Kind, string>
  opening: (name: string) => string
  failed: (name: string) => string
  command: string
  opened: string
  notHere: string
  openPane: string
  copy: string
  copyAnswer: string
  mode: string
  modes: Record<Mode, string>
  modeTip: readonly string[]
  offers: string
  offerChoices: { on: string; off: string }
  nextSession: string
  uncited: (first: string, more: number) => string
  cite: string
  /** What a press on «cite» sends, as the reader's own message */
  citeAsk: string
  notNow: string
  turnOff: string
  offersOff: string
}

export const EN: Words = {
  page: n => `p. ${n}`,
  line: n => `line ${n}`,
  slide: n => `slide ${n}`,
  rows: span => `row ${span}`,
  columns: span => `column ${span}`,
  sheet: name => `sheet ${name}`,
  pane: 'Sources',
  none: 'No sources yet.',
  noneFit: 'No sources fit the filter.',
  count: (shown, all) => (shown === all ? `${all} sources` : `${shown} of ${all} sources`),
  sort: 'Sort',
  sorts: { cited: 'As cited', file: 'By file', kind: 'By kind' },
  group: 'Group',
  groups: { none: 'One list', file: 'By file', kind: 'By kind' },
  filter: 'Show',
  all: 'All',
  missing: 'Not found',
  unchecked: 'not checked',
  kinds: {
    word: 'Word',
    powerpoint: 'PowerPoint',
    excel: 'Excel',
    pdf: 'PDF',
    text: 'Text and code',
    html: 'HTML files',
    web: 'Web pages',
  },
  opening: name => `Opening ${name} …`,
  failed: name => `${name}: could not be opened`,
  command: 'Open the pane with the sources Claude has cited in this session',
  opened: 'The Sources pane is open.',
  notHere: 'The Sources pane cannot be shown here.',
  openPane: 'Show the Sources pane',
  copy: 'Copy',
  copyAnswer: 'Copy the answer',
  mode: 'Cite',
  modes: { always: 'By itself', asked: 'When I ask', off: 'Off' },
  modeTip: [
    'By itself: Claude backs the claims that matter — figures, findings, dates, quotes — without being asked. Not every sentence, and not code it is editing.',
    'When I ask: only when you ask where something is said, or for sources.',
    'Off: Claude is offered no way to cite. Links already in the session keep working.',
    'Suggest: when Claude has read a Word, PowerPoint, Excel or PDF file and cited none of it, a suggestion above the prompt asks it for the sources in one press.',
    'A change to Cite applies fully from your next session.',
  ],
  offers: 'Suggest',
  offerChoices: { on: 'On', off: 'Off' },
  nextSession: 'Applies fully from your next session.',
  uncited: (first, more) => `See where the answer stands in ${first}${more ? ` and ${more} more` : ''}?`,
  cite: 'Show sources',
  citeAsk: 'Show me where each claim in your last answer is said: cite them with show_source, and tell me if any is not in the source.',
  notNow: 'Not now',
  turnOff: "Don't suggest again",
  offersOff: 'Suggestions are off. Turn them back on in the Sources pane (/sources).',
}

const NB: Words = {
  page: n => `s. ${n}`,
  line: n => `linje ${n}`,
  slide: n => `lysbilde ${n}`,
  rows: span => `rad ${span}`,
  columns: span => `kolonne ${span}`,
  sheet: name => `ark ${name}`,
  pane: 'Kilder',
  none: 'Ingen kilder ennå.',
  noneFit: 'Ingen kilder passer filteret.',
  count: (shown, all) => (shown === all ? `${all} kilder` : `${shown} av ${all} kilder`),
  sort: 'Sorter',
  sorts: { cited: 'Som sitert', file: 'Etter fil', kind: 'Etter type' },
  group: 'Grupper',
  groups: { none: 'Én liste', file: 'Etter fil', kind: 'Etter type' },
  filter: 'Vis',
  all: 'Alle',
  missing: 'Ikke funnet',
  unchecked: 'ikke kontrollert',
  kinds: {
    word: 'Word',
    powerpoint: 'PowerPoint',
    excel: 'Excel',
    pdf: 'PDF',
    text: 'Tekst og kode',
    html: 'HTML-filer',
    web: 'Nettsider',
  },
  opening: name => `Åpner ${name} …`,
  failed: name => `${name}: kunne ikke åpnes`,
  command: 'Åpne panelet med kildene Claude har vist til i denne sesjonen',
  opened: 'Kildepanelet er åpnet.',
  notHere: 'Kildepanelet kan ikke vises her.',
  openPane: 'Vis kildepanelet',
  copy: 'Kopier',
  copyAnswer: 'Kopier svaret',
  mode: 'Siter',
  modes: { always: 'Av seg selv', asked: 'Når jeg ber om det', off: 'Av' },
  modeTip: [
    'Av seg selv: Claude viser kilden til det som teller – tall, funn, datoer, sitater – uten at du ber om det. Ikke hver setning, og ikke kode den redigerer.',
    'Når jeg ber om det: bare når du spør hvor noe står, eller ber om kilder.',
    'Av: Claude får ingen måte å sitere på. Lenker som alt står i samtalen, virker fortsatt.',
    'Foreslå: når Claude har lest en Word-, PowerPoint-, Excel- eller PDF-fil uten å vise til noe i den, kommer et forslag over skrivefeltet som ber om kildene med ett trykk.',
    'Et bytte av «Siter» gjelder fullt ut fra neste sesjon.',
  ],
  offers: 'Foreslå',
  offerChoices: { on: 'På', off: 'Av' },
  nextSession: 'Gjelder fullt ut fra neste sesjon.',
  uncited: (first, more) => `Vil du se hvor svaret står i ${first}${more ? ` og ${more} til` : ''}?`,
  cite: 'Vis kildene',
  citeAsk: 'Vis meg hvor hver påstand i forrige svar står: siter dem med show_source, og si fra om noen ikke står i kilden.',
  notNow: 'Ikke nå',
  turnOff: 'Ikke foreslå igjen',
  offersOff: 'Forslagene er slått av. Slå dem på igjen i kildepanelet (/sources).',
}

/** The language the machine is set to, which is as close as a plugin gets to
 *  the reader's. English where there is no entry here, or it cannot be asked. */
export function words(): Words {
  let language = 'en'

  try {
    language = new Intl.DateTimeFormat().resolvedOptions().locale.toLowerCase().split('-')[0] ?? 'en'
  } catch {
    // No Intl here: English
  }

  return ['nb', 'nn', 'no'].includes(language) ? NB : EN
}
