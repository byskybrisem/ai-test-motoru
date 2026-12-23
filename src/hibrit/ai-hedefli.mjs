// Hedefli AI hipotez üreticisi (düşük bütçe): her çağrı TEK işlem ve TEK kapsanmamış dal içindir.
// Model yapılandırılmış çıktı verir (şema kısıtı), karar vermez. Önerilerin yeni tetikleyici olup olmadığı
// koşucuda ölçülür (yeni blok ya da kuralın yeni belirtisi).
import { senaryoOner } from "./model.mjs";
import { specSemaMetni, specJsonSema } from "./sinir.mjs";

export async function hedefliOneri({ istemci, spec, sozlesme, hedefler, dogrula, duzelt = null, butce = { cagri: 4 }, adet = 2, maksToken = 700, hipotezler = [] }) {
  const out = [], ist = { cagri: 0, onerilen: 0, semaRed: 0, kabul: 0, hedef: [] };
  for (let i = 0; i < Math.min(butce.cagri, hedefler.length); i++) {
    const h = hedefler[i];
    const kullanici = [
      `SÖZLEŞME (özet):\n${sozlesme.slice(0, 1400)}`,
      `İŞLEM: ${h.islem}\nŞEMA: ${specSemaMetni(spec, h.islem)}`,
      `HİÇ ÇALIŞMAMIŞ KOD PARÇASI (bu dala girecek girdi ara):\n${h.parca}`,
      h.ornek ? `BU FONKSİYONA ULAŞAN ÖRNEK GİRDİ: ${JSON.stringify(h.ornek).slice(0, 400)}` : "",
      hipotezler.length ? `GEÇMİŞ GENEL HATA KALIPLARI (kanıt değil):\n${hipotezler.slice(0, 3).join("\n")}` : "",
      `Bu dala girmesi muhtemel ${adet} farklı girdi öner. Her biri {"islem","ad","hipotez","risk","hucre","girdi"}; hucre "hipotez:<kısa>". Yalnız JSON.`
    ].filter(Boolean).join("\n\n");
    const once = istemci.cagrilar.length;
    const gelen = await senaryoOner(istemci, { sistem: "Sen bir test tasarımcısısın. Kapsanmamış dala ulaşacak girdi önerirsin; doğru/yanlış kararı vermezsin. Yalnız JSON.", kullanici },
      (s) => (s.islem !== h.islem ? "farklı işlem" : dogrula(s)), { sicaklik: 0.4, tohum: 101 + i, duzelt, maksToken, jsonSema: specJsonSema(spec, h.islem, adet) });
    ist.cagri++;
    const k = istemci.cagrilar[once]; ist.onerilen += k?.onerilen || 0; ist.semaRed += (k?.reddedilen || []).length;
    istemci.cagrilar[once].hedefBlok = h.blok; istemci.cagrilar[once].hedefIslem = h.islem;
    for (const s of gelen) { ist.kabul++; out.push({ ...s, kaynak: "ai", kategori: "ai_hipotez", hucre: `${h.islem}|ai|${h.blok}`, aiHedefBlok: h.blok }); }
    ist.hedef.push({ islem: h.islem, blok: h.blok, kabul: gelen.length });
  }
  return { senaryolar: out, istatistik: ist };
}
