// Kum havuzu içinde çalışan işçi. Görevleri sırayla çalıştırır; her sonucu ayrı JSON satırı olarak hemen yazar,
// böylece süreç zaman aşımıyla öldürülse bile önceki sonuçlar kalır. Ağ, yazma ve alt süreç izni yoktur.
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";
const seri = (v, d = 0) => {
  if (d > 8) return { __tur: "derin" };
  if (v === undefined) return { __tur: "undefined" };
  if (typeof v === "number") return Number.isFinite(v) ? v : { __tur: String(v) };
  if (typeof v === "bigint") return { __tur: "bigint", deger: String(v) };
  if (typeof v === "function") return { __tur: "function" };
  if (typeof v === "symbol") return { __tur: "symbol" };
  if (v === null || typeof v !== "object") return v;
  if (v instanceof Date) return { __tur: "Date", deger: isNaN(v) ? "Invalid" : v.toISOString() };
  if (v instanceof Map) return { __tur: "Map", deger: [...v].slice(0, 200).map(([a, b]) => [seri(a, d + 1), seri(b, d + 1)]) };
  if (v instanceof Set) return { __tur: "Set", deger: [...v].slice(0, 200).map((x) => seri(x, d + 1)) };
  if (Array.isArray(v)) return v.slice(0, 1000).map((x) => seri(x, d + 1));
  if (typeof v.then === "function") return { __tur: "Promise" };
  const o = {}; for (const k of Object.keys(v).slice(0, 500)) o[k] = seri(v[k], d + 1); return o;
};
const ac = (v) => (v && typeof v === "object" && v.__tur === "undefined" ? undefined : Array.isArray(v) ? v.map(ac) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, ac(x)])) : v);
let veri = ""; for await (const c of process.stdin) veri += c;
const { kok, gorevler } = JSON.parse(veri);
const moduller = new Map();
const yaz = (x) => process.stdout.write(JSON.stringify(x) + "\n");
for (const g of gorevler) {
  const t0 = performance.now();
  try {
    if (!moduller.has(g.modul)) moduller.set(g.modul, await import(pathToFileURL(resolve(kok, g.modul)).href));
    const m = moduller.get(g.modul);
    const f = g.fonksiyon === "default" ? m.default : m[g.fonksiyon];
    if (typeof f !== "function") { yaz({ no: g.no, yok: true }); continue; }
    const kosu = async () => { const args = ac(structuredClone(g.argumanlar)); const once = JSON.stringify(seri(args)); try { let r = f(...args); if (r && typeof r.then === "function") r = await Promise.race([r, new Promise((_, red) => setTimeout(() => red(new Error("__zamanasimi")), 2000))]); return { donus: seri(r), tur: r === null ? "null" : Array.isArray(r) ? "array" : typeof r, degisti: JSON.stringify(seri(args)) !== once }; } catch (e) { return { firlatti: { ad: e?.name || typeof e, mesaj: String(e?.message ?? e).slice(0, 300), yer: String(e?.stack || "").split("\n").slice(1, 3).join(" | ").replace(kok, ".") }, degisti: JSON.stringify(seri(args)) !== once }; } };
    const a = await kosu(), b = await kosu();
    yaz({ no: g.no, ...a, ikinci: b, sureMs: Math.round(performance.now() - t0) });
  } catch (e) { yaz({ no: g.no, yuklemeHatasi: String(e?.message || e).slice(0, 300) }); }
}
