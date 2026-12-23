import test from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { kesfet } from "../src/tarama/kesif.mjs";
import { roundTrips } from "../src/tarama/roundtrip.mjs";
import { yetenek } from "../src/tarama/kum-havuzu.mjs";

async function run(t,body,limit=32,code="return s.trim()") {
  const root = mkdtempSync(join(tmpdir(),"roundtrip-"));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const files = ["codec.mjs","codec.test.mjs"];
  writeFileSync(join(root,files[0]),"let n=0; export const pack = x => x; export function unpack(s){"+code+"}");
  writeFileSync(join(root,files[1]),`
    import test from 'node:test';
    import a from 'node:assert/strict';
    import {pack as f,unpack as g} from './codec.mjs';
    ${body}
  `);
  return roundTrips(root,kesfet(root,files),limit);
}
const dynamic = {skip:!yetenek().dinamik};
test("an explicitly quantified round trip generates bounded probes",dynamic,async t=>{
  const result = await run(t,`test("g(f(x)) === x for all ASCII strings",()=>{
    const x="ok";
    a.deepEqual(g(f(x)), x);
  })`,3);
  assert.deepEqual(result.records.map(r=>r.karar),["gecti","gecti","hata"]);
  assert.equal(result.confirmed[0].karsiOrnek.girdi," ");
  assert.equal(result.confirmed[0].yenidenUretim,"4/4");
  assert.equal(result.workers,2);
});
test("other accepted inputs alone cannot extend a property",dynamic,async t=>{
  const result = await run(t,`
    a.strictEqual(g(f('ok')), 'ok');
    a.strictEqual(f(' '),' ');
  `);
  assert.equal(result.confirmed.length,0);
  assert.equal(result.review.length,1);
  assert.equal(result.records[1].karar,"belirsiz");
});
test("state-dependent failures require independent replay",dynamic,async t=>{
  const result = await run(t,`
    for (const x of ['one','two']) { a.equal(g(f(x)),x); }
  `,32,"return ++n > 2 ? 'broken' : s");
  assert.equal(result.confirmed.length,0);
  assert.equal(result.review[0].yenidenUretim,"2/4");
  assert.equal(result.records[1].karar,"belirsiz");
});
test("shadowed, skipped, unrelated, and unbound assertions are ignored",async t=>{
  const result = await run(t,`
    test("shadow",()=>{ const f = x=>x; a.equal(g(f(' ')),' '); });
    test.skip("skipped",()=>a.equal(g(f(' ')),' '));
    a.equal(g(f(' ')),'');
    unknown.equal(g(f(' ')),' ');
  `);
  assert.deepEqual(result,{records:[],confirmed:[],review:[],workers:0});
});
test("exceptions consume budget without being labelled failures",async t=>{
  const result = await run(t,`
    for (const x of ['one','two']) { a.equal(g(f(x)),x); }
  `,1,"throw Error('unsupported')");
  assert.deepEqual(result.records.map(r=>r.karar),["belirsiz"]);
  assert.equal(result.confirmed.length,0);
});
