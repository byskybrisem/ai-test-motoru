// Bilerek iki hatalı uydurma uygulama: kargo eşiği hariç tutuluyor, indirim 100'de uygulanmıyor.
export async function yakala(islem, g) {
  const f = {
    indirim: () => ({ odenecek: g.tutar > 100 ? Math.round(g.tutar * 90) / 100 : g.tutar, para: "TRY" }),
    kargo: () => ({ ucretsiz: g.tutar > 200 }),
    etiket: () => ({ isim: g.ad.toUpperCase() })
  }[islem];
  return f ? { ok: true, gozlenen: f(), kanit: { yontem: "test", islem } } : { ok: false, hata: "işlem yok", kanit: null };
}
