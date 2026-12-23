// Post-run comparison only. A previous version is not an answer key.
// No target code, predictions, memory or models are loaded into the scanner by this command.
import { readFileSync } from "node:fs";
import { join } from "node:path";

const key = r => JSON.stringify([r.modul,r.fonksiyon,r.sozlesme,r.girdi]);
const method = r => JSON.stringify([r.modul,r.fonksiyon]);
const primitive = v => typeof v === "string" || typeof v === "boolean" || Number.isFinite(v);
function index(rows) {
  const m = new Map();
  for (const r of rows) {
    if (r.kaynak !== "sema" || r.kararli !== true || !r.sozlesme) continue;
    const id = key(r);
    m.set(id,m.has(id) ? null : r);
  }
  return m;
}
export function compare(current,reference,contracts,findings) {
  const a = index(current), b = index(reference);
  const changed = new Map(), compared = new Set(), affected = new Set();
  let pairs = 0, fields = 0, delta = 0;
  const schemas = new Map(contracts.map(s=>[s.hash,s.contract.outputs]));
  for (const [id,r] of a) {
    const prior = b.get(id);
    if (!r || !prior || !schemas.has(r.sozlesme)) continue;
    pairs++;
    for (const name of Object.keys(schemas.get(r.sozlesme))) {
      const old = prior.gozlenen[name], value = r.gozlenen[name];
      if (!primitive(old) || !primitive(value)) continue;
      fields++;
      compared.add(method(r));
      if (old === value) continue;
      delta++;
      affected.add(method(r));
      const k = JSON.stringify([method(r),name]);
      if (!changed.has(k)) changed.set(k,{modul:r.modul,fonksiyon:r.fonksiyon,alan:name,girdi:r.girdi,once:old,sonra:value});
    }
  }
  const support = new Set();
  let corroborated = 0, same = 0, unknown = 0;
  for (const f of findings.filter(f => f.denetim === "semaModel")) {
    const c = f.karsiOrnek;
    const id = key({modul:f.dosya,fonksiyon:f.fonksiyon,sozlesme:f.sozlesme,girdi:c.girdi});
    const row = a.get(id), prior = b.get(id);
    if (!row || !prior || f.yenidenUretim !== "4/4" || row.gozlenen[f.alan] !== c.gozlenen ||
        !row.denetimler.some(t=>t.key===f.alan && t.formulas && !t.ok && t.expected===c.beklenen)) { unknown++; continue; }
    if (prior.gozlenen[f.alan] === c.beklenen && c.gozlenen !== c.beklenen) {
      corroborated++;
      support.add(method(row));
    } else if (prior.gozlenen[f.alan] === c.gozlenen) same++;
    else unknown++;
  }
  return {pairs,fields,comparedMethods:compared.size,changedValues:delta,changedMethods:affected.size,
    changedFields:changed.size,model:{corroborated,same,unknown,methods:support.size},examples:[...changed.values()]};
}

export function compareCli([current,reference]) {
  if (!current || !reference) throw Error("node cli.mjs compare <yeni rapor dizini> <referans rapor dizini>");
  const rows = dir => readFileSync(join(dir,"senaryolar.jsonl"),"utf8").split("\n").filter(Boolean).map(s=>JSON.parse(s));
  const report = JSON.parse(readFileSync(join(current,"rapor.json"),"utf8"));
  const result = compare(rows(current),rows(reference),report.kesif.semalar,report.sonuc.supheli);
  console.log(JSON.stringify(result,null,2));
  if (!result.fields) process.exitCode = 2;
}
