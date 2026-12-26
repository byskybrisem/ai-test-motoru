import { hataKaydi } from "./guvenli-nesne.mjs";
import { workflows } from "./workflow.mjs";
import { impact } from "./impact.mjs";
import { changes } from "./delta.mjs";
import { isDeepStrictEqual } from "node:util";
import { discover, transactions } from "./transaction.mjs";
import { belgeKodDenetle } from "./belge-kod.mjs";
import { roundTrips } from "./roundtrip.mjs";
import { schemaTests } from "./sema-test.mjs";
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
import { homedir } from "node:os";
import { belgeParcalari, dilimKur } from "./anlam/dilim.mjs";
import { modelBaslat, sohbet } from "./anlam/model.mjs";
import { kuralCumleleri, semaCumle, istemCumle, semaKur, istemKur, adaylariDenetle, gorevYap, adayDenetle, ikinciOkuma, SISTEM, normal } from "./anlam/anlam.mjs";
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
  const failures = [];
  for (const match of out.matchAll(/^not ok \d+ - ([^\n]+)\n  ---\n([\s\S]*?)^  \.\.\.$/gm)) {
    const lines=match[2].replaceAll(kok+"/","").split("\n");
    const evidence=lines.filter(line=>/^  (location|failureType|code|name|expected|actual|operator): /.test(line));
    if (evidence.includes("  code: 'ERR_ASSERTION'") && evidence.some(x=>x.startsWith("  location: ")))
      failures.push({name:match[1],evidence});
  }
  const izin = /ERR_ACCESS_DENIED/.test(out + r.stderr);
  return { durum: r.zamanAsimi ? "zaman aşımı" : "çalıştı", dosyalar: js, failures, exit:r.kod, gecen: say("pass"), kalan: say("fail"), basarisiz, izinEngeli: izin, sureMs: r.sureMs, ciktiOzeti: out.slice(-1500) };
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


// ---- Anlam katmanı: önce yerel model belge dilimini test edilebilir aday sözleşmeye çevirir, sonra motor doğrular ----
async function anlamAdaylari(kok, k, calisir, o, asama) {
  const t0 = Date.now();
  const parcalar = belgeParcalari(kok, k.belgeler);
  const dilimler = calisir.map(({ fn }, i) => ({ i, fn, d: dilimKur(kok, fn, { parcalar, testler: k.testler }) })).filter((x) => x.d.kaynaklar.length && x.d.puan >= 3);
  // Çağrı listesi: her fonksiyonun en güçlü kural cümleleri; fonksiyonlar arasında sırayla (adil), en fazla anlamCagri
  const tumAdlar = calisir.map((x) => x.fn.ad);
  const listeler = dilimler.map((x) => ({ ...x, cumleler: kuralCumleleri(x.d, x.fn, 3, tumAdlar) })).filter((x) => x.cumleler.length).sort((a, b) => b.cumleler[0].puan - a.cumleler[0].puan || a.i - b.i);
  const isler = []; for (let tur = 0; tur < 3; tur++) for (const x of listeler) if (x.cumleler[tur]) isler.push({ ...x, cumle: x.cumleler[tur] });
  const secilen = isler.slice(0, Math.max(0, o.anlamCagri ?? 40));
  const onbellek = o.onbellek || join(homedir(), ".cache", "ai-test-motoru", "anlam");
  let model = null, url = o.anlamUrl, etiket = "url:" + o.anlamUrl, modelBilgi = { kaynak: "url", url: o.anlamUrl };
  if (o.anlamModel && secilen.length) { model = await modelBaslat({ dosya: o.anlamModel, python: o.llmPython || undefined }); url = model.url; etiket = model.kimlik.ad + ":" + model.kimlik.kimlik; modelBilgi = { kaynak: "gguf", ...model.kimlik, acilisMs: model.acilisMs }; }
  else if (o.anlamModel) modelBilgi = { kaynak: "gguf", dosya: o.anlamModel, baslatilmadi: "kural cümlesi bulunamadı" };
  const cagrilar = [], adaylar = [], reddedilen = []; const sayac = {};
  for (const { i, fn, d, cumle } of secilen) {
    const kardesler = calisir.filter((x) => x.fn.dosya === fn.dosya && x.fn.ad !== fn.ad).map((x) => x.fn.ad).slice(0, 12);
    const istem = istemCumle(fn, cumle, kardesler, calisir[i].s);
    const c = await sohbet({ url, sistem: SISTEM, istem, sema: semaCumle(fn, kardesler, calisir[i].s), maxToken: 450, tohum: o.tohum ?? 7, onbellek, modelEtiketi: etiket });
    const r = c.hata ? { sayac: { cagriHatasi: 1 }, adaylar: [], reddedilen: [{ neden: "model çağrısı başarısız: " + c.hata }] } : adaylariDenetle(kok, fn, d, kardesler, c.ham, cumle);
    for (const [a, b] of Object.entries(r.sayac)) sayac[a] = (sayac[a] || 0) + b;
    cagrilar.push({ fonksiyon: fn.ad, dosya: fn.dosya, kuralCumlesi: cumle.cumle, cumleKaynagi: `${cumle.kaynak.dosya}:${cumle.kaynak.bas}-${cumle.kaynak.son} (${cumle.kaynak.tur})`, cumlePuani: cumle.puan, istem, ham: c.ham, bitis: c.bitis, token: c.token, sureMs: c.sureMs, onbellekten: c.onbellekten, hata: c.hata, sayac: r.sayac });
    for (const a of r.adaylar) adaylar.push({ ...a, fi: i });
    for (const x of r.reddedilen) reddedilen.push({ fonksiyon: fn.ad, ...x });
  }
  // Fonksiyonlar arası çelişki/tekrar: aynı fonksiyon+girdi için farklı cümlelerden gelen bağdaşmaz adaylar elenir
  const gor = new Map(); const temiz = [];
  for (const a of adaylar) { const k = JSON.stringify([a.fi, a.girdi, a.oncesi]); const o2 = gor.get(k); if (!o2) { gor.set(k, a); temiz.push(a); continue; } const bag = (x) => (x.beklenti.tur === "throws" ? "T" : "D"); if (bag(o2) !== bag(a) || (o2.beklenti.tur === "value" && a.beklenti.tur === "value" && JSON.stringify(o2.beklenti.deger) !== JSON.stringify(a.beklenti.deger))) { o2.celiskiliCumleler = true; sayac.celiskili = (sayac.celiskili || 0) + 1; reddedilen.push({ fonksiyon: a.fonksiyon, neden: "başka bir cümlenin adayıyla çelişiyor", aday: a }); } }
  adaylar.length = 0; for (const a of temiz) { if (a.celiskiliCumleler) { reddedilen.push({ fonksiyon: a.fonksiyon, neden: "başka bir cümlenin adayıyla çelişiyor", aday: a }); continue; } adaylar.push(a); }
  sayac.kabulSon = adaylar.length;
  asama.anlamUretimMs = Date.now() - t0;
  const gercek = cagrilar.filter((c) => !c.onbellekten && !c.hata);
  return { adaylar, model, url, etiket, onbellek, rapor: { model: modelBilgi, modelGovdeGordu: false, dilimliFonksiyon: dilimler.length, secilenFonksiyon: secilen.length, toplamJs: calisir.length, cagri: cagrilar.length, gercekCagri: gercek.length, onbellekIsabet: cagrilar.filter((c) => c.onbellekten).length,
    token: { istem: cagrilar.reduce((a, c) => a + (c.token?.istem || 0), 0), yanit: cagrilar.reduce((a, c) => a + (c.token?.yanit || 0), 0) }, modelSureMs: gercek.reduce((a, c) => a + c.sureMs, 0), sayac, kuralCumlesiOlanFonksiyon: listeler.length, sozlesmeKapsami: { kabulEdilenAdayliFonksiyon: new Set(adaylar.map((a) => a.fi)).size, toplamJs: calisir.length }, cagrilar, reddedilen: reddedilen.slice(0, 300) } };
}

