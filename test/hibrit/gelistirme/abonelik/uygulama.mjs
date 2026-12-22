// Uydurma "abonelik" uygulaması (geliştirme seti). hatalar: enjekte hata kimlikleri; boş küme = temiz eş.
const SA = 3600000, GUN = 24 * SA;
export function uygulama(hatalar = new Set()) {
  const h = (k) => hatalar.has(k);
  function durumlar(adimlar) {
    let t = 0, d = "yok", basla = null, hata = null, iptalIstek = null, donem = null; const olcum = [];
    const z = () => {
      if (d === "deneme" && basla != null && (h("B1") ? t - basla > 14 * GUN : t - basla >= 14 * GUN)) return "askida";
      if (d === "tahsilat" && hata != null && t - hata >= 72 * SA) return "askida";
      if (d === "donem_sonu" && donem != null && t - donem >= 30 * GUN) return "iptal";
      return d;
    };
    for (const a of adimlar) {
      if (a.olay) {
        d = z();
        if (a.olay === "kaydol") { if (d === "yok") { d = "deneme"; basla = t; } }
        else if (a.olay === "ode") { if (d === "deneme" || d === "askida" || (d === "tahsilat" && !h("B2"))) { d = "aktif"; donem = t; hata = null; } }
        else if (a.olay === "odeme_hatasi") { if (d === "aktif") { d = "tahsilat"; hata = t; } else if (d === "tahsilat" && !h("B4")) hata = t; }
        else if (a.olay === "iptal_istek") { if (d === "deneme" && !h("B3")) d = "iptal"; else if (d === "aktif" || d === "deneme") { d = "donem_sonu"; if (donem == null) donem = basla; } }
      } else if (a.bekle_sn != null || a.bekle_dk != null) t += ((+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60) * 1000;
      else if (a.durum) olcum.push({ t_dk: Math.round(t / 60000), state: z() });
    }
    return { anlik: olcum, son: { state: z() } };
  }
  function oran({ kalanGun, plan, fiyat }) {
    if (!(fiyat >= 0) || !(kalanGun >= 0)) return null;
    const donem = plan === "yillik" ? (h("B6") ? 360 : 365) : 30;
    if (kalanGun > donem) return null;
    return Math.round((fiyat * (h("B5") ? Math.max(0, kalanGun - 1) : kalanGun)) / donem);
  }
  function hatirlat({ bitis, simdi }) {
    if (bitis == null) return h("B7") ? true : false;
    const k = Date.parse(bitis) - Date.parse(simdi);
    return k > 0 && k <= 3 * GUN;
  }
  const KUPON = { HOSGELDIN: 20, YILBASI: 30 };
  function kupon({ kod }) { return h("B8") ? (kod in KUPON ? (typeof KUPON[kod] === "number" ? KUPON[kod] : 0) : null) : (Object.prototype.hasOwnProperty.call(KUPON, kod) ? KUPON[kod] : null); }
  return { durumlar, oran, hatirlat, kupon };
}
