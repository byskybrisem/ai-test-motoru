// Only imported by the isolated worker. No executable text is accepted from a plan.
import { isDeepStrictEqual as equal } from "node:util";

function copy(x) {
  const encoded = JSON.stringify(x);
  if (!encoded || encoded.length > 100000) throw Error("unsupported observation");
  const value = JSON.parse(encoded);
  if (!equal(x,value)) throw Error("lossy observation");
  return value;
}
const attempt = async action => {
  try { await action(); return true; } catch { return false; }
};
export async function experiment(api, plan) {
  const {className, factory, method, read, kind} = plan;
  const fixture = await api[factory]();
  if (!Array.isArray(fixture) || !fixture.length || fixture.length>256) return null;
  const batch = copy(fixture);
  const fresh = () => new api[className]();
  const send = (obj,items,opts) => obj[method](items,opts);
  const observe = async obj => copy(await obj[read]());
  const subject = fresh(), base = fresh();
  const before = await observe(subject);
  if (!equal(before,await observe(base))) return null;
  // Require a successful positive control on a separate instance.
  await send(base,copy(batch));
  const committed = await observe(base);
  if (equal(before,committed) || !equal(committed,await observe(base)) || !equal(before,await observe(subject))) return null;
  const control = {size:batch.length,first:copy(batch[0]),before,committed};
  // Only accept an exact match to untouched or committed state. Auxiliary
  // counters and partial snapshots cannot establish a commit on their own.
  async function rejectedState() {
    const actual = await observe(subject);
    if (!equal(actual,before) && !equal(actual,committed)) return null;
    return {control,expected:before,actual};
  }
  if (kind === "atomic") {
    const suffix = [null];
    // Confirm rejection of the suffix on a committed instance.
    const negative = fresh();
    if (await attempt(()=>send(negative,suffix)) || !equal(before,await observe(negative))) return null;
    if (await attempt(()=>send(base,[null]))) return null;
    if (await attempt(()=>send(subject,[...copy(batch),null]))) return null;
    return rejectedState();
  }
  if (kind === "capture") {
    if (!batch[0] || typeof batch[0] !== "object" || Array.isArray(batch[0])) return null;
    const clear = a => { for (const k of Object.keys(a[0])) delete a[0][k]; };
    const invalid = copy(batch);
    clear(invalid);
    if (await attempt(()=>send(fresh(),invalid))) return null;
    const pending = send(subject,batch);
    if (!pending || typeof pending.then !== "function") return null;
    clear(batch);
    const ok = await attempt(()=>pending);
    return {control,expected:{ok:true,state:committed},actual:{ok,state:await observe(subject)}};
  }
  if (kind === "approval") {
    const approved = fresh();
    let called = 0;
    await send(approved,copy(batch),{approve:async()=>{called++;return true;}});
    if (!called || !equal(committed,await observe(approved))) return null;
    called=0;
    const ok = await attempt(()=>send(subject,copy(batch),{approve:async()=>{called++;return false;}}));
    if (!called || ok) return null;
    return rejectedState();
  }
  if (kind === "order" && batch.length>1) {
    const prefix = batch.slice(0,1), rest = batch.slice(1);
    const serial = fresh();
    await send(serial,copy(prefix),{approve:async()=>true});
    await send(serial,copy(rest));
    if (!equal(committed,await observe(serial))) return null;
    let release, started = false;
    const gate = new Promise(resolve=>{release=resolve;});
    const log = [];
    const first = attempt(()=>send(subject,prefix,{approve:async()=>{
      started=true; await gate; log.push("approved"); return true;
    }}));
    const second = attempt(()=>send(subject,rest)).then(ok=>{log.push("finished");return ok;});
    await new Promise(resolve=>setImmediate(resolve));
    release();
    const [a,b] = await Promise.all([first,second]);
    if (!started || !a || !b || log.length !== 2) return null;
    return {control,expected:{ok:true,order:["approved","finished"]},actual:{ok:b,order:log}};
  }
  return null;
}
