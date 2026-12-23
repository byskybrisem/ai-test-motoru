// Sözleşmeden alan bağımsız girdi üretimi: sınır (altı/eşit/üstü), sıfır, negatif (izinliyse), büyük değer, boş/eksik dizi,
// tekrarlı öğe, takvim uçları (ay sonu, artık yıl, yıl dönümü), ikili eşitlik/bir fark, tohumlu rastgele kombinasyon.
// Geçerlilik: tip, tamsayı, min/max, belgelenmiş önkoşullar. Geçersiz girdi çalıştırılmaz ve hata sayılmaz.
import { degerlendir, adlar } from "./ifade.mjs";
export function prng(t = 7) { let a = t >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let x = Math.imul(a ^ (a >>> 15), 1 | a); x = (x + Math.imul(x ^ (x >>> 7), 61 | x)) ^ x; return ((x ^ (x >>> 14)) >>> 0) / 4294967296; }; }
const TARIH = ["2027-06-15", "2027-01-31", "2027-02-28", "2028-02-29", "2027-03-01", "2027-12-31", "2028-01-01", "2027-04-30"];
const METIN = ["abc", "", "a", "A", "ABC", "A123", "a123", " A12", "123", "A1234", "x y", "Z999"];
function sayiAdaylari(t, sabitler) {
  const c = new Set([5, 0, 1, 2, 10, 100, 1000000]);
  for (const k of sabitler) if (typeof k === "number" && Number.isFinite(k)) { c.add(k); c.add(k - 1); c.add(k + 1); }
  if (t.min !== undefined) { c.add(t.min); c.add(t.min + 1); } else { c.add(-1); c.add(-100); }
  if (t.max !== undefined && Number.isFinite(t.max)) { c.add(t.max); c.add(t.max - 1); }
  return [...c].filter((v) => (t.min === undefined || v >= t.min) && (t.max === undefined || v <= t.max) && (!t.tamsayi || Number.isInteger(v)));
}
function elemanUret(e, i, r) {
  if (e.tur === "string") return ["x", "y", "z", "x"][i % 4];
  if (e.tur === "sayi") return [3, 0, 7, 3][i % 4];
  if (e.tur === "boolean") return i % 2 === 0;
  if (e.tur === "nesne") return Object.fromEntries(Object.entries(e.alanlar).map(([k, a]) => [k, a.tur === "string" ? (a.benzersiz ? ["b", "a", "c", "d"][i] : ["b", "a", "b"][i % 3]) : a.tur === "boolean" ? (i + Math.floor(r() * 2)) % 2 === 0 : [5, 5, 0, 9][i % 4]]));
  return null;
}
function adaylar(ad, t, ipucu, r) {
  switch (t.tur) {
    case "sayi": return sayiAdaylari(t, ipucu.sayilar).map((v) => ({ v, k: v === 0 ? "sifir" : v < 0 ? "negatif" : v >= 1000000 ? "buyuk" : "sinir" }));
    case "boolean": return [{ v: true, k: "dogru" }, { v: false, k: "yanlis" }];
    case "string": return [...(t.degerler || []), ...ipucu.metinler.filter((x) => typeof x === "string" && x.length < 40), ...METIN].filter((v, i, a) => a.indexOf(v) === i).map((v) => ({ v, k: v === "" ? "bos" : "metin" }));
    case "tarih": return [...new Set([...ipucu.tarihler, ...TARIH])].map((v) => ({ v, k: /-(02-2[89]|12-31|01-01|-3[01])/.test(v) ? "takvim_ucu" : "tarih" }));
    case "dizi": { const L = [2, 0, 1, 3]; return L.flatMap((n) => [0, 1].map((tur) => ({ v: Array.from({ length: n }, (_, i) => elemanUret(t.eleman, i + tur, r)), k: n === 0 ? "bos_dizi" : tur ? "dizi_cesit" : "dizi" }))); }
    case "nesne": { const anah = Object.keys(t.alanlar).length ? Object.keys(t.alanlar) : ["a", "b"]; const ek = t.serbestAnahtar ? ["toString", "c"] : []; return [{ v: Object.fromEntries(anah.map((k, i) => [k, i + 1])), k: "nesne" }, { v: {}, k: "bos_nesne" }, { v: Object.fromEntries([...anah, ...ek].map((k, i) => [k, i % 2 ? 0 : 4])), k: "sifir_degerli_nesne" }]; }
  }
  return [{ v: null, k: "null" }];
}
export function gecerli(s, g) {
  for (const [ad, t] of Object.entries(s.params)) {
    const v = g[ad];
    if (t.tur === "sayi") { if (typeof v !== "number" || !Number.isFinite(v)) return "sayı değil: " + ad; if (t.tamsayi && !Number.isInteger(v)) return "tamsayı değil: " + ad; if (t.min !== undefined && v < t.min) return "alt sınır: " + ad; if (t.max !== undefined && v > t.max) return "üst sınır: " + ad; }
    if (t.tur === "string" && typeof v !== "string") return "metin değil: " + ad;
    if (t.tur === "boolean" && typeof v !== "boolean") return "boolean değil: " + ad;
    if (t.tur === "dizi" && !Array.isArray(v)) return "dizi değil: " + ad;
    if (t.tur === "dizi" && t.eleman?.tur === "nesne") { for (const [k, a] of Object.entries(t.eleman.alanlar)) if (a.benzersiz && new Set(v.map((e) => e[k])).size !== v.length) return "benzersiz alan tekrarlı: " + k; }
  }
  for (const o of s.onkosullar) { try { if (!degerlendir(o.ifade, g)) return "önkoşul: " + o.metin; } catch { return "önkoşul değerlendirilemedi: " + o.metin; } }
  return null;
}
export function senaryolarUret(s, ipucu, kota, { tohum = 7, oncelik = null } = {}) {
  const r = prng(tohum + s.fonksiyon.length * 31); const ad = Object.keys(s.params);
  const ad2 = Object.fromEntries(ad.map((a) => [a, adaylar(a, s.params[a], ipucu, r)]));
  const temel = Object.fromEntries(ad.map((a) => [a, ad2[a][0]?.v ?? null]));
  const liste = [{ g: temel, k: "temel" }]; const gor = new Set();
  for (const a of ad) for (const x of ad2[a]) liste.push({ g: { ...temel, [a]: x.v }, k: x.k });
  const ciftler = new Set(); for (const o of [...s.onkosullar, ...s.ozellikler.filter((x) => x.ifade)]) { const n = [...adlar(o.ifade)]; for (let i = 0; i < n.length; i++) for (let j = i + 1; j < n.length; j++) ciftler.add(n[i] + "|" + n[j]); }
  for (const c of ciftler) { const [a, b] = c.split("|"); if (s.params[a]?.tur !== "sayi" || s.params[b]?.tur !== "sayi") continue; for (const v of [temel[b], 10, 0, 1440, 100].filter((x) => typeof x === "number")) for (const d of [0, 1, -1]) liste.push({ g: { ...temel, [b]: v, [a]: v + d }, k: d === 0 ? "cift_esit" : "cift_bir_fark" }); }
  if (oncelik) liste.sort((p, q) => (oncelik[q.k] || 0) - (oncelik[p.k] || 0));
  let deneme = 0;
  while (liste.length < kota * 6 && deneme++ < kota * 20) liste.push({ g: Object.fromEntries(ad.map((a) => [a, ad2[a][Math.floor(r() * ad2[a].length)]?.v ?? null])), k: "rastgele" });
  const sonuc = [], red = {};
  for (const x of liste) { if (sonuc.length >= kota) break; const anah = JSON.stringify(x.g); if (gor.has(anah)) continue; gor.add(anah); const n = gecerli(s, x.g); if (n) { const kk = n.split(":")[0]; red[kk] = (red[kk] || 0) + 1; continue; } sonuc.push(x); }
  return { senaryolar: sonuc, gecersiz: red };
}
