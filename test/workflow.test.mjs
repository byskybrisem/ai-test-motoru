import test from "node:test";
import assert from "node:assert/strict";
import {join} from "node:path";
import {tmpdir} from "node:os";
import {mkdirSync,mkdtempSync,readFileSync,writeFileSync,rmSync} from "node:fs";
import {spawnSync} from "node:child_process";
import {yetenek} from "../src/tarama/kum-havuzu.mjs";
import {workflows} from "../src/tarama/workflow.mjs";
import {generateTraces,retryContract} from "../src/tarama/workflow-generate.mjs";
import {machines,graphTraces} from "../src/tarama/workflow-model.mjs";
import {kesfet} from "../src/tarama/kesif.mjs";

const doc="Register.apply accepts an array. Use requestId for retries of identical requests. A retry returns the original receipt.";
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),"stock-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const files=["index.mjs","sample.test.mjs","README.md"];
  function build(name,{bug=false,ref=false,error=false,loss=false,docs=doc}={}) {
    const root=join(dir,name);
    mkdirSync(root);
    writeFileSync(join(root,files[0]),`
      export const initial=()=>[{key:"q",op:"add",n:8},{key:"q",op:"take",n:2}];
      export class Register {
        value=0;
        snapshot() {return {stock:this.value${loss?",stamp:NaN":""}}}
        async apply(batch,{requestId}={}) {
          if(requestId && this.memo) return this.memo;
          let v=this.value;
          for (const {op,n} of batch) {
            if (!Number.isSafeInteger(n)||n<0) throw Error("bad");
            if (op==="add") v+=n;
            else if (op==="take" && n<=v) v-=${bug?"n===3?4:n":"n"};
            else throw Error("invalid");
          }
          this.value=v;
          const receipt={total:v,label:"İşlem"${error?",ok:false":""}};
          if(requestId) this.memo=${ref?"receipt":"structuredClone(receipt)"};
          return receipt;
        }
      }
      export function report(store,q) { return store.snapshot().stock; }`);
    writeFileSync(join(root,files[1]),`
      import {Register,initial,report} from "./index.mjs";
      const r=new Register();
      await r.apply(initial());
      report(r,{format:"summary"});`);
    writeFileSync(join(root,files[2]),"# Register\n\n"+docs);
    return {kok:root,dosyalar:files};
  }
  return {dir,build};
}
function scan(target,base,budget=180) {
  const k=kesfet(target.kok,target.dosyalar);
  return workflows(target,k,{seed:17,budget,basePath:base?.kok,policies:[],confirmed:[]});
}
const dynamic={skip:!yetenek().dinamik};
test("readable transition model is data only, including unfamiliar action names",t=>{
  const {dir}=fixture(t);
  writeFileSync(join(dir,"def.js"),`
    throw Error("must never import");
    export default {kind:"f",initial:"unpaid",transitions:{
      settle:{from:["unpaid"],to:"paid"}, reverse:{from:"paid",to:"closed"}
    }};`);
  const m=machines(dir,["def.js"]);
  const commands=[{id:"p",type:"f",event:"init"},{id:"p",event:"settle",version:1}];
  const [edge]=graphTraces(m,commands);
  assert.deepEqual(edge.batch,[{id:"p",event:"reverse",version:2}]);
  assert.equal(edge.site.satir,4);
  const generate=()=>generateTraces({commands,models:m,views:[],ai:[],seed:5,limit:10});
  assert.deepEqual(generate(),generate());
  assert.equal(generate().length,10);
});
test("opt-in retry guarantee must be scoped to the method",t=>{
  const {build}=fixture(t);
  for (const [i,d] of [doc,"Other."+doc,doc+" Unless expired.",doc+"\n\n"+doc].entries()) {
    const g=build(String(i),{docs:d});
    const promise=retryContract(g.kok,{belgeler:["README.md"]},{className:"Register",method:"apply"});
    if (i===0) assert.equal(promise.site.satir,3);
    else assert.equal(promise,null);
  }
});
test("controlled receipt perturbation is replayed with an unmodified twin",dynamic,async t=>{
  const {build}=fixture(t);
  const r=await scan(build("alias",{ref:true}));
  assert.equal(r.confirmed.length,1);
  const [proof]=r.events;
  assert.equal(proof.verdict,"CONTRADICTED");
  assert.deepEqual(proof.proof.control.retry,proof.proof.control.result);
  assert.notEqual(proof.after.retry.value.total,proof.after.result.value.total);
  for (const [name,opts] of [["clone",{}],["error",{ref:true,error:true}],["unsupported",{ref:true,docs:"Register.apply accepts an array."}]]){
    const clean=await scan(build(name,opts));
    assert.equal(clean.confirmed.length,0);
  }
});
test("lossy state or zero budget cannot yield evidence",dynamic,async t=>{
  const {build}=fixture(t);
  const g=build("nan",{loss:true});
  const r=await scan(g);
  assert.equal(r.stats.observed,0);
  assert.equal(r.events.length,0);
  assert.equal((await scan(g,null,0)).stats.workers,0);
});
test("CLI preserves pre-state and separates changes from violations and static mode",dynamic,t=>{
  const {dir,build}=fixture(t);
  const old=build("old"), next=build("next",{bug:true});
  const base=old.kok;
  function run(target,name,...args) {
    const path=join(dir,name);
    const r=spawnSync(process.execPath,["cli.mjs","scan",target.kok,"--base",base,"--butce","320","--cikti",path,...args],
      {encoding:"utf8",timeout:30000});
    assert.equal(r.status,0,r.stderr);
    const read=file=>JSON.parse(readFileSync(join(path,file),"utf8"));
    return {report:read("rapor.json"),...read("workflow.json")};
  }
  const {events,report,stats}=run(next,"paired");
  assert.ok(stats.differences>0);
  assert.equal(stats.confirmed,0);
  assert.ok(stats.generated+report.sonuc.senaryo+report.delta.generated<=320);
  for (const e of events) {
    assert.equal(e.verdict,"UNVERIFIED");
    assert.equal(e.runsPerVersion,2);
    assert.deepEqual(e.before.prior,e.after.prior);
    assert.notDeepEqual(e.before,e.after);
  }
  const neutral=run(old,"same");
  assert.equal(neutral.stats.differences,0);
  assert.ok(neutral.stats.sources.view.compared>0);
  const fixed=run(next,"static","--yalniz-statik");
  assert.equal(fixed.stats,null);
  assert.deepEqual(fixed.events,[]);
});

test("a factory imported from another module only contributes input data",dynamic,async t=>{
  const {build}=fixture(t);
  const a=build("split"), b=build("candidate",{bug:true});
  for (const g of [a,b]) {
    g.dosyalar.push("examples.mjs");
    writeFileSync(join(g.kok,"examples.mjs"),g===a?
      'export function commands(){throw Error("base factory must never run")}' :
      'export const commands=()=>[{op:"add",n:6},{op:"take",n:3}];');
    writeFileSync(join(g.kok,"sample.test.mjs"),`
      import { Register as Stock } from "./index.mjs";
      import { commands as fixture } from "./examples.mjs";
      const instance=new Stock();
      await instance.apply(fixture());`);
  }
  const r=await scan(b,a,42);
  assert.equal(r.stats.sources.example.compared,1);
  const hit=r.events.find(e=>e.trace.setup.length===0 && e.trace.batch.length===2 && e.trace.batch[1].n===3);
  assert.equal(hit.factoryModule,"examples.mjs");
  assert.equal(hit.module,"index.mjs");
  assert.equal(hit.before.post.stock,3);
  assert.equal(hit.after.post.stock,2);
  assert.equal(hit.verdict,"UNVERIFIED");
});