async function anlamYurut(kok, calisir, anlam, kayitlar, bulgular, supheli, o, asama) {
  const t0 = Date.now();
  const kardesFn = (modul) => Object.fromEntries(calisir.filter((x) => x.fn.dosya === modul).map((x) => [x.fn.ad, x.fn]));
  const gorevler = anlam.adaylar.map((a) => gorevYap(a, calisir[a.fi].fn, kardesFn(a.modul)));
  const r1 = gorevler.length ? await cagrilariYurut(kok, gorevler) : { sonuc: [] };
  const kararlar = anlam.adaylar.map((a, n) => adayDenetle(a, r1.sonuc?.[n]));
  const say = { gecti: 0, hata: 0, belirsiz: 0 }; kararlar.forEach((x) => say[x.karar]++);
  anlam.adaylar.forEach((a, n) => kayitlar.push({ no: kayitlar.length, fonksiyon: a.fonksiyon, modul: a.modul, kaynak: "anlam", kategori: "anlam:" + a.beklenti.tur, girdi: a.girdi, oncesi: a.oncesi, beklenen: a.beklenti, gozlenen: kararlar[n].gozlenen, karar: kararlar[n].karar, neden: kararlar[n].neden, belgeKaynagi: `${a.kaynak.dosya}:${a.kaynak.bas}-${a.kaynak.son}`, alinti: a.alinti, desteksiz: a.desteksiz }));
  // Tekrar: uyuşmazlıklar iki kez daha, yeni kum havuzu süreçlerinde
  const hatali = anlam.adaylar.map((a, n) => ({ a, n })).filter((x) => kararlar[x.n].karar === "hata");
  const r2 = hatali.length ? await cagrilariYurut(kok, [...hatali, ...hatali].map((x) => gorevler[x.n])) : { sonuc: [] };
  const ikinci = { cagri: 0, uyusan: 0, sureMs: 0, token: { istem: 0, yanit: 0 }, kayit: [] };
  const gruplar = new Map();
  for (const [j, { a, n }] of hatali.entries()) {
    const tekrar = 1 + [r2.sonuc?.[j], r2.sonuc?.[j + hatali.length]].filter((r) => adayDenetle(a, r).karar === "hata").length;
    let okuma = null;
    const gz0 = kararlar[n].gozlenen; const cokme0 = gz0?.firlatti && /^(TypeError|ReferenceError|RangeError|SyntaxError)$/.test(gz0.firlatti.ad || "") && a.beklenti.tur !== "throws";
    if (tekrar === 3 && o.ikinciOkuma !== false && !a.desteksiz && !cokme0) {
      okuma = await ikinciOkuma(a, { url: anlam.url, onbellek: anlam.onbellek, modelEtiketi: anlam.etiket });
      if (okuma.degerlendir) Object.assign(okuma, okuma.degerlendir(r1.sonuc?.[n]));
      ikinci.cagri++; if (!okuma.cagri.onbellekten) ikinci.sureMs += okuma.cagri.sureMs; ikinci.token.istem += okuma.cagri.token?.istem || 0; ikinci.token.yanit += okuma.cagri.token?.yanit || 0; if (okuma.uyusuyor) ikinci.uyusan++;
      ikinci.kayit.push({ fonksiyon: a.fonksiyon, alinti: a.alinti, girdi: a.girdi, ham: okuma.cagri.ham, ikinciBeklenti: okuma.ikinci ?? null, onbellekten: okuma.cagri.onbellekten, uyusuyor: okuma.uyusuyor, neden: okuma.neden ?? null });
    }
    const gz = kararlar[n].gozlenen; const yerliCokme = gz?.firlatti && /^(TypeError|ReferenceError|RangeError|SyntaxError)$/.test(gz.firlatti.ad || "") && a.beklenti.tur !== "throws";
    const kasitliRet = gz?.firlatti && !yerliCokme && a.beklenti.tur !== "throws";
    const kanitli = tekrar === 3 && !a.desteksiz && !yerliCokme && !kasitliRet && a.beklenti.tur !== "returns" && !!okuma?.uyusuyor;
    const not = tekrar < 3 ? "uyuşmazlık tekrar üretilemedi" : a.desteksiz ? "destek eksik: " + a.desteksiz : yerliCokme ? "çağrı yerli bir çalışma zamanı hatasıyla çöktü; girdinin belgede geçerli olduğu doğrulanmadı" : kasitliRet ? "fonksiyon girdiyi bilinçli bir hatayla reddetti; girdinin belgedeki önkoşulları sağladığı doğrulanmadı" : a.beklenti.tur === "returns" ? "yalnız hata fırlatmama beklentisi; tek başına kanıt sayılmaz" : !okuma ? "ikinci türetme yapılmadı" : !okuma.uyusuyor ? "bağımsız ikinci türetme bu sonucu hatalı bulmadı (" + (okuma.neden || okuma.karar || "uyuşmadı") + ")" : null;
    const anahtar = [a.modul, a.fonksiyon, normal(a.alinti)].join("|");
    const kayit = { denetim: "belgeKurali", kaynakTuru: "anlam", fonksiyon: a.fonksiyon, dosya: a.modul, kodSatiri: calisir[a.fi].fn.satir, ozellik: a.alinti, belgeKaynagi: `${a.kaynak.dosya}:${a.kaynak.bas}-${a.kaynak.son}`, beklentiTuru: a.beklenti.tur,
      karsiOrnek: { girdi: a.girdi, oncesi: a.oncesi, beklenen: kararlar[n].beklenen, gozlenen: kararlar[n].gozlenen }, yenidenUretim: `${tekrar}/3`, ikinciOkuma: okuma ? okuma.uyusuyor : null, destekNotu: a.destekNotu, kokNedenIddiasi: `belgedeki kural ile gözlenen davranış uyuşmuyor: "${a.alinti.slice(0, 160)}"`, ...(not ? { not } : {}), kanitli };
    const g = gruplar.get(anahtar);
    if (!g) gruplar.set(anahtar, { ...kayit, digerOrnekler: [] });
    else { if (kanitli && !g.kanitli) gruplar.set(anahtar, { ...kayit, digerOrnekler: [...g.digerOrnekler, g.karsiOrnek] }); else g.digerOrnekler.push(kayit.karsiOrnek); }
  }
  let kanitliSay = 0, supheliSay = 0;
  for (const g of gruplar.values()) { const { kanitli, ...x } = g; if (kanitli) { bulgular.push(x); kanitliSay++; } else { supheli.push(x); supheliSay++; } }
  const tepe = anlam.model ? anlam.model.kapat() : null;
  Object.assign(anlam.rapor, { calistirilan: anlam.adaylar.length, karar: say, tekrarSureci: (r1.surecSayisi || 0) + (r2.surecSayisi || 0), ikinciOkuma: ikinci, kanitli: kanitliSay, supheli: supheliSay, yurutmeMs: Date.now() - t0, model: { ...anlam.rapor.model, ...(tepe !== null ? { tepeRSSMB: tepe } : {}) } });
  asama.anlamYurutmeMs = Date.now() - t0;
}

