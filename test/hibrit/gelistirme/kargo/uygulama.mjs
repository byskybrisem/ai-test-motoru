// Uydurma "kargo" uygulaması (geliştirme seti). hatalar: enjekte hata kimlikleri; boş küme = temiz eş.
const SA = 3600000, GUN = 24 * SA;
export function uygulama(hatalar = new Set()) {
  const h = (k) => hatalar.has(k);
  function durumlar(adimlar) {
    let t = 0, d = "hazir", ilkAlim = null, teslim = null, sorun = null, onceki = null; const olcum = [];
    const z = () => {
      if (d === "yolda" && ilkAlim != null && (h("A1") ? t - ilkAlim > 72 * SA : t - ilkAlim >= 72 * SA)) return "gecikti";
      if (d === "teslim" && teslim != null && t - teslim >= 7 * GUN && !(h("A2") && onceki === "sorun")) return "arsiv";
      if (d === "sorun" && sorun != null && t - sorun >= 48 * SA) return "iade_yolda";
      return d;
    };
    for (const a of adimlar) {
      if (a.olay) {
        const simdi = z(); if (simdi !== d) d = simdi;
        if (a.olay === "olustur") { if (d === "hazir") d = "olusturuldu"; }
        else if (a.olay === "al") { if (d === "olusturuldu" || d === "yolda" || d === "gecikti") { if (ilkAlim == null || h("A3")) ilkAlim = t; d = d === "gecikti" ? "gecikti" : "yolda"; } }
        else if (a.olay === "teslim") { if (d === "yolda" || d === "gecikti" || d === "sorun" || d === "bekliyor_musteri") { onceki = d; d = "teslim"; teslim = t; } }
        else if (a.olay === "sorun") { if (d !== "teslim" && d !== "arsiv" && d !== "hazir") { d = "sorun"; sorun = t; } }
        else if (a.olay === "adres_sor") { if (d === "sorun" && !h("A4")) {} else if (d === "yolda" || d === "gecikti" || d === "sorun") d = "bekliyor_musteri"; }
      } else if (a.bekle_sn != null || a.bekle_dk != null) t += ((+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60) * 1000;
      else if (a.durum) olcum.push({ t_dk: Math.round(t / 60000), state: z() });
    }
    return { anlik: olcum, son: { state: z() } };
  }
  function ucret({ agirlikKg, mesafeKm, ekspres, kupon }) {
    if (!(agirlikKg > 0) || agirlikKg > 20 || !(mesafeKm >= 0)) return null;
    let k = agirlikKg <= 1 ? 1500 : (h("A5") ? agirlikKg < 5 : agirlikKg <= 5) ? 4500 : 8000;
    if (h("A7") ? mesafeKm >= 100 : mesafeKm > 100) k += 1500;
    if (ekspres) k = Math.round(k * 1.5);
    if (kupon === "YUZDE10") k = Math.round(k * 0.9);
    else if (kupon === "SABIT20") k = h("A6") ? k - 2000 : Math.max(0, k - 2000);
    return k;
  }
  function tahmin({ alis, saatDilimi }) {
    const p = (ms) => { const f = new Intl.DateTimeFormat("en-CA", { timeZone: h("A8") ? "UTC" : saatDilimi, year: "numeric", month: "2-digit", day: "2-digit", weekday: "short" }).formatToParts(new Date(ms)); const o = {}; for (const x of f) o[x.type] = x.value; return o; };
    let ms = Date.parse(alis), kalan = 2;
    while (kalan > 0) { ms += GUN; const w = p(ms).weekday; if (w === "Sat" || (w === "Sun" && !h("A9"))) continue; kalan--; }
    const o = p(ms); return `${o.day}.${o.month}.${o.year}`;
  }
  const depo = new Map();
  function ayarDongu(a) { const kayit = { bildirim: !!a.bildirim, dil: h("A10") && !a.bildirim ? "tr" : a.dil, sessiz: a.sessiz ?? null }; depo.set("ayar", JSON.stringify(kayit)); return JSON.parse(depo.get("ayar")); }
  return { durumlar, ucret, tahmin, ayarDongu };
}
