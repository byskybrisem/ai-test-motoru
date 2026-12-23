// Uydurma kiosk sözleşmesi, şartnamesi ve bağımsız kuralları. Kurallar yalnız SOZLESME metnine dayanır.
export const SOZLESME = `Kiosk: kart okutulunca ya da işlem başlayınca "calisiyor". Tek bir işlem 45 sn'den uzun sürerse "bekliyor".
Fiş verilince "bekliyor"; fişten 15 dk sonra (15 dk dahil) "uyku". 8 saattir hiç olay yoksa "uyku_derin". Arıza olunca "arizali"; arıza en fazla 30 dk sürer, sonra "bekliyor".
Onay istenince "onay". Tarih "GG.AA.YYYY SS:DD" (UTC) girilir; geçersiz takvim değeri reddedilir. Sayaç, kalan süre eşikten AZ ise gösterilir; bitiş yoksa gösterilmez.
Ayarlar (mod, esikSaat) saklanır. Modlar: otomatik, sabit, kapali. Oturum başlangıçtan 4 saat sürer.`;
const SN = 1000, DK = 60 * SN, SA = 60 * DK;
const DURUM = { hazir: [], calisiyor: [{ olay: "kart" }], islemde: [{ olay: "islem" }], bekliyor: [{ olay: "kart" }, { olay: "fis" }], arizali: [{ olay: "ariza" }], onay: [{ olay: "onay" }] };
export const SPEC = {
  islemler: {
    "kiosk.durum": { ozellikler: ["zamanli_durum_makinesi"], durumMakinesi: { durumlar: DURUM, olaylar: [{ olay: "kart" }, { olay: "islem" }, { olay: "fis" }, { olay: "ariza" }, { olay: "onay" }], zamanEsikleri: [{ ad: "islem_45sn", durum: "islemde", esikMs: 45 * SN }, { ad: "fis_15dk", durum: "bekliyor", esikMs: 15 * DK }, { ad: "sessiz_8sa", durum: "calisiyor", esikMs: 8 * SA }, { ad: "ariza_30dk", durum: "arizali", esikMs: 30 * DK }] } },
    "kiosk.tarih": { ozellikler: ["tarih_metni"], parametreler: { s: { tur: "metin", desen: "GG.AA.YYYY SS:DD", zorunlu: true } } },
    "kiosk.sayac": { ozellikler: ["goreli_zaman", "esikli_sayi", "nullable_zaman"], temel: { bitis: "2027-01-05T08:00:00Z", simdi: "2027-01-04T10:00:00Z", esikSaat: 24 }, parametreler: { bitis: { tur: "zaman", nullable: true, goreli: "simdi", farkEsikleriMs: [24 * SA] }, simdi: { tur: "zaman", zorunlu: true }, esikSaat: { tur: "sayi", esikler: [24], tasma: false } } },
    "kiosk.ayar": { ozellikler: ["kalici_ayar", "enum_mod"], temel: { mod: "sabit", esikSaat: 12 }, parametreler: { mod: { tur: "enum", degerler: ["otomatik", "sabit", "kapali"] }, esikSaat: { tur: "sayi", esikler: [24], tasma: false } } },
    "kiosk.mod": { ozellikler: ["anahtar_kume"], parametreler: { m: { tur: "metin" } }, sabitSenaryolar: [{ ad: "gecerli", kategori: "enum", girdi: { m: "sabit" } }, { ad: "gecersiz", kategori: "gecersiz", girdi: { m: "acik" } }, { ad: "prototip", kategori: "gecersiz", girdi: { m: "toString" } }] },
    "kiosk.oturum": { ozellikler: ["goreli_zaman"], temel: { baslangic: "2027-01-04T10:00:00Z", simdi: "2027-01-04T11:00:00Z" }, parametreler: { simdi: { tur: "zaman", goreli: "baslangic", farkEsikleriMs: [4 * SA] } }, sabitSenaryolar: [{ ad: "bitis_degeri", kategori: "esik_esit", girdi: { baslangic: "2027-01-04T10:00:00Z", simdi: "2027-01-04T11:00:00Z" } }] }
  }
};
function referansDurum(g) {
  let t = 0, d = "hazir", son = null, isB = null, fis = null, ar = null; const anlik = [];
  const z = () => { if (son != null && t - son >= 8 * SA) return "uyku_derin"; if (d === "arizali" && t - ar >= 30 * DK) return "bekliyor"; if (d === "calisiyor" && isB != null && t - isB > 45 * SN) return "bekliyor"; if (d === "bekliyor" && fis != null && t - fis >= 15 * DK) return "uyku"; return d; };
  for (const a of g.adimlar) {
    if (a.olay) { son = t; ({ kart: () => { d = "calisiyor"; isB = null; fis = null; }, islem: () => { d = "calisiyor"; isB = t; fis = null; }, fis: () => { d = "bekliyor"; fis = t; isB = null; }, ariza: () => { d = "arizali"; ar = t; isB = null; }, onay: () => { d = "onay"; isB = null; } })[a.olay](); }
    else if (a.bekle_sn != null || a.bekle_dk != null) t += (a.bekle_sn || 0) * SN + (a.bekle_dk || 0) * DK;
    else if (a.durum) anlik.push(z());
  }
  return { anlik, son: z() };
}
export const KURALLAR = {
  "kiosk.durum": { kaynak: "kiosk durum tablosu", aile: "zamanli_gecis_eksik", risk: "durum_tablosu", beklenen: (g) => referansDurum(g),
    karsilastir: (o, b) => o.anlik.length === b.anlik.length && b.anlik.every((x, i) => x === o.anlik[i].state) && b.son === o.son.state,
    kok: (g, o) => { const b = referansDurum(g); const i = b.anlik.findIndex((x, k) => x !== o?.anlik?.[k]?.state); return "→" + (i >= 0 ? b.anlik[i] : b.son); },
    altKural: (g, o) => { const b = referansDurum(g); const i = b.anlik.findIndex((x, k) => x !== o?.anlik?.[k]?.state); return i >= 0 ? `${b.anlik[i]} beklenirken ${o.anlik[i]?.state}` : "son"; } },
  "kiosk.tarih": { kaynak: "GG.AA.YYYY SS:DD, geçersiz reddedilir", aile: "takvim_gecersiz_kabul", risk: "takvim_dogrulama", beklenen: (g) => { const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(g.s); if (!m) return null; const [, d, a, y, s, k] = m.map(Number); if (a < 1 || a > 12 || s > 23 || k > 59 || d < 1) return null; const t = new Date(Date.UTC(y, a - 1, d, s, k)); return t.getUTCDate() === d ? t.getTime() : null; },
    altKural: (g, o) => (o === null ? "geçerli tarih reddedildi" : "geçersiz tarih kabul edildi") },
  "kiosk.sayac": { kaynak: "kalan süre eşikten az ise göster; bitiş yoksa gösterme", aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", beklenen: (g) => { if (g.bitis == null) return { goster: false }; const k = Date.parse(g.bitis) - Date.parse(g.simdi); return { goster: k > 0 && k < g.esikSaat * SA }; },
    altKural: (g) => (g.bitis == null ? "bitiş yok" : "eşik") },
  "kiosk.ayar": { kaynak: "ayarlar saklanır", aile: "kalicilik_kaybi", risk: "depolama_anahtari", beklenen: (g) => ({ mod: g.mod, esikSaat: g.esikSaat }) },
  "kiosk.mod": { kaynak: "modlar: otomatik, sabit, kapali", aile: "prototip_anahtari", risk: "in_operatoru", beklenen: (g) => ["otomatik", "sabit", "kapali"].includes(g.m) },
  "kiosk.oturum": { kaynak: "oturum 4 saat sürer", aile: "sabit_sapmasi", risk: "sabit_degeri", beklenen: (g) => { const e = Date.parse(g.baslangic) + 4 * SA; return e >= Date.parse(g.simdi) ? new Date(e).toISOString() : null; } }
};
// Her enjekte hatanın beklenen belirtisi (geri çağırma ölçümü için; motor bunu bilmez)
export const BELIRTI = {
  K1: (b) => b.islem === "kiosk.durum" && /bekliyor beklenirken calisiyor/.test(b.altKural || ""),
  K2: (b) => b.islem === "kiosk.durum" && /uyku beklenirken bekliyor/.test(b.altKural || ""),
  K3: (b) => b.islem === "kiosk.durum" && /uyku_derin beklenirken/.test(b.altKural || ""),
  K4: (b) => b.islem === "kiosk.durum" && /bekliyor beklenirken arizali/.test(b.altKural || ""),
  K5: (b) => b.islem === "kiosk.durum" && /onay beklenirken/.test(b.altKural || ""),
  K6: (b) => b.islem === "kiosk.tarih" && /reddedildi/.test(b.altKural || ""),
  K7: (b) => b.islem === "kiosk.tarih" && /kabul edildi/.test(b.altKural || ""),
  K8: (b) => b.islem === "kiosk.sayac" && b.altKural === "eşik",
  K9: (b) => b.islem === "kiosk.sayac" && b.altKural === "bitiş yok",
  K10: (b) => b.islem === "kiosk.ayar",
  K11: (b) => b.islem === "kiosk.mod",
  K12: (b) => b.islem === "kiosk.oturum"
};
