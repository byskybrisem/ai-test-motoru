import { generate } from "./generate.mjs";
import { infer, boundaries, evaluate } from "./invariant.mjs";
import { agree, planner } from "./sema-plan.mjs";
import { cagrilariYurut } from "./kum-havuzu.mjs";
import { isDeepStrictEqual } from "node:util";

// Memory only changes ordering of general transformations. It cannot supply a verdict.
export function probes(inputs, plans, limit, weights = {}, properties = []) {
  const fields = Object.entries(inputs);
  const seed = Object.fromEntries(fields.map(([k,x]) => [k,x.example]));
  const rows = [], seen = new Set();
  function add(k,patch) {
    const g = {...seed,...patch}, id = JSON.stringify(g);
    if (!seen.has(id)) { seen.add(id); rows.push({k,g}); }
  }
  add("sema.ornek",{});
  for (const patch of boundaries(properties,inputs,seed)) add("sema.boundary",patch);
  for (const plan of plans) for (const patch of plan?.probes ?? []) add("sema.model",patch);
  const variants = [];
  for (const [k,x] of fields) {
    if (typeof x.example === "boolean") variants.push([["ters",{[k]:!x.example}]]);
    if (!Number.isSafeInteger(x.example)) continue;
    const v = [];
    for (const [name,n] of [["alt",x.min],["sifir",0],["bir",1],["komsu",x.example+1],["komsu",x.example-1],["ust",x.max]]) {
      if (Number.isSafeInteger(n) && n >= (x.min ?? 0) && n <= (x.max ?? Math.max(1,x.example)) && Math.abs(n)<=1e8)
        v.push([name,{[k]:n}]);
    }
    variants.push(v);
  }
  for (let i=0;i<6;i++) for (const v of variants) if (v[i]) add("sema."+v[i][0],v[i][1]);
  return rows.slice(0,1).concat(rows.slice(1).sort((a,b) => (weights?.[b.k] || 0)-(weights?.[a.k] || 0))).slice(0,limit);
}

