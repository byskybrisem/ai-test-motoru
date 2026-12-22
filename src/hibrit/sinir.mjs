// Modelden bağımsız, deterministik sınır testi üreticisi.
// Girdi: projenin sözleşmesinden yazılmış bildirimsel bir şartname (spec) ve isteğe bağlı olarak kaynak koddan
// çıkarılan eşik adayları (ast-esik.mjs). Çıktı: kategori ve kapsam hücresi etiketli senaryolar.
// Üretici beklenen sonucu BİLMEZ; doğru/yanlış kararını bağımsız kural (oracle) verir.
//
// Şartname biçimi (özet):
// { islemler: {
//     "<islem>": { parametreler: { ad: { tur: "sayi"|"zaman"|"metin"|"enum"|"bool", ... } }, temel: {...} , metamorfik?: [...] },
//     "<islem>": { durumMakinesi: { durumlar: { ad: [adimlar] }, olaylar: [{ olay, ...ek }], zamanEsikleri: [{ ad, durum, esikMs }], pencereler?: [{ ad, esikMs }] } }
// } }

const SN = 1000, DK = 60 * SN, SA = 60 * DK;
const iso = (ms) => new Date(ms).toISOString().replace(".000Z", "Z");
const kopya = (x) => structuredClone(x);

function hucreler(islem, kat, alt) { return `${islem}|${kat}|${alt}`; }

// --- sayısal ve zamansal parametreler ---
function sayiDegerleri(p) {
  const d = [];
  const eps = p.adim ?? 1;
  for (const e of p.esikler || []) d.push({ v: e - eps, kat: "esik_alti", alt: String(e) }, { v: e, kat: "esik_esit", alt: String(e) }, { v: e + eps, kat: "esik_ustu", alt: String(e) });
  if (p.min != null) d.push({ v: p.min, kat: "uc", alt: "min" });
  if (p.max != null) d.push({ v: p.max, kat: "uc", alt: "max" });
  if (p.tasma !== false) d.push({ v: Number.MAX_SAFE_INTEGER, kat: "tasma", alt: "max_safe" });
  if (p.sifir !== false) d.push({ v: 0, kat: "uc", alt: "sifir" });
  return d;
}

function zamanDegerleri(p, temel, tz) {
  // goreli: başka bir parametreye göre fark eşikleri (ms). Yoksa takvim uçları.
  const d = [];
  if (p.goreli && temel[p.goreli] != null) {
    const b = Date.parse(temel[p.goreli]);
    for (const e of p.farkEsikleriMs || []) {
      d.push({ v: iso(b + e - SN), kat: "esik_alti", alt: `${p.goreli}+${e}` }, { v: iso(b + e), kat: "esik_esit", alt: `${p.goreli}+${e}` }, { v: iso(b + e + SN), kat: "esik_ustu", alt: `${p.goreli}+${e}` });
    }
    d.push({ v: iso(b - SN), kat: "gecmis", alt: p.goreli });
  }
  for (const t of ["2027-12-31T20:59:00Z", "2028-02-29T09:00:00Z", "2027-03-31T21:30:00Z", "2027-01-04T21:00:00Z"]) d.push({ v: t, kat: "takvim_ucu", alt: t.slice(5, 16) });
  return d;
}

