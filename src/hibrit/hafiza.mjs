// Kalıcı, yerel hata hafızası (sürümlü JSONL). Model/sağlayıcıdan bağımsız; ağ kullanmaz. Ağırlık eğitimi DEĞİLDİR.
// Yazılan her kayıt yalnız KONTROLLÜ SÖZLÜKTEN alanlar içerir: proje kodu, girdi değeri, isim, yol, metin yazılmaz.
// Kurallar:
//  - Yalnız bağımsız kuralla "hata" çıkan VE en az iki kez aynı şekilde yeniden üretilen bulgu aday olur.
//  - Çelişkili (aynı kalıp hem hata hem geçti) ya da belirsiz sonuçlar güvenilir hafızaya girmez.
//  - Kör (held-out) koşuda hafıza salt okunurdur; held-out anahtarlarının özetleri yazmayı ayrıca engeller.
//  - Proje izolasyonu: kayıt proje özetiyle tutulur; başka projeye yalnız paylasilabilir=true (opt-in) kalıplar döner.
import { readFileSync, appendFileSync, existsSync, mkdirSync } from "node:fs";
import { dirname } from "node:path";
import { createHash } from "node:crypto";

export const SURUM = 1;
const ozet = (x) => createHash("sha256").update(String(x)).digest("hex").slice(0, 16);

// Kontrollü sözlük
export const AILELER = new Set(["zamanli_gecis_eksik", "zamanli_gecis_erken", "esik_dahil_haric", "sabit_sapmasi", "null_varsayilan_karisimi", "sifir_degeri_yok_sayma", "takvim_gecersiz_kabul", "takvim_gecerli_red", "saat_dilimi_gun", "sira_bagimliligi", "kalicilik_kaybi", "varsayilan_sozlesme_disi", "prototip_anahtari", "durum_gecisi_yanlis", "pencere_baslangici", "yetki_ayrimi", "gizlilik_sizinti", "diger"]);
export const RISKLER = new Set(["karsilastirma_operatoru", "sabit_degeri", "zamanlayici_yok", "durum_tablosu", "falsy_kontrol", "takvim_dogrulama", "utc_yerel", "depolama_anahtari", "in_operatoru", "yetki_kontrolu", "alan_filtresi", "diger"]);
export const TETIKLEYICI = new Set(["esik_alti", "esik_esit", "esik_ustu", "null", "sifir", "bos", "takvim_ucu", "gecersiz", "bicim", "gecis", "sira", "kombinasyon", "metamorfik", "kalicilik", "uc", "tasma", "enum", "ornek", "gecerli", "gecis_sonrasi_esik", "sayac_sifirlama", "mutasyon", "tohum", "ai_hipotez", "hafiza"]);
export const ROLLER = new Set(["baslat", "islem_basla", "bitir", "hata", "izin", "odeme", "iptal", "etkinlik", "durdur", "devam", "giris", "cikis", "kayip", "islem_suresi", "bitis_sonrasi", "hata_suresi", "sessizlik", "pencere", "gecerlilik"]);
const OFSET = new Set(["alti", "esit", "ustu", "sifir", "serbest"]);
// Soyut tetikleyici yapısı yalnız rol/ofset belirteçlerinden oluşabilir; değer, ad, metin taşıyamaz.
export function yapiGecerli(y) {
  if (!Array.isArray(y) || !y.length || y.length > 14) return false;
  return y.every((a) => (a.tur === "olcum" && Object.keys(a).length === 1) || (a.tur === "olay" && ROLLER.has(a.rol) && Object.keys(a).length === 2) || (a.tur === "bekle" && (a.esikRol === null || ROLLER.has(a.esikRol)) && OFSET.has(a.ofset) && Object.keys(a).length === 3) || (a.tur === "kategori" && (TETIKLEYICI.has(a.kategori) || a.kategori === "mutasyon") && Object.keys(a).length === 2));
}
export const OZELLIK = new Set(["zamanli_durum_makinesi", "kayan_pencere", "tarih_metni", "goreli_zaman", "esikli_sayi", "enum_mod", "nullable_zaman", "kalici_ayar", "anahtar_kume", "http_yetki", "olay_filtresi", "saat_dilimi"]);

function sozluk(k, kume) { return kume.has(k) ? k : null; }

