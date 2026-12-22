import { uygulama } from "./uygulama.mjs";
export function yakalayici(hatalar) {
  const u = uygulama(hatalar);
  const f = { "abonelik.durum": (g) => u.durumlar(g.adimlar), "abonelik.oran": (g) => u.oran(g), "abonelik.hatirlat": (g) => u.hatirlat(g), "abonelik.kupon": (g) => u.kupon(g) };
  return async (islem, girdi) => { try { const r = f[islem](structuredClone(girdi)); return { ok: true, gozlenen: r === undefined ? null : JSON.parse(JSON.stringify(r)), kanit: { islem } }; } catch (e) { return { ok: false, hata: e.message, kanit: { islem } }; } };
}
