import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,rmSync} from "node:fs";
import {join} from "node:path";
import {fileURLToPath} from "node:url";
import {kesfet} from "../src/tarama/kesif.mjs";
import {seeds} from "../src/tarama/transaction.mjs";
import {views} from "../src/tarama/workflow-views.mjs";

function fixture(t,api,tests,commands=[]) {
  const root=mkdtempSync(fileURLToPath(new URL("./views-",import.meta.url)));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const files={
    "core.mjs":"export class Dock { snapshot(){} async apply(rows){} } export const init=()=>[];",
    "api.mjs":`export {Dock,init} from './core.mjs';\n${api}\nthrow Error("must not execute");`,
    "api.test.ts":`import {Dock as D,init,lookup as inspect} from './api.mjs';
async function ready(){const item=new D(); await item.apply(init()); return item;}
${tests}`
  };
  for (const [name,text] of Object.entries(files)) writeFileSync(join(root,name),text);
  const k=kesfet(root,Object.keys(files)),[plan]=seeds(root,k);
  assert.ok(plan);
  return views(root,k,plan,commands);
}

test("named aliases, local helper and independent switch provenance",t=>{
  const out=fixture(t,`function read(item,q){
    switch(item.mode){case "wrong": break}
    switch(q.mode){
      case "sum": return item.total();
      case "unit": return item.get(q.owner,q.sku);
      case "room": return item.find(q.room);
    }
  }
  export {read as lookup};`,`const item=await ready();
  const alias=inspect;
  const request={mode:"sum"} as const;
  alias(item,request);
  const other=[{room:"vault"}];`,
    [{owner:"a",sku:7},{owner:"b",sku:8}]);
  assert.deepEqual(out[0],{name:"lookup",args:{mode:"sum"},site:{dosya:"api.test.ts",satir:6}});
  assert.ok(out.some(v=>v.args.mode==="unit" && v.args.owner==="a" && v.args.sku===7 &&
    v.site.dosya==="api.mjs" && v.site.satir===6));
  assert.ok(out.some(v=>v.args.mode==="unit" && v.args.owner==="b" && v.args.sku===8));
  assert.ok(out.some(v=>v.args.mode==="room" && v.args.room==="vault"));
  assert.ok(!out.some(v=>v.args.mode==="wrong"));
  assert.deepEqual(out,JSON.parse(JSON.stringify(out)));
});

test("unrelated receivers, promises, shadowing and executable arguments are not evidence",t=>{
  const out=fixture(t,`export function lookup(item,q){switch(q.mode){case "x":return item.x}}`,
    `import {Dock as Other,lookup as elsewhere} from './core.mjs';
    const item=new D();
    inspect(new Other(),{mode:"wrong"});
    inspect(ready(),{mode:"promise"});
    elsewhere(item,{mode:"other"});
    function shadow(inspect){inspect(item,{mode:"fake"})}
    function wrong(item){inspect(item,{mode:"shadow"})}
    inspect(item,{get mode(){throw Error()}});
    inspect(item,{mode:Date.now()});
    inspect(item,{__proto__:{secret:1}});
    inspect(item,{...dynamic});
    inspect(item,["a"]);
    inspect(item,{x:1e999});
    `);
  assert.deepEqual(out,[]);
});

test("destructured dispatch and argument literals stay bounded and deterministic",t=>{
  const cases=Array.from({length:200},(_,i)=>"case "+i+":return subject.get(code)").join(";\n");
  const out=fixture(t,`export const lookup=(subject,{op:k,code})=>{switch(k){${cases}}}`,
    `const fresh=async()=>new D();
    inspect(await fresh(),{op:-1,options:["x",true,null]});`,[{payload:{code:"live"}}]);
  assert.equal(out.length,128);
  assert.equal(new Set(out.map(v=>v.args.op)).size,128);
  assert.deepEqual(out[0].args,{op:-1,options:["x",true,null]});
  assert.deepEqual(out[1].args,{op:0,code:"live"});
});

test("const request unpacking through a wrapper and local dispatch preserve case bindings",t=>{
  const out=fixture(t,`function checked(value,label){if(!value) throw Error(label); return value}
  function routeBy(zone,sku){
    switch(zone){case "island": return sku;}
  }
  function unrelated(row){switch(row.zone){case "noise":return 1}}
  const fallback=kind=>{switch(kind){case "detail":return 1}}
  export function lookup(item,input){
    const {view:kind="full",zone,sku}=checked(input,"query");
    const {view:other}=checked(item,"subject");
    switch(other){case "noise":return 0}
    switch(kind){
      case "grid":return routeBy(zone,sku);
      case "full":return unrelated(item);
      default:return fallback(kind);
    }
  }`,`inspect(await ready(),{view:"full"});`,[{sku:"in-use"}]);
  assert.ok(out.some(v=>v.args.view==="grid" && v.args.zone==="island" &&
    v.args.sku==="in-use" && v.site.dosya==="api.mjs" && v.site.satir===4));
  assert.ok(out.some(v=>v.args.view==="detail"));
  assert.ok(!out.some(v=>JSON.stringify(v.args).includes("noise")));
});

test("recursive local dispatch is bounded and keeps the original request",t=>{
  const out=fixture(t,`function again(req) {
    switch(req.bucket){case "east":return again(req);}
  }
  export function lookup(item,input){
    const {mode}=input;
    switch(mode){case "regional": return again(input)}
  }`,`inspect(new D(),{mode:"all"});`);
  assert.ok(out.some(v=>v.args.mode==="regional" && v.args.bucket==="east"));
  assert.equal(out.length,3);
});
