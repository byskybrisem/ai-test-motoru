// Sitedeki "Test et" kutusu için: bulgular.json'dan kısa bir sonuç çıkarır ve iş kaydına tek satır yazar.
// Satır: ATM_SONUC_JSON <base64 JSON>. olvex.com.tr/api/bot-test bu satırı okur.
import { readFile } from "node:fs/promises";
import { join } from "node:path";
const klasor = process.argv[2] || "rapor";
let veri;
try { veri = JSON.parse(await readFile(join(klasor, "bulgular.json"), "utf8")); }
catch { veri = null; }
const kareOku = async (ad) => {
  try {
    const b = await readFile(join(klasor, "kareler", ad));
    return b.length <= 40_000 ? "data:image/jpeg;base64," + b.toString("base64") : null;
  } catch { return null; }
};
let sonuc;
if (!veri) sonuc = { tamam: false, ozet: "Botlar sayfayı açamadı. Adres doğru ve herkese açık mı?" };
else {
  const ust = (veri.bulgular || []).slice(0, 5);
  const kareler = [];
  for (const b of ust) if (b.kare && kareler.length < 2 && !kareler.some((k) => k.ad === b.kare)) {
    const veriUrl = await kareOku(b.kare);
    if (veriUrl) kareler.push({ ad: b.kare, veri: veriUrl });
  }
  sonuc = {
    tamam: true,
    url: veri.url,
    ozet: veri.ozet,
    bulguSayisi: (veri.bulgular || []).length,
    supheliSayisi: (veri.supheli || []).length,
    bulgular: ust.map((b) => ({ baslik: b.baslik, etiket: b.etiket, ayrinti: b.ayrinti, oneri: b.oneri, bot: b.tarzlar.length, kare: kareler.find((k) => k.ad === b.kare)?.ad || null })),
    kareler,
    botlar: (veri.tarzlar || []).map((t) => ({ tarz: t.tarz, adim: t.adim, ilkDokunus: t.ilkDokunusSaniye, cikti: t.cikti, tuval: t.tuval || null }))
  };
}
console.log("ATM_SONUC_JSON " + Buffer.from(JSON.stringify(sonuc)).toString("base64"));