// Tarih-saat metni deseni: GG.AA.YYYY SS:DD gibi. Desen bileşenlerinden geçerli ve geçersiz metin üretir.
function metinDegerleri(p) {
  if (p.desen !== "GG.AA.YYYY SS:DD") return (p.ornekler || []).map((v) => ({ v, kat: "ornek", alt: v }));
  const m = (g, a, y, s, d) => `${String(g).padStart(2, "0")}.${String(a).padStart(2, "0")}.${y} ${String(s).padStart(2, "0")}:${String(d).padStart(2, "0")}`;
  return [
    { v: m(8, 1, 2027, 18, 30), kat: "gecerli", alt: "ornek" },
    { v: m(31, 12, 2027, 23, 59), kat: "esik_esit", alt: "gun_sonu" },
    { v: m(1, 1, 2027, 0, 0), kat: "esik_esit", alt: "gun_basi" },
    { v: m(29, 2, 2028, 9, 0), kat: "takvim_ucu", alt: "artik_yil" },
    { v: m(29, 2, 2027, 9, 0), kat: "gecersiz", alt: "artik_olmayan" },
    { v: m(31, 4, 2027, 9, 0), kat: "gecersiz", alt: "30_gunluk_ay" },
    { v: m(8, 13, 2027, 9, 0), kat: "gecersiz", alt: "ay_ustu" },
    { v: m(0, 1, 2027, 9, 0), kat: "gecersiz", alt: "gun_alti" },
    { v: m(8, 1, 2027, 24, 0), kat: "gecersiz", alt: "saat_esit_24" },
    { v: m(8, 1, 2027, 23, 60), kat: "gecersiz", alt: "dakika_60" },
    { v: "8.1.2027 9:00", kat: "bicim", alt: "sifirsiz" },
    { v: "2027-01-08 09:00", kat: "bicim", alt: "iso" },
    { v: " 08.01.2027 09:00 ", kat: "bicim", alt: "bosluk" },
    { v: "", kat: "bos", alt: "bos" }
  ];
}

function paramDegerleri(ad, p, temel, tz) {
  let d = [];
  if (p.tur === "sayi") d = sayiDegerleri(p);
  else if (p.tur === "zaman") d = zamanDegerleri(p, temel, tz);
  else if (p.tur === "metin") d = metinDegerleri(p);
  else if (p.tur === "enum") d = p.degerler.map((v) => ({ v, kat: "enum", alt: String(v) }));
  else if (p.tur === "bool") d = [{ v: true, kat: "enum", alt: "true" }, { v: false, kat: "enum", alt: "false" }];
  else if (p.tur === "metin_anahtar") d = (p.degerler || []).map((v) => ({ v, kat: "anahtar", alt: String(v) }));
  if (p.nullable) d.push({ v: null, kat: "null", alt: "null" });
  return d.map((x) => ({ ...x, param: ad }));
}

function parametreliIslem(islem, t, ekEsikler) {
  const out = [];
  const temel = t.temel || {};
  // AST'den gelen eşikleri ilgili parametrelere ekle (aynı birimde)
  const params = kopya(t.parametreler);
  for (const [ad, p] of Object.entries(params)) {
    for (const e of ekEsikler) {
      if (p.tur === "zaman" && p.goreli && e.birim === "ms" && (p.farkEsikleriMs || []).some((f) => Math.abs(f - e.deger) <= 10 * DK && f !== e.deger)) p.farkEsikleriMs = [...new Set([...(p.farkEsikleriMs || []), e.deger])];
    }
  }
  // Tek parametre değişimi (diğerleri temel)
  for (const [ad, p] of Object.entries(params)) {
    for (const d of paramDegerleri(ad, p, temel, t.tz)) {
      out.push({ islem, ad: `${ad}:${d.kat}:${d.alt}`, kategori: d.kat, hucre: hucreler(islem, d.kat, `${ad}:${d.alt}`), girdi: { ...temel, [ad]: d.v } });
    }
  }
  // İkili kombinasyon: enum/bool/nullable parametreler (her çiftin her değer ikilisi)
  const kombi = Object.entries(params).filter(([, p]) => p.tur === "enum" || p.tur === "bool" || p.nullable || p.kombinasyon || (p.esikler || []).length || p.goreli);
  for (let i = 0; i < kombi.length; i++) for (let j = i + 1; j < kombi.length; j++) {
    const [a, pa] = kombi[i], [b, pb] = kombi[j];
    const va = paramDegerleri(a, pa, temel, t.tz).filter((x) => ["enum", "null", "esik_alti", "esik_ustu"].includes(x.kat)).slice(0, 4);
    const vb = paramDegerleri(b, pb, temel, t.tz).filter((x) => ["enum", "null", "esik_alti", "esik_ustu"].includes(x.kat)).slice(0, 4);
    for (const x of va) for (const y of vb) out.push({ islem, ad: `${a}=${x.alt}&${b}=${y.alt}`, kategori: "kombinasyon", hucre: hucreler(islem, "kombinasyon", `${a}x${b}`), girdi: { ...temel, [a]: x.v, [b]: y.v } });
  }
  // Metamorfik ilişkiler: aynı senaryonun dönüştürülmüş eşi; ilişkiyi şartname tanımlar
  for (const m of t.metamorfik || []) {
    out.push({ islem, ad: `metamorfik:${m.ad}`, kategori: "metamorfik", hucre: hucreler(islem, "metamorfik", m.ad), girdi: temel, metamorfik: m.ad });
  }
  return out;
}

