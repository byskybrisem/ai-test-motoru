// Belge–kod tutarlılık denetimi (statik). Belgedeki düz yazı kuralları üç genel kalıba çevrilir ve aynı
// kavramı taşıyan koddaki karşılığıyla karşılaştırılır:
//   1) Eşik dahil mi hariç mi: "48 hours or more", "at least 7 days", "more than 60", "up to 59 minutes", "less than 24".
//   2) Yuvarlama yönü: "rounded down", "rounded up", "next whole".
//   3) Alt/üst sınır yönü: "minimum ... price", "at most", "never exceeds", "cap".
// Kanıt statiktir: belge cümlesi + kod satırı. Çalıştırılmış karşı örnek değildir; raporda ayrı sayılır.
// Bağlama yalnız sözcük örtüşmesiyle yapılır, alan adı veya proje adı içermez. Belirsizlikte çekimser kalınır.
import ts from "typescript";
import { readFileSync } from "node:fs";
import { join, basename, extname } from "node:path";

const BOS = new Set(("a an the and or of to in on at by for from with is are be been it its this that these those " +
  "as per each every any all no not only than then when while if else may can must will shall into over under " +
  "after before between same one two first new value values number amount total get set make return returns").split(" "));
const KISALTMA = { km: "kilometre", kms: "kilometre", kg: "kilogram", min: "minute", mins: "minute", hr: "hour", hrs: "hour",
  qty: "quantity", pct: "percent", amt: "amount", dt: "date", ms: "millisecond", sec: "second", secs: "second" };

export function kokler(metin) {
  const out = new Set();
  const parca = String(metin).replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-./]/g, " ").toLowerCase().match(/[a-z]+/g) || [];
  for (let w of parca) {
    w = KISALTMA[w] ?? w;
    if (w.length < 3 || BOS.has(w)) continue;
    w = w.replace(/(ies)$/, "y").replace(/(ses|xes)$/, (m) => m.slice(0, 2)).replace(/(?<=[a-z]{3})s$/, "").replace(/(?<=[a-z]{4})(ing|ed)$/, "");
    out.add(w.slice(0, 7));
  }
  return out;
}
const ortak = (a, b) => [...a].filter((x) => b.has(x));

const SAYI_SOZ = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12,
  thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
  forty: 40, fifty: 50, sixty: 60, ninety: 90, hundred: 100 };
const SAYI = "(\\d[\\d,]*(?:\\.\\d+)?|" + Object.keys(SAYI_SOZ).join("|") + ")";
function sayi(metin) { const t = String(metin).toLowerCase(); if (SAYI_SOZ[t] !== undefined) return SAYI_SOZ[t]; const n = Number(t.replace(/,/g, "")); return Number.isFinite(n) ? n : null; }

// Cümleden eşik ifadeleri: N değerinin hangi tarafa düştüğü. U: N üst tarafta (>= / <), L: N alt tarafta (> / <=).
const ESIK = [
  [new RegExp(`\\b${SAYI}\\s*(?:%|[a-z]+)?\\s*(?:or more|or longer|or above|or later|and above|and over)\\b`, "gi"), "U"],
  [new RegExp(`\\b(?:at least|no less than|not less than|a minimum of|from|starting at|exactly)\\s+${SAYI}`, "gi"), "U"],
  [new RegExp(`\\b(?:more than|longer than|over|above|exceeds?|exceeding|greater than|later than)\\s+${SAYI}`, "gi"), "L"],
  [new RegExp(`\\b(?:up to|at most|no more than|not more than|a maximum of|within)\\s+${SAYI}`, "gi"), "L"],
  [new RegExp(`\\b${SAYI}\\s*(?:%|[a-z]+)?\\s*(?:or less|or fewer|or shorter|or earlier|or below)\\b`, "gi"), "L"],
  [new RegExp(`\\b(?:less than|fewer than|shorter than|under|below|earlier than)\\s+${SAYI}`, "gi"), "U"],
];
const OLUMSUZ = /\b(not|never|no longer|unless|except|only if|otherwise)\b/i;

