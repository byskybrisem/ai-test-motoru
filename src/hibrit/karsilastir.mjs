// Hibrit iş mantığı testi: bağımsız kuralın beklediği değerle uygulamanın gözlenen çıktısını karşılaştırır.
// Karar yalnız buradadır; öneri katmanı (AI veya fixture) hiçbir zaman doğru/yanlış demez.
// Sonuç: "gecti" | "hata" | "belirsiz". Kanıt yetersizse belirsiz.

const nesneMi = (x) => x !== null && typeof x === "object" && !Array.isArray(x);

// Beklenen'deki alanlar gözlenende aynı mı? Gözlenendeki fazla alanlar yok sayılır (sözleşme onlardan söz etmiyor).
export function kismiEsit(gozlenen, beklenen, { sirasiz = false } = {}) {
  if (Array.isArray(beklenen)) {
    if (!Array.isArray(gozlenen) || gozlenen.length !== beklenen.length) return false;
    if (sirasiz) {
      const kalan = [...gozlenen];
      return beklenen.every((b) => { const i = kalan.findIndex((g) => kismiEsit(g, b)); if (i < 0) return false; kalan.splice(i, 1); return true; });
    }
    return beklenen.every((b, i) => kismiEsit(gozlenen[i], b));
  }
  if (nesneMi(beklenen)) {
    if (!nesneMi(gozlenen)) return false;
    return Object.keys(beklenen).every((k) => kismiEsit(gozlenen[k], beklenen[k], { sirasiz }));
  }
  if (typeof beklenen === "number" && typeof gozlenen === "number") return Math.abs(beklenen - gozlenen) < 1e-9;
  return Object.is(beklenen, gozlenen);
}

export const belirsizMi = (x) => nesneMi(x) && x.__belirsiz === true;

// kural: { kaynak, beklenen(girdi), sirasiz?, karsilastir?(g,b), donustur?(g), semaVarsayimi?: metin | (girdi, beklenen) => metin|null }
// semaVarsayimi yalnız girdi o varsayımı gerçekten kullanıyorsa uyuşmazlığı "belirsiz"e çevirir.
// yakalama: { ok:true, gozlenen, kanit } | { ok:false, hata, kanit }
export function degerlendir(kural, girdi, yakalama) {
  const temel = { kuralKaynagi: kural.kaynak, girdi };
  if (!yakalama?.ok) return { ...temel, sonuc: "belirsiz", neden: "Uygulamanın çıktısı yakalanamadı: " + (yakalama?.hata || "bilinmiyor"), kanit: yakalama?.kanit ?? null };
  let beklenen;
  try { beklenen = kural.beklenen(girdi); }
  catch (e) { return { ...temel, sonuc: "belirsiz", neden: "Kural bu girdiyi hesaplayamadı: " + e.message, gozlenen: yakalama.gozlenen, kanit: yakalama.kanit }; }
  const g = kural.donustur ? kural.donustur(yakalama.gozlenen) : yakalama.gozlenen;
  const esit = (b) => (kural.karsilastir ? kural.karsilastir(g, b) : kismiEsit(g, b, { sirasiz: kural.sirasiz }));
  const ortak = { ...temel, gozlenen: yakalama.gozlenen, kanit: yakalama.kanit };
  // altKural: aynı kural kaynağındaki farklı ihlalleri birleştirmede ayırmak için (ör. hangi geçiş bozuk).
  if (typeof kural.altKural === "function") { try { ortak.altKural = kural.altKural(girdi, g); } catch {} }
  if (belirsizMi(beklenen)) {
    if (esit(beklenen.birincil)) return { ...ortak, sonuc: "gecti", beklenen: beklenen.birincil, not: "birincil yorumla eşleşti" };
    if (esit(beklenen.alternatif)) return { ...ortak, sonuc: "belirsiz", beklenen, neden: "Yalnız alternatif yorumla eşleşti: " + beklenen.neden };
    return { ...ortak, sonuc: "hata", beklenen, not: "İki yorumla da eşleşmedi" };
  }
  if (esit(beklenen)) return { ...ortak, sonuc: "gecti", beklenen };
  const varsayim = typeof kural.semaVarsayimi === "function" ? kural.semaVarsayimi(girdi, beklenen) : kural.semaVarsayimi;
  if (varsayim) return { ...ortak, sonuc: "belirsiz", beklenen, neden: "Uyuşmazlık bir şema varsayımına dayanıyor: " + varsayim };
  return { ...ortak, sonuc: "hata", beklenen };
}

export function ozet(bulgular) {
  const say = (s) => bulgular.filter((b) => b.sonuc === s).length;
  return { toplam: bulgular.length, hata: say("hata"), belirsiz: say("belirsiz"), gecti: say("gecti") };
}

// Aynı işlem ve aynı kural kaynağından gelen hata/belirsiz bulguları tek bulguda birleştirir.
// Temsilci ilk bulgudur; diğer girdiler "tekrarlar" altında tekrar üretim kanıtı olarak kalır.
export function birlestir(bulgular) {
  const gruplar = new Map(), sira = [];
  for (const b of bulgular) {
    if (b.sonuc === "gecti") continue;
    const k = [b.sonuc, b.islem, b.kuralKaynagi || "", b.altKural || ""].join("\u0000");
    if (!gruplar.has(k)) { gruplar.set(k, { ...b, tekrarSayisi: 1, tekrarlar: [] }); sira.push(k); }
    else { const g = gruplar.get(k); g.tekrarSayisi++; g.tekrarlar.push({ no: b.no, senaryo: b.senaryo, girdi: b.girdi, beklenen: b.beklenen, gozlenen: b.gozlenen }); }
  }
  return sira.map((k) => gruplar.get(k));
}
