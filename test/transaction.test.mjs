import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync,writeFileSync,rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { discover, transactions } from "../src/tarama/transaction.mjs";
import { kesfet } from "../src/tarama/kesif.mjs";
import { yetenek } from "../src/tarama/kum-havuzu.mjs";

function sample(t,policy,broken=false) {
  const root=mkdtempSync(join(tmpdir(),"orders-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const files={
    "README.md":policy,
    "index.mjs":`
      export const seed=()=>[{n:1},{n:3}];
      export class Ledger {
        value=0;
        getState(){ return {value:this.value} }
        async post(entries) {
          const rows=${broken?"entries":"structuredClone(entries)"};
          await Promise.resolve();
          let sum=this.value;
          for (const item of rows) {
            if (!item?.n) throw Error("invalid");
            sum+=item.n;
            ${broken?"this.value=sum;":""}
          }
          this.value=sum;
        }
      }`,
    "index.test.mjs":`import {Ledger as L, seed} from './index.mjs';
      import test from 'node:test';
      test("setup",async()=>{ const instance=new L(); await instance.post(seed()); });`
  };
  for (const [name,body] of Object.entries(files)) writeFileSync(join(root,name),body);
  const k=kesfet(root,Object.keys(files));
  return {root,plans:discover(root,k)};
}
test("API promise must be positive and bound to the exercised method",t=>{
  for (const doc of ["Ledger.post accepts batches. File writes are atomic.","Elsewhere.post is atomic.","Ledger.post is not atomic.","Ledger.post may be atomic."])
    assert.equal(sample(t,doc).plans.length,0);
});
for (const broken of [true,false]) test("new processes, snapshot capture and atomicity "+broken,async t=>{
  if (!yetenek().dinamik) return t.skip("sandbox unavailable");
  const {root,plans}=sample(t,"Ledger.post is atomic. It copies input immediately.",broken);
  assert.equal(plans.length,2);
  const result=await transactions(root,plans);
  assert.equal(result.workers,4);
  assert.equal(result.confirmed.length,broken?2:0);
  assert.ok(result.records.every(r=>r.karar===(broken?"hata":"gecti")));
});

test("attempt counter alone cannot establish a rejected commit",async t=>{
  if (!yetenek().dinamik) return t.skip("sandbox unavailable");
  const {root,plans}=sample(t,"Ledger.post is atomic. An approve callback must return true to commit.");
  writeFileSync(join(root,"index.mjs"),`
    export const seed=()=>[{n:1}];
    export class Ledger {
      attempts=0; value=0;
      getState(){return {attempts:this.attempts,value:this.value}}
      async post(rows,opts={}) {
        this.attempts++;
        if (rows.includes(null) || (opts.approve && !await opts.approve())) throw Error();
        this.value+=rows[0].n;
      }
    }`);
  assert.equal(plans.length,2);
  const result=await transactions(root,plans);
  assert.equal(result.confirmed.length,0);
  assert.ok(result.records.every(x=>x.karar==="belirsiz"));
});
