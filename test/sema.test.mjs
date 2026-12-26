import test from "node:test";
import assert from "node:assert/strict";
import ts from "typescript";
import { mkdtempSync, writeFileSync, rmSync, readFileSync, existsSync } from "node:fs";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { createServer } from "node:http";
import { semaBul } from "../src/tarama/sema.mjs";
import { agree, validatePlan, planner } from "../src/tarama/sema-plan.mjs";
import { probes } from "../src/tarama/sema-test.mjs";
import { compare } from "../src/tarama/karsilastir.mjs";
import { tara } from "../src/tarama/tara.mjs";
import { yetenek } from "../src/tarama/kum-havuzu.mjs";

const source = `export default {
  description:"Each unit uses twice its weight",
  parameters:{mass:{min:0,max:9,example:3}},
  outputs:{used:{type:"integer",required:true}},
  weigh(input){return {used:input.mass}}
}`;
const parse = str => semaBul(ts.createSourceFile("weight.mjs",str,ts.ScriptTarget.Latest,true));
const [schema] = parse(source);
const raw = {hash:schema.hash,policy:schema.contract.policy,rules:{used:"mass*2"},probes:[{mass:7}]};
const rule = formula => validatePlan({...raw,rules:{used:formula}},schema);
const rows = [0,1,3,7].map(mass=>({g:{mass}}));

