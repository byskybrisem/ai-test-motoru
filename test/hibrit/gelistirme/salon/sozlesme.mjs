// Salon geliştirme seti: sözleşmeden yazılmış şartname ve bağımsız kurallar. Girdiler negatif olmayan tamsayılar (aksi belirtilmedikçe).
import { teklifler, liste, nesne } from "./adaptor.mjs";
export const SOZLESME = `Tüm sayılar negatif olmayan tamsayıdır; aralıklar geçerlidir (başlangıç <= bitiş).
- etkinlikCakisir(a,b): Kapalı aralıklar; uç noktaların değmesi çakışmadır.
- biletIndirim(yas): 12 yaşından küçükse 50, 65 ve üstü 30, diğer 0 (yüzde).
- koltukNo(sira,koltuk,koltukPerSira): 0 tabanlı sıra ve koltuk; numara sira*koltukPerSira+koltuk. koltuk < koltukPerSira.
- kalanKoltuk(kapasite,satilan): Hiçbir zaman negatif değil.
- enIyiTeklif(teklifler): En düşük fiyat, eşitse en erken zaman; teklifin kimliğini döndür; boşsa null.
- sureMetni(sn): dakika:iki haneli saniye.
- gecikmeCezasi(dakika,birim,tavan): Başlayan her birim için 100, tavanla sınırlı; 0 dakika 0. birim > 0.
- haftaSonuMu(epochGun,ofsetGun): Gün 0 perşembedir; cumartesi ve pazar hafta sonu. ofsetGun negatif olabilir.
- oy(gecerli,toplam): Tam yüzde, aşağı yuvarla; toplam 0 ise 0. gecerli <= toplam.
- uyeSeviye(puan): 100'den az bronz, 100-499 gumus, 500 ve üstü altin.
- birlestir(varsayilan,kullanici): Kullanıcı anahtarları üstün gelir; kullanıcıda null olan anahtar sonuçtan silinir.
- grupKabul(ids,dolu): Tüm istenen koltuklar boşsa kabul; boş istek kabul.
- bakiye(borc,odeme): borc - odeme, sıfırın altına inmez.
- siraNo(liste,id): Önceliğe göre azalan sıralamada 1 tabanlı konum; eşitlikte giriş sırası; olmayan id null.`;
const s = (esikler, ek = {}) => ({ tur: "sayi", esikler, zorunlu: true, ...ek });
const P = (ad, parametreler, temel, ek = {}) => [`sl.${ad}`, { ozellikler: ["esikli_sayi"], parametreler, temel, ...ek }];
const E = (degerler) => ({ tur: "enum", degerler });
export const SPEC = { surum: "salon-1", sayiVarsayilan: { tamsayi: true, min: 0 }, islemler: Object.fromEntries([
  P("etkinlikCakisir", { aS: s([0]), aE: s([60]), bS: s([60, 61]), bE: s([120]) }, { aS: 0, aE: 60, bS: 60, bE: 120 }, { onkosul: (g) => (g.aS <= g.aE && g.bS <= g.bE) || "aralık geçersiz" }),
  P("biletIndirim", { yas: s([12, 65]) }, { yas: 30 }),
  P("koltukNo", { sira: s([0, 1]), koltuk: s([0]), koltukPerSira: s([10]) }, { sira: 2, koltuk: 3, koltukPerSira: 10 }, { onkosul: (g) => g.koltuk < g.koltukPerSira || "koltuk >= koltukPerSira" }),
  P("kalanKoltuk", { kapasite: s([50]), satilan: s([50]) }, { kapasite: 50, satilan: 20 }),
  P("enIyiTeklif", { n: E([0, 1, 2]), f1: s([100]), z1: s([5]), f2: s([100]), z2: s([5]) }, { n: 2, f1: 100, z1: 5, f2: 120, z2: 1 }, { ozellikler: ["esikli_sayi", "enum_mod"] }),
  P("sureMetni", { sn: s([0, 59, 60, 61]) }, { sn: 125 }),
  P("gecikmeCezasi", { dakika: s([0, 15, 16]), birim: s([15]), tavan: s([300]) }, { dakika: 20, birim: 15, tavan: 300 }, { onkosul: (g) => g.birim > 0 || "birim 0" }),
  P("haftaSonuMu", { epochGun: s([0, 1, 2, 3]), ofsetGun: s([0], { min: -6 }) }, { epochGun: 10, ofsetGun: 0 }),
  P("oy", { gecerli: s([0]), toplam: s([0, 3]) }, { gecerli: 1, toplam: 3 }, { onkosul: (g) => g.gecerli <= g.toplam || "gecerli > toplam" }),
  P("uyeSeviye", { puan: s([100, 500]) }, { puan: 200 }),
  P("birlestir", { vTema: E(["YOK", "acik", "koyu"]), vDil: E(["YOK", "tr", "en"]), kTema: E(["YOK", "SIL", "acik", "koyu"]), kDil: E(["YOK", "SIL", "tr", "en"]) }, { vTema: "acik", vDil: "tr", kTema: "koyu", kDil: "YOK" }, { ozellikler: ["kalici_ayar", "enum_mod"] }),
  P("grupKabul", { n: E([0, 1, 2]), id1: E(["k1", "k2", "k3"]), id2: E(["k1", "k2", "k3"]), dolu: E(["YOK", "k1", "k2", "k3"]) }, { n: 2, id1: "k1", id2: "k2", dolu: "k3" }, { ozellikler: ["enum_mod", "anahtar_kume"] }),
  P("bakiye", { borc: s([100]), odeme: s([100]) }, { borc: 100, odeme: 30 }),
  P("siraNo", { o1: s([5]), o2: s([5]), o3: s([1]), id: E(["u1", "u2", "u3", "u9"]) }, { o1: 5, o2: 3, o3: 1, id: "u2" }, { ozellikler: ["esikli_sayi", "enum_mod"] })
]) };
const K = (kaynak, beklenen, ek = {}) => ({ kaynak, beklenen, aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", ...ek });
export const KURALLAR = {
  "sl.etkinlikCakisir": K("kapalı aralıklar, değme çakışma", (g) => g.aS <= g.bE && g.bS <= g.aE),
  "sl.biletIndirim": K("<12 50, >=65 30", (g) => (g.yas < 12 ? 50 : g.yas >= 65 ? 30 : 0)),
  "sl.koltukNo": K("sira*koltukPerSira+koltuk", (g) => g.sira * g.koltukPerSira + g.koltuk, { aile: "sabit_sapmasi" }),
  "sl.kalanKoltuk": K("negatif değil", (g) => Math.max(0, g.kapasite - g.satilan), { aile: "sifir_degeri_yok_sayma" }),
  "sl.enIyiTeklif": K("en düşük fiyat, sonra en erken; kimlik", (g) => { const t = teklifler(g); if (!t.length) return null; return [...t].sort((a, b) => a.fiyat - b.fiyat || a.zaman - b.zaman)[0].id; }, { aile: "sira_bagimliligi", risk: "diger" }),
  "sl.sureMetni": K("dakika:iki haneli saniye", (g) => `${Math.floor(g.sn / 60)}:${String(g.sn % 60).padStart(2, "0")}`, { aile: "varsayilan_sozlesme_disi" }),
  "sl.gecikmeCezasi": K("başlayan birim 100, tavan", (g) => (g.dakika === 0 ? 0 : Math.min(g.tavan, Math.ceil(g.dakika / g.birim) * 100)), { aile: "sabit_sapmasi" }),
  "sl.haftaSonuMu": K("gün 0 perşembe; cts, pz", (g) => { const d = (((g.epochGun + g.ofsetGun) % 7) + 7) % 7; return d === 2 || d === 3; }, { aile: "saat_dilimi_gun", risk: "utc_yerel" }),
  "sl.oy": K("tam yüzde aşağı; toplam 0 -> 0", (g) => (g.toplam === 0 ? 0 : Math.floor((g.gecerli * 100) / g.toplam)), { aile: "sabit_sapmasi" }),
  "sl.uyeSeviye": K("<100 bronz, 100-499 gumus, >=500 altin", (g) => (g.puan < 100 ? "bronz" : g.puan < 500 ? "gumus" : "altin")),
  "sl.birlestir": K("kullanıcı üstün; null silinir", (g) => { const o = { ...nesne(g.vTema, g.vDil) }; for (const [k, v] of Object.entries(nesne(g.kTema, g.kDil))) { if (v === null) delete o[k]; else o[k] = v; } return o; }, { aile: "null_varsayilan_karisimi", risk: "falsy_kontrol", karsilastir: (o, b) => JSON.stringify(Object.entries(o || {}).sort()) === JSON.stringify(Object.entries(b).sort()) }),
  "sl.grupKabul": K("hepsi boşsa kabul; boş istek kabul", (g) => [g.id1, g.id2].slice(0, g.n).every((x) => x !== g.dolu), { aile: "diger", risk: "diger" }),
  "sl.bakiye": K("borc-odeme, en az 0", (g) => Math.max(0, g.borc - g.odeme), { aile: "sabit_sapmasi" }),
  "sl.siraNo": K("öncelik azalan, 1 tabanlı, kararlı", (g) => { const s = liste(g).map((x, i) => ({ ...x, i })).sort((a, b) => b.oncelik - a.oncelik || a.i - b.i); const i = s.findIndex((x) => x.id === g.id); return i < 0 ? null : i + 1; }, { aile: "sabit_sapmasi" })
};
export const HATALAR = ["S1", "S2", "S3", "S4", "S5", "S6", "S7", "S8", "S9", "S10", "S11", "S12", "S13", "S14"];
