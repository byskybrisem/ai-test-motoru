// Kargo geliştirme seti: sözleşme, şartname ve sözleşmeden yazılmış bağımsız kurallar.
export const SOZLESME = `Kargo: oluşturulunca "olusturuldu"; kurye alınca "yolda". İlk alımdan itibaren 72 saat dolunca (dahil) teslim edilmemişse "gecikti"; sonraki alımlar sayacı sıfırlamaz.
Teslim edilince "teslim"; teslimden 7 gün sonra (dahil) "arsiv", önceki durum ne olursa olsun. Sorun bildirilince "sorun"; sorun 48 saat sürerse "iade_yolda".
Adres sorulunca "bekliyor_musteri"; sorun durumunda adres sorulması durumu değiştirmez. Teslim edilmiş kargoda sorun bildirilemez.
Ücret (kuruş): 0 < ağırlık <= 20 kg; <=1 kg 1500, <=5 kg 4500, <=20 kg 8000; mesafe 100 km'yi AŞARSA +1500; ekspres x1,5 (yuvarla); sonra kupon YUZDE10 x0,9 (yuvarla) ya da SABIT20 -2000 (en az 0). Geçersiz girdi null.
Tahmini teslim: alıştan 2 iş günü sonra (cumartesi, pazar iş günü değil), seçilen saat diliminde GG.AA.YYYY.
Ayarlar (bildirim, dil, sessiz) olduğu gibi saklanır.`;
const SA = 3600000, GUN = 24 * SA;
const DURUM = { hazir: [], olusturuldu: [{ olay: "olustur" }], yolda: [{ olay: "olustur" }, { olay: "al" }], sorun: [{ olay: "olustur" }, { olay: "al" }, { olay: "sorun" }], teslim: [{ olay: "olustur" }, { olay: "al" }, { olay: "teslim" }], bekliyor_musteri: [{ olay: "olustur" }, { olay: "al" }, { olay: "adres_sor" }] };
export const SPEC = {
  surum: "kargo-1",
  islemler: {
    "kargo.durum": { ozellikler: ["zamanli_durum_makinesi"], durumMakinesi: { durumlar: DURUM,
      olaylar: [{ olay: "olustur", rol: "baslat" }, { olay: "al", rol: "islem_basla" }, { olay: "teslim", rol: "bitir" }, { olay: "sorun", rol: "hata" }, { olay: "adres_sor", rol: "izin" }],
      zamanEsikleri: [{ ad: "gecikme_72sa", durum: "yolda", esikMs: 72 * SA, rol: "islem_suresi" }, { ad: "arsiv_7g", durum: "teslim", esikMs: 7 * GUN, rol: "bitis_sonrasi" }, { ad: "sorun_48sa", durum: "sorun", esikMs: 48 * SA, rol: "hata_suresi" }] },
      metamorfik: [{ ad: "sifir_bekleme_ekle", donustur: (g) => ({ adimlar: g.adimlar.flatMap((a) => (a.olay ? [a, { bekle_sn: 0 }] : [a])).slice(0, 14) }) }] },
    "kargo.ucret": { ozellikler: ["esikli_sayi", "enum_mod"], temel: { agirlikKg: 3, mesafeKm: 50, ekspres: false, kupon: "YOK" },
      parametreler: { agirlikKg: { tur: "sayi", esikler: [0, 1, 5, 20], zorunlu: true }, mesafeKm: { tur: "sayi", esikler: [100], zorunlu: true }, ekspres: { tur: "bool" }, kupon: { tur: "enum", degerler: ["YOK", "YUZDE10", "SABIT20"] } } },
    "kargo.tahmin": { ozellikler: ["goreli_zaman", "saat_dilimi"], saatDilimiBagimsiz: true, temel: { alis: "2027-03-03T10:00:00Z", saatDilimi: "Europe/Istanbul" },
      parametreler: { alis: { tur: "zaman", zorunlu: true }, saatDilimi: { tur: "enum", degerler: ["Europe/Istanbul", "America/New_York", "UTC"] } } },
    "kargo.ayar": { ozellikler: ["kalici_ayar", "enum_mod"], temel: { bildirim: true, dil: "tr", sessiz: "22:00" }, parametreler: { bildirim: { tur: "bool" }, dil: { tur: "enum", degerler: ["tr", "en"] }, sessiz: { tur: "metin", nullable: true } } }
  }
};
function referansDurum(g) {
  let t = 0, d = "hazir", ilk = null, tes = null, sor = null; const anlik = [];
  const z = () => { if (d === "yolda" && ilk != null && t - ilk >= 72 * SA) return "gecikti"; if (d === "teslim" && t - tes >= 7 * GUN) return "arsiv"; if (d === "sorun" && t - sor >= 48 * SA) return "iade_yolda"; return d; };
  for (const a of g.adimlar) {
    if (a.olay) {
      d = z();
      const ol = { olustur: () => { if (d === "hazir") d = "olusturuldu"; },
        al: () => { if (["olusturuldu", "yolda", "gecikti"].includes(d)) { if (ilk == null) ilk = t; if (d !== "gecikti") d = "yolda"; } },
        teslim: () => { if (["yolda", "gecikti", "sorun", "bekliyor_musteri"].includes(d)) { d = "teslim"; tes = t; } },
        sorun: () => { if (!["teslim", "arsiv", "hazir"].includes(d)) { d = "sorun"; sor = t; } },
        adres_sor: () => { if (["yolda", "gecikti"].includes(d)) d = "bekliyor_musteri"; } };
      ol[a.olay]();
    } else if (a.bekle_sn != null || a.bekle_dk != null) t += ((+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60) * 1000;
    else if (a.durum) anlik.push(z());
  }
  return { anlik, son: z() };
}
const ilkFark = (g, o) => { const b = referansDurum(g); const i = b.anlik.findIndex((x, k) => x !== o?.anlik?.[k]?.state); return { b, i }; };
function isGunu(alis, tz) {
  const p = (ms) => { const o = {}; for (const x of new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(ms))) o[x.type] = x.value; return o; };
  let ms = Date.parse(alis), n = 0;
  while (n < 2) { ms += GUN; const w = p(ms).weekday; if (w !== "Sat" && w !== "Sun") n++; }
  const o = p(ms); return `${o.day}.${o.month}.${o.year}`;
}
export const KURALLAR = {
  "kargo.durum": { kaynak: "kargo durum sözleşmesi", aile: "zamanli_gecis_eksik", risk: "durum_tablosu", beklenen: (g) => referansDurum(g),
    karsilastir: (o, b) => o.anlik.length === b.anlik.length && b.anlik.every((x, i) => x === o.anlik[i].state) && b.son === o.son.state,
    kok: (g, o) => { const { b, i } = ilkFark(g, o); return "→" + (i >= 0 ? b.anlik[i] : b.son); },
    altKural: (g, o) => { const { b, i } = ilkFark(g, o); return i >= 0 ? `${b.anlik[i]} beklenirken ${o.anlik[i]?.state}` : `son ${b.son} beklenirken ${o?.son?.state}`; } },
  "kargo.ucret": { kaynak: "ücret tablosu", aile: "esik_dahil_haric", risk: "karsilastirma_operatoru",
    beklenen: (g) => { if (!(g.agirlikKg > 0) || g.agirlikKg > 20 || !(g.mesafeKm >= 0)) return null; let k = g.agirlikKg <= 1 ? 1500 : g.agirlikKg <= 5 ? 4500 : 8000; if (g.mesafeKm > 100) k += 1500; if (g.ekspres) k = Math.round(k * 1.5); if (g.kupon === "YUZDE10") k = Math.round(k * 0.9); else if (g.kupon === "SABIT20") k = Math.max(0, k - 2000); return k; },
    altKural: (g, o) => (o === null ? "geçerli girdi reddedildi" : typeof o === "number" && o < 0 ? "negatif ücret" : "tutar") },
  "kargo.tahmin": { kaynak: "2 iş günü, seçilen saat dilimi", aile: "saat_dilimi_gun", risk: "utc_yerel", beklenen: (g) => isGunu(g.alis, g.saatDilimi), altKural: () => "tarih" },
  "kargo.ayar": { kaynak: "ayarlar olduğu gibi saklanır", aile: "kalicilik_kaybi", risk: "depolama_anahtari", beklenen: (g) => ({ bildirim: !!g.bildirim, dil: g.dil, sessiz: g.sessiz ?? null }), altKural: () => "ayar" }
};
export const HATALAR = ["A1", "A2", "A3", "A4", "A5", "A6", "A7", "A8", "A9", "A10"];
