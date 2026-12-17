// The Sources pane: every source of the session, to arrange and press.
import type { EngineInterface, RenderInput } from 'claude-code'

import type { Kind, Source, View } from '../types'
import { show } from './locate'
import { KINDS, calledOf, nameOf, placeOf } from './source'
import { MODES, arrange, arrangement, isMode, modeOf, offering, offersOf } from './state'
import { known } from './tell'
import type { Words } from './words'
import { words } from './words'

export const PANE = 'sources'

/** How wide the pane asks to be when docked, in columns: room for a quote
 *  line and the pills, no more. A width the person dragged wins. */
const COLUMNS = 56

/** Whether the person has folded out what the Cite choices mean */
let explained = false

/** Opens the pane, or shows it again: every way in goes through here */
export async function openPane($: EngineInterface, focus = false) {
  return $.ui.open({ id: PANE, title: words().pane, columns: COLUMNS, ...(focus ? { focus: true as const } : {}) })
}

const SORTS: readonly View['sort'][] = ['cited', 'file', 'kind']

const GROUPS: readonly View['group'][] = ['none', 'file', 'kind']

const isSort = (value: string): value is View['sort'] => (SORTS as readonly string[]).includes(value)

const isGroup = (value: string): value is View['group'] => (GROUPS as readonly string[]).includes(value)

const isFilter = (value: string): value is View['filter'] =>
  value === 'all' || value === 'missing' || (KINDS as readonly string[]).includes(value)

/** The sources the pane lists, as the reader has it arranged */
function arranged(list: readonly Source[], { sort, filter }: View): Source[] {
  const kept = list.filter(one =>
    filter === 'all' ? true : filter === 'missing' ? one.status === 'missing' : one.kind === filter,
  )
  const byName = (a: Source, b: Source): number =>
    nameOf(a.path).localeCompare(nameOf(b.path), undefined, { numeric: true }) || a.n - b.n

  if (sort === 'file') {
    return [...kept].sort(byName)
  }

  if (sort === 'kind') {
    return [...kept].sort((a, b) => KINDS.indexOf(a.kind) - KINDS.indexOf(b.kind) || byName(a, b))
  }

  return [...kept].sort((a, b) => a.n - b.n)
}

type Group = { key: string; title: string; items: Source[] }

/** The arranged sources under a heading per file or per kind — files by
 *  name, kinds in their fixed order; each group keeps the list's own order.
 *  Ungrouped, one group with no heading. */
function grouped(shown: readonly Source[], by: View['group'], the: Words): Group[] {
  if (by === 'none') {
    return [{ key: 'all', title: '', items: [...shown] }]
  }

  const groups = new Map<string, Group>()

  for (const source of shown) {
    const key = by === 'kind' ? source.kind : source.path
    const group = groups.get(key) ?? { key, title: by === 'kind' ? the.kinds[source.kind] : calledOf(source), items: [] }

    group.items.push(source)
    groups.set(key, group)
  }

  return [...groups.values()].sort((a, b) =>
    by === 'kind'
      ? KINDS.indexOf(a.key as Kind) - KINDS.indexOf(b.key as Kind)
      : a.title.localeCompare(b.title, undefined, { numeric: true }),
  )
}

/** Whether the pills fit side by side at their widest: each one's label, its
 *  longest choice, the pill's own chrome (padding and the arrow) and the gaps
 *  between. Measured on the widest so a pick never flips the layout. */
function fitsOneRow(views: readonly { label: string; options: readonly { label: string }[] }[], columns: number): boolean {
  const CHROME = 4
  const GAP = 4
  const width = views.reduce(
    (sum, view) => sum + view.label.length + 1 + Math.max(...view.options.map(one => one.label.length)) + CHROME,
    0,
  )

  return width + GAP * (views.length - 1) <= columns
}

/** Read the running plugin's manifest, including managed installations. */
async function pluginVersion($: EngineInterface): Promise<string | undefined> {
  try {
    const root = (await $.process.hookEnv()).CLAUDE_PLUGIN_ROOT
    if (!root) return undefined
    const manifest = JSON.parse(await $.fs.read(root + '/.claude-plugin/plugin.json')) as { version?: unknown }
    if (typeof manifest.version === 'string') return manifest.version
  } catch {
    // The pane is still available if an unpacked plugin lacks its manifest.
  }
}

