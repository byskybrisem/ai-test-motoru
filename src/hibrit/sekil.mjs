// Adaptör/oracle şekil denetimi: kuralın beklediği değer ile yakalanan çıktının JSON tipi ya da nesne anahtarları
// uyuşmuyorsa bu bir uygulama hatasından çok adaptör (yanlış imza/çıktı eşlemesi, eksik kimlik alanı) ya da oracle
// kusuru işaretidir. Bulgu silinmez; işlemin bulguları "şüpheli" listesine kanıtla taşınır.
const tip = (x) => (x === null ? "null" : Array.isArray(x) ? "dizi" : typeof x);
export function sekilUyusmazligi(beklenen, gozlenen) {
  if (beklenen && typeof beklenen === "object" && beklenen.__belirsiz) return sekilUyusmazligi(beklenen.birincil, gozlenen) && sekilUyusmazligi(beklenen.alternatif, gozlenen);
  const tb = tip(beklenen), tg = tip(gozlenen);
  if (tb === "null" || tg === "null") return null; // null bir değerdir; tek başına şekil kanıtı değil
  if (tb !== tg) return `tip farkı: beklenen ${tb}, gözlenen ${tg}`;
  if (tb === "object") { const eksik = Object.keys(beklenen).filter((k) => !(k in gozlenen)); if (eksik.length) return "gözlenende eksik alan: " + eksik.join(","); }
  if (tb === "dizi" && beklenen.length && gozlenen.length) return sekilUyusmazligi(beklenen[0], gozlenen[0]);
  return null;
}
// Bir işlemin hata kayıtlarında şekil uyuşmazlığı oranı; esik üstündeyse işlem şüpheli işaretlenir.
export function islemSekilDenetimi(kayitlar, { esik = 0.5 } = {}) {
  const out = {};
  for (const k of kayitlar) {
    if (k.sonuc !== "hata") continue;
    const o = (out[k.islem] ||= { hata: 0, sekil: 0, ornek: null });
    o.hata++;
    const u = sekilUyusmazligi(k.beklenen, k.gozlenen);
    if (u) { o.sekil++; o.ornek ??= { no: k.no, neden: u }; }
  }
  for (const v of Object.values(out)) v.supheli = v.hata > 0 && v.sekil / v.hata >= esik;
  return out;
}
