// Bütçeli, kapsama güdümlü AI öneri katmanı. Model koşu sırasında gerçekten çağrılır.
// - Önce en çok eksik hücresi olan modüller; modüller arasında sırayla dönülür (tek modüle yığılmaz).
// - Her istem yalnız henüz kapsanmamış hücreleri, koddan çıkan eşikleri ve hafızadaki genel kalıpları verir.
// - Şema dışı ve daha önce görülmüş (tekrar) öneriler elenir; sıcaklık turdan tura değişir (çeşitlilik).
// - Bütçe: en fazla çağrı ve süre. Karar vermez; kararı kural katmanı verir.
import { senaryoOner } from "./model.mjs";
import { specSemaMetni, specJsonSema } from "./sinir.mjs";

const anahtar = (s) => s.islem + "\u0000" + JSON.stringify(s.girdi);

export async function butceliOneri({ istemci, spec, sozlesme, eksikHucreler, gorulen = new Set(), dogrula, duzelt = null, astEsikleri = [], hipotezler = [], butce = { cagri: 6, sureMs: 600000 }, senaryoBasina = 4, maksToken = 1200, semaKisiti = false }) {
  const t0 = performance.now();
  const modulEksik = new Map();
  for (const h of eksikHucreler) { const [islem] = h.split("|"); if (!spec.islemler[islem]) continue; modulEksik.set(islem, [...(modulEksik.get(islem) || []), h]); }
  const sira = [...modulEksik.entries()].sort((a, b) => b[1].length - a[1].length).map(([m]) => m);
  if (!sira.length) for (const m of Object.keys(spec.islemler)) sira.push(m);
  const sonuc = [], istatistik = { cagri: 0, onerilen: 0, semaRed: 0, tekrar: 0, kabul: 0, modulDagilimi: {} };
  const SICAKLIK = [0.3, 0.8, 0.5, 1.0];
  for (let i = 0; istatistik.cagri < butce.cagri && performance.now() - t0 < butce.sureMs; i++) {
    const islem = sira[i % sira.length];
    const eksik = (modulEksik.get(islem) || []).filter((h) => !sonuc.some((s) => s.hucre === h)).slice(0, 8).map((h) => h.split("|").slice(1).join("|"));
    const esik = astEsikleri.filter((e) => !spec.islemler[islem].dosya || e.dosya.endsWith(spec.islemler[islem].dosya)).slice(0, 12).map((e) => `${e.ad || "karşılaştırma"}=${e.deger}`);
    const kullanici = [
      `SÖZLEŞME:\n${sozlesme}`,
      `İŞLEM: ${islem}\nŞEMA: ${specSemaMetni(spec, islem)}`,
      esik.length ? `KODDA GÖRÜLEN SAYISAL SINIRLAR (doğru oldukları varsayılmaz): ${esik.join(", ")}` : "",
      eksik.length ? `HENÜZ SINANMAMIŞ ALANLAR (kategori|ayrıntı): ${eksik.join("; ")}` : "",
      hipotezler.length ? `GEÇMİŞTE BAŞKA PROJELERDE DOĞRULANMIŞ GENEL HATA KALIPLARI (burada da olabilir, kanıt değildir):\n${hipotezler.join("\n")}` : "",
      `Bu işlem için ${senaryoBasina} FARKLI senaryo öner. Örneği kopyalama; her senaryo farklı bir sözleşme cümlesini veya sınırı sınasın. Her biri {"islem":"${islem}","ad","hipotez","risk","hucre","girdi"} alanlarını taşısın; "hucre" yukarıdaki sınanmamış alanlardan biri olsun ya da "hipotez:<kısa ad>". Yalnız JSON dizi döndür.`
    ].filter(Boolean).join("\n\n");
    const once = istemci.cagrilar.length;
    const gelen = await senaryoOner(istemci, { sistem: "Sen bir test tasarımcısısın. Hipotez ve sınır girdisi önerirsin; doğru/yanlış kararı vermezsin. Yalnız JSON.", kullanici }, (s) => (s.islem !== islem ? "farklı işlem" : dogrula(s)), { sicaklik: SICAKLIK[i % SICAKLIK.length], tohum: 11 + i, duzelt, maksToken, jsonSema: semaKisiti ? specJsonSema(spec, islem, senaryoBasina) : null });
    istatistik.cagri++;
    const kayit = istemci.cagrilar[once];
    istatistik.onerilen += kayit?.onerilen || 0; istatistik.semaRed += (kayit?.reddedilen || []).length;
    for (const s of gelen) {
      const k = anahtar(s);
      if (gorulen.has(k)) { istatistik.tekrar++; continue; }
      gorulen.add(k);
      const hucre = typeof s.hucre === "string" && s.hucre ? (s.hucre.startsWith("hipotez:") ? `${islem}|hipotez|${s.hucre.slice(8)}` : `${islem}|${s.hucre}`) : `${islem}|hipotez|?`;
      sonuc.push({ islem, ad: s.ad || `ai-${istatistik.cagri}`, girdi: s.girdi, hipotez: s.hipotez || null, risk: s.risk || null, hucre, kategori: (s.hucre || "hipotez").split("|")[0].replace(/^hipotez:.*/, "hipotez"), kaynak: "ai", cagriNo: once + 1 });
      istatistik.kabul++; istatistik.modulDagilimi[islem] = (istatistik.modulDagilimi[islem] || 0) + 1;
    }
  }
  istatistik.sureMs = Math.round(performance.now() - t0);
  return { senaryolar: sonuc, istatistik };
}
