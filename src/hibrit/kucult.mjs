// Minimal karşı örnek: aynı belirtiyi koruyarak girdiyi açgözlü biçimde küçültür (adım silme, beklemeyi eşiğe çekme,
// parametreyi temel değere döndürme). Ayrıca küçültülmüş tetikleyicinin soyut yapısını verir; aynı belirtide farklı
// minimal yapılar "ayrı kök adayı" kanıtıdır (hata maskelerini ayırmak için).
export async function kucult(spec, s, ayniBelirti, { enFazlaDeneme = 80, gecerli = null } = {}) {
  const t = spec.islemler[s.islem];
  let en = structuredClone(s.girdi), deneme = 0;
  // Küçültme adayı önce doğrulanır: geçersiz (sözleşme dışı) girdiye küçülme yapılmaz.
  const dene = async (g) => { if (deneme >= enFazlaDeneme) return false; if (gecerli && gecerli({ ...s, girdi: g })) return false; deneme++; return ayniBelirti({ ...s, girdi: g }); };
  if (t.durumMakinesi) {
    let degisti = true;
    while (degisti && deneme < enFazlaDeneme) {
      degisti = false;
      for (let i = 0; i < en.adimlar.length; i++) {
        const a = en.adimlar.filter((_, k) => k !== i);
        if (!a.some((x) => x.durum)) continue;
        if (await dene({ adimlar: a })) { en = { adimlar: a }; degisti = true; break; }
      }
    }
    // ardışık beklemeleri birleştir (yapıyı sadeleştirir, davranışı korursa)
    const birlesik = []; for (const a of en.adimlar) { const s2 = (x) => (+x.bekle_sn || 0) + (+x.bekle_dk || 0) * 60; const son = birlesik[birlesik.length - 1]; if (son && (son.bekle_sn != null || son.bekle_dk != null) && (a.bekle_sn != null || a.bekle_dk != null)) birlesik[birlesik.length - 1] = { bekle_sn: s2(son) + s2(a) }; else birlesik.push({ ...a }); }
    if (birlesik.length < en.adimlar.length && (await dene({ adimlar: birlesik }))) en = { adimlar: birlesik };
  } else if (t.temel) {
    for (const ad of Object.keys(t.parametreler || {})) {
      if (en[ad] === t.temel[ad] || !(ad in t.temel)) continue;
      const g = { ...en, [ad]: t.temel[ad] };
      if (await dene(g)) en = g;
    }
  }
  return { girdi: en, deneme, yapi: soyutYapi(spec, { ...s, girdi: en }) };
}

// Soyut yapı: olay rolleri ve beklemelerin en yakın eşiğe göre konumu. Değer, isim, metin içermez.
export function soyutYapi(spec, s) {
  const t = spec.islemler[s.islem];
  if (t.durumMakinesi) {
    const dm = t.durumMakinesi, rol = Object.fromEntries(dm.olaylar.map((o) => [o.olay, o.rol || null]));
    const esikler = (dm.zamanEsikleri || []).map((e) => ({ rol: e.rol || null, sn: Math.round(e.esikMs / 1000) }));
    return (s.girdi.adimlar || []).map((a) => {
      if (a.olay) return { tur: "olay", rol: rol[a.olay] };
      if (a.durum) return { tur: "olcum" };
      const v = (+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60;
      const yakin = esikler.map((e) => ({ ...e, fark: v - e.sn })).sort((x, y) => Math.abs(x.fark) - Math.abs(y.fark))[0];
      if (!yakin || Math.abs(yakin.fark) > Math.max(60, yakin.sn * 0.05)) return { tur: "bekle", esikRol: null, ofset: v === 0 ? "sifir" : "serbest" };
      return { tur: "bekle", esikRol: yakin.rol, ofset: yakin.fark === 0 ? "esit" : yakin.fark < 0 ? "alti" : "ustu" };
    });
  }
  return [{ tur: "kategori", kategori: s.kategori || "ornek" }];
}
export const yapiAnahtari = (y) => JSON.stringify(y);