/** The pane itself */
export async function pane($: EngineInterface, e: RenderInput<'Pane'>) {
  const { Box, Text, Button, Select } = $.ui.resolve(e)
  const the = words()
  const list = await known($)
  const how = await arrangement($)
  const shown = arranged(list, how)
  const kinds = KINDS.filter(kind => list.some(one => one.kind === kind))
  const lost = list.filter(one => one.status === 'missing').length
  const mode = (
    <Select
      key="mode"
      value={await modeOf($)}
      options={MODES.map(value => ({ value, label: the.modes[value] }))}
      onSelect={value => {
        if (isMode(value)) {
          void $.store.set('mode', value).then(() => {
            $.ui.toast(the.nextSession)
            $.ui.invalidate('ui.render')
          })
        }
      }}
    />
  )
  const offers = (
    <Select
      key="offers"
      value={(await offersOf($)) ? 'on' : 'off'}
      options={[
        { value: 'on', label: the.offerChoices.on },
        { value: 'off', label: the.offerChoices.off },
      ]}
      onSelect={value => {
        void offering($, value === 'on').then(() => $.ui.invalidate('ui.render'))
      }}
    />
  )
  // What the three choices mean, behind a button that folds it out: a press
  // works by mouse, touch and keyboard alike. (A card under the pointer was
  // tried in 0.5.0: the desktop painted it with no background, under the
  // pills drawn after it.)
  const info = (
    <Button
      key="mode-info"
      plain
      dimColor={!explained}
      label="Info"
      onPress={() => {
        explained = !explained
        $.ui.invalidate('ui.render')
      }}
    />
  )
  const version = explained ? await pluginVersion($) : undefined
  const explanation = explained && (
    <Box key="mode-explained" flexDirection="column" rowGap={1} borderStyle="round" borderDimColor paddingX={1}>
      {the.modeTip.map((line, i) => (
        <Text key={`tip-${i}`} dimColor={i === the.modeTip.length - 1}>
          {line}
        </Text>
      ))}
      {version && <Text dimColor>Show your work {version}</Text>}
    </Box>
  )

  if (list.length === 0) {
    return (
      <Box flexDirection="column" rowGap={1}>
        <Box flexDirection="row" columnGap={1} alignItems="center">
          <Text dimColor>{the.mode}</Text>
          {mode}
          {info}
        </Box>
        <Box flexDirection="row" columnGap={1} alignItems="center">
          <Text dimColor>{the.offers}</Text>
          {offers}
        </Box>
        {explanation}
        <Text dimColor>{the.none}</Text>
      </Box>
    )
  }

  const filters = [
    { value: 'all', label: `${the.all} (${list.length})` },
    ...kinds.map(kind => ({
      value: kind,
      label: `${the.kinds[kind]} (${list.filter(one => one.kind === kind).length})`,
    })),
    ...(lost > 0 || how.filter === 'missing' ? [{ value: 'missing', label: `${the.missing} (${lost})` }] : []),
  ]
  const views = [
    {
      key: 'sort',
      label: the.sort,
      value: how.sort,
      options: SORTS.map(value => ({ value, label: the.sorts[value] })),
      pick: (value: string) => isSort(value) && void arrange($, { sort: value }),
    },
    {
      key: 'filter',
      label: the.filter,
      value: how.filter,
      options: filters,
      pick: (value: string) => isFilter(value) && void arrange($, { filter: value }),
    },
    {
      key: 'group',
      label: the.group,
      value: how.group,
      options: GROUPS.map(value => ({ value, label: the.groups[value] })),
      pick: (value: string) => isGroup(value) && void arrange($, { group: value }),
    },
  ]
  const wide = fitsOneRow(views, e.props.bodyColumns)
  // Narrow, every label in a column as wide as the longest, so the pills
  // line up under each other
  const LABEL = Math.max(the.mode.length, the.offers.length, ...views.map(view => view.label.length)) + 1

  return (
    <Box flexDirection="column">
      <Box flexDirection="column" rowGap={1}>
        <Box key="mode-row" flexDirection="row" columnGap={1} alignItems="center">
          <Box width={wide ? undefined : LABEL}>
            <Text dimColor>{the.mode}</Text>
          </Box>
          {mode}
          {info}
        </Box>
        <Box key="offers-row" flexDirection="row" columnGap={1} alignItems="center">
          <Box width={wide ? undefined : LABEL}>
            <Text dimColor>{the.offers}</Text>
          </Box>
          {offers}
        </Box>
        {explanation}
        {/* Sort, show, group: each pill with its own label in front, and
            room between them. Side by side when the widest choice of each
            fits; else one under the other, the labels in a column: the
            layout changes in one step, never pill by pill. */}
        <Box key="view" flexDirection={wide ? 'row' : 'column'} columnGap={4} rowGap={1} alignItems="flex-start">
          {views.map(view => (
            <Box key={`view-${view.key}`} flexDirection="row" columnGap={1} alignItems="center">
              <Box width={wide ? undefined : LABEL}>
                <Text dimColor>{view.label}</Text>
              </Box>
              <Select key={view.key} value={view.value} options={view.options} onSelect={value => view.pick(value)} />
            </Box>
          ))}
        </Box>
      </Box>
      <Text dimColor>{the.count(shown.length, list.length)}</Text>
      <Text> </Text>
      {shown.length === 0 && <Text dimColor>{the.noneFit}</Text>}
      {grouped(shown, how.group, the).map(group => (
        <Box flexDirection="column" key={`group-${group.key}`}>
          {group.title !== '' && (
            <Text bold>
              {group.title} ({group.items.length})
            </Text>
          )}
          {group.items.map(source => {
            const place = placeOf(source, the)

            return (
              <Box flexDirection="column" key={`row-${source.n}`}>
                <Box flexDirection="row" columnGap={1}>
                  <Button
                    key={`source-${source.n}`}
                    label={`${source.status === 'missing' ? '✗ ' : ''}${place}`}
                    dimColor={source.status === 'missing'}
                    onPress={() => show($, source)}
                  />
                  <Text dimColor>
                    {[
                      // The file's name, unless the heading or the button already says it
                      how.group === 'file' || source.kind === 'web' || place === nameOf(source.path)
                        ? ''
                        : nameOf(source.path),
                      source.status === 'missing' ? the.missing.toLowerCase() : '',
                      source.status === 'unchecked' ? the.unchecked : '',
                    ]
                      .filter(part => part !== '')
                      .join(' · ')}
                  </Text>
                </Box>
                {source.claim !== '' && <Text>{source.claim}</Text>}
                <Text dimColor>
                  «{source.quote.length > 160 ? `${source.quote.slice(0, 160)} …` : source.quote}»
                </Text>
                <Text> </Text>
              </Box>
            )
          })}
        </Box>
      ))}
    </Box>
  )
}
