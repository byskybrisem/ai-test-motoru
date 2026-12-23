import { isDeepStrictEqual as equal } from "node:util";
import { rmSync } from "node:fs";
import { girdiAl } from "./guvenli-ac.mjs";
import { impact, files } from "./impact.mjs";
import { cagrilariYurut } from "./kum-havuzu.mjs";
import { generate } from "./generate.mjs";
import { probes } from "./sema-test.mjs";
import { infer } from "./invariant.mjs";

const id=s=>JSON.stringify([s.modul,s.method,s.hash]);
const scalar=x=>typeof x==="boolean" || typeof x==="string" || Number.isFinite(x);
function observed(r,keys) {
  if (r?.tur!=="object" || r.ikinci?.tur!=="object" || !r.donus ||
      !equal(r.donus,r.ikinci.donus) || r.degisti || r.ikinci.degisti) return;
  if (!keys.every(k=>Object.hasOwn(r.donus,k)&&scalar(r.donus[k]))) return;
  return Object.fromEntries(keys.map(k=>[k,r.donus[k]]));
}

// A stable difference establishes a behavior change. It never establishes intent.
export async function changes(g,basePath,{budget,seed,execute}) {
  const base=girdiAl(basePath);
  try {
    const previous=impact(base);
    const focus=impact(g,files(base));
    const known=new Set(previous.schemas.map(id));
    const targets=focus.schemas.filter(s=>known.has(id(s)));
    const stats={eligible:targets.length,unsupported:focus.schemas.length-targets.length,
      generated:0,compared:0,unknown:0,covered:0,unstable:0,workers:0,differences:0};
    const events=[];
    const result={focus,events,stats};
    if (!execute || !targets.length || !budget) return result;
    const work=[];
    for (const [i,s] of targets.entries()) {
      const quota=Math.min(128,Math.floor(budget/targets.length)+Number(i<budget%targets.length));
      if (!quota) break;
      const initial=probes(s.contract.inputs,[],quota,{},infer(s.contract));
      for (const row of generate(s,initial,quota,seed,focus.byFile.get(s.modul).constants)) {
        const task={modul:s.modul,fonksiyon:"default",method:s.method,argumanlar:[row.g]};
        work.push({s,row,task,keys:Object.keys(s.contract.outputs)});
      }
    }
    async function run(root,tasks) {
      const batch=await cagrilariYurut(root,tasks);
      stats.workers+=batch.surecSayisi??0;
      return batch.sonuc??[];
    }
    const tasks=work.map(w=>w.task);
    stats.generated=tasks.length;
    const a=await run(base.kok,tasks), b=await run(g.kok,tasks);
    const checked=new Set(),seen=new Set();
    let attempts=0;
    for (const [i,{s,row,task,keys}] of work.entries()) {
      const before=observed(a[i],keys),after=observed(b[i],keys);
      if (!before||!after) {stats.unknown++;continue;}
      checked.add(id(s)); stats.compared++;
      if (seen.has(id(s)) || equal(before,after)) continue;
      if (attempts++>=128) {stats.skipped=(stats.skipped??0)+1;continue;}
      // Replay as the first call of a fresh process on each side.
      const rb=observed((await run(base.kok,[task]))[0],keys);
      const ra=observed((await run(g.kok,[task]))[0],keys);
      if (!equal(rb,before)||!equal(ra,after)) {stats.unstable++;continue;}
      seen.add(id(s));
      events.push({file:s.modul,symbol:"default."+s.method,contract:s.hash,input:row.g,
        before,after,fields:keys.filter(k=>!equal(before[k],after[k])),generator:row.k,
        evidence:"REPRODUCED_CHANGE",verdict:"UNVERIFIED",runsPerVersion:4});
    }
    stats.covered=checked.size;
    stats.differences=events.length;
    return result;
  } finally {rmSync(base.geciciKlasor,{recursive:true,force:true});}
}