export function hafizaAc(yol, { projeKimligi, kor = false, heldOut = [], paylas = false } = {}) {
  if (!projeKimligi) throw new Error("projeKimligi gerekli");
  const proje = ozet(projeKimligi);
  const kosu = ozet(projeKimligi + ":" + process.pid + ":" + Date.now() + ":" + Math.random()); // aynı koşudaki tekrarlar ayrı doğrulama sayılmaz
  const yasak = new Set(heldOut.map(ozet));
  const kayitlar = new Map();
  if (existsSync(yol)) {
    for (const satir of readFileSync(yol, "utf8").split("\n")) {
      if (!satir.trim()) continue;
      try { const r = JSON.parse(satir); if (r.surum === SURUM) kayitlar.set(r.kimlik, r); } catch {}
    }
  }
  const yaz = (r) => { mkdirSync(dirname(yol), { recursive: true }); appendFileSync(yol, JSON.stringify(r) + "\n"); kayitlar.set(r.kimlik, r); };

  return {
    proje, kor, sayi: () => kayitlar.size,
    tum: () => [...kayitlar.values()],

    // bulgu: { aile, risk, tetikleyici, ozellikler[], yenidenUretim, sonuc, caseAnahtari }
    // Döner: { yazildi, neden }
    adayKaydet(b, { onayliPaylasim = paylas } = {}) {
      if (kor) return { yazildi: false, neden: "kör koşu: hafıza salt okunur" };
      if (b.caseAnahtari && yasak.has(ozet(b.caseAnahtari))) return { yazildi: false, neden: "held-out örneği" };
      if (b.sonuc !== "hata") return { yazildi: false, neden: "yalnız doğrulanmış hata yazılır" };
      if ((b.yenidenUretim || 0) < 2) return { yazildi: false, neden: "en az iki kez yeniden üretilmedi" };
      const aile = sozluk(b.aile, AILELER), risk = sozluk(b.risk, RISKLER) || "diger", tet = sozluk(b.tetikleyici, TETIKLEYICI);
      if (!aile || !tet) return { yazildi: false, neden: "kontrollü sözlük dışı alan" };
      const ozellikler = [...new Set((b.ozellikler || []).filter((o) => OZELLIK.has(o)))].sort();
      if (b.yapi != null && !yapiGecerli(b.yapi)) return { yazildi: false, neden: "soyut yapı sözlük dışı" };
      if (b.karar && b.karar !== "kanitli_hata") return { yazildi: false, neden: "oracle denetiminden geçmedi: " + b.karar };
      const yapi = b.yapi || null;
      const kimlik = ozet([aile, risk, tet, ozellikler.join(","), yapi ? JSON.stringify(yapi) : ""].join("|"));
      const eski = kayitlar.get(kimlik);
      const bugun = new Date().toISOString().slice(0, 10);
      const projeler = new Set(eski?.projeler || []); projeler.add(proje);
      if ((eski?.dogrulamalar || []).some((d) => d.kosu === kosu)) return { yazildi: false, neden: "bu koşuda zaten kaydedildi", kimlik };
      const dogrulamalar = [...(eski?.dogrulamalar || []), { tarih: bugun, proje, kosu, sonuc: "hata" }].slice(-50);
      const celiski = dogrulamalar.some((d) => d.sonuc === "gecti_ayni_kalip");
      const r = {
        surum: SURUM, kimlik, aile, risk, tetikleyici: tet, ozellikler, yapi,
        beklenen: "sözleşmedeki davranış", gercek: "sözleşmeden sapma", // genelleştirilmiş, projeye özgü metin yok
        kanit: { oracle: "bağımsız kural", tekrarUretim: Math.max(b.yenidenUretim, eski?.kanit?.tekrarUretim || 0) },
        projeler: [...projeler], projeSayisi: projeler.size, dogrulamalar,
        durum: !celiski && (projeler.size >= 2 || new Set(dogrulamalar.map((d) => d.kosu || d.tarih)).size >= 2) ? "guvenilir" : "aday",
        paylasilabilir: !!(onayliPaylasim || eski?.paylasilabilir),
        ilkTarih: eski?.ilkTarih || bugun, sonDogrulama: bugun
      };
      yaz(r);
      return { yazildi: true, kimlik, durum: r.durum };
    },

    // Aynı kalıp bu projede denendi ve hata çıkmadıysa çelişki olarak işlenir (güvenilirliği düşer).
    celiskiKaydet(kimlik) {
      if (kor) return false;
      const r = kayitlar.get(kimlik); if (!r) return false;
      const d = [...r.dogrulamalar, { tarih: new Date().toISOString().slice(0, 10), proje, sonuc: "gecti_ayni_kalip" }].slice(-50);
      yaz({ ...r, dogrulamalar: d, durum: "aday" });
      return true;
    },

    // Yeni projenin özelliklerine benzeyen kalıplar (Jaccard). Başka projelerden yalnız paylaşılabilir olanlar.
    ilgiliKaliplar(ozellikler, { enAz = 0.2, k = 10, yalnizGuvenilir = false } = {}) {
      const A = new Set(ozellikler);
      return [...kayitlar.values()]
        .filter((r) => r.projeler.includes(proje) || r.paylasilabilir)
        .filter((r) => !yalnizGuvenilir || r.durum === "guvenilir")
        .map((r) => { const B = new Set(r.ozellikler); const kes = [...A].filter((x) => B.has(x)).length; const bir = new Set([...A, ...B]).size; return { ...r, benzerlik: bir ? kes / bir : 0 }; })
        .filter((r) => r.benzerlik >= enAz)
        .sort((a, b) => b.benzerlik - a.benzerlik || b.projeSayisi - a.projeSayisi)
        .slice(0, k);
    }
  };
}

