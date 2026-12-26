import { oz } from "./guvenli-nesne.mjs";
// Belgeden (README/USAGE/JSDoc) alan bağımsız sözleşme çıkarımı. Kod gövdesinden beklenen değer HESAPLANMAZ;
// koddan yalnız girdi şekli ipuçları (parametre alanları) alınır. Her sözleşme maddesi kaynak dosya:satır taşır.
// Belgede açık olmayan davranış için özellik üretilmez (sessiz kalınır, hata üretilmez).
import { ifadeleriBul, sozelDuzelt, tokenle, ayristir, adlar, yaz } from "./ifade.mjs";
const TIP_KELIME = { string: "string", strings: "string", ascii: "string", boolean: "boolean", booleans: "boolean", integer: "integer", integers: "integer", number: "number", numeric: "number", count: "integer", id: "string", ids: "string" };
const temizle = (s) => s.replace(/`/g, "");

export function genelKurallar(genelIfadeler) {
  const g = { tamsayi: false, negatifDegil: false, salt: false, belirleyici: false, kaynak: [] };
  for (const x of genelIfadeler) {
    const m = x.metin.toLowerCase();
    if (/nonnegative integers?|non-negative integers?|whole (numbers|units)/.test(m) && /numeric|number|input/.test(m)) { g.tamsayi = true; g.negatifDegil = true; g.kaynak.push(x); }
    if (/read-only|do not mutate|must not mutate|pure (js )?functions?|without side effects/.test(m)) { g.salt = true; g.belirleyici = /pure/.test(m) || g.belirleyici; g.kaynak.push(x); }
  }
  return g;
}

function paramTipi(ad, metin, kodAlanlari, jsTip) {
  const m = temizle(metin);
  if (jsTip) { const t = jsTip.toLowerCase(); if (/\[\]|array</.test(t)) return { kanit: "jsdoc", tur: "dizi", eleman: /string/.test(t) ? { tur: "string" } : /number/.test(t) ? { tur: "sayi" } : { tur: "nesne", alanlar: {} } }; if (/boolean/.test(t)) return { tur: "boolean", kanit: "jsdoc" }; if (/string/.test(t)) return { tur: "string", kanit: "jsdoc" }; if (/number|bigint/.test(t)) return { tur: "sayi", kanit: "jsdoc" }; }
  const elemanAlanlari = oz(kodAlanlari, ad + "[]");
  const govde = new RegExp(`\\b${ad}\\b[^.;]*?\\b(have|has|with|contain|each have)\\b([^.;]*)`, "i").exec(m) || (new RegExp(`^${ad}\\b`, "i").test(ad) ? null : null);
  const satirlar = /\b(rows|items|entries|records|lines)\b[^.;]*\b(have|has|each have|with)\b([^.;]*)/i.exec(m);
  const tanim = govde?.[2] || (satirlar && new RegExp(`\\b${ad}\\b`, "i").test(m) ? satirlar[3] : null);
  if (elemanAlanlari || (tanim && /,| and /.test(tanim))) {
    const alanlar = Object.create(null);
    const kaynakMetin = tanim || "";
    for (const k of elemanAlanlari || []) alanlar[k] = { tur: "sayi" };
    for (const x of kaynakMetin.matchAll(/(unique\s+)?(string|integer|number|boolean)\s+(\w+)/gi)) alanlar[x[3]] = { tur: x[2].toLowerCase() === "string" ? "string" : x[2].toLowerCase() === "boolean" ? "boolean" : "sayi", benzersiz: !!x[1] };
    for (const x of kaynakMetin.matchAll(/(\w+)\s+and\s+(string|integer|number|boolean)\s+(\w+)/gi)) if (!alanlar[x[1]] && /^[a-z]\w*$/i.test(x[1])) alanlar[x[1]] = { tur: "sayi" };
    for (const k of Object.keys(alanlar)) if (/^(id|key|name|code|sku|lot)$/i.test(k) && alanlar[k].tur === "sayi" && !new RegExp(`(integer|number)\\s+${k}`, "i").test(kaynakMetin)) alanlar[k] = { tur: "string", benzersiz: /unique/i.test(kaynakMetin) };
    if (Object.keys(alanlar).length) return { tur: "dizi", eleman: { tur: "nesne", alanlar }, kanit: tanim ? "belge" : "kod" };
  }
  const yakın = new RegExp(`\\b(?:(\\w+)\\s+)?${ad}\\b`, "i").exec(m);
  if (/^(ids|tags|names|codes|keys|labels|strings|list)$/i.test(ad) || /[a-z](Ids|Tags|Names|Codes|Keys|Labels|List)$/.test(ad) || new RegExp(`${ad}[^.;]{0,40}\\b(string )?ids?\\b|list of strings|string ids`, "i").test(m) && /s$/.test(ad)) return { tur: "dizi", eleman: { tur: "string" }, kanit: "belge" };
  if (oz(kodAlanlari, ad)?.some((k) => ["split", "trim", "toUpperCase", "toLowerCase", "padStart", "padEnd", "charAt", "charCodeAt", "startsWith", "endsWith", "replace", "match", "normalize"].includes(k))) return { tur: "string", kanit: "kod" };
  if (/[a-z](Name|Text|Code|Label|Title|Message|Path|Word|String)$/.test(ad) || /^(text|word|title|message|path|str|s)$/i.test(ad)) return { tur: "string", kanit: "ad" };
  if (oz(kodAlanlari, ad)?.some((k) => ["map", "filter", "forEach", "reduce", "some", "every", "push", "sort", "flatMap", "find", "findIndex"].includes(k))) return { tur: "dizi", eleman: { tur: /ids|tags|names|keys/i.test(ad) ? "string" : "sayi" }, kanit: "kod" };
  if (/(^|[^a-z])(objects?|keys arbitrary|shallow merge|snapshot)/i.test(m) && new RegExp(`\\b${ad}\\b`, "i").test(m) && /object|merge|keys/i.test(m)) return { tur: "nesne", alanlar: Object.fromEntries((oz(kodAlanlari, ad) || []).map((k) => [k, { tur: "sayi" }])), serbestAnahtar: /arbitrary|any key/i.test(m), kanit: "belge" };
  if (/\bdate|day$|^date|asof|issued|due$|expires|purchased|delivered|filed|received$/i.test(ad) && /YYYY-MM-DD|date/i.test(m)) return { tur: "tarih", kanit: "belge" };
  if (yakın?.[1] && TIP_KELIME[yakın[1].toLowerCase()]) { const t = TIP_KELIME[yakın[1].toLowerCase()]; return { ...(t === "string" ? { tur: "string" } : t === "boolean" ? { tur: "boolean" } : { tur: "sayi" }), kanit: "belge" }; }
  if (/^(code|name|text|label|state|event|status|kind|type|mode|id|key)$/i.test(ad)) return { tur: "string", kanit: "ad" };
  if (/^(is|has|can|should)[A-Z]/.test(ad)) return { tur: "boolean", kanit: "ad" };
  return { tur: "sayi", kanit: "varsayim" };
}

function donusTipi(metin) {
  const m = temizle(metin).toLowerCase(); const t = new Set();
  const r = /\breturns?\s+(?:a\s+|an\s+|the\s+)?(?:new\s+)?(boolean|string|number|integer|array|list|object|id)\b/.exec(m);
  if (r) t.add({ boolean: "boolean", string: "string", number: "number", integer: "number", array: "array", list: "array", object: "object", id: "string" }[r[1]]);
  if (/^\s*true\b|\btrue (exactly )?(when|if)\b/.test(m)) t.add("boolean");
  if (t.size && /\bor null\b|\botherwise null\b|\bnull\b.*\bwhen\b|\breturn null\b/.test(m)) t.add("null");
  return t.size ? [...t] : null;
}

// JSDoc @returns tipini temel türlere çevirir. Anlaşılamayan bir parça (Date, Promise, özel sınıf, typedef, *)
// varsa tüm denetimden çekimser kalınır: tip metnini düz dizgi olarak karşılaştırmak yanlış alarm üretiyordu.
export function jsdocTipleri(tip) {
  if (typeof tip !== "string") return null;
  let m = tip.trim();
  if (m.startsWith("{") && m.endsWith("}") && !/^\{\s*[\w$]+\s*\??:/.test(m)) m = m.slice(1, -1).trim();
  const parcalar = []; let derinlik = 0, bas = 0;
  for (let i = 0; i < m.length; i++) { const c = m[i]; if ("<({[".includes(c)) derinlik++; else if (">)}]".includes(c)) derinlik--; else if (c === "|" && derinlik === 0) { parcalar.push(m.slice(bas, i)); bas = i + 1; } }
  parcalar.push(m.slice(bas));
  const t = new Set();
  for (let p of parcalar) {
    p = p.trim(); if (!p) return null;
    if (p.startsWith("?")) { t.add("null"); p = p.slice(1).trim(); }
    if (p.startsWith("!")) p = p.slice(1).trim();
    if (p.startsWith("(") && p.endsWith(")")) { const ic = jsdocTipleri(p.slice(1, -1)); if (!ic) return null; ic.forEach((x) => t.add(x)); continue; }
    const k = p.toLowerCase();
    if (/^(number|integer|int|float|double)$/.test(k)) t.add("number");
    else if (k === "string") t.add("string");
    else if (/^(boolean|bool)$/.test(k)) t.add("boolean");
    else if (k === "null") t.add("null");
    else if (/^(undefined|void)$/.test(k)) t.add("undefined");
    else if (/\[\]$/.test(k) || /^array(\.?<.*>)?$/.test(k)) t.add("array");
    else if (/^\{\s*[\w$]+\s*\??:/.test(p) || /^(object|record<.*>)$/.test(k)) t.add("object");
    else return null;
  }
  return t.size ? [...t] : null;
}

function enumDegerleri(ad, metin) {
  const m = temizle(metin);
  const r = new RegExp(`allowed\\s+${ad.replace(/s$/, "")}s?\\s+([a-z][\\w-]*(?:,\\s*[a-z][\\w-]*)+)`, "i").exec(m);
  return r ? r[1].split(/,\s*/) : null;
}

export function sozlesmeCikar(fn, belge, genel, jsdocMetin = "") {
  const metin = [belge?.metin || "", jsdocMetin].join(" ").trim();
  const adlarL = fn.params.map((p) => p.ad).filter(Boolean);
  const kaynak = belge ? { dosya: belge.dosya, satir: belge.satir } : { dosya: fn.dosya, satir: fn.satir, jsdoc: true };
  const s = { fonksiyon: fn.ad, modul: fn.dosya, kodSatiri: fn.satir, belge: belge ? { ...kaynak, metin: belge.metin } : null, params: Object.create(null), onkosullar: [], ozellikler: [], belirsiz: [] };
  if (!metin) { s.belirsiz.push("belgede bu fonksiyon için açıklama yok; yalnız sağlamlık ve belirlenimcilik denetlenir"); }
  const imzali = /signed|may be negative|negative allowed/i.test(metin);
  for (const p of fn.params) {
    if (!p.ad) { s.params["_" + fn.params.indexOf(p)] = { tur: "nesne", alanlar: Object.fromEntries((p.desen || []).map((k) => [k, { tur: "sayi" }])) }; continue; }
    const jt = fn.jsdoc.find((j) => j.etiket === "param" && j.ad === p.ad)?.tip || p.tip;
    const t = paramTipi(p.ad, metin, fn.parametreAlanlari || {}, jt);
    const en = t.tur === "string" ? enumDegerleri(p.ad, metin) : null; if (en) t.degerler = en;
    if (t.tur === "sayi" && t.kanit === "varsayim" && metin && new RegExp(`\\b(integer|number|numeric|count|minutes?|days?|amount|quantity|percent\\w*|rate)\\b[^.;]{0,30}\\b${p.ad}\\b|\\b${p.ad}\\b[^.;]{0,30}\\b(integer|number|minutes?|days?|>=|<=|<|>|\\d)`, "i").test(temizle(metin))) t.kanit = "belge";
    if (t.tur === "sayi") { if (genel.tamsayi) t.tamsayi = true; if (genel.negatifDegil && !(imzali && new RegExp(`signed|${p.ad}`, "i").test(metin))) t.min = 0; if (imzali) delete t.min; }
    s.params[p.ad] = t;
  }
  const dt = donusTipi(metin) || jsdocTipleri(fn.jsdoc.find((j) => j.etiket === "returns" || j.etiket === "return")?.tip);
  if (dt) s.ozellikler.push({ tur: "donusTipi", tipler: dt, kaynak });
  if (!metin) return s;
  const m = sozelDuzelt(temizle(metin)).replace(/\bcannot exceed\b|\bmust not exceed\b|\bmay not exceed\b/gi, "<=");
  // aralık önkoşulları: "all in [a,b]", "p a..b", "p in [a,b]"
  const hepsi = /\ball in \[(-?\d+),\s*(-?\d+)\]/i.exec(m);
  if (hepsi) for (const [a, t] of Object.entries(s.params)) if (t.tur === "sayi") { t.min = Math.max(t.min ?? -Infinity, +hepsi[1]); t.max = +hepsi[2]; }
  for (const x of m.matchAll(/\b([A-Za-z_]\w*)\s+(-?\d+)\.\.(-?\d+)\b/g)) if (s.params[x[1]]?.tur === "sayi") { s.params[x[1]].min = +x[2]; s.params[x[1]].max = +x[3]; }
  // ifadeler
  const ifadeler = ifadeleriBul(m, adlarL);
  const parcalar = m.split(/;|\.\s/);
  let esitlik = null;
  for (const f of ifadeler) {
    const kars = f.ifade.t === "kars";
    const p = f.parca.toLowerCase();
    if (kars && /\btrue\b[^.;]*\b(when|if)\b/.test(p)) s.ozellikler.push({ tur: "kosul", ifade: f.ifade, metin: f.metin, kaynak });
    else if (kars && !/\btrue|false|return/.test(p)) s.onkosullar.push({ ifade: f.ifade, metin: f.metin, kaynak });
    else if (!kars && !esitlik) {
      const ilk = f.metin.match(/^[a-z]+\(|^\(*([A-Za-z_]\w*)/i);
      const once = p.split(/\breturns?\b/i);
      const donusSonrasi = once.length > 1;
      const kisaOnek = (() => { const tk = tokenle(p.replace(/[^\w$\s.+\-*/%(),<>=!]/g, " ")) || []; const ilkTok = tokenle(f.metin.replace(/[()]/g, " "))?.[0]; const i = tk.indexOf(ilkTok); return i >= 0 && i <= 3 && !/\b(is|are|was)\b/.test(tk.slice(0, i).join(" ")); })();
      if ((donusSonrasi || kisaOnek) && !(dt && dt.every((x) => x === "string" || x === "boolean" || x === "array"))) esitlik = f;
    }
  }
  // aralık içi boolean: "<p> within [a,b)"
  const ara = /\b([A-Za-z_]\w*)\s+within\s+([[(])\s*([A-Za-z_]\w*|-?\d+)\s*,\s*([A-Za-z_]\w*|-?\d+)\s*([\])])/.exec(m);
  if (ara && s.params[ara[1]]) { const o = (x) => /^-?\d/.test(x) ? x : x; const alt = ara[2] === "[" ? ">=" : ">", ust = ara[5] === "]" ? "<=" : "<"; const metinK = `${ara[1]} ${alt} ${o(ara[3])} && ${ara[1]} ${ust} ${o(ara[4])}`; try { const izin = new Set(adlarL); const e1 = ayristir(tokenle(`${ara[1]} ${alt} ${ara[3]}`), izin), e2 = ayristir(tokenle(`${ara[1]} ${ust} ${ara[4]}`), izin); s.ozellikler.push({ tur: "kosul", ifade: { t: "ve", a: e1, b: e2 }, metin: metinK, kaynak }); } catch {} }
  const tabanSifir = /\b(floored|clipped|clamped|bounded) at zero\b|\bnever negative\b|\bnot (go )?below zero\b/i.test(m);
  const tavan = /\bcapped(?: at)? (-?\d+)\b/i.exec(m);
  const sifir = [...m.matchAll(/\b([A-Za-z_]\w*)\s+(?:is\s+)?zero\s+(?:returns?|gives|yields)\s+(-?\d+|true|false|null)\b/gi)].filter((x) => s.params[x[1]]);
  const sifir2 = [...m.matchAll(/\bzero\s+([A-Za-z_]\w*)\s+(?:requires?|returns?|gives|means)\s+zero\b/gi)].filter((x) => s.params[x[1]]);
  const bos = /\bempty\s+(?:returns?\s+)?(true|false|0|null)\b/i.exec(m);
  const sabitDonus = /\breturns?\s+([A-Za-z_]\w*|-?\d+)\s+(?:when|if)\s+([^;.]+)[;.]\s*otherwise\s+([A-Za-z_]\w*|-?\d+)\b/i.exec(m);
  if (!esitlik && sabitDonus) { const deger = (x) => (/^-?\d+$/.test(x) ? { t: "sayi", v: +x } : adlarL.includes(x) ? { t: "ad", ad: x } : null); const a = deger(sabitDonus[1]), b = deger(sabitDonus[3]); const k = ifadeleriBul(sabitDonus[2], adlarL).find((x) => x.ifade.t === "kars"); if (a && b && k) s.ozellikler.push({ tur: "esitlik", ifade: a, metin: `${sabitDonus[1]} when ${yaz(k.ifade)}, otherwise ${sabitDonus[3]}`, kosulIfade: k.ifade, aksiIfade: b, sifirKurallari: [], tavan: null, kaynak }); }
  let kosulIfade = null, aksi;
  if (esitlik) { const kuy = /\b(when|if)\b(.+)$/i.exec(esitlik.parca); if (kuy) { const k2 = ifadeleriBul(kuy[2], adlarL).find((x) => x.ifade.t === "kars"); if (k2) kosulIfade = k2.ifade; } const ak = /\botherwise\s+(null|true|false|-?\d+)\b/i.exec(m); if (kosulIfade && ak) aksi = JSON.parse(ak[1].toLowerCase()); }
  if (esitlik) s.ozellikler.push({ tur: "esitlik", ifade: esitlik.ifade, metin: esitlik.metin + (kosulIfade ? ` (yalnız ${yaz(kosulIfade)} iken${aksi !== undefined ? ", aksi " + JSON.stringify(aksi) : ""})` : ""), kosulIfade, aksi, tabanSifir, tavan: tavan ? +tavan[1] : null, sifirKurallari: [...sifir.map((x) => ({ param: x[1], deger: JSON.parse(x[2]) })), ...sifir2.map((x) => ({ param: x[1], deger: 0 }))], kaynak });
  else {
    if (tabanSifir && (!dt || dt.includes("number"))) s.ozellikler.push({ tur: "negatifDegil", kaynak });
    if (tavan) s.ozellikler.push({ tur: "ustSinir", deger: +tavan[1], kaynak });
    for (const x of sifir) s.ozellikler.push({ tur: "sifirKurali", param: x[1], deger: JSON.parse(x[2]), kaynak });
    for (const x of sifir2) s.ozellikler.push({ tur: "sifirKurali", param: x[1], deger: 0, kaynak });
  }
  const diziP = Object.entries(s.params).filter(([, t]) => t.tur === "dizi" || t.tur === "string").map(([a]) => a);
  const uz = /\bat least\s+([A-Za-z_]\w*|\d+)\s+(digits|characters|chars|letters)\b/i.exec(temizle(metin));
  if (uz && (s.params[uz[1]] || /^\d+$/.test(uz[1]))) s.ozellikler.push({ tur: "enAzUzunluk", param: /^\d+$/.test(uz[1]) ? null : uz[1], deger: /^\d+$/.test(uz[1]) ? +uz[1] : null, kaynak });
  if (/\b(ascending|sorted|in order)\b/i.test(m) && dt?.includes("array")) s.ozellikler.push({ tur: "sirali", yon: /descending/i.test(m) ? -1 : 1, kaynak });
  if (bos && diziP.length === 1) s.ozellikler.push({ tur: "bosKurali", param: diziP[0], deger: JSON.parse(bos[1]), kaynak });
  if (/\bunique\b/i.test(m) && dt?.includes("array")) s.ozellikler.push({ tur: "benzersiz", kaynak });
  if (genel.salt) s.ozellikler.push({ tur: "degistirmez", kaynak: genel.kaynak[0] });
  if (genel.belirleyici || genel.salt) s.ozellikler.push({ tur: "belirlenimci", kaynak: genel.kaynak[0] });
  if (!s.ozellikler.some((o) => ["esitlik", "kosul"].includes(o.tur))) s.belirsiz.push("belgede tek anlamlı formül ya da koşul bulunamadı; değer denetlenmez");
  return s;
}
