// Anlam katmanı: yerel model belge diliminden test edilebilir sözleşme ADAYI üretir; motor adayı bağımsız denetler.
// Model asla doğru/yanlış kararı vermez. Aday ancak (1) şemaya uyar, (2) alıntısı kaynak dosyada birebir bulunur,
// (3) çelişkisizdir ve (4) gerçek çalıştırmada 3/3 aynı uyuşmazlığı verirse bulgu adayı olur. Kanıtlı sayılmak için
// ayrıca alıntının olumsuz/sayısal desteği ve modelin bağımsız ikinci okumasının aynı beklentiyi vermesi gerekir.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { ayristir, yorumla, sabitler, esit, IZINLI_FONKSIYONLAR } from "./dsl.mjs";
import { sohbet } from "./model.mjs";

const SISTEM = "You turn documented rules into concrete test cases for a JavaScript function. Use ONLY the excerpts you are given. Do not guess behaviour the excerpts do not state. You never see the function body. Answer with JSON only.";
const SAYI_SOZ = { zero: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, hundred: 100, thousand: 1000 };
export const normal = (s) => String(s ?? "").replace(/^\s*\d+\|\s?/gm, "").replace(/[`*_>"“”'’]/g, "").replace(/^\s*[-+]\s+/gm, "").replace(/\s+/g, " ").trim().toLowerCase();
const OLUMSUZ = /\b(cannot|can't|can not|must not|may not|not allowed|only|never|error|errors|reject|rejects|rejected|invalid|throw|throws|fail|fails|refuse|refused|forbidden|disallowed|prevent|blocked|unless|no longer)\b/i;

function ipucuParam(fn, s) {
  return fn.params.map((p, i) => {
    const ad = p.ad ?? `arg${i}`; const t = s?.params?.[ad];
    const tip = p.tip || (t && t.kanit !== "varsayim" ? t.tur : null);
    const alan = fn.parametreAlanlari?.[ad]; const desen = p.desen ? `{${p.desen.join(", ")}}` : null;
    return `${ad}${tip ? ` (${tip})` : ""}${desen ? ` object with ${desen}` : alan?.length ? ` (fields used: ${alan.slice(0, 8).join(", ")})` : ""}`;
  }).join("; ");
}

const HER = { anyOf: [{ type: "number" }, { type: "string" }, { type: "boolean" }, { type: "array" }, { type: "object" }, { type: "null" }] };
const TIP = { sayi: { type: "number" }, string: { type: "string" }, tarih: { type: "string" }, boolean: { type: "boolean" }, dizi: { type: "array" }, nesne: { type: "object" } };
// Parametre tipi yalnız kanıt varsa daraltılır (JSDoc/TS, belge, kod kullanımı); tahminse her JSON değeri serbest
export function paramSemasi(fn, s) {
  return Object.fromEntries(fn.params.map((p, i) => { const ad = p.ad ?? `arg${i}`; const t = s?.params?.[ad]; return [ad, t && !["varsayim", "ad"].includes(t.kanit) && TIP[t.tur] ? TIP[t.tur] : p.desen || fn.parametreAlanlari?.[ad]?.length ? { type: "object" } : HER]; }));
}
export function semaKur(fn, kardesler, s) {
  const ad = fn.params.map((p, i) => p.ad ?? `arg${i}`);
  const girdi = { type: "object", properties: paramSemasi(fn, s), required: ad };
  const adim = { type: "object", properties: { call: kardesler.length ? { type: "string", enum: kardesler } : { type: "string" }, input: { type: "object" } }, required: ["call", "input"] };
  const test = { type: "object", properties: { quote: { type: "string" }, file: { type: "string" }, line: { type: "integer" }, ...(kardesler.length ? { before: { type: "array", maxItems: 3, items: adim } } : {}), input: girdi, expect: { type: "object", properties: { kind: { type: "string", enum: ["value", "throws", "returns", "check"] }, value: HER, check: { type: "string" } }, required: ["kind"] }, certain: { type: "boolean" } }, required: ["quote", "file", "line", "input", "expect", "certain"] };
  return { type: "object", properties: { tests: { type: "array", maxItems: 4, items: test } }, required: ["tests"] };
}

export function istemKur(fn, dilim, kardesler, s) {
  return [
    `Function under test: ${fn.ad}(${fn.params.map((p, i) => p.ad ?? `arg${i}`).join(", ")}) exported from ${fn.dosya}.`,
    `Parameters: ${ipucuParam(fn, s) || "(none)"}.`,
    kardesler.length ? `Other functions exported by the same module (usable in "before" steps): ${kardesler.join(", ")}.` : "",
    `Excerpts (file:line):`, dilim.metin, ``,
    `Write up to 4 test cases for ${fn.ad} that follow rules the excerpts state. For each case:`,
    `- "quote": copy, word for word, the sentence from the excerpts that states the rule; "file" and "line": where it is.`,
    `- "input": a concrete value for every parameter.${kardesler.length ? ` "before" (optional): calls made first, e.g. to create an object; use {"$from": 0} in "input" to pass the result of before-step 0.` : ""}`,
    `- "expect": {"kind":"value","value":<exact result>} or {"kind":"throws"} or {"kind":"returns"} (does not throw) or {"kind":"check","check":"<condition>"} where the condition may use sonuc (the result), the parameter names, numbers, "strings", == != < <= > >= && || ! + - * / and ${IZINLI_FONKSIYONLAR.join(", ")}.`,
    `- "certain": true only if the quoted sentence states this outcome directly.`,
    `Write every input as the plain JSON value the function receives (a number is 3, not {"value": 3}; a date string is "2024-05-01").`,
    `If the excerpts state no rule for ${fn.ad}, answer {"tests": []}.`,
    `Example for a different function shipFee(orderTotal) and the excerpt line 4 "Orders over 100 ship for free.": {"tests":[{"quote":"Orders over 100 ship for free.","file":"README.md","line":4,"input":{"orderTotal":150},"expect":{"kind":"value","value":0},"certain":true}]}`,
  ].filter(Boolean).join("\n");
}

const yerTutucu = (v) => (v && typeof v === "object" && !Array.isArray(v) && Object.keys(v).length === 1 && Number.isInteger(v.$from) ? { __onceki: v.$from } : Array.isArray(v) ? v.map(yerTutucu) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, yerTutucu(x)])) : v);

// Kural cümleleri: dilimden fonksiyonla ilgili, kural taşıyan cümleleri seçer (motor seçer; model alıntı uyduramaz)
const KURAL = /\b(at most|at least|no more|more than|less than|fewer|under|over|or more|or over|or less|up to|until|before|after|only|never|always|must|cannot|can't|may not|not allowed|each|every|per|free|half|percent|%|refus\w*|reject\w*|error|starts?|moves?|becomes?|final|returns?|empty|zero|limit\w*|maximum|minimum|exceed\w*|rounded|round\w*|followed by|same format|unless|otherwise|if|when)\b/i;
export function kuralCumleleri(dilim, fn, enFazla = 3, digerAdlar = []) {
  const ad = fn.params.map((p, i) => p.ad ?? `arg${i}`);
  const kok3 = (w) => w.toLowerCase().replace(/(ings?|ed|es|s)$/, "");
  const sozcuk = [...String(fn.ad).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/), ...ad.flatMap((p) => String(p).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/))].filter((w) => w && w.length >= 4).map(kok3);
  const out = [];
  for (const k of dilim.kaynaklar) {
    if (k.tur === "test" || /^\s*```/.test(k.metin)) continue;
    const satirlar = k.metin.split("\n").filter((x) => !/^\s*\|/.test(x) && !/^\s*[-:| ]{3,}$/.test(x));
    const duz = satirlar.map((x) => x.replace(/^\s*(\/\/+|\/?\*+\/?|#+|[-*+]\s)\s?/, "")).join(" ").replace(/\s+/g, " ");
    const cumleler = duz.split(/(?<=[.;!?])\s+(?=[A-Z`"(])/).map((c) => c.trim()).filter((c) => c.length >= 15 && c.length <= 320);
    const paragrafAdli = new RegExp(`\\b${fn.ad.toLowerCase()}\\b`).test(normal(duz));
    if (k.tur === "belge" && !paragrafAdli && digerAdlar.some((d) => d !== fn.ad && new RegExp(`\\b${d.toLowerCase()}\\b`).test(normal(duz)))) continue;
    for (const c of cumleler) {
      const q = normal(c);
      const kisaAd = fn.ad.length < 4;
      const adli = kisaAd ? new RegExp("`" + fn.ad.toLowerCase() + "(\\(|`)").test(c.toLowerCase()) : new RegExp(`\\b${fn.ad.toLowerCase()}\\b`).test(q), soz = sozcuk.filter((w) => q.includes(w)).length;
      if (!adli && digerAdlar.some((d) => d !== fn.ad && new RegExp(`\\b${d.toLowerCase()}\\b`).test(q))) continue;
      if (/```|<<|\||\bnode\s+\S+\.(c|m)?js\b|^\s*[$>]/.test(c) || (c.replace(/[A-Za-z\s]/g, "").length / c.length) > 0.3) continue;
      // Ad yalnız virgüllü bir ad listesinde geçiyorsa (komut/işlem listesi) bu bir kural cümlesi değildir
      if (new RegExp(`(^|,\\s*)\`?${fn.ad.toLowerCase()}\`?\\s*(,|$)`).test(q) && (q.match(/,/g) || []).length >= 2) continue;
      const kural = KURAL.test(c) || /%|\d|\b(off|discount\w*|costs?|pays?|fee|fees|charged?|price|free|late|early|days?|minutes?|hours?|percent|one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|half|fourteen)\b/i.test(c);
      if (!kural) continue;
      const puan = (adli ? 6 : 0) + soz * 2 + (k.tur === "yorum" ? 5 : 0) + (paragrafAdli ? 3 : 0) + (/\d|\b(one|two|three|four|five|six|seven|eight|nine|ten|twelve|fifteen|twenty|half|fourteen)\b/i.test(c) ? 1 : 0);
      if (puan < 3) continue;
      out.push({ cumle: c, puan, kaynak: k, baglam: duz.slice(0, 700) });
    }
  }
  const gor = new Set();
  return out.sort((a, b) => b.puan - a.puan).filter((x) => { const k = normal(x.cumle); if (gor.has(k)) return false; gor.add(k); return true; }).slice(0, enFazla);
}
export function semaCumle(fn, kardesler, s) {
  const ad = fn.params.map((p, i) => p.ad ?? `arg${i}`);
  const adim = { type: "object", properties: { call: kardesler.length ? { type: "string", enum: kardesler } : { type: "string" }, input: { type: "object" } }, required: ["call", "input"] };
  const test = { type: "object", properties: { ...(kardesler.length ? { before: { type: "array", maxItems: 3, items: adim } } : {}), input: { type: "object", properties: paramSemasi(fn, s), required: ad }, expect: { type: "object", properties: { kind: { type: "string", enum: ["value", "throws", "returns", "check"] }, value: HER, check: { type: "string" } }, required: ["kind"] }, certain: { type: "boolean" } }, required: ["input", "expect", "certain"] };
  return { type: "object", properties: { tests: { type: "array", maxItems: 2, items: test } }, required: ["tests"] };
}
export function istemCumle(fn, cumle, kardesler, s) {
  return [
    `Function under test: ${fn.ad}(${fn.params.map((p, i) => p.ad ?? `arg${i}`).join(", ")}) exported from ${fn.dosya}.`,
    `Parameters: ${ipucuParam(fn, s) || "(none)"}.`,
    kardesler.length ? `Other functions exported by the same module (usable in "before" steps): ${kardesler.join(", ")}.` : "",
    `Context from ${cumle.kaynak.dosya}: ${cumle.baglam}`,
    `Rule to test: "${cumle.cumle}"`,
    `Write up to 2 test cases for ${fn.ad} that check exactly this rule. Pick inputs at the edge of the rule (for example exactly at a limit, or one past it).`,
    `- "input": the plain JSON value of every parameter (a number is 3, not {"value": 3}; a date string is "2024-05-01").${kardesler.length ? ` "before" (optional): calls made first, e.g. to create an object; use {"$from": 0} in "input" to pass the result of before-step 0.` : ""}`,
    `- "expect" is one of:`,
    `  {"kind":"check","check":"<condition>"}: preferred. Do not work numbers out in your head; write the rule as a condition and the checker computes it. The condition may use sonuc (the result), the parameter names, numbers, "strings", == != < <= > >= && || ! + - * / % and ${IZINLI_FONKSIYONLAR.join(", ")} (addDays("2024-05-01", 3) is "2024-05-04"; sonuc.field reads a field).`,
    `  {"kind":"value","value":...}: only for a literal stated or obvious from the rule, such as true/false for yes/no answers, 0, or a status word.`,
    `  {"kind":"throws"}: only if the rule says the call is refused or raises an error. {"kind":"returns"}: the call must not raise an error.`,
    `- "certain": true only if the rule states this outcome directly.`,
    `If the rule does not say what ${fn.ad} returns or does, answer {"tests": []}.`,
    `Examples for other functions:`,
    `rule "Orders of 100 or more ship for free." for shipFee(orderTotal): {"tests":[{"input":{"orderTotal":100},"expect":{"kind":"value","value":0},"certain":true}]}`,
    `rule "Members get 5% off the price." for memberPrice(price): {"tests":[{"input":{"price":80},"expect":{"kind":"check","check":"sonuc == price * 0.95"},"certain":true}]}`,
    `rule "A guest may book at most two rooms." for canBook(rooms): {"tests":[{"input":{"rooms":2},"expect":{"kind":"value","value":true},"certain":true},{"input":{"rooms":3},"expect":{"kind":"value","value":false},"certain":true}]}`,
    `rule "Closed orders cannot be edited." for editOrder(order): {"tests":[{"input":{"order":{"state":"closed"}},"expect":{"kind":"throws"},"certain":true}]}`,
  ].filter(Boolean).join("\n");
}

// Alıntıyı dilimdeki kaynaklarda ve dosyanın kendisinde arar; bulunursa {dosya, bas, son}
export function alintiBul(kok, alinti, kaynaklar) {
  const q = normal(alinti);
  if (q.length < 12 || q.split(" ").length < 3) return { red: "alıntı çok kısa" };
  for (const k of kaynaklar) {
    if (!normal(k.metin).includes(q) && !normal(k.metin.split("\n").map((x) => x.replace(/^\s*(\/\/+|\/?\*+\/?|#+)\s?/, "")).join("\n")).includes(q)) continue;
    let satirlar; try { satirlar = readFileSync(join(kok, k.dosya), "utf8").split("\n"); } catch { continue; }
    const yorumsuz = satirlar.map((x) => x.replace(/^\s*(\/\/+|\/?\*+\/?|#+)\s?/, ""));
    if (!normal(satirlar.join("\n")).includes(q) && !normal(yorumsuz.join("\n")).includes(q)) continue;
    satirlar = yorumsuz;
    for (let i = k.bas - 1; i < k.son; i++) for (let j = i; j < Math.min(k.son, i + 8); j++) if (normal(satirlar.slice(i, j + 1).join("\n")).includes(q)) return { dosya: k.dosya, bas: i + 1, son: j + 1, tur: k.tur, kaynak: k };
    return { dosya: k.dosya, bas: k.bas, son: k.son, tur: k.tur, kaynak: k };
  }
  return { red: "alıntı kaynakta yok (uydurma)" };
}

const sayilarMetinde = (m) => { const out = new Set(); for (const x of m.matchAll(/-?\d+(?:\.\d+)?/g)) out.add(Number(x[0])); for (const [w, v] of Object.entries(SAYI_SOZ)) if (new RegExp(`\\b${w}\\b`, "i").test(m)) out.add(v); return out; };
const girdiDegerleri = (g, out = { sayi: new Set(), metin: new Set() }) => { if (typeof g === "number") out.sayi.add(g); else if (typeof g === "string") out.metin.add(g.toLowerCase()); else if (g && typeof g === "object") Object.values(g).forEach((x) => girdiDegerleri(x, out)); return out; };
const degerSabitleri = (v, out = { sayi: [], metin: [] }) => { if (typeof v === "number") out.sayi.push(v); else if (typeof v === "string") out.metin.push(v); else if (v && typeof v === "object") Object.values(v).forEach((x) => degerSabitleri(x, out)); return out; };

// Ham model çıktısını adaylara çevirir ve modelden bağımsız denetimleri uygular
export function adaylariDenetle(kok, fn, dilim, kardesler, ham, sabitCumle = null) {
  const sayac = { ham: 0, semaGecti: 0, alintiDogru: 0, uydurma: 0, kisa: 0, desteksiz: 0, gecersizGirdi: 0, gecersizKosul: 0, celiskili: 0, kabul: 0 };
  let veri; try { veri = JSON.parse(ham); } catch { return { sayac: { ...sayac, ayristirilamadi: 1 }, adaylar: [], reddedilen: [{ neden: "JSON ayrıştırılamadı" }] }; }
  const liste = Array.isArray(veri?.tests) ? veri.tests : [];
  const ad = fn.params.map((p, i) => p.ad ?? `arg${i}`);
  const adaylar = [], reddedilen = [];
  for (const t0 of liste.slice(0, 4)) {
    sayac.ham++;
    const t = sabitCumle && t0 && typeof t0 === "object" ? { ...t0, quote: sabitCumle.cumle, file: sabitCumle.kaynak.dosya, line: sabitCumle.kaynak.bas } : t0;
    const red = (neden, k) => { if (k) sayac[k]++; reddedilen.push({ neden, aday: t }); };
    if (!t || typeof t !== "object" || typeof t.quote !== "string" || !t.input || typeof t.input !== "object" || !t.expect || !["value", "throws", "returns", "check"].includes(t.expect.kind)) { red("şema dışı"); continue; }
    sayac.semaGecti++;
    const a = alintiBul(kok, t.quote, dilim.kaynaklar);
    if (a.red) { red(a.red, a.red.includes("kısa") ? "kisa" : "uydurma"); continue; }
    sayac.alintiDogru++;
    if (!ad.every((p) => Object.prototype.hasOwnProperty.call(t.input, p))) { red("eksik parametre", "gecersizGirdi"); continue; }
    // Yapısal düzeltme (anlamı değiştirmez, kaydedilir): {"value": x, …} sarmalı x'e açılır
    const duzeltme = [];
    for (const p of ad) { const v = t.input[p]; if (v && typeof v === "object" && !Array.isArray(v) && Object.prototype.hasOwnProperty.call(v, "value") && Object.keys(v).every((k) => ["value", "check", "type", "unit"].includes(k))) { t.input[p] = v.value; duzeltme.push(p); } }
    if (duzeltme.length) sayac.duzeltilen = (sayac.duzeltilen || 0) + 1;
    const nesneParam = ad.filter((p, i) => fn.params[i]?.desen || fn.parametreAlanlari?.[p]?.length);
    if (nesneParam.some((p) => { const v = t.input[p]; return !(v && typeof v === "object") ; })) { red("alan kullanılan parametreye nesne olmayan girdi", "gecersizGirdi"); continue; }
    // Belgelenmiş terim (tırnak içindeki ya da kod biçimli sözcük) yanlış yazılmışsa girdi geçersiz: "inprogress" ≠ "in progress"
    const terimler = [...String(dilim.metin).matchAll(/["“`']([^"”`'\n]{2,40})["”`']/g)].map((m) => m[1]);
    const sik = (x) => String(x).toLowerCase().replace(/[\s_\-]+/g, "");
    const yanlis = []; const tara2 = (v) => { if (typeof v === "string") { const e = terimler.find((tm) => sik(tm) === sik(v) && tm !== v); if (e) yanlis.push(`${v}→${e}`); } else if (v && typeof v === "object") Object.values(v).forEach(tara2); };
    tara2(t.input); if (Array.isArray(t.before)) t.before.forEach((b) => tara2(b?.input));
    if (yanlis.length) { red("belgelenmiş terim yanlış yazılmış: " + yanlis.slice(0, 2).join(", "), "gecersizGirdi"); continue; }
    const oncesi = Array.isArray(t.before) ? t.before.slice(0, 3) : [];
    if (oncesi.some((b) => !kardesler.includes(b?.call) || !b.input || typeof b.input !== "object")) { red("geçersiz önceki adım", "gecersizGirdi"); continue; }
    const kaynakMetni = a.kaynak.metin; const q = normal(t.quote);
    const destek = []; let desteksiz = null;
    let kosulAst = null;
    if (t.expect.kind === "check") { try { kosulAst = ayristir(String(t.expect.check || ""), ad); } catch (e) { red("koşul ayrıştırılamadı: " + e.message, "gecersizKosul"); continue; } const baglaclar = (n) => (n.t === "ikili" && n.op === "&&" ? [...baglaclar(n.a), ...baglaclar(n.b)] : [n]); if (baglaclar(kosulAst).some((c) => !JSON.stringify(c).includes('"ad":"sonuc"') && !JSON.stringify(c).includes('"ad":"onceki"'))) { red("koşulun bir parçası sonucu kullanmıyor (girdiye dair)", "gecersizKosul"); continue; } }
    if (t.expect.kind === "value" && t.expect.value === undefined) { red("beklenen değer yok", "gecersizKosul"); continue; }
    // Modelden bağımsız destek denetimi: beklenen metin sabitleri alıntıda/dilimde ya da girdide geçmeli; olumsuz beklentide alıntı olumsuz ifade içermeli
    const gd = girdiDegerleri([t.input, oncesi.map((b) => b.input)]);
    const sab = t.expect.kind === "value" ? degerSabitleri(t.expect.value) : kosulAst ? sabitler(kosulAst) : { sayi: [], metin: [] };
    const hesapMetni = (m) => /^\s*[-+]?\d[\d\s.:\/-]*\s*$/.test(String(m)) || /^\d{4}-\d{2}-\d{2}/.test(String(m));
    const metinDis = sab.metin.filter((m) => m && !hesapMetni(m) && !normal(kaynakMetni).includes(normal(m)) && !gd.metin.has(String(m).toLowerCase()) && !normal(t.quote).includes(normal(m)));
    if (metinDis.length) desteksiz = "beklenen metin belgede/girdide yok: " + metinDis.slice(0, 3).join(", ");
    const sm = sayilarMetinde(normal(t.quote));
    for (const n of [...sm]) { sm.add(n / 100); sm.add(1 - n / 100); sm.add(100 - n); sm.add(1 + n / 100); }
    if (/\bhalf\b/i.test(t.quote)) { sm.add(0.5); sm.add(2); } if (/\b(double|twice)\b/i.test(t.quote)) sm.add(2);
    const yakin = (n) => [...sm].some((m) => Math.abs(m - n) < 1e-9) || [...gd.sayi].some((m) => Math.abs(m - n) < 1e-9);
    const sayiDis = sab.sayi.filter((n) => ![0, 1, -1].includes(n) && !yakin(n));
    if (sayiDis.length && t.expect.kind === "check") desteksiz = desteksiz || "koşuldaki sabit kuralda geçmiyor: " + sayiDis.slice(0, 3).join(", ");
    else if (sayiDis.length) destek.push("hesaplanmış sayı (kuralda birebir yok): " + sayiDis.slice(0, 3).join(", "));
    if (t.expect.kind === "throws" && !OLUMSUZ.test(q)) desteksiz = "alıntı bir yasak/hata durumu söylemiyor";
    // İlgi: alıntı fonksiyonun adını, ad sözcüğünü ya da parametre sözcüğünü içermeli; yoksa yorum/test satırından gelmeli
    const kok3 = (w) => w.toLowerCase().replace(/(ings?|ed|es|s)$/, "");
    const sozcuk = [fn.ad, ...String(fn.ad).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/), ...ad.flatMap((p) => String(p).replace(/([a-z0-9])([A-Z])/g, "$1 $2").split(/[\s_]+/))].filter((w) => w && w.length >= 4).map(kok3);
    const ilgili = a.tur !== "belge" || q.includes(fn.ad.toLowerCase()) || sozcuk.some((w) => w.length >= 4 && q.includes(w));
    if (!ilgili) desteksiz = desteksiz || "alıntı bu fonksiyonun adını ya da parametrelerini anmıyor";
    if (!t.certain) desteksiz = desteksiz || "model emin değil";
    if (desteksiz) sayac.desteksiz++;
    adaylar.push({ fonksiyon: fn.ad, modul: fn.dosya, alinti: t.quote.trim(), kaynak: { dosya: a.dosya, bas: a.bas, son: a.son, tur: a.tur }, modelDosya: t.file, modelSatir: t.line,
      girdi: Object.fromEntries(ad.map((p) => [p, yerTutucu(t.input[p])])), oncesi: oncesi.map((b) => ({ fonksiyon: b.call, girdi: yerTutucu(b.input) })),
      beklenti: { tur: t.expect.kind, deger: t.expect.value, kosul: t.expect.kind === "check" ? t.expect.check : undefined }, kosulAst, desteksiz, destekNotu: destek, hesaplanmis: sayiDis.length > 0, ...(duzeltme.length ? { yapisalDuzeltme: duzeltme } : {}) });
  }
  // Çelişki: aynı girdi ve önceki adımlarda bağdaşmayan beklentiler → hepsi reddedilir
  const anahtar = (x) => JSON.stringify([x.girdi, x.oncesi]);
  const gruplar = new Map(); for (const x of adaylar) { const k = anahtar(x); if (!gruplar.has(k)) gruplar.set(k, []); gruplar.get(k).push(x); }
  const kalan = [];
  for (const g of gruplar.values()) {
    const tur = new Set(g.map((x) => (x.beklenti.tur === "throws" ? "throws" : "doner")));
    const degerler = g.filter((x) => x.beklenti.tur === "value").map((x) => x.beklenti.deger);
    const celiski = tur.size > 1 || degerler.some((v) => !esit(v, degerler[0]));
    if (celiski) { for (const x of g) { sayac.celiskili++; reddedilen.push({ neden: "çelişkili adaylar", aday: x }); } continue; }
    kalan.push(g[0]); for (const x of g.slice(1)) reddedilen.push({ neden: "tekrar aday", aday: x });
  }
  sayac.kabul = kalan.length;
  return { sayac, adaylar: kalan, reddedilen };
}

export function gorevYap(aday, fn, kardesFn = {}) {
  const ad = fn.params.map((p, i) => p.ad ?? `arg${i}`);
  const u = (v) => (v === undefined ? { __tur: "undefined" } : v);
  const adimArg = (b) => { const k = kardesFn[b.fonksiyon]; const pa = k ? k.params.map((p, i) => p.ad ?? `arg${i}`) : null; return pa && pa.some((x) => Object.prototype.hasOwnProperty.call(b.girdi, x)) ? pa.map((x) => u(b.girdi[x])) : Object.values(b.girdi).map(u); };
  return { modul: aday.modul, fonksiyon: aday.fonksiyon, argumanlar: ad.map((p) => u(aday.girdi[p])), ...(aday.oncesi.length ? { oncesi: aday.oncesi.map((b) => ({ fonksiyon: b.fonksiyon, argumanlar: adimArg(b) })) } : {}) };
}

// Gerçek gözlemle adayı karşılaştırır: gecti | hata | belirsiz
export function adayDenetle(aday, r) {
  if (!r) return { karar: "belirsiz", neden: "sonuç yok" };
  if (r.zamanAsimi || r.cokme) return { karar: "belirsiz", neden: "işçi zaman aşımı/çökme" };
  if (r.yok || r.yuklemeHatasi) return { karar: "belirsiz", neden: r.yuklemeHatasi ? "modül yüklenemedi" : "fonksiyon yok" };
  if (r.oncekiHatasi) return { karar: "belirsiz", neden: "önceki adım çalışmadı: " + (r.oncekiHatasi.mesaj || "") };
  const b = aday.beklenti;
  const gozlenen = r.firlatti ? { firlatti: r.firlatti } : r.donus;
  if (b.tur === "throws") return r.firlatti ? { karar: "gecti", gozlenen } : { karar: "hata", gozlenen, beklenen: "hata fırlatmalı" };
  if (b.tur === "returns") return r.firlatti ? { karar: "hata", gozlenen, beklenen: "hata fırlatmamalı" } : { karar: "gecti", gozlenen };
  if (r.firlatti) return { karar: "hata", gozlenen, beklenen: b.tur === "value" ? b.deger : b.kosul };
  const skaler = (v) => v === null || ["string", "number", "boolean"].includes(typeof v);
  const icinde = (o, v) => o && typeof o === "object" && Object.values(o).some((x) => esit(x, v) || icinde(x, v));
  if (b.tur === "value") { if (esit(r.donus, b.deger)) return { karar: "gecti", gozlenen }; if (skaler(b.deger) && r.donus && typeof r.donus === "object") return { karar: "belirsiz", neden: icinde(r.donus, b.deger) ? "beklenen değer sonucun bir alanında var (biçim farkı)" : "beklenen skaler, sonuç nesne (biçim farkı)", gozlenen }; return { karar: "hata", gozlenen, beklenen: b.deger }; }
  if (b.tur === "check" && r.donus && typeof r.donus === "object" && /^\s*sonuc\s*(==|!=)\s*(["'][^"']*["']|-?[\d.]+|true|false|null)\s*$/.test(b.kosul || "")) return { karar: "belirsiz", neden: "koşul tüm sonucu skalerle karşılaştırıyor, sonuç nesne (biçim farkı)", gozlenen };
  try {
    const ortam = { ...Object.fromEntries(Object.entries(aday.girdi).map(([k, v]) => [k, v && typeof v === "object" && Number.isInteger(v.__onceki) ? r.onceki?.[v.__onceki] : v])), sonuc: r.donus, onceki: r.onceki || [] };
    return yorumla(aday.kosulAst, ortam) ? { karar: "gecti", gozlenen } : { karar: "hata", gozlenen, beklenen: b.kosul };
  } catch (e) { return { karar: "belirsiz", neden: "koşul değerlendirilemedi: " + e.message, gozlenen }; }
}

// Bağımsız ikinci türetme: model yalnız kural cümlesi + çağrıyı görür (ilk aday, kod ve gözlenen sonuç YOK) ve kendi
// beklentisini yeniden yazar. Bu beklenti de gözlenen sonuçla uyuşmazlık vermeli; değer türünde ilk değerle aynı olmalı.
export async function ikinciOkuma(aday, { url, onbellek, modelEtiketi, fn, tohum = 11 }) {
  const ad = Object.keys(aday.girdi);
  const cagri = Object.entries(aday.girdi).map(([k, v]) => `${k}=${JSON.stringify(v)}`).join(", ");
  const onceki = aday.oncesi.length ? ` after first calling ${aday.oncesi.map((b) => `${b.fonksiyon}(${JSON.stringify(b.girdi)})`).join(", then ")} ({"__onceki": i} means the result of step i)` : "";
  const istem = [`Rule: "${aday.alinti}"`, `Call: ${aday.fonksiyon}(${cagri})${onceki}.`, `According ONLY to the rule, what must happen for this exact call? Do not work numbers out in your head; prefer a condition.`,
    `Answer one of: {"kind":"check","check":"<condition using sonuc, ${ad.join(", ") || "the parameters"}, numbers, \"strings\", == != < <= > >= && || ! + - * / % and ${IZINLI_FONKSIYONLAR.join(", ")}>"}, {"kind":"value","value":<literal>}, {"kind":"throws"}, {"kind":"returns"}, or {"kind":"unknown"} if the rule does not decide it.`].join("\n");
  const sema = { type: "object", properties: { kind: { type: "string", enum: ["check", "value", "throws", "returns", "unknown"] }, check: { type: "string" }, value: HER }, required: ["kind"] };
  const c = await sohbet({ url, sistem: SISTEM, istem, sema, maxToken: 120, tohum, onbellek, modelEtiketi });
  let j = null; try { j = JSON.parse(c.ham); } catch {}
  if (!j || j.kind === "unknown" || !["check", "value", "throws", "returns"].includes(j.kind)) return { cagri: c, uyusuyor: false, neden: "ikinci türetme karar vermedi" };
  let kosulAst = null;
  if (j.kind === "check") {
    try { kosulAst = ayristir(String(j.check || ""), ad); } catch (e) { return { cagri: c, uyusuyor: false, neden: "ikinci koşul ayrıştırılamadı" }; }
    const baglaclar = (n) => (n.t === "ikili" && n.op === "&&" ? [...baglaclar(n.a), ...baglaclar(n.b)] : [n]);
    if (baglaclar(kosulAst).some((x) => !JSON.stringify(x).includes('"ad":"sonuc"') && !JSON.stringify(x).includes('"ad":"onceki"'))) return { cagri: c, uyusuyor: false, neden: "ikinci koşulun bir parçası sonucu kullanmıyor" };
  }
  if (j.kind === "value" && j.value === undefined) return { cagri: c, uyusuyor: false, neden: "ikinci değer yok" };
  const ikinci = { ...aday, beklenti: { tur: j.kind, deger: j.value, kosul: j.check }, kosulAst };
  return { cagri: c, ikinci: ikinci.beklenti, degerlendir: (r) => {
    const d = adayDenetle(ikinci, r); const degerUyumu = !(aday.beklenti.tur === "value" && j.kind === "value") || esit(aday.beklenti.deger, j.value);
    // Kasıtlı ret gözlendi, kural bir yasak/ret içeriyor: başarı beklentisi ancak açıkça "returns" ya da değer ile desteklenir
    const kasitliRet = r?.firlatti && !/^(TypeError|ReferenceError|RangeError|SyntaxError)$/.test(r.firlatti.ad || "") && aday.beklenti.tur !== "throws" && OLUMSUZ.test(normal(aday.alinti));
    if (kasitliRet && !["returns", "value"].includes(j.kind)) return { uyusuyor: false, karar: d.karar, neden: "kural bir ret içeriyor; ikinci türetme başarıyı açıkça söylemedi" };
    return { uyusuyor: d.karar === "hata" && degerUyumu, karar: d.karar }; } };
}

export { SISTEM };