function durumMakinesiIslem(islem, dm, ekEsikler) {
  const out = [];
  const durum = { durum: true };
  // Her durumdan her olay (durum geçiş tablosu)
  for (const [dad, onEk] of Object.entries(dm.durumlar)) {
    for (const o of dm.olaylar) {
      out.push({ islem, ad: `${dad} + ${o.olay}${o.notification_type ? ":" + o.notification_type : ""}`, kategori: "gecis", hucre: hucreler(islem, "gecis", `${dad}>${o.olay}${o.notification_type ? ":" + o.notification_type : ""}`), girdi: { adimlar: [...kopya(onEk), kopya(o), durum] } });
    }
  }
  // Zamanlı geçişler: eşiğin altı/eşiti/üstü; koddan gelen yakın eşikler de eklenir
  for (const z of dm.zamanEsikleri) {
    const esikler = new Set([z.esikMs]);
    for (const e of ekEsikler) if (e.birim === "ms" && e.deger !== z.esikMs && Math.abs(e.deger - z.esikMs) <= Math.max(10 * DK, z.esikMs * 0.05)) esikler.add(e.deger);
    for (const es of esikler) {
      const kaynak = es === z.esikMs ? "sozlesme" : "kod";
      for (const [kat, fark] of [["esik_alti", -SN], ["esik_esit", 0], ["esik_ustu", SN]]) {
        out.push({ islem, ad: `${z.ad} ${kat} (${kaynak} ${es} ms)`, kategori: kat, hucre: hucreler(islem, kat, `${z.ad}@${kaynak}`), girdi: { adimlar: [...kopya(dm.durumlar[z.durum]), { bekle_sn: (es + fark) / SN }, durum] } });
      }
    }
  }
  // Pencereler (ör. 5 saatlik): olay, bekle(eşik±), olay, ölç
  for (const p of dm.pencereler || []) {
    for (const [kat, fark] of [["esik_alti", -DK], ["esik_ustu", DK]]) {
      out.push({ islem, ad: `${p.ad} ${kat}`, kategori: kat, hucre: hucreler(islem, kat, p.ad), girdi: { adimlar: [kopya(dm.olaylar[0]), { bekle_sn: (p.esikMs + fark) / SN }, kopya(dm.olaylar[0]), durum] } });
    }
    // İlk etkinlik her olay türüyle (pencereyi her olay açmalı mı?)
    for (const o of dm.olaylar) out.push({ islem, ad: `${p.ad} ilk etkinlik ${o.olay}`, kategori: "gecis", hucre: hucreler(islem, "pencere_ilk", `${p.ad}:${o.olay}`), girdi: { adimlar: [kopya(o), { bekle_dk: 1 }, durum] } });
  }
  // Sıra: iki olayın iki sırası
  const ilk = dm.olaylar.slice(0, 4);
  for (let i = 0; i < ilk.length; i++) for (let j = 0; j < ilk.length; j++) if (i !== j)
    out.push({ islem, ad: `sira ${ilk[i].olay}>${ilk[j].olay}`, kategori: "sira", hucre: hucreler(islem, "sira", `${ilk[i].olay}>${ilk[j].olay}`), girdi: { adimlar: [kopya(ilk[i]), kopya(ilk[j]), durum] } });
  return out;
}

export function sinirTestleriUret(spec, { astEsikleri = [] } = {}) {
  const out = [];
  for (const [islem, t] of Object.entries(spec.islemler)) {
    const ek = astEsikleri.filter((e) => !t.dosya || e.dosya.endsWith(t.dosya));
    if (t.durumMakinesi) out.push(...durumMakinesiIslem(islem, t.durumMakinesi, ek));
    else if (t.parametreler) out.push(...parametreliIslem(islem, t, ek));
    for (const s of t.sabitSenaryolar || []) out.push({ islem, kategori: s.kategori || "ornek", hucre: hucreler(islem, s.kategori || "ornek", s.ad), ...s });
  }
  // Tekrar eleme
  const gor = new Set();
  return out.filter((s) => { const k = s.islem + "\u0000" + JSON.stringify(s.girdi) + (s.metamorfik || ""); if (gor.has(k)) return false; gor.add(k); return true; });
}

