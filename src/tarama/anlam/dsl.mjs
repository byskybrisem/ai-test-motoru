// İzinli küçük koşul dili (DSL). Modelin önerdiği koşul burada ayrıştırılır ve yorumlanır; eval, Function, kabuk yok.
// Sözdizimi: sayı, "metin", true/false/null, ad (sonuc, onceki, parametre adları), a.b, a[0], izinli fonksiyon çağrısı,
// ! - (tekli), * / %, + -, < <= > >=, == !=, && (ve), || (veya). Sınırlar: 300 karakter, 120 düğüm, derinlik 24.
const FONK = {
  choose: (b, x, y) => typeof b === "boolean" ? (b ? x : y) : NaN,
  len: (x) => (typeof x === "string" || Array.isArray(x) ? x.length : x && typeof x === "object" ? Object.keys(x).length : NaN),
  abs: Math.abs, min: Math.min, max: Math.max, floor: Math.floor, ceil: Math.ceil, round: Math.round,
  has: (x, v) => (typeof x === "string" ? x.includes(v) : Array.isArray(x) ? x.some((y) => esit(y, v)) : x && typeof x === "object" ? Object.prototype.hasOwnProperty.call(x, v) : false),
  sum: (x) => (Array.isArray(x) ? x.reduce((a, b) => a + b, 0) : NaN),
  lower: (x) => String(x).toLowerCase(), upper: (x) => String(x).toUpperCase(),
  type: (x) => (x === null ? "null" : Array.isArray(x) ? "array" : typeof x),
  sorted: (x) => Array.isArray(x) && x.every((v, i) => i === 0 || !(x[i - 1] > v)),
  unique: (x) => Array.isArray(x) && new Set(x.map((v) => JSON.stringify(v))).size === x.length,
  str: (x) => String(x),
  // takvim: YYYY-MM-DD metinleri UTC olarak
  addDays: (d, n) => { const t = new Date(String(d).slice(0, 10) + "T00:00:00Z"); if (isNaN(t)) return NaN; t.setUTCDate(t.getUTCDate() + Number(n)); return t.toISOString().slice(0, 10); },
  daysBetween: (a, b) => { const x = Date.parse(String(a).slice(0, 10) + "T00:00:00Z"), y = Date.parse(String(b).slice(0, 10) + "T00:00:00Z"); return (y - x) / 86400000; },
};
export const IZINLI_FONKSIYONLAR = Object.keys(FONK);
export function esit(a, b) {
  if (typeof a === "number" && typeof b === "number") return a === b || Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b));
  if (a === b) return true;
  if (a === null || b === null || typeof a !== "object" || typeof b !== "object") return false;
  if (Array.isArray(a) !== Array.isArray(b)) return false;
  const ka = Object.keys(a), kb = Object.keys(b);
  return ka.length === kb.length && ka.every((k) => Object.prototype.hasOwnProperty.call(b, k) && esit(a[k], b[k]));
}
function tokenle(m) {
  const t = []; let i = 0;
  while (i < m.length) {
    const c = m[i];
    if (/\s/.test(c)) { i++; continue; }
    if (/[0-9]/.test(c) || (c === "." && /[0-9]/.test(m[i + 1] || ""))) { const s = /^[0-9]*\.?[0-9]+(e[+-]?[0-9]+)?/i.exec(m.slice(i))[0]; t.push({ t: "sayi", v: Number(s) }); i += s.length; continue; }
    if (c === '"' || c === "'") { let j = i + 1, s = ""; while (j < m.length && m[j] !== c) { if (m[j] === "\\" && j + 1 < m.length) { s += m[j + 1]; j += 2; } else s += m[j++]; } if (j >= m.length) throw new Error("kapanmamış metin"); t.push({ t: "metin", v: s }); i = j + 1; continue; }
    if (/[A-Za-z_$]/.test(c)) { const s = /^[A-Za-z_$][\w$]*/.exec(m.slice(i))[0]; t.push({ t: "ad", v: s }); i += s.length; continue; }
    const iki = m.slice(i, i + 2);
    if (["<=", ">=", "==", "!=", "&&", "||"].includes(iki)) { t.push({ t: "op", v: iki }); i += 2; if (m[i] === "=") i++; continue; }
    if ("+-*/%<>!().,[]".includes(c)) { t.push({ t: "op", v: c }); i++; continue; }
    throw new Error("izinsiz karakter: " + c);
  }
  return t;
}
export function ayristir(metin, izinliAdlar = []) {
  if (typeof metin !== "string" || !metin.trim()) throw new Error("boş koşul");
  if (metin.length > 300) throw new Error("koşul çok uzun");
  const tk = tokenle(metin.replace(/\bve\b/g, "&&").replace(/\bveya\b/g, "||").replace(/\band\b/g, "&&").replace(/\bor\b/g, "||"));
  const izin = new Set(["sonuc", "onceki", ...izinliAdlar]);
  let p = 0, dugum = 0;
  const bak = () => tk[p], al = () => tk[p++];
  const bekle = (v) => { const x = al(); if (!x || x.v !== v) throw new Error("beklenen: " + v); };
  const yeni = (n, d) => { if (++dugum > 120) throw new Error("koşul çok karmaşık"); if (d > 24) throw new Error("koşul çok derin"); return n; };
  const ikili = (alt, ops) => (d) => { let a = alt(d + 1); while (bak() && bak().t === "op" && ops.includes(bak().v)) { const op = al().v; a = yeni({ t: "ikili", op, a, b: alt(d + 1) }, d); } return a; };
  const birincil = (d) => {
    const x = al(); if (!x) throw new Error("eksik ifade");
    let n;
    if (x.t === "sayi" || x.t === "metin") n = yeni({ t: "lit", v: x.v }, d);
    else if (x.t === "ad" && ["true", "false", "null"].includes(x.v)) n = yeni({ t: "lit", v: x.v === "null" ? null : x.v === "true" }, d);
    else if (x.t === "ad" && bak()?.v === "(") {
      if (!Object.hasOwn(FONK, x.v)) throw new Error("izinsiz fonksiyon: " + x.v);
      al(); const args = []; if (bak()?.v !== ")") { args.push(veya(d + 1)); while (bak()?.v === ",") { al(); args.push(veya(d + 1)); } } bekle(")");
      n = yeni({ t: "fonk", ad: x.v, args }, d);
    } else if (x.t === "ad") { if (!izin.has(x.v)) throw new Error("bilinmeyen ad: " + x.v); n = yeni({ t: "ad", ad: x.v }, d); }
    else if (x.v === "(") { n = veya(d + 1); bekle(")"); }
    else if (x.v === "!" || x.v === "-") n = yeni({ t: "tekli", op: x.v, a: birincil(d + 1) }, d);
    else throw new Error("beklenmeyen: " + x.v);
    while (bak() && (bak().v === "." || bak().v === "[")) {
      if (al().v === ".") { const a = al(); if (!a || a.t !== "ad") throw new Error("alan adı bekleniyor"); if (["__proto__", "constructor", "prototype"].includes(a.v)) throw new Error("izinsiz alan"); n = yeni({ t: "alan", a: n, k: a.v }, d); }
      else { const k = veya(d + 1); bekle("]"); n = yeni({ t: "indis", a: n, k }, d); }
    }
    return n;
  };
  const carp = ikili(birincil, ["*", "/", "%"]), topla = ikili(carp, ["+", "-"]), kars = ikili(topla, ["<", "<=", ">", ">="]), esitlik = ikili(kars, ["==", "!="]), ve = ikili(esitlik, ["&&"]), veya = ikili(ve, ["||"]);
  const kok = veya(0);
  if (p !== tk.length) throw new Error("fazla sözcük: " + tk[p].v);
  return kok;
}
const al = (o, k) => (o !== null && o !== undefined && (typeof o === "object" || typeof o === "string") && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
export function yorumla(n, ortam) {
  switch (n.t) {
    case "lit": return n.v;
    case "ad": return ortam[n.ad];
    case "alan": return n.k === "length" && (Array.isArray(yorumla(n.a, ortam)) || typeof yorumla(n.a, ortam) === "string") ? yorumla(n.a, ortam).length : al(yorumla(n.a, ortam), n.k);
    case "indis": { const k = yorumla(n.k, ortam); if (typeof k !== "number" && typeof k !== "string") return undefined; return al(yorumla(n.a, ortam), k); }
    case "fonk": return FONK[n.ad](...n.args.map((a) => yorumla(a, ortam)));
    case "tekli": { const a = yorumla(n.a, ortam); return n.op === "!" ? !a : -a; }
    case "ikili": {
      if (n.op === "&&") return !!yorumla(n.a, ortam) && !!yorumla(n.b, ortam);
      if (n.op === "||") return !!yorumla(n.a, ortam) || !!yorumla(n.b, ortam);
      const a = yorumla(n.a, ortam), b = yorumla(n.b, ortam);
      switch (n.op) { case "==": return esit(a, b); case "!=": return !esit(a, b); case "<": return a < b; case "<=": return a <= b; case ">": return a > b; case ">=": return a >= b; case "+": return a + b; case "-": return a - b; case "*": return a * b; case "/": return a / b; case "%": return a % b; }
    }
  }
  throw new Error("bilinmeyen düğüm");
}
export function sabitler(n, out = { sayi: [], metin: [] }) {
  if (!n) return out;
  if (n.t === "lit") { if (typeof n.v === "number") out.sayi.push(n.v); else if (typeof n.v === "string") out.metin.push(n.v); }
  for (const k of ["a", "b", "k"]) if (n[k] && typeof n[k] === "object") sabitler(n[k], out);
  if (n.args) n.args.forEach((x) => sabitler(x, out));
  return out;
}
