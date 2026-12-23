// Deterministik, şartnameye duyarlı girdi mutasyonu ve kapsama yönlü mutasyon döngüsü.
// Mutasyon karar vermez; yalnız yeni girdi üretir. Karar yine bağımsız kuraldadır.
export function prng(tohum = 1) { let a = tohum >>> 0; return () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
const sec = (r, d) => d[Math.floor(r() * d.length)];
const SN = 1000;

function adimMutasyonlari(t, adimlar, r) {
  const dm = t.durumMakinesi, olaylar = dm.olaylar.map((o) => o.olay);
  const esiklerSn = [...new Set((dm.zamanEsikleri || []).map((e) => Math.round(e.esikMs / SN)))];
  const a = structuredClone(adimlar);
  const bekI = a.map((x, i) => (x.bekle_sn != null || x.bekle_dk != null ? i : -1)).filter((i) => i >= 0);
  const op = sec(r, ["esik_bekle", "olay_ekle", "adim_sil", "takas", "olcum_ekle", "bekle_bol"]);
  if (op === "esik_bekle" && esiklerSn.length) {
    const e = sec(r, esiklerSn), d = sec(r, [-1, 0, 1]);
    const yeni = { bekle_sn: Math.max(0, e + d) };
    if (bekI.length && r() < 0.6) a[sec(r, bekI)] = yeni; else a.splice(Math.floor(r() * a.length), 0, yeni);
  } else if (op === "olay_ekle") a.splice(Math.floor(r() * (a.length + 1)), 0, { olay: sec(r, olaylar) });
  else if (op === "adim_sil" && a.length > 2) { const i = Math.floor(r() * a.length); if (!a[i].durum || a.filter((x) => x.durum).length > 1) a.splice(i, 1); }
  else if (op === "takas" && a.length > 1) { const i = Math.floor(r() * (a.length - 1)); [a[i], a[i + 1]] = [a[i + 1], a[i]]; }
  else if (op === "olcum_ekle") a.splice(1 + Math.floor(r() * a.length), 0, { durum: true });
  else if (op === "bekle_bol" && bekI.length) { const i = sec(r, bekI); const v = (a[i].bekle_sn || 0) + (a[i].bekle_dk || 0) * 60; a.splice(i, 1, { bekle_sn: Math.floor(v / 2) }, { durum: true }, { bekle_sn: v - Math.floor(v / 2) }); }
  if (!a.some((x) => x.durum)) a.push({ durum: true });
  return { girdi: { adimlar: a.slice(0, dm.enFazlaAdim || 14) }, op };
}

function parametreMutasyonu(t, girdi, r, spec) {
  const g = structuredClone(girdi);
  const adlar = Object.keys(t.parametreler || {});
  if (!adlar.length) return { girdi: g, op: "yok" };
  const ad = sec(r, adlar), p = t.parametreler[ad], v = g[ad];
  let op;
  if (p.nullable && r() < 0.15) { g[ad] = null; op = ad + ":null"; }
  else if (p.tur === "sayi") {
    const tam = p.tamsayi || spec?.sayiVarsayilan?.tamsayi, enAz = p.min ?? spec?.sayiVarsayilan?.min, enCok = p.max ?? spec?.sayiVarsayilan?.max;
    const d = sec(r, tam ? [-1, 1, -2, 2] : [-1, 1, 0.5, -0.5]); const tab = typeof v === "number" ? v : (p.esikler || [1])[0]; const e = sec(r, [...(p.esikler || []), tab]);
    let x = sec(r, [tab + d, e + d, e, 0, -tab, tab * 2]);
    if (enAz != null) x = Math.max(enAz, x); if (enCok != null) x = Math.min(enCok, x); if (tam) x = Math.round(x);
    g[ad] = x; op = ad + ":sayi";
  }
  else if (p.tur === "zaman") { const tab = Date.parse(v ?? t.temel?.[ad] ?? "2027-01-01T00:00:00Z"); const d = sec(r, [SN, -SN, 3600 * SN, -3600 * SN, 86400 * SN, -86400 * SN, 30 * 86400 * SN]); g[ad] = new Date(tab + d).toISOString(); op = ad + ":zaman"; }
  else if (p.tur === "enum") { g[ad] = sec(r, p.degerler); op = ad + ":enum"; }
  else if (p.tur === "bool") { g[ad] = !v; op = ad + ":bool"; }
  else if (p.tur === "metin" && typeof v === "string") {
    const m = /^(\d{2})\.(\d{2})\.(\d{4}) (\d{2}):(\d{2})$/.exec(v);
    if (m) { const i = 1 + Math.floor(r() * 5); const p2 = m.slice(1); const uc = { 1: ["00", "28", "29", "30", "31", "32"], 2: ["00", "02", "12", "13"], 3: ["2024", "2027", "2100"], 4: ["00", "23", "24"], 5: ["00", "59", "60"] }[i]; p2[i - 1] = sec(r, uc); g[ad] = `${p2[0]}.${p2[1]}.${p2[2]} ${p2[3]}:${p2[4]}`; op = ad + ":takvim"; }
    else { g[ad] = sec(r, ["", v + " ", v.toUpperCase(), "toString", "__proto__"]); op = ad + ":metin"; }
  } else op = "yok";
  return { girdi: g, op };
}

export function mutasyonUret(spec, s, r) {
  const t = spec.islemler[s.islem];
  const { girdi, op } = t.durumMakinesi ? adimMutasyonlari(t, s.girdi.adimlar || [], r) : parametreMutasyonu(t, s.girdi, r, spec);
  return { islem: s.islem, ad: `mut(${s.ad}):${op}`, kategori: "mutasyon", hucre: `${s.islem}|mutasyon|${op}`, girdi, ebeveyn: s.ad, kaynak: (s.kaynak || "?") + "+mut" };
}

// Kapsama yönlü döngü. calistir(s) -> { kayit, yeniBlok:boolean, yeniBelirti:boolean }
// Adalet: korpus işlem başına ayrı tutulur ve işlemler sırayla (round-robin) mutasyona uğrar; böylece tek işleme yığılma olmaz.
// risk(islem) > 0 ise o işlem turda ek pay alır (ör. kapsanmamış blok sayısı). tikanma: art arda yeni blok/belirti getirmeyen deneme sayısı.
export async function kapsamaYonluMutasyon({ spec, tohumlar, calistir, dogrula, gorulen, butce = 100, tohum = 7, adimBasina = 2, risk = null, tikanmaEsigi = Infinity, tikaninca = null }) {
  const r = prng(tohum), ist = { denenen: 0, gecersiz: 0, tekrar: 0, yeniBlok: 0, yeniBelirti: 0, islemBasina: {}, tikanma: 0 };
  const korpus = new Map(); for (const s of tohumlar) { if (!korpus.has(s.islem)) korpus.set(s.islem, []); korpus.get(s.islem).push(s); }
  const sira = () => { const o = []; for (const k of korpus.keys()) { o.push(k); const ek = risk ? Math.min(2, Math.floor(risk(k) || 0)) : 0; for (let i = 0; i < ek; i++) o.push(k); } return o; };
  const imlec = new Map(); let bos = 0, tur = sira(), ti = 0, bosArdisik = 0;
  while (ist.denenen < butce && korpus.size) {
    if (ti >= tur.length) { tur = sira(); ti = 0; }
    const islem = tur[ti++]; const liste = korpus.get(islem); const i = imlec.get(islem) || 0; imlec.set(islem, i + 1);
    let s = liste[i % liste.length];
    for (let k = 0; k < adimBasina; k++) s = mutasyonUret(spec, s, r);
    if (dogrula(s)) { ist.gecersiz++; if (++bos > butce * 8) break; continue; }
    const key = s.islem + "\u0000" + JSON.stringify(s.girdi);
    if (gorulen.has(key)) { ist.tekrar++; if (++bos > butce * 8) break; continue; }
    gorulen.add(key); ist.denenen++; ist.islemBasina[islem] = (ist.islemBasina[islem] || 0) + 1;
    const sonuc = await calistir(s);
    if (sonuc.yeniBlok || sonuc.yeniBelirti) { liste.push(s); bosArdisik = 0; if (sonuc.yeniBlok) ist.yeniBlok++; if (sonuc.yeniBelirti) ist.yeniBelirti++; }
    else if (++bosArdisik >= tikanmaEsigi && tikaninca) { ist.tikanma++; bosArdisik = 0; const ek = await tikaninca(); for (const x of ek || []) { if (!korpus.has(x.islem)) korpus.set(x.islem, []); korpus.get(x.islem).push(x); } }
  }
  return ist;
}