// Kalıplardan üreticiye öncelik: hangi tetikleyici kategorileri öne alınmalı.
export function oncelikler(kaliplar) {
  const p = {};
  for (const r of kaliplar) p[r.tetikleyici] = (p[r.tetikleyici] || 0) + r.benzerlik * (r.durum === "guvenilir" ? 2 : 1);
  return p;
}
// AI istemine eklenecek kısa hipotez satırları (kontrollü sözlükten, projeye özgü değer yok).
export function hipotezSatirlari(kaliplar) {
  return kaliplar.map((r) => `- Geçmişte doğrulanmış kalıp (${r.durum}, ${r.projeSayisi} proje): aile=${r.aile}, risk=${r.risk}, tetikleyici=${r.tetikleyici}`);
}

// Soyut yapıyı yeni bir şartnamede somut senaryoya çevirir: aynı roldeki olay ve eşiği bulur. Bulamazsa null.
export function yapiOrnekle(spec, kayit) {
  const out = [];
  if (!kayit.yapi || kayit.yapi[0]?.tur === "kategori") return out;
  for (const [islem, t] of Object.entries(spec.islemler)) {
    const dm = t.durumMakinesi; if (!dm) continue;
    const olay = Object.fromEntries(dm.olaylar.filter((o) => o.rol).map((o) => [o.rol, o.olay]));
    const esik = Object.fromEntries((dm.zamanEsikleri || []).filter((e) => e.rol).map((e) => [e.rol, Math.round(e.esikMs / 1000)]));
    const adimlar = []; let tamam = true;
    for (const a of kayit.yapi) {
      if (a.tur === "olcum") adimlar.push({ durum: true });
      else if (a.tur === "olay") { if (!olay[a.rol]) { tamam = false; break; } adimlar.push({ olay: olay[a.rol] }); }
      else if (a.tur === "bekle") {
        if (a.ofset === "sifir") adimlar.push({ bekle_sn: 0 });
        else if (a.ofset === "serbest" || a.esikRol == null) adimlar.push({ bekle_sn: 60 });
        else { if (esik[a.esikRol] == null) { tamam = false; break; } adimlar.push({ bekle_sn: esik[a.esikRol] + (a.ofset === "alti" ? -1 : a.ofset === "ustu" ? 1 : 0) }); }
      }
    }
    if (tamam && adimlar.some((x) => x.durum)) out.push({ islem, ad: "hafiza:" + kayit.kimlik.slice(0, 6), kategori: "hafiza", hucre: `${islem}|hafiza|${kayit.kimlik.slice(0, 6)}`, girdi: { adimlar }, kaynak: "hafiza", hafizaKimlik: kayit.kimlik });
  }
  return out;
}