function stable(r) {
  return r?.tur === "object" && r.ikinci?.tur === "object" && !!r.donus && isDeepStrictEqual(r.donus,r.ikinci.donus);
}
function checks(schema,rules,index,r,properties,input) {
  if (!stable(r)) return [];
  const out = evaluate(properties,input,r.donus);
  for (const [key,field] of Object.entries(schema.contract.outputs)) {
    const got = r.donus[key];
    if (field.required === true && !Object.hasOwn(r.donus,key)) {
      out.push({key,expected:"required",got:null,ok:false});
      continue;
    }
    if (!Object.hasOwn(r.donus,key) || (got && typeof got === "object" && Object.hasOwn(got,"__tur"))) continue;
    const type = field.type ?? (field.unit === "boolean" ? "boolean" : null);
    if (["boolean","number","string","integer"].includes(type)) {
      const ok = type === "integer" ? Number.isInteger(got) : typeof got === type;
      out.push({key,expected:type,got,ok});
      if (!ok) continue;
    }
    const rule = rules.get(key);
    if (rule && typeof got === typeof rule.values[index] && (typeof got === "boolean" || Number.isSafeInteger(got))) {
      const expected = rule.values[index];
      out.push({key,expected,got,ok:expected===got,formulas:rule.formulas});
    }
  }
  return out;
}
export async function schemaTests(root,schemas,budget,options,weights,records,confirmed,review,counts) {
  const stats = {invariants:0,invariantTests:0,total:schemas.length,called:0,tests:0,stable:0,fields:0,compared:0,modelTests:0,
    calls:0,modelMs:0,tokens:0,invalid:0,acceptedPlans:0,confirmed:0,candidates:0,workers:0};
  const pair = planner(options,stats);
  const batch = [];
  for (const [i,schema] of schemas.entries()) {
    const limit = Math.floor(budget/schemas.length) + Number(i < budget%schemas.length);
    if (!limit) break;
    // Modele kaynak kod parçası verilmez: beklenti yalnız sözleşmeden türetilmeli, gövdeden kopyalanmamalı.
    const plans = await pair(schema);
    stats.acceptedPlans += plans.filter(Boolean).length;
    const properties = infer(schema.contract);
    stats.invariants += properties.length;
    const anchors = probes(schema.contract.inputs,plans,limit,weights,properties);
    const rows = generate(schema,anchors,limit,options.tohum??7,options.graph?.byFile.get(schema.modul)?.constants);
    stats.generated = (stats.generated??0) + rows.filter(r=>r.k==="fast-check").length;
    const rules = agree(plans[0],plans[1],rows);
    stats.fields += rules.size;
    stats.called++;
    rows.forEach(({k,g},index) => batch.push({schema,k,g,index,rules,properties,
      task:{modul:schema.modul,fonksiyon:"default",method:schema.method,argumanlar:[g]}}));
  }
  stats.tests = batch.length;
  const first = await cagrilariYurut(root,batch.map(x=>x.task));
  stats.workers += first.surecSayisi || 0;
  const failures = new Map();
  for (const [n,x] of batch.entries()) {
    const r = first.sonuc?.[n], tests = checks(x.schema,x.rules,x.index,r,x.properties,x.g);
    if (tests.some(t=>t.invariant)) stats.invariantTests++;
    if (stable(r)) stats.stable++;
    if (tests.length) stats.compared++;
    if (tests.some(t=>t.formulas)) stats.modelTests++;
    const failed = tests.filter(t=>!t.ok);
    const karar = failed.some(t=>!t.formulas) ? "hata" : failed.length || !tests.length ? "belirsiz" : "gecti";
    counts[karar]++;
    records.push({no:records.length,modul:x.schema.modul,fonksiyon:"default."+x.schema.method,kaynak:"sema",
      sozlesme:x.schema.hash,kararli:stable(r),kategori:x.k,girdi:x.g,gozlenen:r?.donus,karar,denetimler:tests,
      neden:!stable(r) ? "kararlı nesne sonucu yok" : !tests.length ? "karşılaştırılabilir alan yok" : undefined});
    for (const t of failed) {
      const key = JSON.stringify([x.schema.modul,x.schema.method,t.key,!!t.formulas]);
      if (!failures.has(key)) failures.set(key,{x,t,r});
    }
  }
  // Failures must also survive a fresh worker with no earlier calls.
  for (const [i,{x,t,r}] of [...failures.values()].entries()) {
    const s = x.schema;
    let reproduced = false;
    if (i < 64) {
      const rerun = await cagrilariYurut(root,[x.task]);
      stats.workers += rerun.surecSayisi || 0;
      reproduced = stable(rerun.sonuc?.[0]) && isDeepStrictEqual(r.donus,rerun.sonuc[0].donus);
    }
    const proven = reproduced && !t.formulas;
    const kind = t.invariant?.kind;
    const contractEvidence = kind ? {rule:t.invariant,endpoints:t.endpoints,positions:s.positions,
      input:s.contract.inputs[t.invariant.limit],output:s.contract.outputs[t.key]} : undefined;
    const reason = !reproduced ? "Bağımsız tekrarı yok" : !proven ? "İki türetme uyuştu. İş kuralının yorumu bağımsız onay bekliyor." : "Açık çıktı şemasıyla çelişki";
    const finding = {dosya:s.modul,kodSatiri:s.line,fonksiyon:"default."+s.method,alan:t.key,
      denetim:kind ? "invariant."+kind : t.formulas ? "semaModel" : "semaTip",
      kanit:contractEvidence,belgeKaynagi:{dosya:s.modul,satir:kind==="bounds" ? s.positions.outputs[t.key] : s.source},
      ozellik:s.contract.policy,sozlesme:s.hash,formuller:t.formulas,neden:reason,
      karsiOrnek:{girdi:x.g,beklenen:t.expected,gozlenen:t.got,kategori:x.k},yenidenUretim:reproduced?"4/4":"2/4"};
    (proven ? confirmed : review).push(finding);
    if (proven) stats.confirmed++; else stats.candidates++;
  }
  return stats;
}