function cumleler(metin) {
  return metin.replace(/```[\s\S]*?```/g, " ").replace(/`([^`]*)`/g, "$1").replace(/\*\*|__|[*_#>|]/g, " ")
    .split(/(?<=[.!?;:])\s+|\n\s*\n|\n\s*[-*•]\s+/).map((s) => s.replace(/\s+/g, " ").trim()).filter((s) => s.length > 8 && s.length < 400);
}

export function belgeKurallari(dosya, metin) {
  const kurallar = [];
  // Paragraf başlığı/ilk sözcükler bağlama yardımcı: "Distance." ya da "## Cancellation fees".
  const bloklar = metin.split(/\n\s*\n/);
  let baslik = "";
  for (const blok of bloklar) {
    const h = /^#+\s+(.+)$/m.exec(blok); if (h) baslik = h[1];
    const lead = /^\s*\*\*([^*]{2,40})\*\*/.exec(blok)?.[1] ?? "";
    for (const c of cumleler(blok)) {
      const baglam = kokler(baslik + " " + lead + " " + c);
      for (const [re, taraf] of ESIK) for (const m of c.matchAll(re)) {
        const n = sayi(m[1]); if (n === null || n === 0) continue;
        kurallar.push({ tur: "esik", n, taraf, cumle: c, baglam, kelimeler: kokler(c), dosya, olumsuz: OLUMSUZ.test(c) });
      }
      // "en yakına yuvarla, tam yarım yukarı" türü cümleler tavan/taban yuvarlaması değildir.
      const yakin = /\bnearest\b|\bhalf\b|\bhalves\b|\bties?\b/i.test(c);
      if (!yakin && /\bround(?:ed|s|ing)?\s+(?:\w+\s+)?down\b|\bdown to (?:the |a )?(?:whole|full|nearest lower)\b|\btruncat/i.test(c)) kurallar.push({ tur: "yuvarla", yon: "floor", cumle: c, baglam, kelimeler: kokler(c), dosya });
      if (!yakin && /\bround(?:ed|s|ing)?\s+(?:\w+\s+)?up\b|\bnext whole\b|\beach started\b|\bpart(?:ial)? \w+ counts? as (?:a )?full\b/i.test(c)) kurallar.push({ tur: "yuvarla", yon: "ceil", cumle: c, baglam, kelimeler: kokler(c), dosya });
      if (/\b(minimum|lowest permitted|floor price|at least|never (?:less|lower|below))\b/i.test(c) && !OLUMSUZ.test(c.replace(/never (less|lower|below)/i, ""))) kurallar.push({ tur: "sinir", yon: "alt", cumle: c, baglam, kelimeler: kokler(c), dosya });
      if (/\b(maximum|at most|no more than|never (?:exceeds?|more|higher|above)|capped|cap(?:s)? (?:of|at)|upper limit)\b/i.test(c)) kurallar.push({ tur: "sinir", yon: "ust", cumle: c, baglam, kelimeler: kokler(c), dosya });
    }
  }
  return kurallar;
}

// Kaynak dosyadaki sabitler, fonksiyonlar, karşılaştırmalar, yuvarlamalar ve Math.min/max çağrıları.
export function kodOlgulari(dosya, kaynak) {
  const sf = ts.createSourceFile(dosya, kaynak, ts.ScriptTarget.Latest, true, /\.tsx?$/.test(dosya) ? ts.ScriptKind.TS : ts.ScriptKind.JS);
  const sabit = new Map();
  const deger = (n) => {
    if (!n) return null;
    if (ts.isNumericLiteral(n)) return Number(n.text);
    if (ts.isParenthesizedExpression(n)) return deger(n.expression);
    if (ts.isPrefixUnaryExpression(n) && n.operator === ts.SyntaxKind.MinusToken) { const v = deger(n.operand); return v === null ? null : -v; }
    if (ts.isIdentifier(n) && sabit.has(n.text)) return sabit.get(n.text);
    if (ts.isBinaryExpression(n)) { const a = deger(n.left), b = deger(n.right); if (a === null || b === null) return null;
      switch (n.operatorToken.kind) { case ts.SyntaxKind.AsteriskToken: return a * b; case ts.SyntaxKind.PlusToken: return a + b; case ts.SyntaxKind.MinusToken: return a - b; case ts.SyntaxKind.SlashToken: return b ? a / b : null; } }
    return null;
  };
  const ad = (n) => n?.getText?.(sf)?.slice(0, 120) ?? "";
  const satir = (n) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;
  // Önce dosya düzeyindeki sabitler (iki tur: birbirine dayananlar için).
  for (let tur = 0; tur < 2; tur++) for (const st of sf.statements) {
    const liste = ts.isVariableStatement(st) ? st.declarationList : null;
    if (!liste || !(liste.flags & ts.NodeFlags.Const)) continue;
    for (const d of liste.declarations) if (ts.isIdentifier(d.name)) { const v = deger(d.initializer); if (v !== null) sabit.set(d.name.text, v); }
  }
  const fonksiyonlar = [];
  const ziyaret = (n, fn) => {
    let yeniFn = fn;
    const fnAdi = (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n)) && n.name ? n.name.getText(sf)
      : (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isVariableDeclaration(n.parent) && ts.isIdentifier(n.parent.name) ? n.parent.name.text
      : (ts.isArrowFunction(n) || ts.isFunctionExpression(n)) && ts.isPropertyAssignment(n.parent) ? n.parent.name.getText(sf) : null;
    if (fnAdi) { yeniFn = { ad: fnAdi, dosya, satir: satir(n), karsilastirma: [], yuvarlama: [], minmax: [], kimlikler: new Set() }; fonksiyonlar.push(yeniFn); }
    if (yeniFn) {
      if (ts.isIdentifier(n)) yeniFn.kimlikler.add(n.text);
      if (ts.isPropertyAccessExpression(n)) yeniFn.kimlikler.add(n.name.text);
      if (ts.isBinaryExpression(n)) {
        const k = n.operatorToken.kind;
        const op = { [ts.SyntaxKind.LessThanToken]: "<", [ts.SyntaxKind.LessThanEqualsToken]: "<=", [ts.SyntaxKind.GreaterThanToken]: ">", [ts.SyntaxKind.GreaterThanEqualsToken]: ">=" }[k];
        if (op) {
          const sag = deger(n.right), sol = deger(n.left);
          // Sabit sağa alınır: N < x  ≡  x > N
          const [ifade, N, o] = sag !== null && sol === null ? [n.left, sag, op] : sol !== null && sag === null ? [n.right, sol, { "<": ">", "<=": ">=", ">": "<", ">=": "<=" }[op]] : [null, null, null];
          if (ifade && N !== null) yeniFn.karsilastirma.push({ N, op: o, taraf: o === ">=" || o === "<" ? "U" : "L", ifade: ad(ifade), sabitAdi: ad(sag !== null ? n.right : n.left), satir: satir(n), metin: ad(n) });
        }
      }
      if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.expression.getText(sf) === "Math") {
        const f = n.expression.name.text;
        if (f === "floor" || f === "ceil" || f === "round" || f === "trunc") yeniFn.yuvarlama.push({ f, arg: ad(n.arguments[0]), satir: satir(n) });
        if (f === "min" || f === "max") yeniFn.minmax.push({ f, args: n.arguments.map(ad), satir: satir(n), metin: ad(n) });
      }
    }
    ts.forEachChild(n, (c) => ziyaret(c, yeniFn));
  };
  ziyaret(sf, null);
  return { sabit, fonksiyonlar };
}

// Kod tarafındaki bir olgunun kavram sözcükleri: fonksiyon adı, dosya adı, sabit adı, karşılaştırılan ifade.
const fnKokleri = (f) => kokler(f.ad + " " + basename(f.dosya, extname(f.dosya)));

export function belgeKodDenetle(kok, k) {
  const kurallar = [];
  for (const b of k.belgeler.slice(0, 60)) { try { kurallar.push(...belgeKurallari(b, readFileSync(join(kok, b), "utf8"))); } catch { /* okunamadı */ } }
  const olgular = [];
  for (const d of k.kaynak.slice(0, 2000)) {
    try {
      const kaynak = readFileSync(join(kok, d), "utf8");
      olgular.push(kodOlgulari(d, kaynak));
      // JSDoc ve blok yorumları da belgedir (kuralların bir kısmı fonksiyonun üstünde yazılır).
      const yorum = [...kaynak.matchAll(/\/\*\*([\s\S]*?)\*\//g)].map((m) => m[1].replace(/^\s*\*\s?/gm, "").replace(/@\w+\s+(\{[^}]*\}\s*)?/g, "")).join("\n\n");
      if (yorum) kurallar.push(...belgeKurallari(d, yorum).map((r) => ({ ...r, yorum: true })));
    } catch { /* ayrıştırılamadı */ }
  }
  const fonksiyonlar = olgular.flatMap((o) => o.fonksiyonlar);
  const bulgular = [], istatistik = { kural: kurallar.length, esik: 0, yuvarla: 0, sinir: 0, eslesen: 0, celiski: 0, cekimser: 0 };

  // 1) Eşikler. Aynı N için belgede çelişen taraflar varsa çekimser. Eşleşme: karşılaştırma N'si eşit ve
  //    (fonksiyon + dosya + sabit adı + ifade) kökleri ile (cümle + başlık) kökleri en az 2 kökte örtüşür.
  const esikler = kurallar.filter((r) => r.tur === "esik" && !r.olumsuz);
  istatistik.esik = esikler.length;
  const gorulen = new Set();
  for (const f of fonksiyonlar) for (const c of f.karsilastirma) {
    const kodKok = new Set([...fnKokleri(f), ...kokler(c.sabitAdi), ...kokler(c.ifade)]);
    // En az bir ortak kök karşılaştırılan ifade ya da sabit adından gelmeli (yalnız dosya/fonksiyon adı yetmez).
    const yerel = new Set([...kokler(c.sabitAdi), ...kokler(c.ifade)]);
    // "en fazla N" gibi kapasite cümleleri can/may/is/has sorularında "önce mi sonra mı" belirsizdir: çekimser.
    const kapasiteSorusu = /^(can|may|allow|allows|has|is|should)[A-Z_]/.test(f.ad);
    const adaylar = esikler.filter((r) => r.n === c.N && !(kapasiteSorusu && r.taraf === "L"))
      .map((r) => ({ r, o: ortak(r.baglam, kodKok) })).filter((x) => x.o.length >= 2 && x.o.some((w) => yerel.has(w)));
    if (!adaylar.length) continue;
    istatistik.eslesen++;
    const taraflar = new Set(adaylar.map((x) => x.r.taraf));
    if (taraflar.size !== 1) { istatistik.cekimser++; continue; }
    // Aynı fonksiyonda aynı N ile her iki tarafta karşılaştırma varsa (aralık yazımı değil) çekimser.
    const ayniN = f.karsilastirma.filter((x) => x.N === c.N && kokler(x.ifade).size && ortak(kokler(x.ifade), kokler(c.ifade)).length);
    if (new Set(ayniN.map((x) => x.taraf)).size > 1) { istatistik.cekimser++; continue; }
    const belgeTaraf = [...taraflar][0];
    if (belgeTaraf === c.taraf) continue;
    const anahtar = f.dosya + ":" + c.satir;
    if (gorulen.has(anahtar)) continue; gorulen.add(anahtar);
    const en = adaylar.sort((a, b) => b.o.length - a.o.length)[0];
    istatistik.celiski++;
    bulgular.push({ denetim: "belgeKod.esik", kanitTuru: "statik", fonksiyon: f.ad, dosya: f.dosya, kodSatiri: c.satir, kod: c.metin,
      belgeKaynagi: { dosya: en.r.dosya }, alinti: en.r.cumle, ortakKavram: en.o,
      beklenen: belgeTaraf === "U" ? `${c.N} değeri üst tarafa dahil (>= ya da <)` : `${c.N} değeri alt tarafa dahil (> ya da <=)`,
      gozlenen: `kod ${c.op} kullanıyor`, kokNedenIddiasi: `Belge ${c.N} sınırını ${belgeTaraf === "U" ? "dahil" : "hariç"} tanımlıyor, kod tersini uyguluyor` });
  }

  // 2) Yuvarlama yönü. Cümle "aşağı" diyor ve eşleşen fonksiyonda ilgili ifadede yalnız ceil var (ya da tersi).
  const yuvarlar = kurallar.filter((r) => r.tur === "yuvarla");
  istatistik.yuvarla = yuvarlar.length;
  for (const f of fonksiyonlar) for (const y of f.yuvarlama) {
    if (y.f !== "floor" && y.f !== "ceil") continue;
    const argKok = kokler(y.arg);
    const adaylar = yuvarlar.map((r) => ({ r, o: ortak(r.baglam, new Set([...argKok, ...fnKokleri(f)])), a: ortak(r.kelimeler, argKok) }))
      .filter((x) => x.o.length >= 2 && x.a.length >= 1);
    if (!adaylar.length) continue;
    istatistik.eslesen++;
    const yonler = new Set(adaylar.map((x) => x.r.yon));
    if (yonler.size !== 1) { istatistik.cekimser++; continue; }
    const yon = [...yonler][0];
    if (yon === y.f) continue;
    const anahtar = f.dosya + ":" + y.satir; if (gorulen.has(anahtar)) continue; gorulen.add(anahtar);
    const en = adaylar.sort((a, b) => b.o.length - a.o.length)[0];
    istatistik.celiski++;
    bulgular.push({ denetim: "belgeKod.yuvarlama", kanitTuru: "statik", fonksiyon: f.ad, dosya: f.dosya, kodSatiri: y.satir, kod: `Math.${y.f}(${y.arg})`,
      belgeKaynagi: { dosya: en.r.dosya }, alinti: en.r.cumle, ortakKavram: en.o,
      beklenen: yon === "floor" ? "aşağı yuvarlama (Math.floor)" : "yukarı yuvarlama (Math.ceil)", gozlenen: `Math.${y.f}`,
      kokNedenIddiasi: `Belge ${yon === "floor" ? "aşağı" : "yukarı"} yuvarlamayı söylüyor, kod ${y.f === "floor" ? "aşağı" : "yukarı"} yuvarlıyor` });
  }

  // 3) Alt/üst sınır yönü: adı "min/minimum/floor/lowest" olan sınır Math.min içinde, "max/cap/ceiling/limit" olan
  //    sınır Math.max içinde kullanılıyorsa ve belge bu sınırı aynı yönde tanımlıyorsa çelişki.
  const sinirlar = kurallar.filter((r) => r.tur === "sinir");
  istatistik.sinir = sinirlar.length;
  const ALT = /^(min|minimum|floor|lowest|least)/i, UST = /^(max|maximum|cap|ceiling|limit|most)/i;
  for (const f of fonksiyonlar) for (const m of f.minmax) {
    for (const a of m.args) {
      const son = a.split(/[.\s]/).filter(Boolean).at(-1) ?? "";
      const yon = ALT.test(son) ? "alt" : UST.test(son) ? "ust" : null;
      if (!yon) continue;
      const yanlis = (yon === "alt" && m.f === "min") || (yon === "ust" && m.f === "max");
      if (!yanlis) continue;
      const kodKok = new Set([...fnKokleri(f), ...kokler(a)]);
      const adaylar = sinirlar.filter((r) => r.yon === yon).map((r) => ({ r, o: ortak(r.baglam, kodKok) })).filter((x) => x.o.length >= 2);
      if (!adaylar.length) continue;
      istatistik.eslesen++;
      if (sinirlar.some((r) => r.yon !== yon && ortak(r.baglam, kodKok).length >= 2)) { istatistik.cekimser++; continue; }
      const anahtar = f.dosya + ":" + m.satir; if (gorulen.has(anahtar)) continue; gorulen.add(anahtar);
      const en = adaylar.sort((p, q) => q.o.length - p.o.length)[0];
      istatistik.celiski++;
      bulgular.push({ denetim: "belgeKod.sinirYonu", kanitTuru: "statik", fonksiyon: f.ad, dosya: f.dosya, kodSatiri: m.satir, kod: m.metin,
        belgeKaynagi: { dosya: en.r.dosya }, alinti: en.r.cumle, ortakKavram: en.o,
        beklenen: yon === "alt" ? `${son} bir alt sınır: Math.max ile uygulanmalı` : `${son} bir üst sınır: Math.min ile uygulanmalı`,
        gozlenen: `Math.${m.f} kullanılmış`, kokNedenIddiasi: `Belgedeki ${yon === "alt" ? "en az" : "en fazla"} sınırı ters yönde uygulanıyor` });
    }
  }
  // 4) Belgede yazan bir sınırın kodda tanımlanıp hiç kullanılmaması: MAX_/MIN_/CAP/LIMIT adlı sabit, belgede aynı
  //    değerle "en fazla/en az" diye geçiyor, ama tanımı dışında hiçbir kaynak dosyada adı geçmiyor.
  const metinler = new Map();
  for (const d of k.kaynak.slice(0, 2000)) { try { metinler.set(d, readFileSync(join(kok, d), "utf8")); } catch { /* yok */ } }
  const SINIR_ADI = /^(MAX|MIN|MAXIMUM|MINIMUM)_|_(MAX|MIN|CAP|LIMIT|CEILING|FLOOR)(_|$)/;
  for (const o of olgular) for (const [isim, v] of o.sabit) {
    if (!SINIR_ADI.test(isim)) continue;
    const re = new RegExp(`\\b${isim}\\b`, "g");
    let kullanim = 0;
    for (const [d, m] of metinler) kullanim += (m.match(re) || []).length - (d === o.dosya ? 1 : 0);
    if (kullanim > 0) continue;
    const sKok = kokler(isim);
    const aday = kurallar.filter((r) => (r.tur === "esik" && r.n === v) || (r.tur === "sinir" && new RegExp(`\\b${v}\\b`).test(r.cumle)))
      .map((r) => ({ r, o: ortak(r.baglam, sKok) })).filter((x) => x.o.length >= 2).sort((a, b) => b.o.length - a.o.length)[0];
    if (!aday) continue;
    istatistik.celiski++;
    bulgular.push({ denetim: "belgeKod.kullanilmayanSinir", kanitTuru: "statik", fonksiyon: null, dosya: o.dosya, kodSatiri: null, kod: `${isim} = ${v}`,
      belgeKaynagi: { dosya: aday.r.dosya }, alinti: aday.r.cumle, ortakKavram: aday.o,
      beklenen: `${isim} (${v}) belgedeki sınırı uygulamak için kullanılmalı`, gozlenen: "sabit tanımlı ama hiçbir yerde kullanılmıyor",
      kokNedenIddiasi: "Belgedeki sınır kodda uygulanmıyor olabilir" });
  }
  return { bulgular, istatistik };
}
