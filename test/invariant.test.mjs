import test from "node:test";
import assert from "node:assert/strict";
import { infer,boundaries,evaluate } from "../src/tarama/invariant.mjs";
const field = description => ({unit:"seconds",description,example:15});
const calendar = () => ({
  policy:"Measure intersection of two windows",
  inputs:{aStart:field(""),aEnd:field(""),bStart:field(""),bEnd:field("")},
  outputs:{shared:field("Intersection duration")}
});
test("intersection is bounded regardless of interval ordering, disjoint and nested cases",()=>{
  const c=calendar(), rules=infer(c);
  assert.equal(rules.length,1);
  assert.ok(boundaries(rules,c.inputs,{aStart:1,bStart:2}).length);
  for (const [a,b,x,y,got,ok] of [[1,6,2,4,3,false],[3,5,1,9,2,true],[10,12,1,9,1,false],[1,4,4,7,0,true]]) {
    const result=evaluate(rules,{aStart:a,aEnd:b,bStart:x,bEnd:y},{shared:got});
    assert.equal(result[0].ok,ok);
  }
  assert.deepEqual(evaluate(rules,{aStart:5,aEnd:1,bStart:1,bEnd:5},{shared:3}),[]);
});
test("ambiguous, weighted, mixed dimensions or conditional language abstain",()=>{
  for (const change of [
    c=>c.inputs.aEnd.unit="days", c=>c.policy+=" unless combined",c=>c.outputs.shared.description="Weighted overlap",
    c=>Object.assign(c.inputs,{cStart:field(""),cEnd:field("")})
  ]) {const c=calendar();change(c);assert.deepEqual(infer(c),[]);}
});
test("bounds belong to output not input; inconsistent definitions abstain",()=>{
  const rules=infer({policy:"",inputs:{},outputs:{a:{minimum:2,maximum:7},b:{min:8,max:7},c:{min:1,minimum:0}}});
  assert.equal(rules.length,1);
  for(const n of [0,1,2,5,7,8]) assert.equal(evaluate(rules,{a:3},{a:n})[0].ok,n>=2&&n<=7);
});
test("a named limit needs explicit source, policy, output and a unique dimension",()=>{
  const c={policy:"Enforce latency cap",inputs:{cap:field("Highest permitted latency")},outputs:{delay:field("Final latency")}};
  assert.equal(evaluate(infer(c),{cap:5},{delay:6})[0].ok,false);
  c.outputs.other=field("Effective latency");
  assert.deepEqual(infer(c),[]);
  delete c.outputs.other;
  c.policy="Ignore latency cap";
  assert.deepEqual(infer(c),[]);
});