export async function tara(girdiYolu, o = {}) {
  const T0 = Date.now(), asama = {};
  const tohum = o.tohum ?? 7;
  if (o.butce != null && (!Number.isSafeInteger(o.butce) || o.butce < 0 || o.butce > 100000)) throw Error("Geçersiz senaryo bütçesi");
  let t = Date.now();
  const zipOzeti = !existsSync(girdiYolu) ? null : (() => { try { return createHash("sha256").update(readFileSync(girdiYolu)).digest("hex"); } catch { return null; } })();
  const g = girdiAl(girdiYolu); asama.acmaMs = sure(t);
  t = Date.now(); const k = kesfet(g.kok, g.dosyalar); asama.kesifMs = sure(t);
  // Tek bir fonksiyonun ya da aşamanın motor hatası taramayı bitirmesin: hata kaydedilir, tarama sürer.
  const motorHatalari = [...(k.motorHatalari || [])];
  const guvenli = async (ad, f, yedek) => { try { return await f(); } catch (e) { hataKaydi(motorHatalari, ad, e); return yedek(); } };
  // Bütçe verilmezse proje boyutuna göre ölçeklenir: hedef başına yaklaşık 8 senaryo, 2.000 ile 20.000 arası.
  const butceOtomatik = o.butce == null;
  const butce = butceOtomatik ? Math.min(20000, Math.max(2000, 8 * ((k.fonksiyonlar?.length || 0) + (k.semalar?.length || 0)))) : o.butce;
  const dynamic = yetenek().dinamik && !o.yalnizStatik;
  t = Date.now();
  const comparison = o.base ? await guvenli("karsilastirma", () => changes(g,o.base,{budget:Math.floor(butce/2),seed:tohum,execute:dynamic}), () => null) : null;
  const graph = comparison?.focus ?? await guvenli("etki", () => impact(g), () => ({ report: { impacted: [] }, schemas: k.semalar }));
  const workflowK={...k};
  const scoped = new Set(graph.report.impacted);
  if (comparison && dynamic) {
    k.fonksiyonlar = k.fonksiyonlar.filter(f=>scoped.has(f.dosya));
    k.semalar = graph.schemas;
    k.komutlar = k.komutlar.filter(c=>c.komut.split(/\s+/).some(x=>scoped.has(x.replace(/^\.\//,""))));
  }
  asama.impactMs = sure(t);
  const genel = genelKurallar(k.genelIfadeler); const genelMetin = k.genelIfadeler.map((x) => x.metin).join(" ");
  const sozlesmeler = k.fonksiyonlar.map((fn) => {
    try {
      const adaylar = k.belgeImzalari.filter((b) => b.ad === fn.ad);
      const belge = adaylar.find((b) => b.params.length === fn.params.length) || adaylar[0] || null;
      const jsd = fn.jsdoc.map((j) => `${j.etiket} ${j.ad || ""} ${j.metin || ""}`).join(". ");
      return { fn, s: sozlesmeCikar(fn, belge, genel, jsd), belgeMetni: [belge?.metin, jsd].filter(Boolean).join(" ") };
    } catch (e) { hataKaydi(motorHatalari, "sozlesme", e, { fonksiyon: fn.ad, dosya: fn.dosya }); return null; }
  }).filter(Boolean);
  const yet = yetenek(); const dinamik = yet.dinamik && !o.yalnizStatik;
  const rapor = { surum: 1, arac: "ai-test-motoru scan (MVP)", tarih: new Date().toISOString(), girdi: { yol: resolve(girdiYolu), tur: g.tur, sha256: g.tur === "zip" ? zipOzeti : null, dosya: g.dosyalar.length, atlanan: g.atlanan, toplamBayt: g.toplamBayt },
    kapsamSiniri: ["JavaScript (.js/.mjs/.cjs) dışa aktarılan fonksiyonlar; sınıflarda test örneğinden türetilen işlem akışları, uyumlu Node sürümünde silinebilir TypeScript şema metotları", "bağımlılık kurulmaz; node_modules gerektiren modüller yüklenemezse belirsiz kalır", "beklenen değer yalnız belgede açık formül/koşul/tip varsa denetlenir", "kaynak satır kapsamı izin modeli altında ölçülemiyor (V8 kapsamı ve inspector kapalı); fonksiyon kapsamı raporlanır"],
    yalitim: { ...yet, kullanilan: dinamik ? "dinamik (ağsız ad alanı + Node izin modeli + prlimit + zaman aşımı)" : "yalnız statik", ...(o.yalnizStatik ? { neden: "kullanıcı --yalniz-statik" } : {}) },
    kesif: { semalar:k.semalar, paket: k.paket, dosyaSayisi: k.dosyaSayisi, anlamliSatir: k.satirSayisi, disaAktarilanFonksiyon: k.fonksiyonlar.length, sinif: k.siniflar, cliAdaylari: k.cliAdaylari, belgeImzasi: k.belgeImzalari.length, belgeliKomut: k.komutlar.length, genelKurallar: { tamsayi: genel.tamsayi, negatifDegil: genel.negatifDegil, salt: genel.salt, kaynak: genel.kaynak } },
    sozlesmeler: sozlesmeler.map(({ s }) => ({ fonksiyon: s.fonksiyon, modul: s.modul, kodSatiri: s.kodSatiri, belge: s.belge, params: s.params, onkosullar: s.onkosullar.map((x) => ({ metin: x.metin, kaynak: x.kaynak })), ozellikler: s.ozellikler.map((x) => ({ tur: x.tur, metin: x.metin || (x.tipler ? x.tipler.join("|") : x.deger ?? x.param ?? null), kaynak: x.kaynak })), belirsiz: s.belirsiz })),
    asama, butce: { senaryo: butce, tohum, otomatik: butceOtomatik } };
  rapor.impact=graph.report;
  if (comparison) rapor.delta={...comparison.stats,events:comparison.events};
  if (!dinamik) { rapor.sonuc = { not: "dinamik çalıştırma yapılmadı: " + (o.yalnizStatik ? "kullanıcı isteği" : yet.eksik.join(", ")) };
    try { const bk = belgeKodDenetle(g.kok, k); Object.assign(rapor.sonuc, { belgeKod: bk.istatistik, statikBulgular: bk.bulgular, statikBulgu: bk.bulgular.length }); } catch (e) { hataKaydi(motorHatalari, "belgeKod", e); } rapor.sonuc.motorHatalari = motorHatalari; rapor.asama.toplamMs = sure(T0); return { rapor, kok: g.kok, gecici: g.geciciKlasor }; }

  // Hafıza: yalnız doğrulanmış genel kategori ağırlıkları (alan adı, fonksiyon adı, değer saklanmaz)
  let oncelik = null; if (o.hafiza && existsSync(o.hafiza) && o.hafizaAcik !== false) { oncelik = Object.create(null); for (const s of readFileSync(o.hafiza, "utf8").split("\n").filter(Boolean)) { try { const x = JSON.parse(s); if (typeof x.kategori === "string" && x.kategori.length < 80 && Number.isSafeInteger(x.agirlik) && x.agirlik > 0) oncelik[x.kategori] = Math.min(1000,(oncelik[x.kategori] || 0) + x.agirlik); } catch {} } }
  // Bütçe: JavaScript fonksiyonlarına adil (round-robin) dağıtım
  const calisir = sozlesmeler.filter(({ fn }) => JS.has(extname(fn.dosya)));
  t = Date.now();
  const remaining=butce-(comparison?.stats.generated??0);
  const bosOzellik = () => ({ records: [], confirmed: [], review: [], workers: 0 });
  const plans = await guvenli("islemPlani", () => discover(g.kok,k).slice(0,remaining), () => []);
  const tx = await guvenli("islemler", () => transactions(g.kok,plans), bosOzellik);
  const inverse = await guvenli("gidisDonus", () => roundTrips(g.kok,k,remaining-tx.records.length), bosOzellik);
  const extra = [tx,inverse];
  const extraCount = tx.records.length + inverse.records.length;
  asama.propertyMs = sure(t);
  t = Date.now();
  const flow=await guvenli("akis", () => workflows(g,workflowK,{budget:Math.ceil((remaining-extraCount)*0.55),seed:tohum,
    basePath:o.base,policies:plans,confirmed:tx.confirmed,url:o.flowUrl,offline:o.flowPlan}), () => ({ stats: { generated: 0 }, confirmed: [], events: [] }));
  rapor.workflow=flow.stats;
  const available = remaining-extraCount-flow.stats.generated;
  asama.workflowMs = sure(t);
  const semaButce = Math.min(k.semalar.length * 48,Math.round(available*k.semalar.length/Math.max(1,k.semalar.length+calisir.length)));
  const kalan = available-semaButce;
  const kota = calisir.map((_, i) => Math.floor(kalan / Math.max(1, calisir.length)) + (i < kalan % Math.max(1, calisir.length) ? 1 : 0));
  // Anlam katmanı (isteğe bağlı): yerel model belge diliminden aday üretir; adaylar kendi fonksiyonunun kotasından düşülür (toplam bütçe sabit)
  const anlam = (o.anlamModel || o.anlamUrl) ? await guvenli("anlam", () => anlamAdaylari(g.kok, k, calisir, o, asama), () => null) : null;
  if (anlam) anlam.adaylar = anlam.adaylar.filter(a => {
    if (!(kota[a.fi] > 0)) return false;
    kota[a.fi]--;
    return true;
  });
  t = Date.now();
  const tumSenaryo = []; const gecersiz = Object.create(null);
  calisir.forEach(({ fn, s, belgeMetni }, i) => { let r; try { const ip = ipucuTopla(fn, belgeMetni, genelMetin); r = senaryolarUret(s, ip, kota[i], { tohum, oncelik }); } catch (e) { hataKaydi(motorHatalari, "uretim", e, { fonksiyon: fn.ad, dosya: fn.dosya }); return; } for (const [a, b] of Object.entries(r.gecersiz)) gecersiz[a] = (gecersiz[a] || 0) + b; for (const x of r.senaryolar) tumSenaryo.push({ fi: i, kaynak: "kural", ...x }); });
  asama.uretimMs = sure(t);
  // AI: belge metni olan ve değer oracle'ı bulunan fonksiyonlara düşük bütçeli öneri; öneriler kendi fonksiyonunun kotasından yer açar (toplam bütçe sabit)
  const ai = { acik: !!o.modelUrl, cagrilar: [] };
  if (o.modelUrl) {
    t = Date.now();
    const hedef = calisir.map((x, i) => ({ ...x, i })).filter((x) => x.belgeMetni && x.s.ozellikler.some((p) => ["esitlik", "kosul"].includes(p.tur))).slice(0, o.aiCagri ?? 6);
    for (const h of hedef) {
      let c; try { c = await modelOner(o.modelUrl, h.s, h.belgeMetni, { tohum }); } catch (e) { hataKaydi(motorHatalari, "ai", e, { fonksiyon: h.fn.ad }); continue; } ai.cagrilar.push(c);
      let eklenen = 0;
      for (const prop of c.oneriler) { const gg = Object.fromEntries(Object.keys(h.s.params).map((p) => [p, prop[p]])); if (gecerli(h.s, gg)) continue; const yer = tumSenaryo.findLastIndex((x) => x.fi === h.i && x.kaynak === "kural" && x.k === "rastgele"); if (yer >= 0) { tumSenaryo[yer] = { fi: h.i, kaynak: "ai", g: gg, k: "ai" }; eklenen++; } }
      c.kabul = eklenen;
    }
    asama.aiMs = sure(t);
  }
  t = Date.now();
  const gorev = tumSenaryo.map((x) => ({ modul: calisir[x.fi].fn.dosya, fonksiyon: calisir[x.fi].fn.ad, argumanlar: argumanlar(calisir[x.fi].fn, calisir[x.fi].s, x.g).map((v) => (v === undefined ? { __tur: "undefined" } : v)) }));
  const yr = await guvenli("yurutme", () => cagrilariYurut(g.kok, gorev), () => ({ sonuc: [] }));
  asama.yurutmeMs = sure(t);
  // Denetim ve birleştirme
  t = Date.now();
  const kayitlar = []; const gruplar = new Map(); const karar = { gecti: 0, hata: 0, belirsiz: 0 };
  tumSenaryo.forEach((x, n) => {
    const { s, fn } = calisir[x.fi]; const r = yr.sonuc?.[n];
    let d; try { d = denetle(s, x.g, r); } catch (e) { hataKaydi(motorHatalari, "denetim", e, { fonksiyon: fn.ad, dosya: fn.dosya, no: n }); karar.motorHatasi = (karar.motorHatasi || 0) + 1; return; }
    const genelKarar = d.some((y) => y.karar === "hata") ? "hata" : d.some((y) => y.karar === "belirsiz") ? "belirsiz" : "gecti"; karar[genelKarar]++;
    kayitlar.push({ no: n, fonksiyon: fn.ad, modul: fn.dosya, kaynak: x.kaynak, kategori: x.k, girdi: x.g, gozlenen: r?.firlatti ? { firlatti: r.firlatti } : r?.donus, karar: genelKarar, denetimler: d.filter((y) => y.karar !== "gecti").map((y) => ({ tur: y.tur, karar: y.karar, beklenen: y.beklenen, gozlenen: y.gozlenen, ozellik: y.ozellik, neden: y.neden })) });
    for (const y of d) if (y.karar !== "gecti") { const an = [fn.dosya, fn.ad, y.tur, y.ozellik || y.neden || ""].join("|"); if (!gruplar.has(an)) gruplar.set(an, { fonksiyon: fn.ad, modul: fn.dosya, kodSatiri: fn.satir, tur: y.tur, ozellik: y.ozellik ?? null, kaynak: y.kaynak ?? null, ornekler: [], kararlar: { hata: 0, belirsiz: 0 } }); const gr = gruplar.get(an); gr.kararlar[y.karar]++; gr.ornekler.push({ no: n, girdi: x.g, beklenen: y.beklenen, gozlenen: y.gozlenen, neden: y.neden, kaynak: x.kaynak, kategori: x.k, karar: y.karar, yer: r?.firlatti?.yer }); }
  });
  // Doğrulama koşusu: her hata grubunun en küçük karşı örneği yeni kum havuzu sürecinde yeniden çalıştırılır (toplam 3 çalıştırma)
  const bulgular = [], supheli = [];
  const hataGrup = [...gruplar.values()].filter((g2) => g2.kararlar.hata > 0);
  const tekrarGorev = hataGrup.map((gr) => { const en = gr.ornekler.filter((x) => x.karar === "hata").sort((a, b) => boyut(a.girdi) - boyut(b.girdi))[0]; gr.karsiOrnek = en; const c = calisir.find((x) => x.fn.ad === gr.fonksiyon && x.fn.dosya === gr.modul); return { modul: gr.modul, fonksiyon: gr.fonksiyon, argumanlar: argumanlar(c.fn, c.s, en.girdi).map((v) => (v === undefined ? { __tur: "undefined" } : v)), _c: c }; });
  const tk = tekrarGorev.length ? await guvenli("tekrar", () => cagrilariYurut(g.kok, tekrarGorev.map(({ _c, ...x }) => x)), () => ({ sonuc: [] })) : { sonuc: [] };
  hataGrup.forEach((gr, i) => {
    const r = tk.sonuc?.[i]; const d = r ? denetle(tekrarGorev[i]._c.s, gr.karsiOrnek.girdi, r) : [];
    const example = gr.karsiOrnek;
    const same = check => check.karar === "hata" && check.tur === gr.tur &&
      (check.ozellik ?? null) === gr.ozellik && isDeepStrictEqual(check.beklenen,example.beklenen) &&
      isDeepStrictEqual(check.gozlenen,example.gozlenen);
    const second = yr.sonuc?.[example.no]?.ikinci;
    const ayni = d.some(same) && second && denetle(tekrarGorev[i]._c.s,example.girdi,second).some(same);
    const tekrar = ayni ? 3 : 2; const aiYalniz = gr.ornekler.filter((x) => x.karar === "hata").every((x) => x.kaynak === "ai");
    const kayit = { fonksiyon: gr.fonksiyon, dosya: gr.modul, kodSatiri: gr.kodSatiri, denetim: gr.tur, ozellik: gr.ozellik, belgeKaynagi: gr.kaynak, karsiOrnek: { girdi: gr.karsiOrnek.girdi, beklenen: gr.karsiOrnek.beklenen, gozlenen: gr.karsiOrnek.gozlenen, hataYeri: gr.karsiOrnek.yer, neden: gr.karsiOrnek.neden, kategori: gr.karsiOrnek.kategori }, hataliSenaryo: gr.kararlar.hata, belirsizSenaryo: gr.kararlar.belirsiz, yenidenUretim: `${tekrar}/3`, yalnizAiGirdisi: aiYalniz, digerOrnekler: gr.ornekler.filter((x) => x.karar === "hata").slice(1, 6).map((x) => ({ girdi: x.girdi, beklenen: x.beklenen, gozlenen: x.gozlenen })) };
    const contract = tekrarGorev[i]._c.s;
    const tipKanitli = Object.values(contract.params).every(p => ["belge", "jsdoc"].includes(p.kanit) ||
      (p.kanit === "kod" && p.tur === "string" && !!contract.belge));
    const kanitli = tekrar === 3 && (gr.tur === "saglamlik" ? tipKanitli : gr.kaynak !== null);
    if (gr.tur === "saglamlik" && !tipKanitli) kayit.not = "parametre türlerinin bir kısmı belgeden değil tahminden; şüpheli";
    (kanitli ? bulgular : supheli).push({ ...kayit, kokNedenIddiasi: gr.tur === "saglamlik" ? "geçerli girdide yakalanmamış çalışma zamanı hatası (yer: " + (gr.karsiOrnek.yer || "?") + ")" : `belgedeki "${gr.ozellik || gr.tur}" maddesi ile gözlenen çıktı uyuşmuyor` });
  });
  for (const gr of gruplar.values()) if (gr.kararlar.hata === 0) supheli.push({ fonksiyon: gr.fonksiyon, dosya: gr.modul, denetim: gr.tur, neden: gr.ornekler[0].neden, belirsizSenaryo: gr.kararlar.belirsiz, ornek: { girdi: gr.ornekler[0].girdi, beklenen: gr.ornekler[0].beklenen, gozlenen: gr.ornekler[0].gozlenen } });
  asama.denetimMs = sure(t);
  if (anlam) await guvenli("anlamYurutme", () => anlamYurut(g.kok, calisir, anlam, kayitlar, bulgular, supheli, o, asama), () => null);
  t = Date.now();
  const testler = await guvenli("mevcutTestler", () => testleriCalistir(g.kok,k.testler), () => ({ durum: "motor hatası", kalan: 0, basarisiz: [], failures: [], dosyalar: [] }));
  if (testler.kalan > 0 && !testler.izinEngeli) {
    const replay = await guvenli("mevcutTestTekrar", () => testleriCalistir(g.kok,k.testler), () => ({ durum: "motor hatası", failures: [] }));
    for (const ad of testler.basarisiz) {
      const failures = testler.failures.filter(f=>f.name===ad);
      const same = failures.length===1 && [testler,replay].every(r=>r.exit===1 && r.durum==="çalıştı" &&
        !r.izinEngeli && r.failures.some(f=>isDeepStrictEqual(f,failures[0])));
      (same ? bulgular : supheli).push({denetim:"mevcutTest",fonksiyon:null,dosya:testler.dosyalar.join(", "),
        ozellik:"projenin kendi testi: "+ad, kanit:failures[0]?.evidence,
        kokNedenIddiasi:same?"Aynı test beklentisi iki ayrı süreçte bozuldu":"Tekrarlanabilir beklenti ihlali doğrulanamadı",
        yenidenUretim:same?"2/2":"1/2",karsiOrnek:null});
    }
  }
  asama.testMs = sure(t);
  t = Date.now(); const komutlar = await guvenli("komutlar", () => komutlariCalistir(g.kok, k.komutlar, g.dosyalar), () => []); asama.komutMs = sure(t);
  for (const c of komutlar) if (c.durum === "başarısız" || c.durum === "zaman aşımı") (c.yerliHata ? bulgular : supheli).push({ denetim: "belgeliKomut", dosya: c.dosya, belgeSatiri: c.satir, komut: c.komut, cikisKodu: c.cikisKodu, stderr: c.stderr, yenidenUretim: "1/1", kokNedenIddiasi: c.yerliHata ? "belgedeki örnek komut yakalanmamış çalışma zamanı hatasıyla çöktü" : "belgedeki örnek komut sıfır dışı çıkış kodu verdi" });
  t = Date.now();
  // --sema-model: yerel GGUF modeli bu süreçte 127.0.0.1'de başlatılır ve tarama bitince kapatılır.
  let semaSunucu = null, semaO = { ...o, graph };
  if (o.semaModel && k.semalar.length && !o.semaUrl && !o.planA) {
    semaSunucu = await modelBaslat({ dosya: o.semaModel, python: o.llmPython || undefined });
    semaO = { ...semaO, semaUrl: semaSunucu.url, semaEtiket: semaSunucu.kimlik.ad + ":" + semaSunucu.kimlik.kimlik };
  }
  let sema;
  try { sema = await guvenli("sema", () => schemaTests(g.kok,k.semalar,semaButce,semaO,oncelik,kayitlar,bulgular,supheli,karar), () => ({ tests: 0, hata: true })); }
  finally {
    if (semaSunucu) { const tepe = semaSunucu.kapat(); sema && (sema.model = { ...semaSunucu.kimlik, acilisMs: semaSunucu.acilisMs, tepeRSSMB: tepe }); }
  }
  asama.semaMs = sure(t);
  for (const part of extra) {
    for (const row of part.records) {
      kayitlar.push({...row,no:kayitlar.length});
      karar[row.karar]++;
    }
    bulgular.push(...part.confirmed);
    supheli.push(...part.review);
  }
  bulgular.push(...flow.confirmed);
  const summary = part => ({tested:part.records.length, confirmed:part.confirmed.length,
    unknown:part.records.filter(r=>r.karar==="belirsiz").length, workers:part.workers});
  const properties = {transactions:summary(tx),roundTrips:summary(inverse)};
  // Hafıza yazımı: yalnız kanıtlı bulguların genel kategorisi
  if (o.hafiza && o.hafizaYaz) { mkdirSync(dirname(resolve(o.hafiza)), { recursive: true }); for (const b of bulgular) if (b.karsiOrnek?.kategori) appendFileSync(o.hafiza, JSON.stringify({ surum: 1, kategori: b.karsiOrnek.kategori, denetim: b.denetim, agirlik: 1 }) + "\n"); }
  const fonksiyonKapsami = calisir.map(({ fn }, i) => ({ fonksiyon: fn.ad, dosya: fn.dosya, satir: fn.satir, senaryo: tumSenaryo.filter((x) => x.fi === i).length, belgeli: !!sozlesmeler.find((z) => z.fn === fn)?.belgeMetni, degerOracle: !!calisir[i].s.ozellikler.some((p) => ["esitlik", "kosul"].includes(p.tur)) }));
  const aiKatki = { cagri: ai.cagrilar.length, token: { istem: ai.cagrilar.reduce((a, c) => a + (c.token?.istem || 0), 0), yanit: ai.cagrilar.reduce((a, c) => a + (c.token?.yanit || 0), 0) }, oneri: ai.cagrilar.reduce((a, c) => a + c.oneriler.length, 0), kabul: ai.cagrilar.reduce((a, c) => a + (c.kabul || 0), 0), yalnizAiBulgusu: bulgular.filter((b) => b.yalnizAiGirdisi).length, sureMs: asama.aiMs || 0 };
  rapor.sonuc = { properties, sema, senaryo: tumSenaryo.length+sema.tests+extraCount, karar, gecersizAtlanan: gecersiz, fonksiyonKapsami: { cagrilan: fonksiyonKapsami.filter((x) => x.senaryo > 0).length, toplamJs: calisir.length, degerOracleOlan: fonksiyonKapsami.filter((x) => x.degerOracle).length, ayrinti: fonksiyonKapsami }, kumSurecleri: flow.stats.workers + tx.workers + inverse.workers + sema.workers + (yr.surecSayisi || 0) + (tk.surecSayisi || 0), kanitliBulgu: bulgular.length, supheliBulgu: supheli.length, bulgular, supheli, mevcutTestler: testler, belgeliKomutlar: komutlar, ai: { ...aiKatki, ham: ai.cagrilar }, hafiza: { kullanildi: !!oncelik, kategoriAgirligi: oncelik } };
  // Belge–kod tutarlılığı: statik kanıt, çalıştırılmış bulgulardan ayrı sayılır.
  { const t0 = Date.now(); try { const bk = belgeKodDenetle(g.kok, k); rapor.sonuc.belgeKod = bk.istatistik; rapor.sonuc.statikBulgular = bk.bulgular; rapor.sonuc.statikBulgu = bk.bulgular.length; }
    catch (e) { hataKaydi(motorHatalari, "belgeKod", e); rapor.sonuc.belgeKod = { hata: String(e?.message || e).slice(0, 200) }; rapor.sonuc.statikBulgular = []; rapor.sonuc.statikBulgu = 0; }
    asama.belgeKodMs = sure(t0); }
  if (anlam) { for (const k of Object.keys(karar)) karar[k] += anlam.rapor.karar[k] || 0; rapor.sonuc.anlam = anlam.rapor; rapor.sonuc.senaryo += anlam.adaylar.length; rapor.sonuc.kanitliBulgu = bulgular.length; rapor.sonuc.supheliBulgu = supheli.length; }
  rapor.sonuc.motorHatalari = motorHatalari;
  rapor.asama.toplamMs = sure(T0); rapor.bellek = { tarayiciTepeRSSMB: Math.round(process.resourceUsage().maxRSS / 1024), modelSunucusuTepeRSSMB: anlam?.rapor?.model?.tepeRSSMB ?? null };
  return { rapor, kayitlar, flow, kok: g.kok, gecici: g.geciciKlasor };
}

export function raporuYaz(dir, { rapor, kayitlar, flow }) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir,"workflow.json"),JSON.stringify({stats:flow?.stats??null,events:flow?.events??[]},null,2));
  writeFileSync(join(dir,"delta.json"),JSON.stringify(rapor.delta?.events??[],null,2));
  writeFileSync(join(dir, "rapor.json"), JSON.stringify(rapor, (k, v) => (k === "ifade" ? undefined : v), 1));
  if (kayitlar) writeFileSync(join(dir, "senaryolar.jsonl"), kayitlar.map((x) => JSON.stringify(x)).join("\n") + "\n");
  writeFileSync(join(dir,"contracts.json"), JSON.stringify(rapor.kesif.semalar.map(({hash,contract}) => ({hash,...contract})),null,2));
  const r = rapor, s = r.sonuc || {};
  const md = [`# Tarama raporu`, ``, `- Girdi: ${r.girdi.tur}, ${r.girdi.dosya} dosya${r.girdi.sha256 ? `, SHA256 ${r.girdi.sha256}` : ""}; atlanan ${r.girdi.atlanan.length}`, `- Yalıtım: ${r.yalitim.kullanilan}${r.yalitim.eksik?.length ? " (eksik: " + r.yalitim.eksik.join(", ") + ")" : ""}`,
    `- Keşif: ${r.kesif.disaAktarilanFonksiyon} dışa aktarılan fonksiyon, ${r.kesif.belgeImzasi} belge imzası, ${r.kesif.belgeliKomut} belgeli komut, ${r.kesif.anlamliSatir.kaynak} anlamlı kaynak satırı`,
    s.senaryo !== undefined ? `- Senaryo: ${s.senaryo} (geçti ${s.karar.gecti}, hata ${s.karar.hata}, belirsiz ${s.karar.belirsiz}); fonksiyon kapsamı ${s.fonksiyonKapsami.cagrilan}/${s.fonksiyonKapsami.toplamJs}, değer oracle'ı olan ${s.fonksiyonKapsami.degerOracleOlan}` : `- ${s.not}`,
    r.workflow?.eligible ? `- İşlem akışları (ayrı bütçe dökümü) ${r.workflow.observed}/${r.workflow.generated} gözlem, ${r.workflow.compared} eşlenmiş, ${r.workflow.differences} tekrarlanan fark, ${r.workflow.confirmed} kanıtlı ihlal. Ayrıntı workflow.json dosyasında.` : "",
    r.delta ? `- Değişim taraması ${r.delta.compared}/${r.delta.generated} geçerli çift, ${r.delta.differences} tekrarlanan davranış farkı. Bu farklar kesin hata sayılmaz.` : "",
    s.properties ? `- İşlem senaryoları ${s.properties.transactions.tested}, ters işlem senaryoları ${s.properties.roundTrips.tested}` : "",
    s.sema?.total ? `- Nesne metotları ${s.sema.called}/${s.sema.total}, ${s.sema.tests} senaryo, ${s.sema.compared} karşılaştırma, ${s.sema.candidates} inceleme adayı, mod ${s.sema.mod}, model çağrısı ${s.sema.calls}` : "",
    s.senaryo !== undefined ? `- Kanıtlı bulgu ${s.kanitliBulgu}, belge–kod çelişkisi (statik) ${s.statikBulgu ?? 0}, şüpheli ${s.supheliBulgu}; mevcut testler: ${s.mevcutTestler.durum}${s.mevcutTestler.gecen !== undefined ? ` (${s.mevcutTestler.gecen} geçti, ${s.mevcutTestler.kalan} kaldı)` : ""}; fonksiyon AI çağrısı ${s.ai.cagri}, akış AI çağrısı ${r.workflow?.ai.reduce((n,x)=>n+x.calls,0)??0}` : "", `- Süre: ${r.asama.toplamMs} ms`, ``, `## Kanıtlı bulgular`, ...(s.bulgular || []).map((b) => `- **${b.fonksiyon || b.komut || "test"}** (${b.dosya}${b.kodSatiri ? ":" + b.kodSatiri : b.belgeSatiri ? ":" + b.belgeSatiri : ""}) ${b.denetim}: ${b.ozellik || b.kokNedenIddiasi}${b.belgeKaynagi ? ` [belge ${b.belgeKaynagi.dosya}:${b.belgeKaynagi.satir}]` : ""}${b.karsiOrnek ? ` — girdi ${JSON.stringify(b.karsiOrnek.girdi)}, beklenen ${JSON.stringify(b.karsiOrnek.beklenen)}, gözlenen ${JSON.stringify(b.karsiOrnek.gozlenen)}` : ""} (${b.yenidenUretim})`), ``, `## Şüpheli (doğrulanmış sayılmaz)`, ...(s.supheli || []).slice(0, 60).map((b) => `- ${b.fonksiyon || b.komut} ${b.denetim}: ${b.neden || b.kokNedenIddiasi || b.ozellik}`), ``, `## Sınırlar`, ...r.kapsamSiniri.map((x) => "- " + x)].filter((x) => x !== "").join("\n");
  writeFileSync(join(dir, "rapor.md"), md + "\n");
}

export async function taraCli(argv) {
  const arg = (a, v) => { const i = argv.indexOf("--" + a); return i >= 0 ? argv[i + 1] : v; };
  const yol = argv.find((x, i) => !x.startsWith("--") && !(i > 0 && argv[i - 1].startsWith("--") && !["--hafiza-yaz", "--yalniz-statik", "--ikinci-okuma-yok"].includes(argv[i - 1])));
  if (!yol) { console.error("Kullanım: node cli.mjs scan <proje.zip | klasör> [--cikti dir] [--base önceki.zip] [--akis-plan plan.json | --akis-url http://127.0.0.1:8081/v1] [--butce N] [--tohum N] [--model-url URL] [--hafiza dosya] [--hafiza-yaz] [--yalniz-statik] [--anlam-model model.gguf | --anlam-url URL] [--anlam-cagri N] [--onbellek klasör] [--llm-python yol] [--sema-plan a.json --sema-karsi b.json | --sema-url http://127.0.0.1:8081/v1 | --sema-model model.gguf] [--sema-cagri 6]"); process.exitCode = 2; return; }
  const cikti = arg("cikti", "tarama-raporu");
  let r;
  try { r = await tara(yol, { base:arg("base"), butce: arg("butce") == null ? undefined : +arg("butce"), tohum: +arg("tohum", 7), modelUrl: arg("model-url"), aiCagri: +arg("ai-cagri", 6), hafiza: arg("hafiza"), hafizaYaz: argv.includes("--hafiza-yaz"), yalnizStatik: argv.includes("--yalniz-statik"),
    flowUrl:arg("akis-url"), flowPlan:arg("akis-plan"),
    planA:arg("sema-plan"), planB:arg("sema-karsi"), semaUrl:arg("sema-url"), semaModel:arg("sema-model"), semaCagri:+arg("sema-cagri",6),
    anlamModel: arg("anlam-model"), anlamUrl: arg("anlam-url"), anlamCagri: +arg("anlam-cagri", 30), onbellek: arg("onbellek"), llmPython: arg("llm-python"), ikinciOkuma: !argv.includes("--ikinci-okuma-yok") }); }
  catch (e) {
    // Tarama bitirilemezse bile ham sonuç kalır: hata rapora yazılır, çıkış kodu 2 olur.
    mkdirSync(cikti, { recursive: true });
    writeFileSync(join(cikti, "rapor.json"), JSON.stringify({ surum: 1, tamamlanmadi: true, hata: String(e?.stack || e).slice(0, 2000), girdi: resolve(yol) }, null, 1));
    console.log(JSON.stringify({ rapor: cikti + "/rapor.json", tamamlanmadi: true, hata: String(e?.message || e).slice(0, 300) }));
    process.exitCode = 2; return;
  }
  raporuYaz(cikti, r);
  try { rmSync(r.gecici, { recursive: true, force: true }); } catch {}
  const s = r.rapor.sonuc;
  console.log(JSON.stringify({ rapor: cikti + "/rapor.json", yalitim: r.rapor.yalitim.kullanilan, fonksiyon: r.rapor.kesif.disaAktarilanFonksiyon, senaryo: s.senaryo ?? 0, kanitli: s.kanitliBulgu ?? 0, statik: s.statikBulgu ?? 0, supheli: s.supheliBulgu ?? 0, motorHatasi: s.motorHatalari?.length ?? 0, sureMs: r.rapor.asama.toplamMs, ...(r.rapor.delta ? {delta:r.rapor.delta.differences,paired:r.rapor.delta.compared,generated:r.rapor.delta.generated,unknown:r.rapor.delta.unknown} : {}), ...(r.rapor.workflow?.eligible ? {workflow:r.rapor.workflow} : {}), ...(s.properties ? {properties:s.properties} : {}), ...(s.sema?.total ? {sema:s.sema} : {}), ...(s.anlam ? { anlam: { model: s.anlam.model?.ad, cagri: s.anlam.cagri, onbellek: s.anlam.onbellekIsabet, aday: s.anlam.calistirilan, kanitli: s.anlam.kanitli, supheli: s.anlam.supheli } } : {}) }));
}
