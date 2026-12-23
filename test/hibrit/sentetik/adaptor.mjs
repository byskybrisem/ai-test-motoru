import { uygulama } from "./uygulama.mjs";
export function yakalayici(hatalar) {
  const u = uygulama(hatalar);
  const f = {
    "kiosk.durum": (g) => u.durumlar(g.adimlar), "kiosk.tarih": (g) => u.tarihOku(g.s), "kiosk.sayac": (g) => u.sayacSec(g.bitis, g.simdi, g.esikSaat),
    "kiosk.ayar": (g) => u.ayarDongu(g), "kiosk.mod": (g) => u.modGecerli(g.m), "kiosk.oturum": (g) => u.oturumBitis(g.baslangic, g.simdi)
  };
  return async (islem, girdi) => { try { const r = f[islem](structuredClone(girdi)); return { ok: true, gozlenen: r === undefined ? null : JSON.parse(JSON.stringify(r)), kanit: { islem } }; } catch (e) { return { ok: false, hata: e.message, kanit: { islem } }; } };
}
