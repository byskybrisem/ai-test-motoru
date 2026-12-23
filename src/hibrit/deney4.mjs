// Hibrit deney v4: adil bütçe + çalıştırma öncesi doğrulama + şekil denetimi + tıkanınca AI.
// Modlar: kural (üretim + mutasyon), mut (yalnız temel tohum + mutasyon), ai (temel tohum + AI + mutasyonu), hibrit (kural + tıkanınca AI).
// Akış:
//  1) AST eşik/koşul ipuçları, kaynak-şartname notları   2) (hafıza) işlem bazlı kalıp + soyut yapı replay
//  3) üretim; her işlemin kuyruğu kritik sınırlar önce (hafıza önceliği yalnız işlem İÇİ sıralamayı etkiler)
//  4) DOĞRULAMA: geçersiz girdi (tip, tamsayı, enum, aralık, ilişkisel önkoşul, null/undefined) hiç çalıştırılmaz
//  5) adil dağıtım: önce round-robin asgari kota (her uygun işlem + kritik sınırlar), sonra kalan üretim risk ağırlıklı,
//     sonra kapsama yönlü mutasyon (işlem sırasıyla, kapsanmamış blokları olan işlemlere ek pay)
//  6) hibritte AI yalnız mutasyon tıkanınca ve kapsanmamış blok varken, düşük bütçeyle
//  7) yeniden üretim, geçerli girdilerle minimal karşı örnek, oracle denetimi, işlem bazlı şekil denetimi
//  8) temiz eşte yanlış alarm (yalnız geçerli girdilerle), işlem kapsamı tablosu, (yalnız kanıtlı) hafıza yazımı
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
import { islemSekilDenetimi } from "./sekil.mjs";
import { cagriOzeti } from "./model.mjs";
import { oncelikler, hipotezSatirlari, yapiOrnekle } from "./hafiza.mjs";

