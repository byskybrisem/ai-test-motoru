// Oracle denetimi: yalnız belgeden çıkarılan özellikler + alan bağımsız değişmezler (çökme, belirlenimcilik, girdi değiştirmeme).
// Karar: "gecti" | "hata" | "belirsiz". Yalnız alternatif bir yoruma uyan çıktı hata DEĞİL belirsizdir.
import { degerlendir, yaz } from "./ifade.mjs";
const ac = (v) => (v && typeof v === "object" && v.__tur === "undefined" ? undefined : v);
const esit = (a, b) => typeof a === "number" && typeof b === "number" ? Math.abs(a - b) < 1e-9 : JSON.stringify(a) === JSON.stringify(b);
const YERLI = /Cannot read propert|is not a function|is not iterable|undefined is not|null is not|Cannot convert|Maximum call stack|Invalid array length|is not defined|Cannot destructure|is not a constructor/i;
const bolmeVar = (e) => e && ((e.t === "ikili" && e.o === "/") || bolmeVar(e.a) || bolmeVar(e.b) || (e.ar || []).some(bolmeVar));
const yuvarlamaIcinde = (e, ic = false) => e && ((e.t === "ikili" && e.o === "/" && !ic) ? false : e.t === "fonk" && ["floor", "ceil", "round"].includes(e.ad) ? e.ar.every((x) => yuvarlamaIcinde(x, true)) : ["a", "b"].every((k) => !e[k] || yuvarlamaIcinde(e[k], ic)) && (e.ar || []).every((x) => yuvarlamaIcinde(x, ic)));
function beklenenEsitlik(o, g) {
  for (const k of o.sifirKurallari || []) if (g[k.param] === 0) return { v: k.deger, alt: [] };
  if (o.kosulIfade && !degerlendir(o.kosulIfade, g)) return o.aksiIfade ? { v: degerlendir(o.aksiIfade, g), alt: [] } : o.aksi !== undefined ? { v: o.aksi, alt: [] } : { atla: true };
  let v = degerlendir(o.ifade, g);
  if (o.tabanSifir) v = Math.max(0, v);
  if (o.tavan !== null && o.tavan !== undefined) v = Math.min(o.tavan, v);
  const alt = [];
  if (bolmeVar(o.ifade) && !Number.isInteger(v)) alt.push(Math.floor(v), Math.ceil(v), Math.sign(v) * Math.floor(Math.abs(v) + 0.5));
  if (/round\(/.test(o.metin)) alt.push(degerlendir(o.ifade, g, { round: "js" }));
  return { v, alt };
}
export function denetle(s, g, r) {
  const sonuc = [];
  const ekle = (tur, karar, ek) => sonuc.push({ tur, karar, ...ek });
  if (!r) return [{ tur: "yurutme", karar: "belirsiz", neden: "sonuç yok" }];
  if (r.yuklemeHatasi) return [{ tur: "yukleme", karar: "belirsiz", neden: r.yuklemeHatasi }];
  if (r.zamanAsimi || r.cokme) return [{ tur: "zamanAsimi", karar: "belirsiz", neden: r.zamanAsimi ? "zaman aşımı (sonsuz döngü olabilir)" : "işçi süreç çöktü", stderr: r.stderr }];
  if (r.firlatti) {
    const yerli = YERLI.test(r.firlatti.mesaj) && ["TypeError", "ReferenceError", "RangeError"].includes(r.firlatti.ad);
    ekle("saglamlik", yerli ? "hata" : "belirsiz", { gozlenen: r.firlatti, neden: yerli ? "belgeye göre geçerli girdide çalışma zamanı hatası (yerleşik hata türü)" : "geçerli görünen girdide bilinçli hata fırlattı; belgede bu durum yok" });
    return sonuc;
  }
  const obs = ac(r.donus);
  for (const o of s.ozellikler) {
    try {
      if (o.tur === "esitlik") {
        let b; try { b = beklenenEsitlik(o, g); } catch (e) { ekle(o.tur, "belirsiz", { neden: "formül bu girdide hesaplanamadı: " + e.message, ozellik: o.metin, kaynak: o.kaynak }); continue; }
        if (b.atla) continue;
        if (typeof obs !== "number" && typeof b.v === "number") { ekle(o.tur, "hata", { beklenen: b.v, gozlenen: obs ?? null, ozellik: o.metin, kaynak: o.kaynak, neden: "sayı beklenirken başka tür" }); continue; }
        if (esit(obs, b.v)) ekle(o.tur, "gecti", {});
        else if (b.alt.some((x) => esit(obs, x))) ekle(o.tur, "belirsiz", { beklenen: b.v, gozlenen: obs, neden: "yalnız yuvarlama yorumu farkı", ozellik: o.metin, kaynak: o.kaynak });
        else ekle(o.tur, "hata", { beklenen: b.v, gozlenen: obs, ozellik: o.metin + (o.tabanSifir ? " (sıfırda kesilir)" : "") + (o.tavan != null ? ` (en fazla ${o.tavan})` : ""), kaynak: o.kaynak });
      } else if (o.tur === "kosul") {
        const b = degerlendir(o.ifade, g);
        if (typeof obs !== "boolean") ekle(o.tur, "hata", { beklenen: b, gozlenen: obs, ozellik: o.metin, kaynak: o.kaynak, neden: "boolean beklenirken başka tür" });
        else ekle(o.tur, obs === b ? "gecti" : "hata", obs === b ? {} : { beklenen: b, gozlenen: obs, ozellik: o.metin, kaynak: o.kaynak });
      } else if (o.tur === "donusTipi") {
        const tur = r.tur === "number" ? "number" : r.tur; const izin = o.tipler.map((x) => (x === "integer" ? "number" : x));
        const tamam = izin.includes(tur) || (izin.includes("object") && tur === "array" && false);
        ekle(o.tur, tamam ? "gecti" : "hata", tamam ? {} : { beklenen: izin.join(" | "), gozlenen: tur, gozlenenDeger: obs, kaynak: o.kaynak });
      } else if (o.tur === "negatifDegil") { if (typeof obs === "number") ekle(o.tur, obs >= 0 ? "gecti" : "hata", obs >= 0 ? {} : { beklenen: ">= 0", gozlenen: obs, kaynak: o.kaynak }); }
      else if (o.tur === "ustSinir") { if (typeof obs === "number") ekle(o.tur, obs <= o.deger ? "gecti" : "hata", obs <= o.deger ? {} : { beklenen: "<= " + o.deger, gozlenen: obs, kaynak: o.kaynak }); }
      else if (o.tur === "sifirKurali") { if (g[o.param] === 0) ekle(o.tur, esit(obs, o.deger) ? "gecti" : "hata", esit(obs, o.deger) ? {} : { beklenen: o.deger, gozlenen: obs, ozellik: `${o.param} = 0 → ${o.deger}`, kaynak: o.kaynak }); }
      else if (o.tur === "enAzUzunluk") { if (typeof obs === "string") { const n = o.param ? g[o.param] : o.deger; const ok = obs.length >= n; ekle(o.tur, ok ? "gecti" : "hata", ok ? {} : { beklenen: `uzunluk >= ${n}`, gozlenen: obs, kaynak: o.kaynak }); } }
      else if (o.tur === "sirali") { if (Array.isArray(obs) && obs.every((x) => typeof x === typeof obs[0] && (typeof x === "string" || typeof x === "number"))) { const ok = obs.every((x, i) => i === 0 || (o.yon > 0 ? obs[i - 1] <= x : obs[i - 1] >= x)); ekle(o.tur, ok ? "gecti" : "hata", ok ? {} : { beklenen: o.yon > 0 ? "artan sıralı" : "azalan sıralı", gozlenen: obs, kaynak: o.kaynak }); } }
      else if (o.tur === "bosKurali") { if ((Array.isArray(g[o.param]) || typeof g[o.param] === "string") && g[o.param].length === 0) ekle(o.tur, esit(obs, o.deger) ? "gecti" : "hata", esit(obs, o.deger) ? {} : { beklenen: o.deger, gozlenen: obs, ozellik: `boş ${o.param} → ${o.deger}`, kaynak: o.kaynak }); }
      else if (o.tur === "benzersiz") { if (Array.isArray(obs)) { const ok = new Set(obs.map((x) => JSON.stringify(x))).size === obs.length; ekle(o.tur, ok ? "gecti" : "hata", ok ? {} : { beklenen: "tekrarsız liste", gozlenen: obs, kaynak: o.kaynak }); } }
      else if (o.tur === "degistirmez") ekle(o.tur, r.degisti ? "hata" : "gecti", r.degisti ? { beklenen: "girdi değişmemeli", gozlenen: "girdi nesnesi/dizisi değiştirildi", kaynak: o.kaynak } : {});
      else if (o.tur === "belirlenimci") { const b2 = r.ikinci; const ok = b2 && !b2.firlatti && esit(JSON.stringify(b2.donus), JSON.stringify(r.donus)); ekle(o.tur, ok ? "gecti" : "hata", ok ? {} : { beklenen: r.donus, gozlenen: b2?.donus ?? b2?.firlatti, neden: "aynı girdi iki kez farklı sonuç", kaynak: o.kaynak }); }
    } catch (e) { ekle(o.tur, "belirsiz", { neden: "denetim hesaplanamadı: " + e.message }); }
  }
  if (!sonuc.length) ekle("calisti", "gecti", {});
  return sonuc;
}
