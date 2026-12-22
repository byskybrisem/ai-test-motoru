// Abonelik geliştirme seti: sözleşme, şartname ve sözleşmeden yazılmış bağımsız kurallar.
export const SOZLESME = `Abonelik: kaydolunca 14 günlük "deneme". Deneme 14 gün dolunca (dahil) ödeme yoksa "askida". Ödeme yapılınca "aktif" (deneme, askıda ve tahsilattan).
Aktifken ödeme hatası olursa "tahsilat"; SON hatadan 72 saat sonra (dahil) ödeme yoksa "askida". Tahsilatta ödeme gelirse "aktif".
İptal isteği: denemedeyse hemen "iptal"; aktifse "donem_sonu", dönem başlangıcından 30 gün sonra (dahil) "iptal".
Kısmi iade: fiyat x kalanGun / dönem gün sayısı (aylık 30, yıllık 365), yuvarla; kalanGun dönemden büyük ya da negatifse null.
Hatırlatma: bitişe 3 gün ya da daha az kaldıysa (ve bitiş gelecekteyse) true; bitiş yoksa false.
Kuponlar: HOSGELDIN 20, YILBASI 30; başka kod null.`;
const SA = 3600000, GUN = 24 * SA;
const DURUM = { yok: [], deneme: [{ olay: "kaydol" }], aktif: [{ olay: "kaydol" }, { olay: "ode" }], tahsilat: [{ olay: "kaydol" }, { olay: "ode" }, { olay: "odeme_hatasi" }], donem_sonu: [{ olay: "kaydol" }, { olay: "ode" }, { olay: "iptal_istek" }] };
export const SPEC = {
  surum: "abonelik-1",
  islemler: {
    "abonelik.durum": { ozellikler: ["zamanli_durum_makinesi"], durumMakinesi: { durumlar: DURUM,
      olaylar: [{ olay: "kaydol", rol: "baslat" }, { olay: "ode", rol: "odeme" }, { olay: "odeme_hatasi", rol: "hata" }, { olay: "iptal_istek", rol: "iptal" }],
      zamanEsikleri: [{ ad: "deneme_14g", durum: "deneme", esikMs: 14 * GUN, rol: "islem_suresi" }, { ad: "tahsilat_72sa", durum: "tahsilat", esikMs: 72 * SA, rol: "hata_suresi" }, { ad: "donem_30g", durum: "donem_sonu", esikMs: 30 * GUN, rol: "bitis_sonrasi" }] },
      metamorfik: [{ ad: "sifir_bekleme_ekle", donustur: (g) => ({ adimlar: g.adimlar.flatMap((a) => (a.olay ? [a, { bekle_sn: 0 }] : [a])).slice(0, 14) }) }] },
    "abonelik.oran": { ozellikler: ["esikli_sayi", "enum_mod"], temel: { kalanGun: 10, plan: "aylik", fiyat: 9900 }, parametreler: { kalanGun: { tur: "sayi", esikler: [0, 30, 365], zorunlu: true }, plan: { tur: "enum", degerler: ["aylik", "yillik"] }, fiyat: { tur: "sayi", esikler: [0], zorunlu: true } } },
    "abonelik.hatirlat": { ozellikler: ["goreli_zaman", "nullable_zaman"], temel: { bitis: "2027-02-10T00:00:00Z", simdi: "2027-02-01T00:00:00Z" }, parametreler: { bitis: { tur: "zaman", nullable: true, goreli: "simdi", farkEsikleriMs: [3 * GUN] }, simdi: { tur: "zaman", zorunlu: true } } },
    "abonelik.kupon": { ozellikler: ["anahtar_kume"], parametreler: { kod: { tur: "metin" } }, sabitSenaryolar: [{ ad: "gecerli", kategori: "enum", girdi: { kod: "HOSGELDIN" } }, { ad: "gecersiz", kategori: "gecersiz", girdi: { kod: "YOKBOYLE" } }] }
  }
};
function referans(g) {
  let t = 0, d = "yok", bas = null, son = null, don = null; const anlik = [];
  const z = () => { if (d === "deneme" && t - bas >= 14 * GUN) return "askida"; if (d === "tahsilat" && t - son >= 72 * SA) return "askida"; if (d === "donem_sonu" && t - don >= 30 * GUN) return "iptal"; return d; };
  for (const a of g.adimlar) {
    if (a.olay) {
      d = z();
      ({ kaydol: () => { if (d === "yok") { d = "deneme"; bas = t; } },
        ode: () => { if (["deneme", "askida", "tahsilat"].includes(d)) { d = "aktif"; don = t; } },
        odeme_hatasi: () => { if (d === "aktif") { d = "tahsilat"; son = t; } else if (d === "tahsilat") son = t; },
        iptal_istek: () => { if (d === "deneme") d = "iptal"; else if (d === "aktif") d = "donem_sonu"; } })[a.olay]();
    } else if (a.bekle_sn != null || a.bekle_dk != null) t += ((+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60) * 1000;
    else if (a.durum) anlik.push(z());
  }
  return { anlik, son: z() };
}
const ilkFark = (g, o) => { const b = referans(g); const i = b.anlik.findIndex((x, k) => x !== o?.anlik?.[k]?.state); return { b, i }; };
export const KURALLAR = {
  "abonelik.durum": { kaynak: "abonelik durum sözleşmesi", aile: "zamanli_gecis_eksik", risk: "durum_tablosu", beklenen: (g) => referans(g),
    karsilastir: (o, b) => o.anlik.length === b.anlik.length && b.anlik.every((x, i) => x === o.anlik[i].state) && b.son === o.son.state,
    kok: (g, o) => { const { b, i } = ilkFark(g, o); return "→" + (i >= 0 ? b.anlik[i] : b.son); },
    altKural: (g, o) => { const { b, i } = ilkFark(g, o); return i >= 0 ? `${b.anlik[i]} beklenirken ${o.anlik[i]?.state}` : `son ${b.son} beklenirken ${o?.son?.state}`; } },
  "abonelik.oran": { kaynak: "kısmi iade formülü", aile: "sabit_sapmasi", risk: "sabit_degeri", beklenen: (g) => { if (!(g.fiyat >= 0) || !(g.kalanGun >= 0)) return null; const d = g.plan === "yillik" ? 365 : 30; return g.kalanGun > d ? null : Math.round((g.fiyat * g.kalanGun) / d); }, altKural: () => "tutar" },
  "abonelik.hatirlat": { kaynak: "3 gün ya da daha az", aile: "null_varsayilan_karisimi", risk: "falsy_kontrol", beklenen: (g) => { if (g.bitis == null) return false; const k = Date.parse(g.bitis) - Date.parse(g.simdi); return k > 0 && k <= 3 * GUN; }, altKural: (g) => (g.bitis == null ? "bitiş yok" : "eşik") },
  "abonelik.kupon": { kaynak: "yalnız tanımlı kuponlar", aile: "prototip_anahtari", risk: "in_operatoru", beklenen: (g) => ({ HOSGELDIN: 20, YILBASI: 30 })[g.kod] ?? null, karsilastir: (o, b) => o === b, beklenenGuvenli: true }
};
// kupon kuralı: düz nesne indeksinde "constructor" gibi anahtarlar null'a düşmeli
KURALLAR["abonelik.kupon"].beklenen = (g) => (Object.prototype.hasOwnProperty.call({ HOSGELDIN: 1, YILBASI: 1 }, g.kod) ? { HOSGELDIN: 20, YILBASI: 30 }[g.kod] : null);
export const HATALAR = ["B1", "B2", "B3", "B4", "B5", "B6", "B7", "B8"];
