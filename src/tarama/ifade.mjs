// Belgedeki aritmetik/karşılaştırma ifadeleri için güvenli ayrıştırıcı ve değerlendirici (eval yok).
// Desteklenen: sayı, parametre adı, + - * / %, parantez, floor ceil round min max abs, < <= > >= == != (ve kelime karşılıkları).
const FONK = { floor: Math.floor, ceil: Math.ceil, round: null, min: Math.min, max: Math.max, abs: Math.abs };
export function sozelDuzelt(m) {
  return m.replace(/\bdivided by\b/gi, "/").replace(/\bminus\b/gi, "-").replace(/\bplus\b/gi, "+").replace(/\btimes\b/gi, "*")
    .replace(/\bis at most\b|\bat most\b|\bno more than\b/gi, "<=").replace(/\bis at least\b|\bat least\b|\bno less than\b/gi, ">=")
    .replace(/\b(is )?(less|fewer) than\b/gi, "<").replace(/\b(is )?(greater|more) than\b/gi, ">").replace(/\bequals?\b|\bis equal to\b/gi, "==")
    .replace(/≤/g, "<=").replace(/≥/g, ">=").replace(/×/g, "*").replace(/−/g, "-");
}
export function tokenle(m) {
  const t = []; const re = /\s*(\d+(?:\.\d+)?|[A-Za-z_$][\w$]*|<=|>=|===|!==|==|!=|[-+*/%(),<>])/y; let i = 0;
  while (i < m.length) { re.lastIndex = i; const x = re.exec(m); if (!x) return null; t.push(x[1]); i = re.lastIndex; while (i < m.length && /\s/.test(m[i])) i++; }
  return t;
}
export function ayristir(tokenler, izinli) {
  let i = 0; const bak = () => tokenler[i], al = () => tokenler[i++];
  const kars = () => { const a = topla(); const o = bak(); if (["<", "<=", ">", ">=", "==", "===", "!=", "!=="].includes(o)) { al(); const b = topla(); return { t: "kars", o: o.replace("===", "==").replace("!==", "!="), a, b }; } return a; };
  const topla = () => { let a = carp(); while (bak() === "+" || bak() === "-") { const o = al(); a = { t: "ikili", o, a, b: carp() }; } return a; };
  const carp = () => { let a = tekli(); while (bak() === "*" || bak() === "/" || bak() === "%") { const o = al(); a = { t: "ikili", o, a, b: tekli() }; } return a; };
  const tekli = () => { if (bak() === "-") { al(); return { t: "eksi", a: tekli() }; } return birim(); };
  const birim = () => { const x = al(); if (x === undefined) throw new Error("eksik"); if (/^\d/.test(x)) return { t: "sayi", v: Number(x) };
    if (x === "(") { const e = kars(); if (al() !== ")") throw new Error(")"); return e; }
    if (/^[A-Za-z_$]/.test(x)) { if (x in FONK && bak() === "(") { al(); const ar = []; if (bak() !== ")") { ar.push(topla()); while (bak() === ",") { al(); ar.push(topla()); } } if (al() !== ")") throw new Error(")"); return { t: "fonk", ad: x, ar }; } if (izinli.has(x)) return { t: "ad", ad: x }; throw new Error("bilinmeyen ad " + x); }
    throw new Error("beklenmeyen " + x); };
  const e = kars(); if (i !== tokenler.length) throw new Error("fazla token"); return e;
}
export const adlar = (e, s = new Set()) => { if (!e) return s; if (e.t === "ad") s.add(e.ad); for (const k of ["a", "b"]) if (e[k]) adlar(e[k], s); (e.ar || []).forEach((x) => adlar(x, s)); return s; };
export const islemVar = (e) => e && (e.t === "ikili" || e.t === "fonk" || e.t === "kars" || e.t === "eksi" || islemVar(e.a) || islemVar(e.b));
const yuvarla = { yaridanUzak: (x) => Math.sign(x) * Math.floor(Math.abs(x) + 0.5), js: (x) => Math.round(x) };
// Değerlendir; bölme ve round için iki yorum olabilir → { deger, alternatifler:Set }
export function degerlendir(e, g, mod = { round: "yaridanUzak" }) {
  const d = (x) => degerlendir(x, g, mod);
  switch (e.t) {
    case "sayi": return e.v;
    case "ad": { const v = g[e.ad]; if (typeof v !== "number" && typeof v !== "boolean") throw new Error("sayısal olmayan " + e.ad); return v; }
    case "eksi": return -d(e.a);
    case "ikili": { const a = d(e.a), b = d(e.b); if ((e.o === "/" || e.o === "%") && b === 0) throw new Error("sıfıra bölme"); return e.o === "+" ? a + b : e.o === "-" ? a - b : e.o === "*" ? a * b : e.o === "/" ? a / b : a % b; }
    case "fonk": { const ar = e.ar.map(d); if (e.ad === "round") return yuvarla[mod.round](ar[0]); return FONK[e.ad](...ar); }
    case "ve": return d(e.a) && d(e.b);
    case "kars": { const a = d(e.a), b = d(e.b); return e.o === "<" ? a < b : e.o === "<=" ? a <= b : e.o === ">" ? a > b : e.o === ">=" ? a >= b : e.o === "==" ? a === b : a !== b; }
  }
  throw new Error("bilinmeyen düğüm");
}
export const yaz = (e) => e.t === "ve" ? `${yaz(e.a)} && ${yaz(e.b)}` : e.t === "sayi" ? String(e.v) : e.t === "ad" ? e.ad : e.t === "eksi" ? `-(${yaz(e.a)})` : e.t === "fonk" ? `${e.ad}(${e.ar.map(yaz).join(", ")})` : `(${yaz(e.a)} ${e.o} ${yaz(e.b)})`;
// Metinden, verilen adları kullanan en uzun ayrıştırılabilir ifadeleri bulur.
export function ifadeleriBul(metin, izinliAdlar) {
  const izinli = new Set(izinliAdlar); const m = sozelDuzelt(metin); const sonuc = [];
  const parcalar = m.split(/[;:]|,\s+(?=[a-z]+\s)|\.\s|\bthen\b|\botherwise\b/i);
  for (const p of parcalar) {
    const t = tokenle(p.replace(/\.(?!\d)/g, " ").replace(/[^\w$\s.+\-*/%(),<>=!]/g, " ")); if (!t) continue;
    let enIyi = null;
    for (let i = 0; i < t.length; i++) for (let j = t.length; j > i + 1; j--) {
      if (enIyi && j - i <= enIyi.uz) break;
      try { const e = ayristir(t.slice(i, j), izinli); if (adlar(e).size && islemVar(e)) { enIyi = { e, uz: j - i }; break; } } catch {}
    }
    if (enIyi) sonuc.push({ ifade: enIyi.e, metin: yaz(enIyi.e), parca: p.trim().slice(0, 160) });
  }
  return sonuc;
}
