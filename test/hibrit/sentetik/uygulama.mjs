// Uydurma "kiosk" uygulaması: durum makinesi, tarih okuma, sayaç seçimi, ayar saklama.
// hatalar: enjekte edilecek hata kimlikleri kümesi. Boş küme = temiz eş (yanlış pozitif ölçümü için).
const SN = 1000, DK = 60 * SN, SA = 60 * DK;
export function uygulama(hatalar = new Set()) {
  const h = (k) => hatalar.has(k);
  // Kiosk durumları: hazir, calisiyor, bekliyor, uyku, arizali, onay; zamanlı geçişler
  function durumlar(adimlar) {
    let t = 0, d = "hazir", sonOlay = null, isBas = null, bitti = null, ariza = null; const olcum = [];
    const zaman = () => {
      if (!h("K3") && sonOlay != null && t - sonOlay >= 8 * SA) return "uyku_derin";
      if (d === "arizali" && !h("K4") && t - ariza >= 30 * DK) return "bekliyor";
      if (d === "calisiyor" && isBas != null && t - isBas > (h("K1") ? 75 : 45) * SN) return "bekliyor";
      if (d === "bekliyor" && bitti != null && (h("K2") ? t - bitti > 15 * DK : t - bitti >= 15 * DK)) return "uyku";
      return d;
    };
    for (const a of adimlar) {
      if (a.olay) {
        sonOlay = t;
        if (a.olay === "kart") { d = "calisiyor"; isBas = null; bitti = null; }
        else if (a.olay === "islem") { d = "calisiyor"; isBas = t; bitti = null; }
        else if (a.olay === "fis") { d = "bekliyor"; bitti = t; isBas = null; }
        else if (a.olay === "ariza") { d = "arizali"; ariza = t; isBas = null; }
        else if (a.olay === "onay" && !h("K5")) { d = "onay"; isBas = null; }
      } else if (a.bekle_sn != null || a.bekle_dk != null) t += (a.bekle_sn || 0) * SN + (a.bekle_dk || 0) * DK;
      else if (a.durum) olcum.push({ state: zaman() });
    }
    return { anlik: olcum, son: { state: zaman() } };
  }
  function tarihOku(s) {
    const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(s); if (!m) return null;
    const [, g, a, y, sa, dk] = m.map(Number);
    if (a < 1 || a > 12 || dk > 59 || (h("K6") ? sa > 22 : sa > 23) || g < 1) return null;
    const d = new Date(Date.UTC(y, a - 1, g, sa, dk));
    if (!h("K7") && d.getUTCDate() !== g) return null;
    return d.getTime();
  }
  function sayacSec(bitis, simdi, esikSaat) {
    if (bitis == null) return h("K9") ? { goster: true, kalanMs: 0 } : { goster: false };
    const b = Date.parse(bitis), n = Date.parse(simdi);
    if (b <= n) return { goster: false };
    const kalan = b - n;
    return { goster: h("K8") ? kalan <= esikSaat * SA : kalan < esikSaat * SA, kalanMs: kalan };
  }
  const depo = new Map();
  function ayarDongu(ayar) { depo.set("ayar", JSON.stringify(h("K10") ? { ...ayar, mod: undefined } : ayar)); const r = JSON.parse(depo.get("ayar")); return { mod: r.mod ?? "otomatik", esikSaat: r.esikSaat }; }
  const MODLAR = { otomatik: 1, sabit: 1, kapali: 1 };
  const modGecerli = (m) => (h("K11") ? m in MODLAR : Object.prototype.hasOwnProperty.call(MODLAR, m) && typeof m === "string");
  function oturumBitis(baslangic, simdi) { const b = Date.parse(baslangic), n = Date.parse(simdi); const e = b + (h("K12") ? 4 * SA + 3 * DK : 4 * SA); return e >= n ? new Date(e).toISOString() : null; }
  return { durumlar, tarihOku, sayacSec, ayarDongu, modGecerli, oturumBitis };
}
export const HATALAR = ["K1", "K2", "K3", "K4", "K5", "K6", "K7", "K8", "K9", "K10", "K11", "K12"];
