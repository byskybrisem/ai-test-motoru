// Hibrit deney v3: aynı senaryo bütçesiyle kural / AI / hibrit modları.
// Akış: AST eşik+koşul ipuçları -> (hafıza yeniden oynatma) -> deterministik üretim -> kapsama yönlü mutasyon
//   -> (hedefli AI: tek işlem + tek kapsanmamış dal) -> yürütme + bağımsız kural + V8 blok kapsamı (her senaryo kaydedilir)
//   -> yeniden üretim, minimal karşı örnek, oracle denetimi -> belirti bazında birleştirme (ayrı kök yalnız farklı minimal
//   yapı kanıtıyla) -> temiz eşte yanlış alarm -> (yalnız kanıtlı) hafızaya soyut yapı yazımı.
import { readFileSync } from "node:fs";
import { degerlendir } from "./karsilastir.mjs";
import { sinirTestleriUret, tumHucreleriCikar, kapsam, specDogrulayici } from "./sinir.mjs";
import { astEsikleri, astKosullar } from "./ast-esik.mjs";
import { kapsamOlcer } from "./kapsam-v8.mjs";
import { kapsamaYonluMutasyon, mutasyonUret, prng } from "./mutasyon.mjs";
import { kucult, yapiAnahtari } from "./kucult.mjs";
import { oracleDenetle, kaynakSartnameFarki } from "./oracle-denetim.mjs";
import { hedefliOneri } from "./ai-hedefli.mjs";
import { durumDizileri } from "./dizi.mjs";
import { cagriOzeti } from "./model.mjs";
import { oncelikler, hipotezSatirlari, yapiOrnekle } from "./hafiza.mjs";

