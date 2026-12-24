import { isDeepStrictEqual as equal } from "node:util";
import { rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { cagrilariYurut } from "./kum-havuzu.mjs";
import { seeds } from "./transaction.mjs";
import { girdiAl } from "./guvenli-ac.mjs";
import { views } from "./workflow-views.mjs";
import { machines } from "./workflow-model.mjs";
import { suggest } from "./workflow-ai.mjs";
import { generateTraces,retryContract,validBatch } from "./workflow-generate.mjs";

const hash=x=>createHash("sha256").update(JSON.stringify(x,(_k,v)=>
  v && typeof v==="object" && !Array.isArray(v) ?
    Object.fromEntries(Object.keys(v).sort().map(k=>[k,v[k]])):v)).digest("hex");
const successful=r=>r?.ok && r.value!==false && r.value?.ok!==false &&
  r.value?.success!==false && r.value?.error==null;
function receiptMutation(result,retry) {
  const v=result.value;
  if (!v || typeof v!=="object") return;
  const k=Object.keys(v).find(k=>["number","string"].includes(typeof v[k]));
  if (!k) return;
  const copy=structuredClone(v);
  const value=typeof v[k]==="number"?v[k]+1:v[k]+"!";
  copy[k]=value;
  if (equal(copy,retry.value) && !equal(copy,v)) return {key:k,from:v[k],to:value};
}
const valid=x=>x && !x.blocked && typeof x.result?.ok==="boolean" &&
  Object.hasOwn(x,"prior") && Object.hasOwn(x,"post");
const empty=()=>({generated:0,observed:0,returned:0,bothRejected:0,bothReturned:0,blocked:0,unknown:0,compared:0,
  differences:0,confirmed:0,unstable:0,unreplayed:0,workers:0,grouped:0});
const firstChange=(a,b,path=[])=>{
  if (a && b && typeof a==="object" && typeof b==="object" && path.length<12)
    for (const k of new Set([...Object.keys(a),...Object.keys(b)]))
      if (!equal(a[k],b[k])) return firstChange(a[k],b[k],[...path,k]);
  return path;
};

// Group symptoms, not alleged root causes. Preserve a short witness, including
// the setup and pre-state. A different setup state is a confounder, not a hit.
function signature(t,a,b) {
  if (!a.result.ok&&!b.result.ok) return "rejected-write";
  const field=["result","post","retry","final","projection"].find(k=>!equal(a[k],b[k]));
  const path=firstChange(a[field],b[field]).map(k=>/^\d+$/.test(k)?"#":k);
  const op=t.batch.at(-1);
  const label=op?.action??op?.op??op?.type??op?.command??op?.kind;
  return JSON.stringify([field,path,label,t.view?.name,t.view?.site,t.site?.dosya,a.result.ok,b.result.ok]);
}

async function oracle(t,x,ctx) {
  const {policy,atomic,run}=ctx;
  if (t.source==="receipt" && policy && successful(x.result) && successful(x.retry) && receiptMutation(x.result,x.retry) &&
      !equal(x.result,x.retry) && !equal(x.prior,x.post)) {
    const c=await run({...t,corrupt:false});
    if (valid(c) && equal(c.prior,x.prior) && equal(c.result,x.result) && equal(c.retry,c.result)
        && equal(c.post,x.post) && equal(c.post,c.final) && equal(x.final,x.post))
      return {kind:"receipt",mutation:receiptMutation(x.result,x.retry),policy,expected:x.result,actual:x.retry,control:c};
  }
  if (t.source==="rollback" && atomic && !x.result.ok && !equal(x.prior,x.post)) {
    const c=await run({...t,batch:t.batch.slice(0,-1)});
    const n=await run({...t,batch:[null]});
    if (valid(c) && valid(n) && successful(c.result) && !n.result.ok && equal(c.prior,x.prior)
        && equal(n.prior,x.prior) && equal(n.post,x.prior) && equal(c.post,x.post))
      return {kind:"rollback",policy:atomic,expected:x.prior,actual:x.post,control:c,negative:n};
  }
}

export async function workflows(g,k,{budget,seed,basePath,policies,confirmed,url,offline}) {
  const stats={...empty(),paired:!!basePath,eligible:0,attempted:0,models:0,distinctStates:0,
    sources:{},ai:[],unsupported:0,priorMismatch:0};
  const out={stats,events:[],confirmed:[]};
  if (!budget || !k.siniflar.length || !k.testler.length) return out;
  const plans=seeds(g.kok,k,{separateFactory:true});
  stats.eligible=plans.length;
  if (!plans.length) return out;
  const models=machines(g.kok,k.kaynak);
  stats.models=models.size;
  const base=basePath?girdiAl(basePath):null;
  const seen=new Set(), states=new Set();
  let deadline=false;
  const start=Date.now();
  try {
    const previous=base?machines(base.kok,base.dosyalar.filter(f=>k.kaynak.includes(f))):null;
    for (const [index,p] of plans.slice(0,4).entries()) {
      const {module,className,method,read,factory}=p;
      const api={className,method,read,factory};
      const key=className+"."+method;
      const count=Math.min(plans.length,4);
      const quota=Math.min(1400,Math.floor(budget/count)+Number(index<budget%count));
      if (!quota||deadline) break;
      stats.attempted++;
      async function run(root,rows) {
        if (deadline || (deadline=Date.now()-start>45000)) return [];
        // Load a separate fixture only as a seed in its own sandbox. Both
        // versions later receive identical data, never each other's module.
        const tasks=rows.map(trace=>({modul:trace ? module : p.factoryModule??module,workflow:{...api,trace}}));
        const r=await cagrilariYurut(root,tasks,{parti:48,zamanAsimiMs:3500,maxFailures:1});
        stats.workers+=r.surecSayisi??0;
        if (r.interrupted || r.sonuc?.some(x=>x?.zamanAsimi||x?.cokme)) {deadline=true;return [];}
        return (r.sonuc??[]).map(x=>x?.sample);
      }
      const single=async t=>(await run(g.kok,[t]))[0];
      const commands=await single(undefined);
      if (!validBatch(commands)) {stats.unsupported++;continue;}
      const other=base?.dosyalar.includes(module)?base.kok:null;
      if (base&&!other) stats.unsupported++;
      const policy=retryContract(g.kok,k,p);
      const tx=!p.factoryModule&&policies.find(x=>x.kind==="atomic" && x.className===className &&
        x.method===method && x.module===module && x.factory===factory);
      // Existing transaction witnesses count only once.
      const atomic=tx&&/^(?:(?:a|each|every|the) )?(?:batches|batch|transaction|transactions) (?:are atomic|is atomic|commits? together or leaves? (?:the )?(?:state|workspace|store|ledger|database) unchanged)[.!]?$/i.test(tx.clause)&&!confirmed.some(x=>x.fonksiyon===key && x.denetim==="transaction.atomic")?
        {site:tx.source,quote:tx.quote}:null;
      const ai=await suggest(commands,stats.attempted===1?{url,offline,seed}:{});
      stats.ai.push(ai.stats);
      const rows=generateTraces({commands,models,previous,policy,views:views(g.kok,k,p,commands),seed,ai:ai.traces,limit:quota});
      const ctx={policy,atomic,run:single};
      // Reserve a bounded tail for setup failures that occur on only one side.
      // Test that very setup as a batch, with no poisoned state carried forward.
      const recovery=new Map();
      const reserve=other?Math.floor(quota/12):0;
      rows.splice(quota-reserve);
      for (let i=0;i<rows.length&&!deadline;) {
        const part=rows.slice(i,i+48);
        i+=part.length;
        const after=await run(g.kok,part);
        const before=other?await run(other,part):[];
        for (const [j,t] of part.entries()) {
          const a=before[j],b=after[j];
          if (other && recovery.size<reserve && t.setup.length &&
              ((a?.blocked && valid(b)) || (valid(a) && b?.blocked) ||
               (valid(a) && valid(b) && !equal(a.prior,b.prior)))) {
            const input=JSON.stringify(t.setup);
            if (!recovery.has(input)) {
              recovery.set(input,true);
              rows.push({setup:[],batch:t.setup,source:"localize"});
            }
          }
          const src=stats.sources[t.source]??={generated:0,observed:0,compared:0};
          stats.generated++;src.generated++;
          if (!valid(b)) {
            if (b?.blocked) stats.blocked++; else stats.unknown++;
            continue;
          }
          stats.observed++;src.observed++;
          if (b.result.ok) stats.returned++;
          states.add(hash(b.post));
          const grounded=t.source==="receipt"&&policy||t.source==="rollback"&&atomic;
          const id=JSON.stringify([module,key,t.source]);
          const event={module,...api,...(p.factoryModule?{factoryModule:p.factoryModule}:{}),site:p.site,trace:t,after:b};
          if (grounded&&!seen.has(id)) {
            const proof=await oracle(t,b,ctx);
            if (proof) {
              const again=await single(t);
              if (equal(again,b) && equal(proof,await oracle(t,again,ctx))) {
                seen.add(id);
                stats.confirmed++;
                out.events.push({...event,proof,verdict:"CONTRADICTED",runs:2});
                out.confirmed.push({denetim:"workflow."+proof.kind,fonksiyon:key,dosya:p.type.dosya,
                  kodSatiri:p.type.satir,entrypoint:module,ozellik:proof.policy.quote,
                  belgeKaynagi:proof.policy.site,yenidenUretim:"2/2",test:p.site,
                  karsiOrnek:{girdi:t,beklenen:proof.expected,gozlenen:proof.actual,kategori:"workflow."+proof.kind}});
              } else stats.unstable++;
            }
          }
          if (!valid(a)) continue;
          if (!equal(a.prior,b.prior)) {stats.priorMismatch++; continue;}
          stats.compared++;src.compared++;
          if (!a.result.ok&&!b.result.ok) stats.bothRejected++;
          if (a.result.ok&&b.result.ok) stats.bothReturned++;
          if (equal(a,b)) continue;
          const symptom=JSON.stringify([module,key,signature(t,a,b)]);
          if (seen.has(symptom)) {stats.grouped++;continue;}
          if (stats.differences+stats.unstable>=48) {stats.unreplayed++;continue;}
          const rb=await single(t), ra=(await run(other,[t]))[0];
          if (!equal(rb,b)||!equal(ra,a)) {stats.unstable++;continue;}
          seen.add(symptom);
          stats.differences++;
          out.events.push({...event,before:a,firstChange:firstChange(a,b),
            evidence:"REPRODUCED_CHANGE",verdict:"UNVERIFIED",runsPerVersion:2});
        }
      }
    }
    stats.distinctStates=states.size;
    stats.interrupted=deadline;
    stats.unpaired=base?stats.generated-stats.compared:0;
    return out;
  } finally {
    if (base) rmSync(base.geciciKlasor,{recursive:true,force:true});
  }
}
