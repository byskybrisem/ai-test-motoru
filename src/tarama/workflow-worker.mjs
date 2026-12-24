// Imported by isci only. No dynamic source, method selection or verdict from a model.
import { isDeepStrictEqual as equal } from "node:util";

function observe(value) {
  const raw = JSON.stringify(value);
  if (!raw || raw.length > 64000) throw Error("unsupported observation");
  const plain = JSON.parse(raw);
  if (!equal(value,plain)) throw Error("lossy observation");
  return plain;
}
const returned = value => value === undefined ? {void:true} : {value:observe(value)};

export async function workflow(api,{className,method,read,factory,trace}) {
  if (!trace) return observe(await api[factory]());
  const subject = new api[className]();
  const state = async () => observe(await subject[read]());
  const send = (batch,settings) => settings === undefined
    ? subject[method](structuredClone(batch))
    : subject[method](structuredClone(batch),structuredClone(settings));
  if (trace.setup.length) {
    try { await send(trace.setup); } catch { return {blocked:true}; }
  }
  const prior = await state();
  if (!equal(prior,await state())) return null;

  let receipt;
  async function apply() {
    let value;
    try { value = await send(trace.batch,trace.settings); }
    catch { return {ok:false}; } // A changed diagnostic alone is not a state change.
    receipt=value;
    return {ok:true,...returned(value)};
  }
  const result = await apply();
  const post = await state();
  if (!equal(post,await state())) return null;
  const sample = {prior,result,post};
  if (result.ok && trace.retry) {
    if (trace.corrupt) {
      if (!receipt || typeof receipt!=="object" || Object.isFrozen(receipt)) return null;
      const k=Object.keys(receipt).find(k=>["number","string"].includes(typeof receipt[k]));
      if (!k) return null;
      receipt[k]=typeof receipt[k]==="number"?receipt[k]+1:receipt[k]+"!";
      if (!equal(post,await state())) return null;
    }
    sample.retry = await apply();
    sample.final = await state();
    if (!equal(sample.final,await state())) return null;
  }
  if (result.ok && trace.view) {
    const {name,args} = trace.view;
    if (typeof api[name] !== "function") return null;
    let value;
    try { value = await api[name](subject,structuredClone(args)); } catch { return null; }
    sample.projection = returned(value);
    // Projection results must describe the saved version.
    if (!equal(post,await state())) return null;
  }
  if (JSON.stringify(sample).length > 120000) return null;
  return sample;
}
