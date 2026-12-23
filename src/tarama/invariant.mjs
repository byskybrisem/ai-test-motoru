// Build only necessary conditions. No model-supplied predicates and no formula
// copied from an implementation. All bindings refer to the same schema.
const words = s => typeof s==="string"
  ? s.replace(/([a-z])([A-Z])/g,"$1 $2").toLowerCase().match(/[a-z]+|[0-9]+/g) ?? [] : [];
const one = rows => rows.length===1 ? rows[0] : null;
const any = (tokens,options) => options.some(x=>tokens.includes(x));
const conditional = tokens => any(tokens,["if","unless","except","conditional","may","might","estimate","not","ignore","optional","before","sometimes","without","target","suggested","waived","approximately"]);
const units = new Set(["milliseconds","seconds","minutes","hours"]);
const roles = [["start","end"],["begin","end"],["from","to"],["in","out"],["open","close"]];

function overlapRules({inputs,outputs,policy,title}) {
  const rules=[];
  const context=words(policy+" "+title);
  if (!any(context,["intersection","overlap","overlapping"]) || conditional(context) ||
      any(context,["inclusive","rounded","round","weighted","cumulative","multiple","aggregate","overnight","cyclic"])) return rules;
  for (const [field,out] of Object.entries(outputs)) {
    const unit=out.unit;
    const desc=words(out.description);
    if (!units.has(unit) || conditional(desc) ||
        !any([...words(field),...desc],["intersection","overlap"]) ||
        any(desc,["adjusted","total","maximum","minimum","rounded","potential","weighted","buffered","tolerance"])) continue;
    const intervals=[];
    const ends=[...Object.entries(inputs).map(([k,v])=>({k,v,side:"input"})),
                ...Object.entries(outputs).map(([k,v])=>({k,v,side:"output"}))];
    for (const [start,spec] of Object.entries(inputs)) {
      if (spec.unit!==unit) continue;
      const tokens=words(start);
      const candidates=[];
      for (const [left,right] of roles) {
        const prefix=tokens.at(-1)===left ? tokens.slice(0,-1) :
          left==="start" && words(spec.description).at(-1)==="start" ? tokens : null;
        if (!prefix) continue;
        const key=[...prefix,right].join(" ");
        for (const e of ends)
          if (e.k!==field && e.v.unit===unit && words(e.k).join(" ")===key)
            candidates.push({start,end:e.k,side:e.side});
      }
      if (candidates.length>1) return [];
      if (candidates.length) intervals.push(candidates[0]);
    }
    if (intervals.length!==2 || new Set(intervals.flatMap(i=>[i.start,i.end])).size!==4) continue;
    rules.push({kind:"intersection",field,intervals,unit});
  }
  return rules;
}

function limits({inputs,outputs,policy}) {
  const rules=[];
  for (const [field,spec] of Object.entries(outputs)) {
    const lo=spec.min ?? spec.minimum, hi=spec.max ?? spec.maximum;
    if ((lo!==undefined && !Number.isFinite(lo)) || (hi!==undefined && !Number.isFinite(hi)) || lo>hi ||
        (spec.minimum!==undefined && spec.minimum!==lo) || (spec.maximum!==undefined && spec.maximum!==hi)) continue;
    if (lo!==undefined || hi!==undefined) rules.push({kind:"bounds",field,lo,hi});
  }
  const terms=words(policy);
  if (conditional(terms) || !any(terms,["apply","enforce","respect","maintain","observe","honor"])) return rules;
  for (const [k,spec] of Object.entries(inputs)) {
    const label=words(spec.description);
    if (!spec.unit || conditional(label) || !Number.isSafeInteger(spec.example)) continue;
    const noun=label.at(-1);
    const floor=any(label,["minimum","lowest","floor"]);
    const ceiling=any(label,["maximum","highest","ceiling","cap"]);
    if (floor===ceiling || !any(label,["allowed","permitted","mandatory","required","legal"])) continue;
    const names=floor?["floor","minimum"]:["cap","ceiling","maximum"];
    if (!any(words(k),names) || !terms.some((t,i)=>t===noun && any([terms[i-1],terms[i+1]],names))) continue;
    const matches=Object.entries(outputs).filter(([,v])=>{
      const desc=words(v.description);
      return v.unit===spec.unit && desc.at(-1)===noun && !conditional(desc) &&
        any(desc,["final","effective","actual","applied","resulting"]) && !any(desc,["initial","original","other","default","suggested","reference"]);
    });
    const output=one(matches);
    if (output) rules.push({kind:floor?"floor":"ceiling",field:output[0],limit:k,unit:spec.unit});
  }
  return rules;
}

export function infer(contract) {
  return [...limits(contract),...overlapRules(contract)];
}

// Align and separate endpoints. All patches are checked against declared ranges.
export function boundaries(rules,inputs,seed) {
  const patches=[];
  for (const rule of rules) {
    if (rule.limit) {
      const limit = inputs[rule.limit];
      for (const [name,v] of Object.entries(inputs)) {
        if (v.unit!==rule.unit || name===rule.limit || !Number.isSafeInteger(v.example)) continue;
        for (const offset of [0,-1,1]) {
          const x = seed[name]+offset;
          if (Number.isSafeInteger(x) && x >= (limit.min??0) && x <= (limit.max??Number.MAX_SAFE_INTEGER))
            patches.push({[rule.limit]:x});
        }
      }
    }
    if (rule.kind!=="intersection") continue;
    for (const [a,b] of [rule.intervals,rule.intervals.toReversed()]) {
      for (const offset of [0,-1,1]) {
        const x=seed[b.start]+offset;
        if (Number.isSafeInteger(x) && x>=(inputs[a.start].min??0) && x<=(inputs[a.start].max??Number.MAX_SAFE_INTEGER))
          patches.push({[a.start]:x});
      }
    }
  }
  return patches;
}
export function evaluate(rules,input,output) {
  const checks=[];
  for (const rule of rules) {
    const key=rule.field, got=output[key];
    if (!Number.isFinite(got)) continue;
    let lo=rule.lo, hi=rule.hi, endpoints;
    if (rule.kind==="floor") lo=input[rule.limit];
    if (rule.kind==="ceiling") hi=input[rule.limit];
    if (rule.kind==="intersection") {
      endpoints=rule.intervals.map(i=>[input[i.start],(i.side==="input"?input:output)[i.end]]);
      if (!endpoints.every(([a,b])=>Number.isSafeInteger(a) && Number.isSafeInteger(b) && b>=a && a>=0)) continue;
      const [[a,b],[c,d]]=endpoints;
      // Upper bound only: exclusions can reduce the effective overlap.
      lo=0;
      hi=Math.max(0,Math.min(b,d)-Math.max(a,c));
    }
    if (lo===undefined && hi===undefined) continue;
    const expected=[lo!==undefined && ">= "+lo,hi!==undefined && "<= "+hi].filter(Boolean).join(" and ");
    checks.push({key,got,expected,ok:!(got<lo || got>hi),invariant:rule,endpoints});
  }
  return checks;
}