// Kapsam: şartnamenin tanımladığı hücrelerden kaçına en az bir senaryo dokundu.
export function kapsam(senaryolar, tumHucreler) {
  const dokunulan = new Set(senaryolar.map((s) => s.hucre).filter(Boolean));
  const toplam = new Set(tumHucreler);
  const ortak = [...toplam].filter((h) => dokunulan.has(h));
  return { toplamHucre: toplam.size, kapsanan: ortak.length, oran: toplam.size ? Math.round((ortak.length / toplam.size) * 1000) / 1000 : null, eksik: [...toplam].filter((h) => !dokunulan.has(h)) };
}
export const tumHucreleriCikar = (spec, opts) => [...new Set(sinirTestleriUret(spec, opts).map((s) => s.hucre))];

// Toplam bekleme sınırı: şartname vermezse en büyük zaman eşiğinin 3 katı (en az 25 saat).
export const beklemeSiniri = (dm) => dm.enFazlaBeklemeSn || Math.max(90000, 3 * Math.max(0, ...(dm.zamanEsikleri || []).map((e) => Math.ceil(e.esikMs / 1000))));

// Şartnameden genel şema doğrulayıcı: AI önerilerini ve elle yazılmış senaryoları aynı kurallarla süzer.
export function specDogrulayici(spec) {
  const ISO = (x) => typeof x === "string" && !Number.isNaN(Date.parse(x));
  return (s) => {
    if (!s || typeof s !== "object") return "senaryo nesne değil";
    const t = spec.islemler[s.islem];
    if (!t) return "bilinmeyen işlem: " + s.islem;
    const g = s.girdi;
    if (!g || typeof g !== "object" || Array.isArray(g)) return "girdi nesne olmalı";
    if (t.durumMakinesi) {
      const dm = t.durumMakinesi, olaylar = new Set(dm.olaylar.map((o) => o.olay));
      if (!Array.isArray(g.adimlar) || !g.adimlar.length || g.adimlar.length > (dm.enFazlaAdim || 14)) return "adimlar 1-14 olmalı";
      let top = 0;
      for (const a of g.adimlar) {
        const k = Object.keys(a);
        if (a.olay != null) { if (!olaylar.has(a.olay)) return "bilinmeyen olay: " + a.olay; }
        else if (a.bekle_sn != null || a.bekle_dk != null) { const v = (+a.bekle_sn || 0) + (+a.bekle_dk || 0) * 60; if (!(v >= 0) || !Number.isFinite(v)) return "geçersiz bekleme"; top += v; }
        else if (a.durum === true && k.length === 1) {} else return "tanımsız adım";
      }
      if (top > beklemeSiniri(dm)) return "toplam bekleme çok uzun";
      if (!g.adimlar.some((a) => a.durum)) return "durum ölçümü yok";
      return null;
    }
    const tanimli = new Set(Object.keys(t.parametreler || {}));
    for (const k of Object.keys(g)) if (!tanimli.has(k) && !(t.temel && k in t.temel)) return k + " şartnamede yok";
    for (const [ad, p0] of Object.entries(t.parametreler || {})) {
      const p = p0.tur === "sayi" ? { ...(spec.sayiVarsayilan || {}), ...p0 } : p0;
      const v = g[ad];
      // null ile undefined ayrı: undefined = alan yok (zorunluysa geçersiz), null = açık boş değer (nullable değilse geçersiz)
      if (v === undefined) { if (p.zorunlu) return ad + " eksik"; continue; }
      if (v === null) { if (!p.nullable) return ad + " null olamaz"; continue; }
      if (p.tur === "zaman" && !ISO(v)) return ad + " ISO tarih olmalı";
      if (p.tur === "sayi") {
        if (typeof v !== "number" || !Number.isFinite(v)) return ad + " sayı olmalı";
        if (p.tamsayi && !Number.isInteger(v)) return ad + " tamsayı olmalı";
        if (p.min != null && v < p.min) return ad + " alt sınırın altında";
        if (p.max != null && v > p.max) return ad + " üst sınırın üstünde";
      }
      if (p.tur === "enum" && !p.degerler.includes(v)) return ad + " izinli değer değil";
      if (p.tur === "metin" && typeof v !== "string") return ad + " metin olmalı";
      if (p.tur === "bool" && typeof v !== "boolean") return ad + " bool olmalı";
    }
    // İlişkisel önkoşul (ör. geçerli aralık başlangıç <= bitiş): sözleşme dışı girdi hata sayılmaz, hiç çalıştırılmaz.
    if (typeof t.onkosul === "function") { try { const o = t.onkosul({ ...(t.temel || {}), ...g }); if (o !== true && o !== undefined && o !== null) return "önkoşul: " + (typeof o === "string" ? o : "sağlanmıyor"); } catch (e) { return "önkoşul hesaplanamadı: " + e.message; } }
    return null;
  };
}

