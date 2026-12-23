import { uygulama } from "./uygulama.mjs";
// Dizi ve nesne argümanları kimlik alanlarıyla kurulur (ör. teklif ve sıra satırlarında id korunur).
export const teklifler = (g) => [{ id: "t1", fiyat: g.f1, zaman: g.z1 }, { id: "t2", fiyat: g.f2, zaman: g.z2 }].slice(0, g.n);
export const liste = (g) => [{ id: "u1", oncelik: g.o1 }, { id: "u2", oncelik: g.o2 }, { id: "u3", oncelik: g.o3 }];
export const nesne = (t, d) => Object.fromEntries([["tema", t], ["dil", d]].filter(([, v]) => v !== "YOK").map(([k, v]) => [k, v === "SIL" ? null : v]));
export function yakalayici(hatalar) {
  const u = uygulama(hatalar);
  const f = {
    etkinlikCakisir: (g) => u.etkinlikCakisir({ start: g.aS, end: g.aE }, { start: g.bS, end: g.bE }), biletIndirim: (g) => u.biletIndirim(g.yas), koltukNo: (g) => u.koltukNo(g.sira, g.koltuk, g.koltukPerSira),
    kalanKoltuk: (g) => u.kalanKoltuk(g.kapasite, g.satilan), enIyiTeklif: (g) => u.enIyiTeklif(teklifler(g)), sureMetni: (g) => u.sureMetni(g.sn), gecikmeCezasi: (g) => u.gecikmeCezasi(g.dakika, g.birim, g.tavan),
    haftaSonuMu: (g) => u.haftaSonuMu(g.epochGun, g.ofsetGun), oy: (g) => u.oy(g.gecerli, g.toplam), uyeSeviye: (g) => u.uyeSeviye(g.puan),
    birlestir: (g) => u.birlestir(nesne(g.vTema, g.vDil), nesne(g.kTema, g.kDil)), grupKabul: (g) => u.grupKabul([g.id1, g.id2].slice(0, g.n), g.dolu === "YOK" ? [] : [g.dolu]),
    bakiye: (g) => u.bakiye(g.borc, g.odeme), siraNo: (g) => u.siraNo(liste(g), g.id)
  };
  return async (islem, girdi) => { try { const r = f[islem.slice(3)](structuredClone(girdi)); return { ok: true, gozlenen: r === undefined ? null : JSON.parse(JSON.stringify(r)), kanit: { islem } }; } catch (e) { return { ok: false, hata: e.message, kanit: { islem } }; } };
}