const sure = (t) => Math.round(performance.now() - t);
const anahtar = (s) => s.islem + "\u0000" + JSON.stringify(s.girdi);
export const belirtiAnahtari = (b) => [b.islem, b.kuralKaynagi || "", b.kok ?? b.altKural ?? ""].join("\u0000");
const duzelt = (s) => { if (s && Array.isArray(s.girdi)) s.girdi = { adimlar: s.girdi }; if (s?.girdi && Array.isArray(s.girdi.adimlar) && !s.girdi.adimlar.some((a) => a && a.durum === true)) s.girdi.adimlar.push({ durum: true }); return s; };
const KRITIK = ["esik_esit", "esik_alti", "esik_ustu", "gecis_sonrasi_esik", "sayac_sifirlama", "gecis", "null", "uc", "takvim_ucu", "gecersiz", "gecerli", "enum"];
const kritikSira = (k) => { const i = KRITIK.indexOf(k); return i < 0 ? KRITIK.length : i; };
function sunucuTepeRam(pid) { if (!pid) return null; try { const m = /VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8")); return m ? Math.round(+m[1] / 1024) : null; } catch { return null; } }

async function degerlendirBir(s, kurallar, yakala) {
  const kural = kurallar[s.islem];
  const y = await yakala(s.islem, s.girdi);
  if (!kural) return { sonuc: "belirsiz", neden: "kural yok", girdi: s.girdi, gozlenen: y?.gozlenen ?? null };
  const r = degerlendir(kural, s.girdi, y);
  if (typeof kural.kok === "function" && y?.ok) { try { r.kok = kural.kok(s.girdi, y.gozlenen); } catch {} }
  return r;
}

export async function hibritDeney4(o) {
  const { spec, kurallar, yakala, temizYakala = null, sozlesme = "", astDosyalari = [], kapsamFiltre = [], mod = "kural", istemci = null,
    hafiza = null, hafizaAcik = false, hafizayaYaz = false, sunucuPid = null, specOzellikleri = [], hedefSurum = null, tohum = 7 } = o;
  const N = o.butce?.senaryo ?? 240, aiCagri = o.butce?.aiCagri ?? 3, aiAdet = o.butce?.aiAdet ?? 2, tikanmaEsigi = o.butce?.tikanmaEsigi ?? 25;
  const T = performance.now(), sureler = {}, kayitlar = [], dogrula = specDogrulayici(spec), gorulen = new Set();
  const gecersiz = { toplam: 0, neden: {}, islem: {} };
  const reddet = (s, n) => { gecersiz.toplam++; const k = n.replace(/^[^ ]+ /, "* "); gecersiz.neden[k] = (gecersiz.neden[k] || 0) + 1; gecersiz.islem[s.islem] = (gecersiz.islem[s.islem] || 0) + 1; };
  const islemler = Object.keys(spec.islemler);
  let t = performance.now();
  const esikler = astDosyalari.length ? astEsikleri(astDosyalari) : [], kosullar = astDosyalari.length ? astKosullar(astDosyalari) : { stringler: [], iliskiler: [], kullanilabilir: false };
  const denetimNotlari = kaynakSartnameFarki(spec, esikler, kosullar);
  sureler.astMs = sure(t);
  const kap = kapsamFiltre.length ? await kapsamOlcer(kapsamFiltre) : null;
  const kapsananBlok = new Set(), bulunanBelirti = new Set(), blokKaynak = new Map(), belirtiKaynak = new Map(), fnIslem = new Map(), islemBlok = new Map();
  let yurutmeMs = 0;

  async function calistir(s) {
    const t0 = performance.now();
    const r = await degerlendirBir(s, kurallar, yakala);
    const ham = kap ? await kap.al() : [];
    const ms = performance.now() - t0; yurutmeMs += ms;
    const bloklar = kap ? kap.kapsanan(ham) : new Set();
    const yeni = [...bloklar].filter((b) => !kapsananBlok.has(b));
    for (const b of bloklar) {
      kapsananBlok.add(b); if (!blokKaynak.has(b)) blokKaynak.set(b, s.kaynak);
      const fn = kap.evren.get(b)?.fn; if (fn != null && !fnIslem.has(fn)) fnIslem.set(fn, { islem: s.islem, ornek: s.girdi });
      if (!islemBlok.has(s.islem)) islemBlok.set(s.islem, new Set()); islemBlok.get(s.islem).add(b);
    }
    let yeniBelirti = false;
    if (r.sonuc === "hata") { const k = belirtiAnahtari({ ...r, islem: s.islem }); if (!bulunanBelirti.has(k)) { bulunanBelirti.add(k); belirtiKaynak.set(k, s.kaynak); yeniBelirti = true; } }
    kayitlar.push({ no: kayitlar.length + 1, kaynak: s.kaynak, islem: s.islem, ad: s.ad, kategori: s.kategori || null, hucre: s.hucre || null, ebeveyn: s.ebeveyn || null,
      girdi: s.girdi, beklenen: r.beklenen, gozlenen: r.gozlenen, sonuc: r.sonuc, neden: r.neden || null, altKural: r.altKural ?? null, kok: r.kok ?? null,
      kuralKaynagi: r.kuralKaynagi || null, yeniBlok: yeni.length, sureMs: Math.round(ms * 10) / 10, aiHedefBlok: s.aiHedefBlok || null, _s: s });
    return { yeniBlok: yeni.length > 0, yeniBelirti };
  }
  const kalan = () => N - kayitlar.length;
  // Tek senaryo ekleme: doğrula -> tekrar kontrolü -> çalıştır. Geçersiz girdi çalıştırılmaz ve hata sayılmaz.
  async function ekle1(s) { if (kalan() <= 0) return false; const n = dogrula(s); if (n) { reddet(s, n); return false; } const k = anahtar(s); if (gorulen.has(k)) return false; gorulen.add(k); await calistir(s); return true; }

  // 2) Hafıza
  t = performance.now();
  const kaliplar = hafiza && hafizaAcik ? [...new Map(Object.values(spec.islemler).flatMap((x) => hafiza.ilgiliKaliplar(x.ozellikler || specOzellikleri)).map((k) => [k.kimlik, k])).values()] : [];
  const onc = oncelikler(kaliplar);
  const replay = kaliplar.flatMap((k) => yapiOrnekle(spec, k));
  sureler.hafizaMs = sure(t);
  for (const s of replay) await ekle1(s);

  // 3) Üretim ve işlem kuyrukları
  t = performance.now();
  const kuyruk = new Map(islemler.map((i) => [i, []]));
  if (mod === "kural" || mod === "hibrit") {
    for (const s of [...sinirTestleriUret(spec, { astEsikleri: esikler }).map((x) => ({ ...x, kaynak: "kural" })), ...durumDizileri(spec, kurallar)]) kuyruk.get(s.islem)?.push(s);
    for (const [i, q] of kuyruk) q.splice(0, q.length, ...q.map((s, k) => ({ s, k })).sort((a, b) => kritikSira(a.s.kategori) - kritikSira(b.s.kategori) || (onc[b.s.kategori] || 0) - (onc[a.s.kategori] || 0) || a.k - b.k).map((x) => x.s));
  } else {
    for (const [islem, ts] of Object.entries(spec.islemler)) {
      const g = ts.durumMakinesi ? { adimlar: [...(Object.values(ts.durumMakinesi.durumlar)[1] || []), { durum: true }] } : ts.temel ? structuredClone(ts.temel) : ts.sabitSenaryolar?.[0]?.girdi;
      if (g) kuyruk.get(islem).push({ islem, ad: "tohum", kategori: "tohum", hucre: `${islem}|tohum`, girdi: g, kaynak: "tohum" });
    }
  }
  // geçersizleri baştan ayıkla (sayılır, çalıştırılmaz)
  for (const [i, q] of kuyruk) { const iyi = []; for (const s of q) { const n = dogrula(s); if (n) reddet(s, n); else iyi.push(s); } kuyruk.set(i, iyi); }
  sureler.uretimMs = sure(t);
  const t1 = performance.now();
  const uygun = islemler.filter((i) => kuyruk.get(i).length);
  // 5a) round-robin asgari kota
  const kota = Math.max(2, Math.floor((N * 0.5) / Math.max(1, uygun.length)));
  const faz1Sinir = mod === "kural" || mod === "hibrit" ? Math.floor(N * 0.6) : N;
  const alinan = new Map(uygun.map((i) => [i, 0]));
  let ilerledi = true;
  while (ilerledi && kayitlar.length < faz1Sinir) {
    ilerledi = false;
    for (const i of uygun) { if (kayitlar.length >= faz1Sinir) break; if (alinan.get(i) >= kota) continue; const q = kuyruk.get(i); while (q.length) { const s = q.shift(); if (await ekle1(s)) { alinan.set(i, alinan.get(i) + 1); ilerledi = true; break; } } }
  }
  // 5b) kalan üretim (kombinasyon, metamorfik, dizi...) risk ağırlıklı round-robin, bütçenin %80'ine kadar
  const riskli = (i) => { if (!kap) return 0; const fns = new Set([...fnIslem].filter(([, v]) => v.islem === i).map(([f]) => f)); let eks = 0; for (const [b, v] of kap.evren) if (fns.has(v.fn) && !kapsananBlok.has(b)) eks++; return eks + (kayitlar.some((k) => k.islem === i && k.sonuc === "hata") ? 1 : 0); };
  const faz2Sinir = mod === "kural" || mod === "hibrit" ? Math.floor(N * 0.8) : N;
  ilerledi = true;
  while (ilerledi && kayitlar.length < faz2Sinir) {
    ilerledi = false;
    const sira = uygun.flatMap((i) => (riskli(i) > 0 ? [i, i] : [i]));
    for (const i of sira) { if (kayitlar.length >= faz2Sinir) break; const q = kuyruk.get(i); while (q.length) { if (await ekle1(q.shift())) { ilerledi = true; break; } } }
  }
  sureler.uretimYurutmeMs = sure(t1);

  // 6) Kapsama yönlü mutasyon (+ hibritte tıkanınca AI)
  t = performance.now();
  let aiIst = null, aiSn = 0; const aiOnceBlok = new Set(), aiOnceBelirti = new Set();
  let aiKalan = mod === "hibrit" || mod === "ai" ? aiCagri : 0;
  async function aiTetikle() {
    if (!istemci || aiKalan <= 0 || !kap) return [];
    const eksik = [...kap.evren.keys()].filter((b) => !kapsananBlok.has(b));
    const hedefler = [];
    for (const b of eksik) { const v = kap.evren.get(b), ii = fnIslem.get(v.fn); if (!ii) continue; if (hedefler.some((h) => h.islem === ii.islem)) continue; const parca = await kap.parca(b); if (parca) hedefler.push({ islem: ii.islem, blok: b, parca, ornek: ii.ornek }); if (hedefler.length >= 1) break; }
    if (!hedefler.length) return []; // kapsanmamış ve ulaşılabilir blok yok: çağrı yapılmaz
    for (const b of kapsananBlok) aiOnceBlok.add(b); for (const b of bulunanBelirti) aiOnceBelirti.add(b);
    const t2 = performance.now();
    const r = await hedefliOneri({ istemci, spec, sozlesme, hedefler, dogrula, duzelt, butce: { cagri: 1 }, adet: aiAdet, hipotezler: hipotezSatirlari(kaliplar) });
    aiSn += performance.now() - t2; aiKalan--;
    aiIst ||= { cagri: 0, onerilen: 0, semaRed: 0, kabul: 0, hedef: [] };
    aiIst.cagri += r.istatistik.cagri; aiIst.onerilen += r.istatistik.onerilen; aiIst.semaRed += r.istatistik.semaRed; aiIst.kabul += r.istatistik.kabul; aiIst.hedef.push(...r.istatistik.hedef);
    const tohumlar = []; for (const s of r.senaryolar) if (await ekle1(s)) tohumlar.push(s);
    return tohumlar;
  }
  let tohumlar = kayitlar.filter((k) => k.yeniBlok > 0 || k.sonuc === "hata").map((k) => k._s);
  if (!tohumlar.length) tohumlar = kayitlar.map((k) => k._s);
  if (mod === "ai") { const ek = []; for (let i = 0; i < aiCagri; i++) ek.push(...await aiTetikle()); if (ek.length) tohumlar = [...tohumlar, ...ek]; }
  const mutIst = kalan() > 0 && tohumlar.length ? await kapsamaYonluMutasyon({ spec, tohumlar, calistir: async (s) => calistir({ ...s, kaynak: (s.kaynak || "").startsWith("ai") ? "ai+mut" : mod === "mut" || mod === "ai" ? "tohum+mut" : "kural+mut" }),
    dogrula: (s) => { const n = dogrula(s); if (n) reddet(s, n); return n; }, gorulen, butce: kalan(), tohum, risk: riskli,
    tikanmaEsigi: mod === "hibrit" ? tikanmaEsigi : Infinity, tikaninca: mod === "hibrit" ? aiTetikle : null }) : null;
  sureler.mutasyonMs = sure(t); sureler.aiMs = Math.round(aiSn);
  const aiYeniBlok = [...kapsananBlok].filter((b) => !aiOnceBlok.has(b) && String(blokKaynak.get(b)).startsWith("ai"));
  const aiYeniBelirti = [...bulunanBelirti].filter((b) => !aiOnceBelirti.has(b) && String(belirtiKaynak.get(b)).startsWith("ai"));

  // 7) Doğrulama
  t = performance.now();
  let dogrulamaKosusu = 0;
  const calis = async (s, y) => { dogrulamaKosusu++; const r = await degerlendirBir(s, kurallar, y); return { ...r, islem: s.islem }; };
  const sekil = islemSekilDenetimi(kayitlar);
  const gruplar = new Map();
  for (const k of kayitlar.filter((x) => x.sonuc === "hata")) { const a = belirtiAnahtari(k); if (!gruplar.has(a)) gruplar.set(a, []); gruplar.get(a).push(k); }
  const bulgular = [], supheliler = [];
  for (const [a, uyeler] of gruplar) {
    const ilk = uyeler[0];
    let tekrar = 1; for (let i = 0; i < 2; i++) { const r = await calis(ilk._s, yakala); if (r.sonuc === "hata" && belirtiAnahtari(r) === a) tekrar++; }
    const ornekler = []; const gorKat = new Set();
    for (const u of uyeler) { const kk = u.kategori + "|" + u.kaynak; if (gorKat.has(kk)) continue; gorKat.add(kk); ornekler.push(u); if (ornekler.length >= 3) break; }
    const minimaller = [];
    for (const u of ornekler) {
      const m = await kucult(spec, u._s, async (s2) => { const r = await calis(s2, yakala); return r.sonuc === "hata" && belirtiAnahtari(r) === a; }, { enFazlaDeneme: 60, gecerli: dogrula });
      minimaller.push({ kaynakSenaryo: u.no, girdi: m.girdi, yapi: m.yapi, deneme: m.deneme });
    }
    const yapilar = [...new Set(minimaller.map((m) => yapiAnahtari(m.yapi)))];
    const den = await oracleDenetle({ ...ilk, sonuc: tekrar === 3 ? "hata" : "belirsiz" }, { spec, kural: kurallar[ilk.islem], yakala, temizYakala, calis, belirti: belirtiAnahtari, notlar: denetimNotlari, hedefSurum });
    if (sekil[ilk.islem]?.supheli) { den.nedenler.push(`adaptör/oracle çıktı şekli uyuşmuyor (${sekil[ilk.islem].sekil}/${sekil[ilk.islem].hata} hata kaydında; örnek: ${sekil[ilk.islem].ornek?.neden})`); if (den.karar === "kanitli_hata") den.karar = "supheli"; }
    const b = { islem: ilk.islem, belirti: ilk.kok ?? ilk.altKural, altKurallar: [...new Set(uyeler.map((u) => u.altKural))], kuralKaynagi: ilk.kuralKaynagi,
      senaryoSayisi: uyeler.length, kaynaklar: [...new Set(uyeler.map((u) => u.kaynak))], ornekGirdi: ilk.girdi, beklenen: ilk.beklenen, gozlenen: ilk.gozlenen,
      yenidenUretim: tekrar, minimal: minimaller, farkliMinimalYapi: yapilar.length,
      kokAdayi: yapilar.length > 1 ? "aynı belirti farklı minimal yapılarla tetiklendi: ayrı kök adayı (kanıt: minimal girdiler)" : "tek minimal yapı",
      karar: den.karar, denetim: den, senaryoNo: uyeler.map((u) => u.no).slice(0, 50) };
    (den.karar === "kanitli_hata" ? bulgular : supheliler).push(b);
  }
  sureler.dogrulamaMs = sure(t);

  // 8) Temiz eş (yalnız çalıştırılmış = geçerli senaryolar)
  t = performance.now();
  let yanlisAlarm = null;
  if (temizYakala) {
    let hs = 0; const bel = new Set(), islemBasina = {};
    for (const k of kayitlar) { const r = await degerlendirBir(k._s, kurallar, temizYakala); if (r.sonuc === "hata") { hs++; bel.add(belirtiAnahtari({ ...r, islem: k.islem })); islemBasina[k.islem] = (islemBasina[k.islem] || 0) + 1; } }
    yanlisAlarm = { gecerliSenaryo: kayitlar.length, hataliSenaryo: hs, oran: Math.round((hs / Math.max(1, kayitlar.length)) * 10000) / 10000, belirti: bel.size, islemBasina };
  }
  sureler.temizEsMs = sure(t);
  const hafizaYazim = [];
  if (hafiza && hafizayaYaz) {
    for (const b of bulgular) {
      const k = kurallar[b.islem] || {};
      const tekil = [...new Map(b.minimal.map((m) => [yapiAnahtari(m.yapi), m])).values()];
      for (const m of tekil.slice(0, 2)) hafizaYazim.push(hafiza.adayKaydet({ aile: k.aile || "diger", risk: k.risk || "diger", tetikleyici: spec.islemler[b.islem]?.durumMakinesi ? "gecis" : (kayitlar[m.kaynakSenaryo - 1]?.kategori || "ornek"), ozellikler: spec.islemler[b.islem]?.ozellikler || specOzellikleri, yenidenUretim: b.yenidenUretim - 1, sonuc: "hata", karar: b.karar, yapi: spec.islemler[b.islem]?.durumMakinesi ? m.yapi : null }));
    }
  }
  const islemKapsami = Object.fromEntries(islemler.map((i) => [i, { senaryo: kayitlar.filter((k) => k.islem === i).length, gecersizAtlanan: gecersiz.islem[i] || 0, hata: kayitlar.filter((k) => k.islem === i && k.sonuc === "hata").length, blok: islemBlok.get(i)?.size || 0, kanitli: bulgular.filter((b) => b.islem === i).length, supheli: supheliler.filter((b) => b.islem === i).length, sekil: sekil[i] || null }]));
  const evrenH = tumHucreleriCikar(spec, { astEsikleri: esikler });
  const hk = kapsam(kayitlar, evrenH);
  const cz = istemci ? cagriOzeti(istemci) : null;
  const kaynakSay = {}; for (const k of kayitlar) kaynakSay[k.kaynak] = (kaynakSay[k.kaynak] || 0) + 1;
  if (kap) await kap.kapat();
  const ulasilan = islemler.filter((i) => islemKapsami[i].senaryo > 0).length;
  return {
    surum: 4, mod, hafizaAcik, model: cz?.model ?? null, butce: { senaryo: N, aiCagri, aiAdet, tikanmaEsigi, kota },
    sureler: { ...sureler, yurutmeVeKuralMs: Math.round(yurutmeMs), toplamMs: sure(T) },
    token: cz ? { istem: cz.istemToken, yanit: cz.yanitToken, cagri: cz.cagri } : null,
    tepeRamMB: { kosucu: Math.round(process.resourceUsage().maxRSS / 1024), modelSunucusu: sunucuTepeRam(sunucuPid) },
    senaryo: { calistirilan: kayitlar.length, kaynak: kaynakSay, dogrulamaKosusu, hafizaReplay: replay.length },
    gecerlilik: { calistirilan: kayitlar.length, gecersizAtlanan: gecersiz.toplam, gecerliOran: Math.round((kayitlar.length / Math.max(1, kayitlar.length + gecersiz.toplam)) * 1000) / 1000, nedenler: gecersiz.neden },
    islemKapsami: { ulasilan, toplam: islemler.length, ayrinti: islemKapsami },
    kapsam: { blok: kap ? { kapsanan: kapsananBlok.size, toplam: kap.evren.size, oran: Math.round((kapsananBlok.size / Math.max(1, kap.evren.size)) * 1000) / 1000 } : null, hucre: { oran: hk.oran, kapsanan: hk.kapsanan, toplam: hk.toplamHucre } },
    mutasyon: mutIst, ai: aiIst ? { ...aiIst, yeniBlok: aiYeniBlok.length, yeniBelirti: aiYeniBelirti.length } : (mod === "hibrit" ? { cagri: 0, not: "tıkanma olmadı ya da hedef yok: AI çağrılmadı" } : null),
    ham: { hata: kayitlar.filter((k) => k.sonuc === "hata").length, belirsiz: kayitlar.filter((k) => k.sonuc === "belirsiz").length, gecti: kayitlar.filter((k) => k.sonuc === "gecti").length },
    kanitliBulgu: bulgular.length, supheliBulgu: supheliler.length, yanlisAlarm, hafizaKalibi: kaliplar.length, hafizaYazim, denetimNotlari,
    bulgular, supheliler, senaryolar: kayitlar.map(({ _s, ...k }) => k)
  };
}
