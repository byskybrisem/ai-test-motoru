// Otomatik tarama: node cli.mjs scan <proje.zip | klasör> [--cikti dir] [--butce 2000] [--tohum 7]
//   [--model-url http://127.0.0.1:8081/v1 --ai-cagri 6] [--hafiza h.jsonl [--hafiza-yaz]] [--yalniz-statik]
// İlk sürüm kapsamı: Node.js ESM/CommonJS JavaScript projeleri; dışa aktarılan fonksiyonlar, belgelenmiş node komutları,
// projedeki node:test testleri. TypeScript dosyaları yalnız statik incelenir. Bağımlılık kurulmaz, betik çalıştırılmaz.
import { mkdirSync, writeFileSync, readFileSync, existsSync, appendFileSync, rmSync } from "node:fs";
import { join, resolve, dirname, extname } from "node:path";
import { createHash } from "node:crypto";
import { girdiAl } from "./guvenli-ac.mjs";
import { kesfet } from "./kesif.mjs";
import { genelKurallar, sozlesmeCikar } from "./sozlesme-cikar.mjs";
import { senaryolarUret, gecerli } from "./uret.mjs";
import { denetle } from "./denetle.mjs";
import { yetenek, sandikta, cagrilariYurut } from "./kum-havuzu.mjs";
import { modelOner } from "./ai.mjs";
import { yaz as ifadeYaz } from "./ifade.mjs";
const sure = (t) => Date.now() - t;
const JS = new Set([".js", ".mjs", ".cjs"]);
const boyut = (g) => JSON.stringify(g).length;

