import * as fc from "fast-check";

// Constants from the program only steer input generation, never the oracle.
function arbitrary(field,constants) {
  const x=field.example;
  if (typeof x==="boolean") return fc.boolean();
  if (!Number.isSafeInteger(x)) return fc.constant(x);
  const min=Math.max(-100000000,field.min??field.minimum??Math.min(0,x));
  const max=Math.min(100000000,field.max??field.maximum??Math.max(1,x));
  if (max<min || x<min || x>max) return fc.constant(x);
  const points=[...new Set([min,max,0,1,x,...constants].flatMap(k=>[k,k-1,k+1])
    .filter(k=>Number.isSafeInteger(k)&&k>=min&&k<=max))];
  return fc.oneof(fc.constant(x),fc.constantFrom(...points),fc.integer({min,max}));
}

export function generate(schema,anchors,limit,seed,constants=[]) {
  if (!limit) return [];
  const fields=Object.entries(schema.contract.inputs);
  for (const [,v] of fields) {
    const lo=v.min??v.minimum, hi=v.max??v.maximum;
    if ((v.minimum!==undefined && v.minimum!==lo) || (v.maximum!==undefined && v.maximum!==hi)
        || [lo,hi].some(n=>n!==undefined&&!Number.isSafeInteger(n)) || lo>hi || v.example<lo || v.example>hi) return [];
  }
  const shape=Object.fromEntries(Object.entries(schema.contract.inputs).map(([k,f])=>[k,arbitrary(f,constants)]));
  const inputs=fc.sample(fc.record(shape),{seed:(seed^parseInt(schema.hash.slice(0,8),16))|0,numRuns:Math.min(512,limit*2)});
  const seen=new Set(),rows=[];
  function add(r) {
    for (const [k,v] of fields) {
      const x=r.g[k];
      if (typeof x!==typeof v.example || x<(v.min??v.minimum) || x>(v.max??v.maximum)) return;
      // Unsupported domain restrictions: retain only the declared example.
      if (x!==v.example && Object.keys(v).some(f=>!["min","max","minimum","maximum","type","unit","description","example","label","required"].includes(f))) return;
    }
    const key=JSON.stringify(r.g);
    if (!seen.has(key) && rows.length<limit) { seen.add(key);rows.push(r); }
  }
  const keep=Math.min(limit,Math.max(5,Math.ceil(limit*0.6)));
  anchors.slice(0,keep).forEach(add);
  for (const g of inputs) add({g,k:"fast-check"});
  anchors.slice(keep).forEach(add);
  return rows;
}
