import { copyFileSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const [destination, version, target, ...extra] = process.argv.slice(2)
const linux = target === '--linux'
if (extra.length || (target && !linux) || !destination || !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-[0-9A-Za-z.-]+)?$/.test(version || '')) {
  console.error('Usage: node desktop/package-codex.mjs <new-marketplace-directory> <version> [--linux]')
  process.exit(1)
}

const source = fileURLToPath(new URL('../', import.meta.url))
const marketplace = resolve(destination)
const plugin = join(marketplace, 'plugins', 'show-your-work')
mkdirSync(marketplace)

function put(root, path, value) {
  const target = join(root, path)
  mkdirSync(dirname(target), {recursive:true})
  writeFileSync(target, JSON.stringify(value, null, 2) + '\n', {flag:'wx'})
}

// Copy only the runtime files. The release marketplace should not include the
// retired tray, development tests, or the separate Claude Code plugin.
for (const [from, to] of [
  ['LICENSE'], ['desktop/README.md', 'README.md'],
  ['desktop/cards-client.mjs'], ['desktop/cards-page.mjs'], ['desktop/codex-stop.mjs'],
  ['desktop/connected-book.mjs'], ['desktop/history.mjs'], ['desktop/links.mjs'],
  ['desktop/pdf-scholar.mjs'], ['desktop/server.mjs'], ['desktop/session.mjs'],
  ['desktop/skills/kilder/SKILL.md', 'skills/kilder/SKILL.md'],
  ['hooks/source.ts'], ['scripts/show.ps1'], ['scripts/show.js'],
  ['demo/analysis.R'], ['demo/appendix.pdf'], ['demo/make_demo.py'], ['demo/model.xlsx'],
  ['demo/notes.md'], ['demo/report.docx'], ['demo/slides.pptx'],
]) {
  const target = join(plugin, to || from)
  mkdirSync(dirname(target), {recursive:true})
  copyFileSync(join(source, from), target)
}

const manifest = {
  name:'show-your-work', version, license:'MIT',
  description:'Open the source behind a claim and browse the sources cited in the current chat.',
  author:{name:'Emil Mathias Strøm Halseth'},
  repository:'https://github.com/emilmsh/show-your-work',
}
if (linux) {
  // Codex's portable stdio schema only accepts fixed environment values.
  // The compatibility manifest lets Codex pass through the active user's
  // X11 or Wayland session without writing display addresses into the ZIP.
  put(plugin, '.codex-plugin/plugin.json', {...manifest,skills:'./skills/',mcpServers:'./.mcp.json'})
  put(plugin, '.mcp.json', {
    mcpServers:{'show-your-work':{command:'node',args:['./desktop/server.mjs'],cwd:'.',
      env_vars:['DISPLAY','XAUTHORITY','WAYLAND_DISPLAY','XDG_RUNTIME_DIR','DBUS_SESSION_BUS_ADDRESS',
        'XDG_CONFIG_HOME','XDG_DATA_HOME','SYW_ROOT']}},
  })
} else {
  put(plugin, 'plugin.json', {$schema:'https://agent-plugins.org/schemas/1.0.0/plugin.schema.json',...manifest})
  put(plugin, 'mcp.json', {
    $schema:'https://agent-plugins.org/schemas/1.0.0/mcp.schema.json',
    mcpServers:{'show-your-work':{type:'stdio',command:'node',
      args:['${PLUGIN_ROOT}/desktop/server.mjs'],cwd:'${PLUGIN_ROOT}'}},
  })
}
put(marketplace, '.agents/plugins/marketplace.json', {
  name:'show-your-work-local',
  interface:{displayName:'Show your work'},
  plugins:[{name:'show-your-work',source:{source:'local',path:'./plugins/show-your-work'},
    policy:{installation:'AVAILABLE',authentication:'ON_INSTALL'},category:'Productivity'}],
})
console.log(marketplace)
