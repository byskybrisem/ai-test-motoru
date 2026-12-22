import { uygulama } from "./uygulama.mjs";
export function yakalayici(hatalar) {
  const u = uygulama(hatalar);
  const f = { "kargo.durum": (g) => u.durumlar(g.adimlar), "kargo.ucret": (g) => u.ucret(g), "kargo.tahmin": (g) => u.tahmin(g), "kargo.ayar": (g) => u.ayarDongu(g) };
  return async (islem, girdi) => { try { const r = f[islem](structuredClone(girdi)); return { ok: true, gozlenen: r === undefined ? null : JSON.parse(JSON.stringify(r)), kanit: { islem } }; } catch (e) { return { ok: false, hata: e.message, kanit: { islem } }; } };
}
