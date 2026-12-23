// Hibrit deney koşucusu: kural-only, AI-only ve birleşik modlar; hafıza açık/kapalı; ölçüm.
// Akış: AST eşikleri -> deterministik sınır testleri -> (AI bütçeli öneri) -> izole yürütme -> bağımsız kural
//       -> yeniden üretim (2 kez) ve metamorfik kontrol -> aynı belirtideki bulguları tek bulguda birleştirme
//       -> (isteğe bağlı) temiz eşte yanlış pozitif ölçümü -> (isteğe bağlı) hafızaya genel kalıp yazımı.
import { readFileSync } from "node:fs";
import { degerlendir } from "./karsilastir.mjs";
import { sinirTestleriUret, tumHucreleriCikar, kapsam, specDogrulayici } from "./sinir.mjs";
import { astEsikleri } from "./ast-esik.mjs";
import { butceliOneri } from "./ai-oneri.mjs";
import { cagriOzeti } from "./model.mjs";
import { oncelikler, hipotezSatirlari } from "./hafiza.mjs";

const sure = (t) => Math.round(performance.now() - t);
const anahtar = (s) => s.islem + "\u0000" + JSON.stringify(s.girdi);
function sunucuTepeRam(pid) { if (!pid) return null; try { const m = /VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${pid}/status`, "utf8")); return m ? Math.round(+m[1] / 1024) : null; } catch { return null; } }

// Belirti anahtarı: kural "kok" verirse onu (ör. beklenen hedef durum), yoksa altKural. Ayrı kök kanıtı olmadan bölmez.
export function belirtiAnahtari(b) { return [b.islem, b.kuralKaynagi || "", b.kok ?? b.altKural ?? ""].join("\u0000"); }

async function calistirVeDegerlendir(senaryolar, kurallar, yakala) {
  const out = [];
  for (const s of senaryolar) {
    const kural = kurallar[s.islem];
    const y = await yakala(s.islem, s.girdi);
    const temel = { islem: s.islem, senaryo: s.ad, kategori: s.kategori || null, hucre: s.hucre || null, kaynak: s.kaynak || null, hipotez: s.hipotez || null };
    if (!kural) { out.push({ ...temel, sonuc: "belirsiz", neden: "kural yok", girdi: s.girdi, _s: s }); continue; }
    const r = { ...temel, ...degerlendir(kural, s.girdi, y), _s: s };
    if (typeof kural.kok === "function" && y?.ok) { try { r.kok = kural.kok(s.girdi, y.gozlenen); } catch {} }
    out.push(r);
  }
  return out;
}

export async function hibritDeney(o) {
  const { spec, kurallar, yakala, sozlesme = "", astDosyalari = [], mod = "birlesik", istemci = null, hafiza = null, hafizaAcik = false, butce = { cagri: 6, sureMs: 600000 }, senaryoButcesi = Infinity, temizYakala = null, sunucuPid = null, specOzellikleri = [], yenidenUretimSayisi = 2 } = o;
  const T = performance.now();
  const sureler = {};
  // 1) AST
  let t = performance.now();
  const ast = astDosyalari.length ? astEsikleri(astDosyalari) : [];
  sureler.astMs = sure(t);
  // 2) Hafıza (salt okuma)
  t = performance.now();
  const kaliplar = hafiza && hafizaAcik ? hafiza.ilgiliKaliplar(specOzellikleri) : [];
  const onc = oncelikler(kaliplar);
  sureler.hafizaOkumaMs = sure(t);
  // 3) Deterministik üretim
  t = performance.now();
  const evren = tumHucreleriCikar(spec, { astEsikleri: ast });
  let kuralSenaryolari = mod === "ai" ? [] : sinirTestleriUret(spec, { astEsikleri: ast });
  if (Object.keys(onc).length) kuralSenaryolari = kuralSenaryolari.map((s, i) => ({ s, p: onc[s.kategori] || 0, i })).sort((a, b) => b.p - a.p || a.i - b.i).map((x) => x.s);
  kuralSenaryolari = kuralSenaryolari.slice(0, senaryoButcesi).map((s) => ({ ...s, kaynak: "kural" }));
  sureler.uretimMs = sure(t);
  // 4) AI
  t = performance.now();
  let aiSenaryolari = [], aiIst = null;
  if (mod !== "kural" && istemci) {
    const gorulen = new Set(kuralSenaryolari.map(anahtar));
    const kapsanan = new Set(kuralSenaryolari.map((s) => s.hucre));
    const r = await butceliOneri({ istemci, spec, sozlesme, eksikHucreler: evren.filter((h) => !kapsanan.has(h)), gorulen, dogrula: specDogrulayici(spec), duzelt: (s) => { if (s && Array.isArray(s.girdi)) s.girdi = { adimlar: s.girdi }; return s; }, astEsikleri: ast, hipotezler: hipotezSatirlari(kaliplar), butce, senaryoBasina: o.senaryoBasina ?? 4, maksToken: o.maksToken ?? 1200, semaKisiti: !!o.semaKisiti });
    aiSenaryolari = r.senaryolar; aiIst = r.istatistik;
  }
  sureler.aiMs = sure(t);
  const senaryolar = [...kuralSenaryolari, ...aiSenaryolari];
  // 5) Yürütme + kural
  t = performance.now();
  const sonuclar = await calistirVeDegerlendir(senaryolar, kurallar, yakala);
  sureler.yurutmeVeKuralMs = sure(t);
  // 6) Yeniden üretim + metamorfik
  t = performance.now();
  for (const b of sonuclar.filter((x) => x.sonuc === "hata")) {
    let ayni = 1;
    for (let k = 0; k < yenidenUretimSayisi; k++) { const [r] = await calistirVeDegerlendir([b._s], kurallar, yakala); if (r.sonuc === "hata" && belirtiAnahtari(r) === belirtiAnahtari(b)) ayni++; }
    b.yenidenUretim = ayni;
    const t2 = spec.islemler[b.islem];
    if (t2?.metamorfikZaman && b.girdi && typeof b.girdi === "object") {
      const kay = { ...b._s, girdi: { ...b.girdi, [t2.metamorfikZaman.alan]: t2.metamorfikZaman.kaydir(b.girdi[t2.metamorfikZaman.alan]) } };
      const [r] = await calistirVeDegerlendir([kay], kurallar, yakala);
      b.metamorfik = r.sonuc === "hata" ? "kaydırmada da hata" : "kaydırmada kayboldu";
    }
    if (ayni < yenidenUretimSayisi + 1) { b.sonuc = "belirsiz"; b.neden = `yalnız ${ayni}/${yenidenUretimSayisi + 1} koşuda tekrarlandı`; }
    else if (b.metamorfik === "kaydırmada kayboldu") { b.sonuc = "belirsiz"; b.neden = "zaman kaydırmasında kayboldu (zamanlamaya bağlı olabilir)"; }
  }
  sureler.dogrulamaMs = sure(t);
  // 7) Birleştirme: aynı belirti = tek bulgu (ayrı kök kanıtı olmadan bölünmez)
  const gruplar = new Map();
  for (const b of sonuclar) {
    if (b.sonuc === "gecti") continue;
    const k = b.sonuc + "\u0000" + belirtiAnahtari(b);
    const g = gruplar.get(k);
    if (!g) gruplar.set(k, { ...b, _s: undefined, tekrarSayisi: 1, kaynaklar: [b.kaynak], altKurallar: [b.altKural], tekrarlar: [] });
    else {
      g.tekrarSayisi++; if (!g.kaynaklar.includes(b.kaynak)) g.kaynaklar.push(b.kaynak);
      if (!g.altKurallar.includes(b.altKural)) g.altKurallar.push(b.altKural);
      if (g.tekrarlar.length < 5) g.tekrarlar.push({ senaryo: b.senaryo, altKural: b.altKural, girdi: b.girdi, gozlenen: b.gozlenen });
    }
  }
  const birlesik = [...gruplar.values()].map((g) => (g.altKurallar.length > 1 ? { ...g, olasiAyriKok: "aynı belirti farklı koşullarda görüldü; ayrı kök kanıtı yok, tek bulgu sayıldı" } : g));
  // 8) Temiz eşte yanlış pozitif
  let yanlisPozitif = null;
  if (temizYakala) {
    t = performance.now();
    const temiz = await calistirVeDegerlendir(senaryolar, kurallar, temizYakala);
    const yp = temiz.filter((x) => x.sonuc === "hata");
    yanlisPozitif = { senaryo: temiz.length, hata: yp.length, oran: temiz.length ? Math.round((yp.length / temiz.length) * 10000) / 10000 : 0, belirti: [...new Set(yp.map(belirtiAnahtari))].length, ornekler: yp.slice(0, 5).map((x) => ({ islem: x.islem, senaryo: x.senaryo, altKural: x.altKural })), sureMs: sure(t) };
  }
  // 9) Hafızaya yazım (yalnız doğrulanmış, yeniden üretilmiş; kör koşuda hafıza kendisi reddeder)
  const hafizaYazim = [];
  if (hafiza && o.hafizayaYaz) {
    for (const b of birlesik.filter((x) => x.sonuc === "hata")) {
      const k = kurallar[b.islem] || {};
      hafizaYazim.push(hafiza.adayKaydet({ aile: (typeof k.aile === "function" ? k.aile(b) : k.aile) || "diger", risk: (typeof k.risk === "function" ? k.risk(b) : k.risk) || "diger", tetikleyici: b.kategori || "ornek", ozellikler: spec.islemler[b.islem]?.ozellikler || specOzellikleri, yenidenUretim: b.yenidenUretim, sonuc: b.sonuc, caseAnahtari: o.caseAnahtari }));
    }
  }
  const hucreKapsam = kapsam(senaryolar, evren);
  // Sözleşme maddesi kapsamı: üreticiden bağımsız tanımlanan maddelere (id, eşleştirici) en az bir senaryo dokundu mu
  const maddeKapsami = o.maddeler ? (() => { const kap = o.maddeler.filter(([, f]) => senaryolar.some((x) => { try { return f(x); } catch { return false; } })).map(([id]) => id); return { toplam: o.maddeler.length, kapsanan: kap.length, oran: Math.round((kap.length / o.maddeler.length) * 1000) / 1000, eksik: o.maddeler.map(([id]) => id).filter((id) => !kap.includes(id)) }; })() : null;
  const cz = istemci ? cagriOzeti(istemci) : null;
  return {
    mod, hafizaAcik, model: cz?.model ?? null,
    sureler: { ...sureler, toplamMs: sure(T) },
    token: cz ? { istem: cz.istemToken, yanit: cz.yanitToken, cagri: cz.cagri } : null,
    tepeRamMB: { kosucu: Math.round(process.resourceUsage().maxRSS / 1024), modelSunucusu: sunucuTepeRam(sunucuPid) },
    senaryo: { kural: kuralSenaryolari.length, ai: aiSenaryolari.length, toplam: senaryolar.length },
    ai: aiIst,
    kapsam: { oran: hucreKapsam.oran, kapsanan: hucreKapsam.kapsanan, toplamHucre: hucreKapsam.toplamHucre },
    maddeKapsami,
    ham: { hata: sonuclar.filter((x) => x.sonuc === "hata").length, belirsiz: sonuclar.filter((x) => x.sonuc === "belirsiz").length, gecti: sonuclar.filter((x) => x.sonuc === "gecti").length },
    benzersizBulgu: birlesik.filter((x) => x.sonuc === "hata").length,
    belirsizBulgu: birlesik.filter((x) => x.sonuc === "belirsiz").length,
    yanlisPozitif, hafizaKalibi: kaliplar.length, hafizaYazim,
    bulgular: birlesik.map(({ _s, ...b }) => b)
  };
}
