import * as fc from "fast-check";
import {graphTraces,contexts} from "./workflow-model.mjs";
import {readFileSync} from "node:fs";
import {join} from "node:path";

export function validBatch(batch) {
  if (!Array.isArray(batch)||!batch.length||batch.length>64||JSON.stringify(batch).length>16000) return false;
  return batch.every(x=>x && typeof x==="object" && !Array.isArray(x));
}
function *leaves(x,path=[]) {
  if (path.length>5) return;
  if (x && typeof x==="object") {
    for (const [key,v] of Object.entries(x).slice(0,40)) yield* leaves(v,[...path,key]);
  } else if (typeof x==="boolean"||Number.isSafeInteger(x)||typeof x==="string"&&x.length<100)
    yield {path,value:x};
}
function edit(op,{path},value) {
  const copy=structuredClone(op);
  const parent=path.slice(0,-1).reduce((x,k)=>x[k],copy);
  if (value===undefined) delete parent[path.at(-1)];
  else Object.defineProperty(parent,path.at(-1),{value,enumerable:true,writable:true,configurable:true});
  return copy;
}
function *mutations(commands,seed) {
  const all=commands.flatMap((op,i)=>Array.from(leaves(op),leaf=>({...leaf,i}))).slice(0,512);
  if (!all.length) return;
  const sorted=fc.sample(fc.shuffledSubarray(all,{minLength:all.length,maxLength:all.length}),{seed,numRuns:1})[0];
  const values=sorted.map(leaf=>{
    const v=leaf.value;
    const peers=all.filter(x=>x.path.at(-1)===leaf.path.at(-1)&&typeof x.value===typeof v).map(x=>x.value);
    const around=Number.isSafeInteger(v)?[v+1,v-1,0,1,-1,...all.map(x=>x.value).filter(Number.isSafeInteger)]
      :typeof v==="boolean"?[!v]:[...peers,"",v+"2"];
    return [...new Set([...around,undefined])].filter(x=>x!==v && (typeof x!=="number"||Number.isSafeInteger(x)));
  });
  for (let round=0;round<16;round++) {
    for (const [n,leaf] of sorted.entries()) {
      if (round>=values[n].length) continue;
      const {i,path}=leaf, step=edit(commands[i],leaf,values[n][round]);
      yield {setup:commands.slice(0,i),batch:[step],source:"boundary",path};
      // Mutations can be legal now but break a later operation. Keep the
      // dependency chain, and put the last operation in a separate batch.
      if (i+1<commands.length && round<3 && typeof leaf.value!=="string") {
        const chain=commands.slice(); chain[i]=step;
        // Compare complete suffixes even if they reject before the last operation.
        yield {setup:chain.slice(0,i),batch:chain.slice(i),source:"propagate",path};
      }
    }
  }
}
function *cuts(commands) {
  yield {setup:[],batch:commands,source:"example"};
  for (let i=0;i<commands.length;i++) {
    const setup=commands.slice(0,i), batch=[commands[i]];
    yield {setup,batch,source:"prefix"};
    yield {setup:[...setup,...batch],batch,source:"duplicate"};
    if (!i) continue;
    yield {setup,batch:commands.slice(i),source:"partition"};
    yield {setup:commands.slice(0,i-1),batch,source:"omit"};
    yield {setup:commands.slice(0,i-1),batch:[...batch,commands[i-1]],source:"swap"};
  }
}

// Omit an earlier prerequisite but retain the subsequent dependent command.
// Preserve intervening unrelated operations as part of the setup.
function *reissue(commands) {
  for (let i=0;i<commands.length;i++) {
    const item=commands[i];
    const ids=Object.keys(item).filter(k=>typeof item[k]==="string" && /(?:^id$|Id$|Key$|^key$)/.test(k));
    for (const id of ids) {
      const copy={...item,[id]:item[id]+"2"};
      // A second request for the same resources but with a fresh identity.
      yield {setup:commands.slice(0,i+1),batch:[copy],source:"reissue"};
      const follow=commands.slice(i+1).filter(c=>c[id]===item[id]).map(c=>({...c,[id]:copy[id]}));
      if (follow.length) yield {setup:commands,batch:[copy,...follow],source:"contention"};
    }
  }
}
function *interference(commands) {
  let left=32;
  for (let distance=2;distance<commands.length;distance++) {
    for (let i=distance;i<commands.length;i++) {
      const setup=commands.slice(0,i);
      if (left--<=0) return;
      setup.splice(i-distance,1);
      yield {setup,batch:[commands[i]],source:"dependency"};
    }
  }
}

export function retryContract(root,k,plan) {
  const matches=[];
  for (const path of k.belgeler.slice(0,40)) {
    const doc=readFileSync(join(root,path),"utf8");
    for (const {0:para,index} of doc.matchAll(/[^\n]+(?:\n(?!\s*\n)[^\n]+)*/g)) {
      if (para.length>2400) continue;
      const text=para.replaceAll("`","").replace(/\s+/g," ").trim();
      const owner=plan.className+"."+plan.method;
      if (!text.startsWith(owner+" ")&&!text.startsWith(owner+"(")) continue;
      const m=text.match(/(?:^|[.!?] )(?:Set|Use) (token|idempotencyKey|requestId) for retries of identical (?:command JSON|requests|batches|commands|payloads)\. (?:A successful retry|Each retry|A retry) returns the original (?:receipt|result|response)\./i);
      if (!m || /\b(?:unless|except|may|sometimes|not guaranteed|unsupported|if)\b/i.test(text)) continue;
      matches.push({option:m[1],quote:para,site:{dosya:path,satir:doc.slice(0,index).split("\n").length}});
    }
  }
  return matches.length===1?matches[0]:null;
}
function *checks(commands,policy) {
  for (const i of new Set([0,Math.floor(commands.length/2),commands.length-1])) {
    const setup=commands.slice(0,i),batch=commands.slice(i);
    if (policy) {
      const settings={[policy.option]:"TestRequest"};
      yield {setup,batch,settings,retry:true,corrupt:true,source:"receipt"};
    }
    yield {setup,batch:[...batch,null],source:"rollback"};
  }
}

export function generateTraces({commands,models,previous,views,policy,ai,seed,limit}) {
  const rows=[],seen=new Set();
  const graph=[];
  for (const step of graphTraces(models,commands)) {
    graph.push(step);
    if (graph.length>=Math.min(limit,384)) break;
  }
  const streams=[checks(commands,policy),cuts(commands),graph.values(),contexts(models,previous,commands,graph),
    views.map(view=>({setup:[],batch:commands,source:"view",view})).values(),
    mutations(commands,seed),interference(commands),reissue(commands),ai.values()];
  let attempts=0,bytes=0;
  while (streams.length&&rows.length<limit&&attempts++<4000) {
    const it=streams.shift(), row=it.next();
    if (row.done) continue;
    streams.push(it);
    const {setup,batch,settings,retry,corrupt,view}=row.value;
    const key=JSON.stringify([setup,batch,settings,retry,corrupt,view?.name,view?.args]);
    if (key.length>24000||seen.has(key)) continue;
    if ((bytes+=key.length)>12000000) break;
    seen.add(key);
    rows.push(row.value);
  }
  return rows;
}