const sure = (t) => Math.round(performance.now() - t);
const anahtar = (s) => s.islem + "\u0000" + JSON.stringify(s.girdi);
export const belirtiAnahtari = (b) => [b.islem, b.kuralKaynagi || "", b.kok ?? b.altKural ?? ""].join("\u0000");
// Yapısal onarım (değer değiştirmez): dizi girdiyi {adimlar} içine alır; ölçüm adımı yoksa sona ekler.
const duzelt = (s) => { if (s && Array.isArray(s.girdi)) s.girdi = { adimlar: s.girdi }; if (s?.girdi && Array.isArray(s.girdi.adimlar) && !s.girdi.adimlar.some((a) => a && a.durum === true)) s.girdi.adimlar.push({ durum: true }); return s; };
function sunucuTepeRam(pid) { if (!pid) return null; try { const m = /VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8")); return m ? Math.round(+m[1] / 1024) : null; } catch { return null; } }

async function degerlendirBir(s, kurallar, yakala) {
  const kural = kurallar[s.islem];
  const y = await yakala(s.islem, s.girdi);
  if (!kural) return { sonuc: "belirsiz", neden: "kural yok", girdi: s.girdi, gozlenen: y?.gozlenen ?? null };
  const r = degerlendir(kural, s.girdi, y);
  if (typeof kural.kok === "function" && y?.ok) { try { r.kok = kural.kok(s.girdi, y.gozlenen); } catch {} }
  return r;
}

export async function hibritDeney3(o) {
  const { spec, kurallar, yakala, temizYakala = null, sozlesme = "", astDosyalari = [], kapsamFiltre = [], mod = "hibrit", istemci = null,
    hafiza = null, hafizaAcik = false, hafizayaYaz = false, sunucuPid = null, specOzellikleri = [], hedefSurum = null, tohum = 7 } = o;
  const N = o.butce?.senaryo ?? 200, aiCagri = o.butce?.aiCagri ?? 4, aiAdet = o.butce?.aiAdet ?? 2, aiMut = o.butce?.aiMutasyon ?? 3;
  const T = performance.now(), sureler = {}, kayitlar = [], dogrula = specDogrulayici(spec), gorulen = new Set();
  let t = performance.now();
  const esikler = astDosyalari.length ? astEsikleri(astDosyalari) : [], kosullar = astDosyalari.length ? astKosullar(astDosyalari) : { stringler: [], iliskiler: [], kullanilabilir: false };
  const denetimNotlari = kaynakSartnameFarki(spec, esikler, kosullar);
  sureler.astMs = sure(t);
  const kap = kapsamFiltre.length ? await kapsamOlcer(kapsamFiltre) : null;
  const kapsananBlok = new Set(), bulunanBelirti = new Set(), blokKaynak = new Map(), belirtiKaynak = new Map(), fnIslem = new Map();
  let yurutmeMs = 0;

  async function calistir(s) {
    const t0 = performance.now();
    const r = await degerlendirBir(s, kurallar, yakala);
    const ham = kap ? await kap.al() : [];
    const ms = performance.now() - t0; yurutmeMs += ms;
    const bloklar = kap ? kap.kapsanan(ham) : new Set();
    const yeni = [...bloklar].filter((b) => !kapsananBlok.has(b));
    for (const b of bloklar) { kapsananBlok.add(b); if (!blokKaynak.has(b)) blokKaynak.set(b, s.kaynak); const fn = kap.evren.get(b)?.fn; if (fn != null && !fnIslem.has(fn)) fnIslem.set(fn, { islem: s.islem, ornek: s.girdi }); }
    let yeniBelirti = false;
    if (r.sonuc === "hata") { const k = belirtiAnahtari({ ...r, islem: s.islem }); if (!bulunanBelirti.has(k)) { bulunanBelirti.add(k); belirtiKaynak.set(k, s.kaynak); yeniBelirti = true; } }
    const kayit = { no: kayitlar.length + 1, kaynak: s.kaynak, islem: s.islem, ad: s.ad, kategori: s.kategori || null, hucre: s.hucre || null, ebeveyn: s.ebeveyn || null,
      girdi: s.girdi, beklenen: r.beklenen, gozlenen: r.gozlenen, sonuc: r.sonuc, neden: r.neden || null, altKural: r.altKural ?? null, kok: r.kok ?? null,
      kuralKaynagi: r.kuralKaynagi || null, yeniBlok: yeni.length, sureMs: Math.round(ms * 10) / 10, aiHedefBlok: s.aiHedefBlok || null, _s: s };
    kayitlar.push(kayit);
    return { kayit, yeniBlok: yeni.length > 0, yeniBelirti };
  }
  const kalan = () => N - kayitlar.length;
  const ekle = async (liste) => { for (const s of liste) { if (kalan() <= 0) break; if (dogrula(s)) continue; const k = anahtar(s); if (gorulen.has(k)) continue; gorulen.add(k); await calistir(s); } };

  // Hafıza: yalnız açıkken; kalıplar öncelik + soyut yapıların yeniden oynatılması
  t = performance.now();
  // İlgili kalıplar: her işlemin kendi özellik kümesiyle benzerlik (proje geneli kümesi seyreltmesin diye), kimliğe göre tekil
  const kaliplar = hafiza && hafizaAcik ? [...new Map(Object.values(spec.islemler).flatMap((t) => hafiza.ilgiliKaliplar(t.ozellikler || specOzellikleri)).map((k) => [k.kimlik, k])).values()] : [];
  const onc = oncelikler(kaliplar);
  const replay = kaliplar.flatMap((k) => yapiOrnekle(spec, k));
  sureler.hafizaMs = sure(t);
  await ekle(replay);

  // Deterministik üretim (kural ve hibrit)
  t = performance.now();
  let uretilen = [];
  if (mod !== "ai" && mod !== "mut") {
    uretilen = [...sinirTestleriUret(spec, { astEsikleri: esikler }).map((s) => ({ ...s, kaynak: "kural" })), ...durumDizileri(spec, kurallar)];
    if (Object.keys(onc).length) uretilen = uretilen.map((s, i) => ({ s, p: onc[s.kategori] || 0, i })).sort((a, b) => b.p - a.p || a.i - b.i).map((x) => x.s);
  } else {
    // AI-only: her işlem için yalnız tek temel tohum (kural üreticisi yok)
    for (const [islem, ts] of Object.entries(spec.islemler)) {
      const g = ts.durumMakinesi ? { adimlar: [...(Object.values(ts.durumMakinesi.durumlar)[1] || []), { durum: true }] } : ts.temel ? structuredClone(ts.temel) : ts.sabitSenaryolar?.[0]?.girdi;
      if (g) uretilen.push({ islem, ad: "tohum", kategori: "tohum", hucre: `${islem}|tohum`, girdi: g, kaynak: "tohum" });
    }
  }
  sureler.uretimMs = sure(t);
  const aiPayi = mod === "hibrit" ? aiCagri * aiAdet * (1 + aiMut) : 0;
  const kuralSiniri = mod === "ai" || mod === "mut" ? uretilen.length : Math.max(0, N - aiPayi);
  const t1 = performance.now();
  await ekle(uretilen.slice(0, Math.max(0, kuralSiniri - kayitlar.length)));

  // Kapsama yönlü mutasyon (kural ve hibritte AI payı dışında kalan bütçe)
  let mutIst = null;
  if (mod !== "ai" && mod !== "mut" && kalan() - aiPayi > 0) {
    const tohumlar = kayitlar.filter((k) => k.yeniBlok > 0 || k.sonuc === "hata").map((k) => ({ ...k._s, kaynak: "kural" }));
    mutIst = await kapsamaYonluMutasyon({ spec, tohumlar: tohumlar.length ? tohumlar : kayitlar.map((k) => k._s), calistir, dogrula, gorulen, butce: kalan() - aiPayi, tohum });
  }
  sureler.kuralVeMutasyonMs = sure(t1);

  // Hedefli AI
  t = performance.now();
  let aiIst = null; const aiOnceBlok = new Set(kapsananBlok), aiOnceBelirti = new Set(bulunanBelirti);
  if ((mod === "ai" || mod === "hibrit") && istemci) {
    const hedefler = [];
    if (kap) {
      const eksik = [...kap.evren.keys()].filter((b) => !kapsananBlok.has(b));
      const islemSayisi = {};
      for (const b of eksik) {
        const fn = kap.evren.get(b).fn, ii = fnIslem.get(fn); if (!ii) continue;
        if ((islemSayisi[ii.islem] || 0) >= Math.ceil(aiCagri / Object.keys(spec.islemler).length) + 1) continue;
        const parca = await kap.parca(b); if (!parca) continue;
        islemSayisi[ii.islem] = (islemSayisi[ii.islem] || 0) + 1;
        hedefler.push({ islem: ii.islem, blok: b, parca, ornek: ii.ornek });
      }
      // farklı işlemlere öncelik: sırayla bir işlemden bir hedef
      const grup = {}; for (const h of hedefler) (grup[h.islem] ||= []).push(h);
      const sirali = []; for (let i = 0; sirali.length < hedefler.length; i++) for (const g of Object.values(grup)) if (g[i]) sirali.push(g[i]);
      hedefler.splice(0, hedefler.length, ...sirali);
    }
    const r = await hedefliOneri({ istemci, spec, sozlesme, hedefler, dogrula, duzelt, butce: { cagri: aiCagri }, adet: aiAdet, hipotezler: hipotezSatirlari(kaliplar) });
    aiIst = { ...r.istatistik, hedefSayisi: hedefler.length };
    const r2 = prng(tohum + 99);
    for (const s of r.senaryolar) {
      if (kalan() <= 0) break;
      await ekle([s]);
      const mutlar = []; let m = s; for (let k = 0; k < aiMut; k++) { m = mutasyonUret(spec, m, r2); mutlar.push({ ...m, kaynak: "ai+mut", aiHedefBlok: s.aiHedefBlok }); }
      await ekle(mutlar);
    }
    // AI-only: kalan bütçe AI önerilerinin mutasyonuyla dolar
    if (mod === "ai" && kalan() > 0 && r.senaryolar.length) await kapsamaYonluMutasyon({ spec, tohumlar: r.senaryolar, calistir: async (s) => calistir({ ...s, kaynak: "ai+mut" }), dogrula, gorulen, butce: kalan(), tohum });
  }
  sureler.aiMs = sure(t);
  // Hibritte AI payı kullanılmadıysa (model yoksa / öneri yoksa) bütçe mutasyonla dolar — eşit bütçe için
  if (mod === "mut" && kalan() > 0) mutIst = await kapsamaYonluMutasyon({ spec, tohumlar: kayitlar.map((k) => k._s), calistir: async (s) => calistir({ ...s, kaynak: "tohum+mut" }), dogrula, gorulen, butce: kalan(), tohum });
  if (mod !== "ai" && mod !== "mut" && kalan() > 0) {
    const ek = await kapsamaYonluMutasyon({ spec, tohumlar: kayitlar.filter((k) => k.yeniBlok > 0).map((k) => k._s), calistir, dogrula, gorulen, butce: kalan(), tohum: tohum + 1 });
    mutIst = mutIst ? Object.fromEntries(Object.keys(mutIst).map((k) => [k, mutIst[k] + ek[k]])) : ek;
  }
  const aiYeniBlok = [...kapsananBlok].filter((b) => !aiOnceBlok.has(b) && String(blokKaynak.get(b)).startsWith("ai"));
  const aiYeniBelirti = [...bulunanBelirti].filter((b) => !aiOnceBelirti.has(b) && String(belirtiKaynak.get(b)).startsWith("ai"));

  // Doğrulama: yeniden üretim + minimal karşı örnek + oracle denetimi
  t = performance.now();
  let dogrulamaKosusu = 0;
  const calis = async (s, y) => { dogrulamaKosusu++; const r = await degerlendirBir(s, kurallar, y); return { ...r, islem: s.islem }; };
  const hatalar = kayitlar.filter((k) => k.sonuc === "hata");
  const gruplar = new Map();
  for (const k of hatalar) { const a = belirtiAnahtari(k); if (!gruplar.has(a)) gruplar.set(a, []); gruplar.get(a).push(k); }
  const bulgular = [], supheliler = [];
  for (const [a, uyeler] of gruplar) {
    const ilk = uyeler[0];
    let tekrar = 1; for (let i = 0; i < 2; i++) { const r = await calis(ilk._s, yakala); if (r.sonuc === "hata" && belirtiAnahtari(r) === a) tekrar++; }
    // her farklı hücre/kategori için en fazla 3 üyeyi küçült; farklı minimal yapılar = ayrı kök adayı
    const ornekler = []; const gorKat = new Set();
    for (const u of uyeler) { const kk = u.kategori + "|" + u.kaynak; if (gorKat.has(kk)) continue; gorKat.add(kk); ornekler.push(u); if (ornekler.length >= 3) break; }
    const minimaller = [];
    for (const u of ornekler) {
      const m = await kucult(spec, u._s, async (s2) => { const r = await calis(s2, yakala); return r.sonuc === "hata" && belirtiAnahtari(r) === a; }, { enFazlaDeneme: 60 });
      minimaller.push({ kaynakSenaryo: u.no, girdi: m.girdi, yapi: m.yapi, deneme: m.deneme });
    }
    const yapilar = [...new Set(minimaller.map((m) => yapiAnahtari(m.yapi)))];
    const den = await oracleDenetle({ ...ilk, sonuc: tekrar === 3 ? "hata" : "belirsiz" }, { spec, kural: kurallar[ilk.islem], yakala, temizYakala, calis, belirti: belirtiAnahtari, notlar: denetimNotlari, hedefSurum });
    const b = { islem: ilk.islem, belirti: ilk.kok ?? ilk.altKural, altKurallar: [...new Set(uyeler.map((u) => u.altKural))], kuralKaynagi: ilk.kuralKaynagi,
      senaryoSayisi: uyeler.length, kaynaklar: [...new Set(uyeler.map((u) => u.kaynak))], ornekGirdi: ilk.girdi, beklenen: ilk.beklenen, gozlenen: ilk.gozlenen,
      yenidenUretim: tekrar, minimal: minimaller, farkliMinimalYapi: yapilar.length,
      kokAdayi: yapilar.length > 1 ? "aynı belirti farklı minimal yapılarla tetiklendi: ayrı kök adayı (kanıt: minimal girdiler)" : "tek minimal yapı",
      karar: den.karar, denetim: den, senaryoNo: uyeler.map((u) => u.no).slice(0, 50) };
    (den.karar === "kanitli_hata" ? bulgular : supheliler).push(b);
  }
  sureler.dogrulamaMs = sure(t);

  // Temiz eşte yanlış alarm (aynı senaryolar)
  t = performance.now();
  let yanlisAlarm = null;
  if (temizYakala) {
    let hs = 0; const bel = new Set();
    for (const k of kayitlar) { const r = await degerlendirBir(k._s, kurallar, temizYakala); if (r.sonuc === "hata") { hs++; bel.add(belirtiAnahtari({ ...r, islem: k.islem })); } }
    yanlisAlarm = { senaryo: kayitlar.length, hataliSenaryo: hs, oran: Math.round((hs / Math.max(1, kayitlar.length)) * 10000) / 10000, belirti: bel.size };
  }
  sureler.temizEsMs = sure(t);

  // Hafıza yazımı: yalnız kanıtlı bulgu + soyut minimal yapı
  const hafizaYazim = [];
  if (hafiza && hafizayaYaz) {
    for (const b of bulgular) {
      const k = kurallar[b.islem] || {};
      const tekil = [...new Map(b.minimal.map((m) => [yapiAnahtari(m.yapi), m])).values()];
      for (const m of tekil.slice(0, 2)) hafizaYazim.push(hafiza.adayKaydet({ aile: k.aile || "diger", risk: k.risk || "diger", tetikleyici: spec.islemler[b.islem]?.durumMakinesi ? "gecis" : (kayitlar[m.kaynakSenaryo - 1]?.kategori || "ornek"), ozellikler: spec.islemler[b.islem]?.ozellikler || specOzellikleri, yenidenUretim: b.yenidenUretim - 1, sonuc: "hata", karar: b.karar, yapi: spec.islemler[b.islem]?.durumMakinesi ? m.yapi : null }));
    }
  }
  const evrenH = tumHucreleriCikar(spec, { astEsikleri: esikler });
  const hk = kapsam(kayitlar, evrenH);
  const cz = istemci ? cagriOzeti(istemci) : null;
  const kaynakSay = {}; for (const k of kayitlar) kaynakSay[k.kaynak] = (kaynakSay[k.kaynak] || 0) + 1;
  if (kap) await kap.kapat();
  return {
    mod, hafizaAcik, model: cz?.model ?? null, butce: { senaryo: N, aiCagri, aiAdet, aiMutasyon: aiMut },
    sureler: { ...sureler, yurutmeVeKuralMs: Math.round(yurutmeMs), toplamMs: sure(T) },
    token: cz ? { istem: cz.istemToken, yanit: cz.yanitToken, cagri: cz.cagri } : null,
    tepeRamMB: { kosucu: Math.round(process.resourceUsage().maxRSS / 1024), modelSunucusu: sunucuTepeRam(sunucuPid) },
    senaryo: { toplam: kayitlar.length, kaynak: kaynakSay, dogrulamaKosusu, hafizaReplay: replay.length },
    kapsam: { blok: kap ? { kapsanan: kapsananBlok.size, toplam: kap.evren.size, oran: Math.round((kapsananBlok.size / Math.max(1, kap.evren.size)) * 1000) / 1000, not: "V8 blok kapsamı; yalnız V8'in raporladığı bloklar" } : null, hucre: { oran: hk.oran, kapsanan: hk.kapsanan, toplam: hk.toplamHucre } },
    mutasyon: mutIst, ai: aiIst ? { ...aiIst, yeniBlok: aiYeniBlok.length, yeniBelirti: aiYeniBelirti.length } : null,
    ham: { hata: hatalar.length, belirsiz: kayitlar.filter((k) => k.sonuc === "belirsiz").length, gecti: kayitlar.filter((k) => k.sonuc === "gecti").length },
    kanitliBulgu: bulgular.length, supheliBulgu: supheliler.length, yanlisAlarm, hafizaKalibi: kaliplar.length, hafizaYazim, denetimNotlari,
    astKosul: { kullanilabilir: kosullar.kullanilabilir, stringler: kosullar.stringler.length, iliskiler: kosullar.iliskiler.length, kosul: kosullar.kosul },
    bulgular, supheliler, senaryolar: kayitlar.map(({ _s, ...k }) => k)
  };
}