// AI istemi için işlem şemasının kısa anlatımı
export function specSemaMetni(spec, islem) {
  const t = spec.islemler[islem];
  if (t.durumMakinesi) return `girdi={"adimlar":[{"olay":<${t.durumMakinesi.olaylar.map((o) => o.olay + (o.notification_type ? "(notification_type=" + o.notification_type + ")" : "")).join("|")}>} | {"bekle_sn":sayı} | {"bekle_dk":sayı} | {"durum":true}]} (en az bir {"durum":true})`;
  return "girdi={" + Object.entries(t.parametreler).map(([a, p]) => `"${a}":${p.tur === "enum" ? p.degerler.map((x) => JSON.stringify(x)).join("|") : p.tur === "zaman" ? "ISO tarih" : p.tur}${p.nullable ? "|null" : ""}`).join(", ") + "}";
}

// Şartnameden JSON şeması: yerel modelin çıktısını sözdizimsel olarak kısıtlamak için (response_format).
// Anlamsal doğrulama yine specDogrulayici'de; şema yalnız biçimi zorlar.
export function specJsonSema(spec, islem, adet = 4) {
  const t = spec.islemler[islem];
  let girdi;
  if (t.durumMakinesi) {
    const dm = t.durumMakinesi;
    girdi = { type: "object", properties: { adimlar: { type: "array", minItems: 2, maxItems: dm.enFazlaAdim || 14, items: { anyOf: [
      { type: "object", properties: { olay: { enum: dm.olaylar.map((o) => o.olay) } }, required: ["olay"], additionalProperties: false },
      { type: "object", properties: { bekle_sn: { type: "integer", minimum: 0, maximum: beklemeSiniri(dm) } }, required: ["bekle_sn"], additionalProperties: false },
      { type: "object", properties: { bekle_dk: { type: "integer", minimum: 0, maximum: Math.floor(beklemeSiniri(dm) / 60) } }, required: ["bekle_dk"], additionalProperties: false },
      { type: "object", properties: { durum: { enum: [true] } }, required: ["durum"], additionalProperties: false }
    ] } } }, required: ["adimlar"], additionalProperties: false };
  } else {
    const props = {}, req = [];
    for (const [ad, p] of Object.entries(t.parametreler || {})) {
      let sc = p.tur === "enum" ? { enum: p.degerler } : p.tur === "sayi" ? { type: "number" } : p.tur === "bool" ? { type: "boolean" } : { type: "string" };
      if (p.nullable) sc = { anyOf: [sc, { type: "null" }] };
      props[ad] = sc; if (p.zorunlu) req.push(ad);
    }
    girdi = { type: "object", properties: props, required: req, additionalProperties: false };
  }
  const oge = { type: "object", properties: { islem: { enum: [islem] }, ad: { type: "string" }, hipotez: { type: "string" }, risk: { type: "string" }, hucre: { type: "string" }, girdi },
    required: ["islem", "ad", "hipotez", "hucre", "girdi"], additionalProperties: false };
  return { type: "object", properties: { senaryolar: { type: "array", minItems: 1, maxItems: adet, items: oge } }, required: ["senaryolar"], additionalProperties: false };
}
