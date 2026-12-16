#!/bin/bash
set -eu
"$QA_PDF_EXE" --no-sandbox --disable-gpu >"$RUNNER_TEMP/reader.log" 2>&1 &
reader=$!
trap 'kill "$reader" 2>/dev/null || true' EXIT
for step in $(seq 1 20); do
  if find "$XDG_CONFIG_HOME/PDF Scholar" -iname '*token*' | grep -q .; then break; fi
  sleep 1
done
export QA_DATA="$XDG_CONFIG_HOME/PDF Scholar"
export QA_REPLY="$RUNNER_TEMP/pdf-reply.jsonl"
node - <<'JS' | ELECTRON_RUN_AS_NODE=1 "$QA_PDF_EXE" "$QA_DATA/mcp/pdf-scholar-mcp.cjs" --client claude --session linux-rc2-qa > "$QA_REPLY"
const args={path:process.env.QA_PDF_PATH,page:1,quote:'School and year fixed effects are included in every specification.',claim:'The model uses school and year fixed effects.',number:1,show:true}
for(const msg of [
 {jsonrpc:'2.0',id:1,method:'initialize',params:{protocolVersion:'2025-11-25',capabilities:{},clientInfo:{name:'release-test',version:'1'}}},
 {jsonrpc:'2.0',method:'notifications/initialized'},
 {jsonrpc:'2.0',id:2,method:'tools/call',params:{name:'show_passage',arguments:args}},
])console.log(JSON.stringify(msg))
JS
node - <<'JS'
const fs=require('node:fs')
const assert=require('node:assert/strict')
const stdout=fs.readFileSync(process.env.QA_REPLY,'utf8')
const text=stdout.split('\n').filter(x=>x.startsWith('{')).map(x=>JSON.parse(x)).find(x=>x.id===2)?.result?.content?.[0]?.text || ''
console.log(text)
assert.match(text,/Found word for word on page 1/)
assert.match(text,/PDF Scholar is showing it to the user/)
const base=process.env.RUNNER_TEMP+'/plugin-under-test/hooks/'
const values={exe:process.env.QA_PDF_EXE,path:process.env.QA_PDF_PATH,config:process.env.XDG_CONFIG_HOME,home:process.env.HOME,stdout}
fs.writeFileSync(base+'qa-linux-data.ts','export const fixture = '+JSON.stringify(values)+'\n')
JS
if ! claude plugin test "$RUNNER_TEMP/plugin-under-test"; then
  tail -40 "$RUNNER_TEMP/reader.log"
  exit 1
fi
