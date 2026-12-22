// Geliştirme seti ölçümü (sentetik, cevap anahtarı yalnız bizim yazdığımız uydurma hatalar için).
// Tekli ekleme: koşudaki her senaryo yalnız o hatayı taşıyan sürümde yeniden oynatılır; hata çıkıyorsa yakalandı sayılır.
import { hibritDeney3 } from "../../../src/hibrit/deney3.mjs";
import { hibritDeney4 } from "../../../src/hibrit/deney4.mjs";
import { degerlendir } from "../../../src/hibrit/karsilastir.mjs";

export async function hedefOlc({ ad, mod, istemci = null, butce, hafiza = null, hafizaAcik = false, hafizayaYaz = false, sunucuPid = null, tohum = 7, motor = "v3" }) { // ad: "gelistirme/kargo" | "holdout/otopark"
  const kok = new URL(`../${ad}/`, import.meta.url);
  const { SOZLESME, SPEC, KURALLAR, HATALAR } = await import(new URL("sozlesme.mjs", kok));
  const { yakalayici } = await import(new URL("adaptor.mjs", kok));
  const dosya = new URL("uygulama.mjs", kok).pathname;
  const r = await (motor === "v4" ? hibritDeney4 : hibritDeney3)({ spec: SPEC, kurallar: KURALLAR, yakala: yakalayici(new Set(HATALAR)), temizYakala: yakalayici(new Set()), sozlesme: SOZLESME,
    astDosyalari: [dosya], kapsamFiltre: [`${ad}/uygulama`], mod, istemci, butce, hafiza, hafizaAcik, hafizayaYaz, sunucuPid,
    specOzellikleri: [...new Set(Object.values(SPEC.islemler).flatMap((x) => x.ozellikler || []))], tohum });
  // tekli ekleme
  const tekli = {};
  for (const h of HATALAR) {
    const y = yakalayici(new Set([h])); const kaynaklar = new Set(); let ilk = null;
    for (const s of r.senaryolar) {
      const k = KURALLAR[s.islem]; if (!k) continue;
      const d = degerlendir(k, s.girdi, await y(s.islem, s.girdi));
      if (d.sonuc === "hata") { kaynaklar.add(s.kaynak); ilk ??= s.no; }
    }
    tekli[h] = { yakalandi: kaynaklar.size > 0, kaynaklar: [...kaynaklar], ilkSenaryo: ilk };
  }
  const yak = Object.values(tekli).filter((x) => x.yakalandi).length;
  return { hedef: ad, ...r, tekliEkleme: { yakalanan: yak, toplam: HATALAR.length, oran: Math.round((yak / HATALAR.length) * 1000) / 1000, ayrinti: tekli } };
}