function ipucuTopla(fn, belgeMetni, genelMetin) {
  const sayilar = new Set(fn.kodSabitleri.filter((x) => typeof x === "number"));
  for (const m of (belgeMetni || "").matchAll(/(?<![\w.-])-?\d+(?![\w-])/g)) sayilar.add(Number(m[0]));
  const metinler = [...fn.kodSabitleri.filter((x) => typeof x === "string"), ...[...(belgeMetni || "").matchAll(/`([^`(]{1,20})`/g)].map((m) => m[1])];
  const tarihler = [...new Set([...(belgeMetni + " " + genelMetin).matchAll(/\b\d{4}-\d{2}-\d{2}\b/g)].map((m) => m[0]))];
  return { sayilar: [...sayilar].filter((x) => Math.abs(x) < 1e9).slice(0, 30), metinler: metinler.slice(0, 30), tarihler: tarihler.slice(0, 10) };
}
const argumanlar = (fn, s, g) => fn.params.map((p, i) => g[p.ad ?? "_" + i]);

async function testleriCalistir(kok, testler) {
  const js = testler.filter((f) => JS.has(extname(f)));
  if (!js.length) return { durum: "test yok" };
  const r = await sandikta({ okunur: [kok], argv: ["--test", "--experimental-test-isolation=none", "--test-reporter=tap", ...js], cwd: kok, zamanAsimiMs: 60000, cpuSn: 60 });
  if (r.calismadi) return { durum: "çalıştırılmadı", neden: r.neden };
  const out = r.stdout || ""; const say = (k) => Number((out.match(new RegExp(`^# ${k} (\\d+)`, "m")) || [])[1] ?? NaN);
  const basarisiz = [...out.matchAll(/^\s*not ok \d+ - (.+)$/gm)].map((m) => m[1]).filter((x) => !/^\//.test(x)).slice(0, 50);
  const izin = /ERR_ACCESS_DENIED/.test(out + r.stderr);
  return { durum: r.zamanAsimi ? "zaman aşımı" : "çalıştı", dosyalar: js, gecen: say("pass"), kalan: say("fail"), basarisiz, izinEngeli: izin, sureMs: r.sureMs, ciktiOzeti: out.slice(-1500) };
}

async function komutlariCalistir(kok, komutlar, dosyalar) {
  const sonuc = [];
  for (const k of komutlar.slice(0, 40)) {
    const parcalar = k.komut.split(/\s+\|\s+/);
    if (parcalar.some((p) => /[<>]|`|\$\(|;|&&/.test(p.replace(/<<.*$/, "")) || !/^node\s+\S+/.test(p))) { sonuc.push({ ...k, durum: "atlandı", neden: "yönlendirme/kabuk sözdizimi" }); continue; }
    let girdi = k.stdin ?? "", son = null, atla = null;
    for (const p of parcalar) {
      const arg = p.trim().split(/\s+/).slice(1).map((x) => x.replace(/^['"]|['"]$/g, ""));
      if (!dosyalar.includes(arg[0].replace(/^\.\//, ""))) { atla = "dosya projede yok: " + arg[0]; break; }
      if (arg.some((x) => /^<.*>$/.test(x))) { atla = "yer tutucu"; break; }
      son = await sandikta({ okunur: [kok], argv: arg, stdin: girdi, cwd: kok, zamanAsimiMs: 15000 });
      if (son.calismadi) { atla = son.neden; break; }
      if (son.kod !== 0) break; girdi = son.stdout;
    }
    if (atla) { sonuc.push({ ...k, durum: "atlandı", neden: atla }); continue; }
    const yigin = /\n\s+at .+\(.+:\d+:\d+\)/.test(son.stderr || "") || /^\w*Error: /m.test(son.stderr || "");
    const yerli = /(TypeError|ReferenceError|RangeError): (Cannot read propert|is not a function|is not iterable|undefined is not|null is not|Maximum call stack|is not defined|Cannot destructure)/.test(son.stderr || "");
    sonuc.push({ ...k, durum: son.zamanAsimi ? "zaman aşımı" : son.kod === 0 ? "başarılı" : "başarısız", cikisKodu: son.kod, yakalanmamisHata: yigin, yerliHata: yerli, stdout: (son.stdout || "").slice(0, 600), stderr: (son.stderr || "").slice(0, 600), sureMs: son.sureMs });
  }
  return sonuc;
}

export async function tara(girdiYolu, o = {}) {
  const T0 = Date.now(), asama = {};
  const butce = o.butce ?? 2000, tohum = o.tohum ?? 7;
  let t = Date.now();
  const zipOzeti = !existsSync(girdiYolu) ? null : (() => { try { return createHash("sha256").update(readFileSync(girdiYolu)).digest("hex"); } catch { return null; } })();
  const g = girdiAl(girdiYolu); asama.acmaMs = sure(t);
  t = Date.now(); const k = kesfet(g.kok, g.dosyalar); asama.kesifMs = sure(t);
  const genel = genelKurallar(k.genelIfadeler); const genelMetin = k.genelIfadeler.map((x) => x.metin).join(" ");
  const sozlesmeler = k.fonksiyonlar.map((fn) => {
    const adaylar = k.belgeImzalari.filter((b) => b.ad === fn.ad);
    const belge = adaylar.find((b) => b.params.length === fn.params.length) || adaylar[0] || null;
    const jsd = fn.jsdoc.map((j) => `${j.etiket} ${j.ad || ""} ${j.metin || ""}`).join(". ");
    return { fn, s: sozlesmeCikar(fn, belge, genel, jsd), belgeMetni: [belge?.metin, jsd].filter(Boolean).join(" ") };
  });
  const yet = yetenek(); const dinamik = yet.dinamik && !o.yalnizStatik;
  const rapor = { surum: 1, arac: "ai-test-motoru scan (MVP)", tarih: new Date().toISOString(), girdi: { yol: resolve(girdiYolu), tur: g.tur, sha256: g.tur === "zip" ? zipOzeti : null, dosya: g.dosyalar.length, atlanan: g.atlanan, toplamBayt: g.toplamBayt },
    kapsamSiniri: ["JavaScript (.js/.mjs/.cjs) dışa aktarılan fonksiyonlar; sınıf metotları ve TypeScript yalnız statik", "bağımlılık kurulmaz; node_modules gerektiren modüller yüklenemezse belirsiz kalır", "beklenen değer yalnız belgede açık formül/koşul/tip varsa denetlenir", "kaynak satır kapsamı izin modeli altında ölçülemiyor (V8 kapsamı ve inspector kapalı); fonksiyon kapsamı raporlanır"],
    yalitim: { ...yet, kullanilan: dinamik ? "dinamik (ağsız ad alanı + Node izin modeli + prlimit + zaman aşımı)" : "yalnız statik", ...(o.yalnizStatik ? { neden: "kullanıcı --yalniz-statik" } : {}) },
    kesif: { paket: k.paket, dosyaSayisi: k.dosyaSayisi, anlamliSatir: k.satirSayisi, disaAktarilanFonksiyon: k.fonksiyonlar.length, sinif: k.siniflar, cliAdaylari: k.cliAdaylari, belgeImzasi: k.belgeImzalari.length, belgeliKomut: k.komutlar.length, genelKurallar: { tamsayi: genel.tamsayi, negatifDegil: genel.negatifDegil, salt: genel.salt, kaynak: genel.kaynak } },
    sozlesmeler: sozlesmeler.map(({ s }) => ({ fonksiyon: s.fonksiyon, modul: s.modul, kodSatiri: s.kodSatiri, belge: s.belge, params: s.params, onkosullar: s.onkosullar.map((x) => ({ metin: x.metin, kaynak: x.kaynak })), ozellikler: s.ozellikler.map((x) => ({ tur: x.tur, metin: x.metin || (x.tipler ? x.tipler.join("|") : x.deger ?? x.param ?? null), kaynak: x.kaynak })), belirsiz: s.belirsiz })),
    asama, butce: { senaryo: butce, tohum } };
  if (!dinamik) { rapor.sonuc = { not: "dinamik çalıştırma yapılmadı: " + (o.yalnizStatik ? "kullanıcı isteği" : yet.eksik.join(", ")) }; rapor.asama.toplamMs = sure(T0); return { rapor, kok: g.kok, gecici: g.geciciKlasor }; }

  // Hafıza: yalnız doğrulanmış genel kategori ağırlıkları (alan adı, fonksiyon adı, değer saklanmaz)
  let oncelik = null; if (o.hafiza && existsSync(o.hafiza) && o.hafizaAcik !== false) { oncelik = {}; for (const s of readFileSync(o.hafiza, "utf8").split("\n").filter(Boolean)) { try { const x = JSON.parse(s); oncelik[x.kategori] = (oncelik[x.kategori] || 0) + (x.agirlik || 1); } catch {} } }
  // Bütçe: JavaScript fonksiyonlarına adil (round-robin) dağıtım
  const calisir = sozlesmeler.filter(({ fn }) => JS.has(extname(fn.dosya)));
  const kota = calisir.map((_, i) => Math.floor(butce / Math.max(1, calisir.length)) + (i < butce % Math.max(1, calisir.length) ? 1 : 0));
  t = Date.now();
  const tumSenaryo = []; const gecersiz = {};
  calisir.forEach(({ fn, s, belgeMetni }, i) => { const ip = ipucuTopla(fn, belgeMetni, genelMetin); const r = senaryolarUret(s, ip, kota[i], { tohum, oncelik }); for (const [a, b] of Object.entries(r.gecersiz)) gecersiz[a] = (gecersiz[a] || 0) + b; for (const x of r.senaryolar) tumSenaryo.push({ fi: i, kaynak: "kural", ...x }); });
  asama.uretimMs = sure(t);
  // AI: belge metni olan ve değer oracle'ı bulunan fonksiyonlara düşük bütçeli öneri; öneriler kendi fonksiyonunun kotasından yer açar (toplam bütçe sabit)
  const ai = { acik: !!o.modelUrl, cagrilar: [] };
  if (o.modelUrl) {
    t = Date.now();
    const hedef = calisir.map((x, i) => ({ ...x, i })).filter((x) => x.belgeMetni && x.s.ozellikler.some((p) => ["esitlik", "kosul"].includes(p.tur))).slice(0, o.aiCagri ?? 6);
    for (const h of hedef) {
      const c = await modelOner(o.modelUrl, h.s, h.belgeMetni, { tohum }); ai.cagrilar.push(c);
      let eklenen = 0;
      for (const prop of c.oneriler) { const gg = Object.fromEntries(Object.keys(h.s.params).map((p) => [p, prop[p]])); if (gecerli(h.s, gg)) continue; const yer = tumSenaryo.findLastIndex((x) => x.fi === h.i && x.kaynak === "kural" && x.k === "rastgele"); if (yer >= 0) { tumSenaryo[yer] = { fi: h.i, kaynak: "ai", g: gg, k: "ai" }; eklenen++; } }
      c.kabul = eklenen;
    }
    asama.aiMs = sure(t);
  }
  t = Date.now();
  const gorev = tumSenaryo.map((x) => ({ modul: calisir[x.fi].fn.dosya, fonksiyon: calisir[x.fi].fn.ad, argumanlar: argumanlar(calisir[x.fi].fn, calisir[x.fi].s, x.g).map((v) => (v === undefined ? { __tur: "undefined" } : v)) }));
  const yr = await cagrilariYurut(g.kok, gorev);
  asama.yurutmeMs = sure(t);
  // Denetim ve birleştirme
  t = Date.now();
  const kayitlar = []; const gruplar = new Map(); const karar = { gecti: 0, hata: 0, belirsiz: 0 };
  tumSenaryo.forEach((x, n) => {
    const { s, fn } = calisir[x.fi]; const r = yr.sonuc?.[n];
    const d = denetle(s, x.g, r);
    const genelKarar = d.some((y) => y.karar === "hata") ? "hata" : d.some((y) => y.karar === "belirsiz") ? "belirsiz" : "gecti"; karar[genelKarar]++;
    kayitlar.push({ no: n, fonksiyon: fn.ad, modul: fn.dosya, kaynak: x.kaynak, kategori: x.k, girdi: x.g, gozlenen: r?.firlatti ? { firlatti: r.firlatti } : r?.donus, karar: genelKarar, denetimler: d.filter((y) => y.karar !== "gecti").map((y) => ({ tur: y.tur, karar: y.karar, beklenen: y.beklenen, gozlenen: y.gozlenen, ozellik: y.ozellik, neden: y.neden })) });
    for (const y of d) if (y.karar !== "gecti") { const an = [fn.dosya, fn.ad, y.tur, y.ozellik || y.neden || ""].join("|"); if (!gruplar.has(an)) gruplar.set(an, { fonksiyon: fn.ad, modul: fn.dosya, kodSatiri: fn.satir, tur: y.tur, ozellik: y.ozellik ?? null, kaynak: y.kaynak ?? null, ornekler: [], kararlar: { hata: 0, belirsiz: 0 } }); const gr = gruplar.get(an); gr.kararlar[y.karar]++; gr.ornekler.push({ no: n, girdi: x.g, beklenen: y.beklenen, gozlenen: y.gozlenen, neden: y.neden, kaynak: x.kaynak, kategori: x.k, karar: y.karar, yer: r?.firlatti?.yer }); }
  });
  // Doğrulama koşusu: her hata grubunun en küçük karşı örneği yeni kum havuzu sürecinde yeniden çalıştırılır (toplam 3 çalıştırma)
  const bulgular = [], supheli = [];
  const hataGrup = [...gruplar.values()].filter((g2) => g2.kararlar.hata > 0);
  const tekrarGorev = hataGrup.map((gr) => { const en = gr.ornekler.filter((x) => x.karar === "hata").sort((a, b) => boyut(a.girdi) - boyut(b.girdi))[0]; gr.karsiOrnek = en; const c = calisir.find((x) => x.fn.ad === gr.fonksiyon && x.fn.dosya === gr.modul); return { modul: gr.modul, fonksiyon: gr.fonksiyon, argumanlar: argumanlar(c.fn, c.s, en.girdi).map((v) => (v === undefined ? { __tur: "undefined" } : v)), _c: c }; });
  const tk = tekrarGorev.length ? await cagrilariYurut(g.kok, tekrarGorev.map(({ _c, ...x }) => x)) : { sonuc: [] };
  hataGrup.forEach((gr, i) => {
    const r = tk.sonuc?.[i]; const d = r ? denetle(tekrarGorev[i]._c.s, gr.karsiOrnek.girdi, r) : [];
    const ayni = d.some((y) => y.karar === "hata" && y.tur === gr.tur);
    const tekrar = ayni ? 3 : 2; const aiYalniz = gr.ornekler.filter((x) => x.karar === "hata").every((x) => x.kaynak === "ai");
    const kayit = { fonksiyon: gr.fonksiyon, dosya: gr.modul, kodSatiri: gr.kodSatiri, denetim: gr.tur, ozellik: gr.ozellik, belgeKaynagi: gr.kaynak, karsiOrnek: { girdi: gr.karsiOrnek.girdi, beklenen: gr.karsiOrnek.beklenen, gozlenen: gr.karsiOrnek.gozlenen, hataYeri: gr.karsiOrnek.yer, neden: gr.karsiOrnek.neden, kategori: gr.karsiOrnek.kategori }, hataliSenaryo: gr.kararlar.hata, belirsizSenaryo: gr.kararlar.belirsiz, yenidenUretim: `${tekrar}/3`, yalnizAiGirdisi: aiYalniz, digerOrnekler: gr.ornekler.filter((x) => x.karar === "hata").slice(1, 6).map((x) => ({ girdi: x.girdi, beklenen: x.beklenen, gozlenen: x.gozlenen })) };
    const tipKanitli = Object.values(tekrarGorev[i]._c.s.params).every((p) => !["varsayim", "ad"].includes(p.kanit));
    const kanitli = tekrar === 3 && (gr.tur === "saglamlik" ? tipKanitli : gr.kaynak !== null);
    if (gr.tur === "saglamlik" && !tipKanitli) kayit.not = "parametre türlerinin bir kısmı belgeden değil tahminden; şüpheli";
    (kanitli ? bulgular : supheli).push({ ...kayit, kokNedenIddiasi: gr.tur === "saglamlik" ? "geçerli girdide yakalanmamış çalışma zamanı hatası (yer: " + (gr.karsiOrnek.yer || "?") + ")" : `belgedeki "${gr.ozellik || gr.tur}" maddesi ile gözlenen çıktı uyuşmuyor` });
  });
  for (const gr of gruplar.values()) if (gr.kararlar.hata === 0) supheli.push({ fonksiyon: gr.fonksiyon, dosya: gr.modul, denetim: gr.tur, neden: gr.ornekler[0].neden, belirsizSenaryo: gr.kararlar.belirsiz, ornek: { girdi: gr.ornekler[0].girdi, beklenen: gr.ornekler[0].beklenen, gozlenen: gr.ornekler[0].gozlenen } });
  asama.denetimMs = sure(t);
  t = Date.now(); const testler = await testleriCalistir(g.kok, k.testler); asama.testMs = sure(t);
  if (testler.kalan > 0 && !testler.izinEngeli) for (const ad of testler.basarisiz) bulgular.push({ denetim: "mevcutTest", fonksiyon: null, dosya: testler.dosyalar.join(", "), ozellik: "projenin kendi testi: " + ad, kokNedenIddiasi: "projenin kendi testi başarısız", yenidenUretim: "1/1", karsiOrnek: null });
  t = Date.now(); const komutlar = await komutlariCalistir(g.kok, k.komutlar, g.dosyalar); asama.komutMs = sure(t);
  for (const c of komutlar) if (c.durum === "başarısız" || c.durum === "zaman aşımı") (c.yerliHata ? bulgular : supheli).push({ denetim: "belgeliKomut", dosya: c.dosya, belgeSatiri: c.satir, komut: c.komut, cikisKodu: c.cikisKodu, stderr: c.stderr, yenidenUretim: "1/1", kokNedenIddiasi: c.yerliHata ? "belgedeki örnek komut yakalanmamış çalışma zamanı hatasıyla çöktü" : "belgedeki örnek komut sıfır dışı çıkış kodu verdi" });
  // Hafıza yazımı: yalnız kanıtlı bulguların genel kategorisi
  if (o.hafiza && o.hafizaYaz) { mkdirSync(dirname(resolve(o.hafiza)), { recursive: true }); for (const b of bulgular) if (b.karsiOrnek?.kategori) appendFileSync(o.hafiza, JSON.stringify({ surum: 1, kategori: b.karsiOrnek.kategori, denetim: b.denetim, agirlik: 1 }) + "\n"); }
  const fonksiyonKapsami = calisir.map(({ fn }, i) => ({ fonksiyon: fn.ad, dosya: fn.dosya, satir: fn.satir, senaryo: tumSenaryo.filter((x) => x.fi === i).length, belgeli: !!sozlesmeler.find((z) => z.fn === fn)?.belgeMetni, degerOracle: !!calisir[i].s.ozellikler.some((p) => ["esitlik", "kosul"].includes(p.tur)) }));
  const aiKatki = { cagri: ai.cagrilar.length, token: { istem: ai.cagrilar.reduce((a, c) => a + (c.token?.istem || 0), 0), yanit: ai.cagrilar.reduce((a, c) => a + (c.token?.yanit || 0), 0) }, oneri: ai.cagrilar.reduce((a, c) => a + c.oneriler.length, 0), kabul: ai.cagrilar.reduce((a, c) => a + (c.kabul || 0), 0), yalnizAiBulgusu: bulgular.filter((b) => b.yalnizAiGirdisi).length, sureMs: asama.aiMs || 0 };
  rapor.sonuc = { senaryo: tumSenaryo.length, karar, gecersizAtlanan: gecersiz, fonksiyonKapsami: { cagrilan: fonksiyonKapsami.filter((x) => x.senaryo > 0).length, toplamJs: calisir.length, degerOracleOlan: fonksiyonKapsami.filter((x) => x.degerOracle).length, ayrinti: fonksiyonKapsami }, kumSurecleri: (yr.surecSayisi || 0) + (tk.surecSayisi || 0), kanitliBulgu: bulgular.length, supheliBulgu: supheli.length, bulgular, supheli, mevcutTestler: testler, belgeliKomutlar: komutlar, ai: { ...aiKatki, ham: ai.cagrilar }, hafiza: { kullanildi: !!oncelik, kategoriAgirligi: oncelik } };
  rapor.asama.toplamMs = sure(T0); rapor.bellek = { tarayiciTepeRSSMB: Math.round(process.resourceUsage().maxRSS / 1024) };
  return { rapor, kayitlar, kok: g.kok, gecici: g.geciciKlasor };
}

export function raporuYaz(dir, { rapor, kayitlar }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, "rapor.json"), JSON.stringify(rapor, (k, v) => (k === "ifade" ? undefined : v), 1));
  if (kayitlar) writeFileSync(join(dir, "senaryolar.jsonl"), kayitlar.map((x) => JSON.stringify(x)).join("\n") + "\n");
  const r = rapor, s = r.sonuc || {};
  const md = [`# Tarama raporu`, ``, `- Girdi: ${r.girdi.tur}, ${r.girdi.dosya} dosya${r.girdi.sha256 ? `, SHA256 ${r.girdi.sha256}` : ""}; atlanan ${r.girdi.atlanan.length}`, `- Yalıtım: ${r.yalitim.kullanilan}${r.yalitim.eksik?.length ? " (eksik: " + r.yalitim.eksik.join(", ") + ")" : ""}`,
    `- Keşif: ${r.kesif.disaAktarilanFonksiyon} dışa aktarılan fonksiyon, ${r.kesif.belgeImzasi} belge imzası, ${r.kesif.belgeliKomut} belgeli komut, ${r.kesif.anlamliSatir.kaynak} anlamlı kaynak satırı`,
    s.senaryo !== undefined ? `- Senaryo: ${s.senaryo} (geçti ${s.karar.gecti}, hata ${s.karar.hata}, belirsiz ${s.karar.belirsiz}); fonksiyon kapsamı ${s.fonksiyonKapsami.cagrilan}/${s.fonksiyonKapsami.toplamJs}, değer oracle'ı olan ${s.fonksiyonKapsami.degerOracleOlan}` : `- ${s.not}`,
    s.senaryo !== undefined ? `- Kanıtlı bulgu ${s.kanitliBulgu}, şüpheli ${s.supheliBulgu}; mevcut testler: ${s.mevcutTestler.durum}${s.mevcutTestler.gecen !== undefined ? ` (${s.mevcutTestler.gecen} geçti, ${s.mevcutTestler.kalan} kaldı)` : ""}; AI çağrısı ${s.ai.cagri}` : "", `- Süre: ${r.asama.toplamMs} ms`, ``, `## Kanıtlı bulgular`, ...(s.bulgular || []).map((b) => `- **${b.fonksiyon || b.komut || "test"}** (${b.dosya}${b.kodSatiri ? ":" + b.kodSatiri : b.belgeSatiri ? ":" + b.belgeSatiri : ""}) ${b.denetim}: ${b.ozellik || b.kokNedenIddiasi}${b.belgeKaynagi ? ` [belge ${b.belgeKaynagi.dosya}:${b.belgeKaynagi.satir}]` : ""}${b.karsiOrnek ? ` — girdi ${JSON.stringify(b.karsiOrnek.girdi)}, beklenen ${JSON.stringify(b.karsiOrnek.beklenen)}, gözlenen ${JSON.stringify(b.karsiOrnek.gozlenen)}` : ""} (${b.yenidenUretim})`), ``, `## Şüpheli (doğrulanmış sayılmaz)`, ...(s.supheli || []).slice(0, 60).map((b) => `- ${b.fonksiyon || b.komut} ${b.denetim}: ${b.neden || b.kokNedenIddiasi || b.ozellik}`), ``, `## Sınırlar`, ...r.kapsamSiniri.map((x) => "- " + x)].filter((x) => x !== "").join("\n");
  writeFileSync(join(dir, "rapor.md"), md + "\n");
}

export async function taraCli(argv) {
  const arg = (a, v) => { const i = argv.indexOf("--" + a); return i >= 0 ? argv[i + 1] : v; };
  const yol = argv.find((x, i) => !x.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--") && !["--hafiza-yaz", "--yalniz-statik"].includes(argv[i - 1])));
  if (!yol) { console.error("Kullanım: node cli.mjs scan <proje.zip | klasör> [--cikti dir] [--butce N] [--tohum N] [--model-url URL] [--hafiza dosya] [--hafiza-yaz] [--yalniz-statik]"); process.exitCode = 2; return; }
  const cikti = arg("cikti", "tarama-raporu");
  const r = await tara(yol, { butce: +arg("butce", 2000), tohum: +arg("tohum", 7), modelUrl: arg("model-url"), aiCagri: +arg("ai-cagri", 6), hafiza: arg("hafiza"), hafizaYaz: argv.includes("--hafiza-yaz"), yalnizStatik: argv.includes("--yalniz-statik") });
  raporuYaz(cikti, r);
  try { rmSync(r.gecici, { recursive: true, force: true }); } catch {}
  const s = r.rapor.sonuc;
  console.log(JSON.stringify({ rapor: cikti + "/rapor.json", yalitim: r.rapor.yalitim.kullanilan, fonksiyon: r.rapor.kesif.disaAktarilanFonksiyon, senaryo: s.senaryo ?? 0, kanitli: s.kanitliBulgu ?? 0, supheli: s.supheliBulgu ?? 0, sureMs: r.rapor.asama.toplamMs }));
}
