import test from "node:test";
import assert from "node:assert/strict";
import {mkdtempSync,writeFileSync,mkdirSync,rmSync,readFileSync} from "node:fs";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {spawnSync} from "node:child_process";
import {yetenek} from "../src/tarama/kum-havuzu.mjs";
import {generate} from "../src/tarama/generate.mjs";
import {changes} from "../src/tarama/delta.mjs";
import {girdiAl} from "../src/tarama/guvenli-ac.mjs";
import {impact} from "../src/tarama/impact.mjs";

function sample(t,ext="mjs") {
  const dir=mkdtempSync(join(tmpdir(),"changes-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const build=(name,fn,policy="price in minor units")=>{
    const path=join(dir,name);
    mkdirSync(path);
    writeFileSync(join(path,"helper."+ext),fn);
    writeFileSync(join(path,"relay."+ext),'export {value} from "./helper.'+ext+'"');
    writeFileSync(join(path,"order."+ext),`
      import {value as compute} from "./relay.${ext}";
      export default {policy:"${policy}",inputs:{n:{example:8,min:0,max:200}},
        outputs:{due:{type:"integer"}},quote(data${ext==="ts"?":{n:number}":""}){return {due:compute(data.n)}}}`);
    writeFileSync(join(path,"unused.mjs"),'export function constant(){return 2}');
    return path;
  };
  const base=build("base","export function value(n){return n*2}");
  function unpack(path) {
    const g=girdiAl(path);
    t.after(()=>rmSync(g.geciciKlasor,{recursive:true,force:true}));
    return g;
  }
  return {dir,base,build,unpack};
}
const opts={budget:32,seed:7,execute:true};
test("transitive dependency, direct call context and unaffected module",async t=>{
  const {base,build,unpack}=sample(t);
  const result=await changes(unpack(build("next","export function value(n){return n*3}")),base,{...opts,execute:false});
  const {report}=result.focus;
  assert.deepEqual(report.changed,["helper.mjs"]);
  assert.ok(!report.impacted.includes("unused.mjs"));
  const c=report.contexts.find(x=>x.focus.file==="order.mjs");
  assert.equal(c.calls[0].callee,"compute");
  assert.deepEqual(c.chain,["order.mjs","relay.mjs","helper.mjs"]);
  assert.equal(result.stats.generated,0);
});
test("fixed seed, constrained values, no output learned from source",()=>{
  const s={hash:"b5edb1be",contract:{inputs:{x:{min:-8,max:15,example:0},b:{example:true}}}};
  const gen=()=>generate(s,[],64,20,[50,-100,1]);
  assert.deepEqual(gen(),gen());
  assert.ok(gen().length>5 && gen().every(r=>r.g.x>=-8 && r.g.x<=15 && typeof r.g.b==="boolean"));
});
test("refactor, contract drift and nonrepeatable outputs cannot assert change",async t=>{
  if (!yetenek().dinamik) return t.skip("requires isolation");
  const {base,build,unpack}=sample(t);
  for(const [name,fn,policy] of [["refactor","export const value=x=>x+x"],["drift","export const value=x=>x*5","another policy"],["flaky","let i=0;export const value=x=>++i"]]){
    const result=await changes(unpack(build(name,fn,policy)),base,opts);
    assert.equal(result.events.length,0);
    if (name==="drift") assert.equal(result.stats.unsupported,1);
    if (name==="flaky") assert.equal(result.stats.compared,0);
  }
});
for(const ext of ["mjs","ts"]) test("CLI comparison is independent of fault verdict: "+ext,t=>{
  if (!yetenek().dinamik || (ext==="ts" && !process.features.typescript)) return t.skip("requires runtime");
  const {dir,base,build}=sample(t,ext);
  const path=build("next","export const value=n=>n*2+1");
  const out=join(dir,"report");
  const r=spawnSync(process.execPath,["cli.mjs","scan",path,"--base",base,"--butce","42","--cikti",out],{encoding:"utf8",timeout:30000});
  assert.equal(r.status,0,r.stderr);
  const report=JSON.parse(readFileSync(join(out,"rapor.json")));
  const [d]=JSON.parse(readFileSync(join(out,"delta.json")));
  assert.ok(d);
  assert.equal(d.before.due+1,d.after.due);
  assert.equal(d.verdict,"UNVERIFIED");
  assert.equal(report.sonuc.kanitliBulgu,0);
  assert.ok(report.sonuc.senaryo+report.delta.generated<=42);
});
test("minimum/maximum aliases also filter existing anchors and conflicting constraints",()=>{
  const field={example:10,minimum:5,maximum:100};
  const s={hash:"aa",contract:{inputs:{n:field}}};
  const run=()=>generate(s,[{g:{n:0}}],30,1);
  assert.ok(run().length>1 && run().every(r=>r.g.n>=5 && r.g.n<=100));
  field.min=6;
  assert.deepEqual(run(),[]);
  delete field.min;
  field.multipleOf=5;
  assert.ok(run().every(r=>r.g.n===10));
});
