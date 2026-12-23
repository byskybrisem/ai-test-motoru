// Küçük, uydurma bir sözleşme: "İndirim: tutar 100 ve üstüyse %10, son kuruşa yuvarla. Kargo ücretsiz eşiği 200 dahil."
export const KURALLAR = {
  indirim: { kaynak: "Tutar 100 ve üstüyse %10 indirim", beklenen: (g) => ({ odenecek: g.tutar >= 100 ? Math.round(g.tutar * 90) / 100 : g.tutar }) },
  kargo: { kaynak: "200 ve üstünde kargo ücretsiz (eşik dahil)", beklenen: (g) => ({ ucretsiz: g.tutar >= 200 }) },
  etiket: { kaynak: "Etiket büyük harfe çevrilir", semaVarsayimi: "alan adı 'ad'", beklenen: (g) => ({ ad: g.ad.toUpperCase() }) }
};
