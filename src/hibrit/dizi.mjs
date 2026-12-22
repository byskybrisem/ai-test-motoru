// Model tabanlı durum dizisi üretimi: bağımsız oracle'ın (kuralın referans durum makinesi) öngördüğü durumu kullanarak
// iki adımlı geçişleri ve geçiş sonrası zaman eşiklerini, ayrıca aynı olayın tekrarıyla "sayaç sıfırlama" dizilerini üretir.
// Oracle burada yalnız hangi eşiğin anlamlı olduğunu seçmek için kullanılır; karar yine yürütme sonrası kuraldadır.
export function durumDizileri(spec, kurallar, { enFazla = 120 } = {}) {
  const out = [];
  for (const [islem, t] of Object.entries(spec.islemler)) {
    const dm = t.durumMakinesi, kural = kurallar[islem];
    if (!dm || typeof kural?.beklenen !== "function") continue;
    const durumOf = (adimlar) => { try { const b = kural.beklenen({ adimlar: [...adimlar, { durum: true }] }); const s = b?.anlik?.[b.anlik.length - 1]; return typeof s === "string" ? s : null; } catch { return null; } };
    const esikler = dm.zamanEsikleri || [];
    const sn = (e) => Math.round(e.esikMs / 1000);
    const ekle = (ad, kategori, adimlar) => { if (adimlar.length <= (dm.enFazlaAdim || 14)) out.push({ islem, ad, kategori, hucre: `${islem}|dizi|${ad}`, girdi: { adimlar }, kaynak: "kural" }); };
    // 1) her durumdan her olay; ulaşılan durumun zaman eşiği varsa eşik-1 / eşik
    for (const [d, yol] of Object.entries(dm.durumlar)) for (const o of dm.olaylar) {
      const yeni = [...yol, { olay: o.olay }], hedef = durumOf(yeni);
      for (const e of esikler.filter((x) => x.durum === hedef)) {
        if (Object.values(dm.durumlar).some((y) => JSON.stringify(y) === JSON.stringify(yeni))) continue; // üretici zaten sınıyor
        ekle(`${d}+${o.olay}>${e.ad}@esit`, "gecis_sonrasi_esik", [...yeni, { bekle_sn: sn(e) - 1 }, { durum: true }, { bekle_sn: 1 }, { durum: true }]);
      }
    }
    // 2) sayaç sıfırlama: eşikli duruma giren son olay, eşiğin yarısında tekrarlanır; ilk girişten eşik anında ölçülür
    for (const e of esikler) {
      const yol = dm.durumlar[e.durum]; if (!yol?.length) continue;
      const son = yol[yol.length - 1].olay, yari = Math.floor(sn(e) / 2);
      ekle(`${e.durum}:${son}x2>${e.ad}`, "sayac_sifirlama", [...yol, { bekle_sn: yari }, { olay: son }, { bekle_sn: sn(e) - yari }, { durum: true }, { bekle_sn: yari }, { durum: true }]);
    }
  }
  return out.slice(0, enFazla);
}