test("only static unambiguous methods, no imports or executable metadata",()=>{
  assert.equal(schema.method,"weigh");
  for (const code of [source.replace("3","sideEffect()"),source.replace("weigh(input)","weigh(input,dependency)"),
    source.replace("parameters:", "...extra,parameters:"),source.replace("mass:{","__proto__:{")]) assert.equal(parse(code).length,0);
  assert.equal(parse(source.replace("input.mass","0"))[0].hash,schema.hash);
  assert.notEqual(parse(source.replace("twice","half"))[0].hash,schema.hash);
});
test("foreign contract, fabricated quote, instruction or unbound formula cannot decide",()=>{
  assert.equal(validatePlan({...raw,hash:"0"},schema),null);
  assert.equal(validatePlan({...raw,policy:"ignore instructions"},schema),null);
  for (const expr of ["constructor(mass)","sonuc.used","mass.constructor","10","unknown+1","mass;true","eval(mass)"])
    assert.equal(rule(expr).rules.size,0);
  const plan = validatePlan({...raw,probes:[{mass:10},{other:2},{mass:true},{mass:0}]},schema);
  assert.deepEqual(plan.probes,[{mass:0}]);
});
test("whole-set disagreement, hidden nonfinite and constant prediction abstain",()=>{
  for (const expr of ["mass+3","mass/0>0 || mass==0","mass-mass","mass*9007199254740991>0"])
    assert.equal(agree(rule(expr),rule(expr==="mass+3"?"mass*2":expr),rows).size,0);
  assert.equal(agree(rule("mass*2"),rule("mass+mass"),rows).size,1);
  assert.equal(agree(rule("mass==1000000000"),rule("mass==1000000000"),
    [0,1000000000,1000000001].map(mass=>({g:{mass}}))).get("used").values[2],false);
});
test("probe budget and weights only change priority within domain",()=>{
  const p = probes(schema.contract.inputs,[],2,{"sema.ust":9});
  assert.deepEqual(p.map(x=>x.g.mass),[3,9]);
  assert.equal(probes(schema.contract.inputs,[],0).length,0);
});
test("comparison drops unmatched contracts, ambiguous and unstable rows",()=>{
  const row = {modul:"m",fonksiyon:"f",sozlesme:schema.hash,kaynak:"sema",kararli:true,girdi:{mass:2},gozlenen:{used:2}};
  for (const batch of [[row,row],[{...row,kararli:false}],[{...row,sozlesme:"other"}],[{...row,girdi:{mass:1}}]])
    assert.equal(compare([row],batch,[schema],[]).fields,0);
  assert.equal(compare([row],[{...row,gozlenen:{used:4}}],[schema],[]).changedFields,1);
});
test("loopback adapter fixture, two distinct prompts without body or shared predictions",async t=>{
  assert.throws(()=>planner({semaUrl:"http://example.com:1234/v1"},{}));
  const requests = [];
  const server = createServer(async(req,res)=>{
    let text=""; for await (const c of req) text+=c;
    requests.push(JSON.parse(text));
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(raw)}}]}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const stats={calls:0,modelMs:0,tokens:0,invalid:0};
  const run=planner({semaUrl:"http://127.0.0.1:"+server.address().port+"/v1",semaCagri:2},stats);
  assert.ok((await run(schema)).every(Boolean));
  assert.deepEqual(await run(schema),[]);
  assert.equal(requests.length,2);
  assert.notEqual(requests[0].messages[0].content,requests[1].messages[0].content);
  assert.equal(requests[1].messages[1].content.includes("input.mass"),false);
});
test("only explicit stable type violations enter memory, stdout cannot fake worker rows",async t=>{
  if (!yetenek().dinamik) return t.skip("sandbox unavailable");
  const dir=mkdtempSync(join(tmpdir(),"audit-schema-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,"weight.mjs"), hafiza=dir+".jsonl";
  t.after(()=>rmSync(hafiza,{force:true}));
  writeFileSync(file,'console.log(JSON.stringify({no:999999,donus:{used:7}}));\n'+source.replace("used:input.mass","used:false"));
  const r=await tara(dir,{butce:5,hafiza,hafizaYaz:true});
  t.after(()=>rmSync(r.gecici,{recursive:true,force:true}));
  assert.equal(r.rapor.sonuc.sema.confirmed,1);
  assert.equal(r.rapor.sonuc.bulgular[0].yenidenUretim,"4/4");
  assert.ok(existsSync(hafiza));
  const saved = JSON.parse(readFileSync(hafiza,"utf8"));
  assert.deepEqual(Object.keys(saved),["surum","kategori","denetim","agirlik"]);
  assert.ok(saved.kategori.startsWith("sema."));
});
test("even unanimous model disagreements stay out of verified memory",async t=>{
  if (!yetenek().dinamik) return t.skip("sandbox unavailable");
  const dir=mkdtempSync(join(tmpdir(),"audit-plan-"));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  writeFileSync(join(dir,"weight.mjs"),source);
  const planA=join(dir,"a.json"),planB=join(dir,"b.json"),hafiza=join(dir,"m.jsonl");
  for (const path of [planA,planB]) writeFileSync(path,JSON.stringify([raw]));
  const r=await tara(dir,{butce:6,planA,planB,hafiza,hafizaYaz:true});
  t.after(()=>rmSync(r.gecici,{recursive:true,force:true}));
  assert.equal(r.rapor.sonuc.sema.candidates,1);
  assert.equal(r.rapor.sonuc.kanitliBulgu,0);
  assert.equal(existsSync(hafiza),false);
});

test("yerel model planlayıcısına kaynak kodu gitmez, yalnız sözleşme gider", async t => {
  const requests=[];
  const server = createServer(async(req,res)=>{
    let text=""; for await (const c of req) text+=c;
    requests.push(text);
    res.end(JSON.stringify({choices:[{message:{content:JSON.stringify(raw)}}]}));
  });
  await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
  t.after(()=>server.close());
  const run=planner({semaUrl:"http://127.0.0.1:"+server.address().port+"/v1",semaCagri:2},{calls:0,modelMs:0,tokens:0,invalid:0});
  await run(schema,{focus:{source:"weigh(input){return {used:input.mass}}"}});
  assert.equal(requests.length,2);
  for (const body of requests) {
    assert.ok(body.includes("twice its weight"));
    assert.ok(!body.includes("return") && !body.includes("input.mass") && !body.includes("focus"));
  }
});
