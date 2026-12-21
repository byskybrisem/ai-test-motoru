#!/usr/bin/env node
// Hibrit kör iş mantığı testi.
//  1) Öneri katmanı: senaryo dosyası (AI önerisi ya da çevrimdışı fixture). Karar vermez, yalnız girdi önerir.
//  2) Motor katmanı: uygulamanın gerçek çıktısını yakalar (tarayıcı; ya da açıkça "ön sonuç" etiketli modül adaptörü).
//  3) Kural katmanı: bağımsız referans kuralları beklenen sonucu üretir ve karşılaştırır.
// Kullanım:
//  node src/hibrit/calistir.mjs --kurallar k.mjs --senaryolar s.json --cikti dir --hedef http://127.0.0.1:8080/ [--secici secici.json]
//  node src/hibrit/calistir.mjs --kurallar k.mjs --senaryolar s.json --cikti dir --adaptor adaptor.mjs   (tarayıcısız ön sonuç)
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { degerlendir, ozet } from "./karsilastir.mjs";

const arg = (ad) => { const i = process.argv.indexOf("--" + ad); return i > 0 ? process.argv[i + 1] : undefined; };
const sure = (t0) => Math.round(performance.now() - t0);

export async function calistir({ kurallarYolu, senaryoYolu, cikti, hedef, seciciYolu, adaptorYolu }) {
  mkdirSync(cikti, { recursive: true });
  const asama = { oneri: {}, motor: {}, kural: {} };

  // 1) Öneri
  let t = performance.now();
  const fixture = JSON.parse(readFileSync(senaryoYolu, "utf8"));
  const senaryolar = fixture.senaryolar;
  asama.oneri = { kaynak: fixture.etiket || "etiketsiz senaryo dosyası", canliAI: fixture.canliAI === true, senaryo: senaryolar.length, sureMs: sure(t) };

  const { KURALLAR } = await import(pathToFileURL(resolve(kurallarYolu)).href);

  // 2) Motor
  t = performance.now();
  let yakalayici, kapat = async () => {}, oturum = null, yontem;
  if (hedef) {
    const ty = await import("./tarayici-yakala.mjs");
    const secici = seciciYolu ? { ...ty.VARSAYILAN_SECICILER, ...JSON.parse(readFileSync(seciciYolu, "utf8")) } : ty.VARSAYILAN_SECICILER;
    mkdirSync(`${cikti}/kanit`, { recursive: true });
    oturum = await ty.tarayiciAc(hedef, { kanitKlasoru: `${cikti}/kanit` });
    yakalayici = (s, i) => ty.yakala(oturum, s.islem, s.girdi, secici, i);
    kapat = () => ty.tarayiciKapat(oturum);
    yontem = "tarayici";
  } else if (adaptorYolu) {
    const ad = await import(pathToFileURL(resolve(adaptorYolu)).href);
    yakalayici = async (s) => ad.yakala(s.islem, s.girdi);
    yontem = "modul-adaptoru (TARAYICI DEĞİL, ön sonuç)";
  } else throw new Error("--hedef ya da --adaptor gerekli");
  const yakalamalar = [];
  for (const [i, s] of senaryolar.entries()) yakalamalar.push(await yakalayici(s, i));
  await kapat();
  asama.motor = {
    yontem, sureMs: sure(t),
    yakalanan: yakalamalar.filter((y) => y.ok).length, yakalanamayan: yakalamalar.filter((y) => !y.ok).length,
    kapsamDisiEngellenen: oturum ? oturum.engellenen.length : null, sayfaHatalari: oturum ? oturum.konsolHatalari : null
  };

  // 3) Kural
  t = performance.now();
  const bulgular = senaryolar.map((s, i) => {
    const kural = KURALLAR[s.islem];
    const temel = { no: i + 1, islem: s.islem, senaryo: s.ad, oneriAmaci: s.amac ?? null };
    if (!kural) return { ...temel, sonuc: "belirsiz", neden: "Bu işlem için bağımsız kural yok", girdi: s.girdi, kanit: yakalamalar[i].kanit };
    return { ...temel, ...degerlendir(kural, s.girdi, yakalamalar[i]) };
  });
  asama.kural = { ...ozet(bulgular), sureMs: sure(t) };

  const rapor = {
    tur: "hibrit kör iş mantığı testi",
    zaman: new Date().toISOString(),
    asamalar: asama,
    not: "Doğru/yanlış kararını yalnız kural katmanı verir. Öneri katmanı karar vermez. 'belirsiz' bulgular hata sayılmamalıdır.",
    bulgular
  };
  writeFileSync(`${cikti}/girdiler.json`, JSON.stringify({ etiket: asama.oneri.kaynak, senaryolar }, null, 2));
  writeFileSync(`${cikti}/bulgular.json`, JSON.stringify(rapor, null, 2));
  return rapor;
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const r = await calistir({ kurallarYolu: arg("kurallar"), senaryoYolu: arg("senaryolar"), cikti: arg("cikti") || "hibrit-cikti", hedef: arg("hedef"), seciciYolu: arg("secici"), adaptorYolu: arg("adaptor") });
  console.log(JSON.stringify(r.asamalar, null, 2));
}
