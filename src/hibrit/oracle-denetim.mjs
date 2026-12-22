// Oracle denetimi: bir "hata" kararının kanıtını sınar; yanlış alarmı kanıtsız susturmaz, ayrı listeye koyar.
// Denetimler: önkoşul, oracle iç tutarlılığı (metamorfik ilişki altında beklenen değişmemeli), uygulamanın
// metamorfik ilişkiyi bozması, süreç saat dilimine bağımlılık, temiz/sentetik eşte de alarm, kaynak-şartname
// farkı (koddaki sabit veya metin şartnamede yok), sürüm uyuşmazlığı.
import { kismiEsit } from "./karsilastir.mjs";
const TZLER = ["UTC", "America/New_York", "Asia/Tokyo"];

export function kaynakSartnameFarki(spec, esikler = [], kosullar = { stringler: [] }) {
  const notlar = [];
  for (const [islem, t] of Object.entries(spec.islemler)) {
    const dosyaUyar = (d) => !t.dosya || d.endsWith(t.dosya);
    for (const e of t.durumMakinesi?.zamanEsikleri || []) {
      const yakin = esikler.filter((x) => dosyaUyar(x.dosya) && x.birim === "ms" && x.deger !== e.esikMs && Math.abs(x.deger - e.esikMs) <= Math.max(60000, e.esikMs * 0.05));
      for (const y of yakin) notlar.push({ islem, tur: "sabit_farki", sartname: e.esikMs, kod: y.deger, esik: e.ad, satir: y.satir ?? null });
    }
  }
  // Kodda karşılaştırılan metin sabiti şartnamenin hiçbir değer/durum/olay listesinde yoksa (bir kez not edilir)
  const bilinen = new Set();
  for (const t of Object.values(spec.islemler)) {
    for (const p of Object.values(t.parametreler || {})) for (const d of p.degerler || []) bilinen.add(d);
    for (const d of Object.keys(t.durumMakinesi?.durumlar || {})) bilinen.add(d);
    for (const o of t.durumMakinesi?.olaylar || []) bilinen.add(o.olay);
    for (const s of t.sabitSenaryolar || []) for (const v of Object.values(s.girdi || {})) if (typeof v === "string") bilinen.add(v);
  }
  const gor = new Set();
  for (const s of kosullar.stringler) if (!bilinen.has(s.deger) && !gor.has(s.deger) && s.deger.length < 30) { gor.add(s.deger); notlar.push({ islem: null, tur: "sartnamede_olmayan_deger", deger: s.deger, satir: s.satir }); }
  return notlar;
}

// b: hata bulgusu (_s senaryosu ile). calis(s, yakala) -> değerlendirme kaydı. belirti(r) -> anahtar.
export async function oracleDenetle(b, { spec, kural, yakala, temizYakala = null, calis, belirti, notlar = [], hedefSurum = null }) {
  const nedenler = [], kanitlar = [], t = spec.islemler[b.islem] || {};
  const s = b._s;
  if (typeof kural?.onkosul === "function" && !kural.onkosul(s.girdi)) nedenler.push("önkoşul sağlanmıyor (sözleşme bu girdiyi kapsamıyor)");
  for (const m of t.metamorfik || []) {
    let g2; try { g2 = m.donustur(s.girdi); } catch { continue; }
    let b1, b2; try { b1 = kural.beklenen(s.girdi); b2 = kural.beklenen(g2); } catch { continue; }
    if (!kismiEsit(b2, b1) || !kismiEsit(b1, b2)) nedenler.push(`oracle iç tutarsızlığı: "${m.ad}" dönüşümünde kuralın beklediği değişti`);
    const r2 = await calis({ ...s, girdi: g2 }, yakala);
    kanitlar.push({ denetim: "metamorfik:" + m.ad, sonuc: r2.sonuc, ayniBelirti: r2.sonuc === "hata" && belirti(r2) === belirti(b) });
  }
  if (t.saatDilimiBagimsiz || spec.saatDilimiBagimsiz) {
    const eski = process.env.TZ, sonuclar = {};
    for (const tz of TZLER) { process.env.TZ = tz; const r = await calis(s, yakala); sonuclar[tz] = r.sonuc; }
    if (eski === undefined) delete process.env.TZ; else process.env.TZ = eski;
    const hepsi = Object.values(sonuclar);
    kanitlar.push({ denetim: "saat_dilimi", sonuclar });
    if (!hepsi.every((x) => x === "hata")) nedenler.push("süreç saat dilimine bağlı: hata her saat diliminde tekrarlanmadı (" + Object.entries(sonuclar).map(([k, v]) => k + "=" + v).join(", ") + ")");
  }
  if (temizYakala) {
    const r = await calis(s, temizYakala);
    kanitlar.push({ denetim: "temiz_es", sonuc: r.sonuc });
    if (r.sonuc === "hata") nedenler.push("temiz eşte de alarm: eski hata ya da şartname/oracle hatası olabilir");
  } else kanitlar.push({ denetim: "temiz_es", sonuc: "temiz eş yok" });
  if (hedefSurum && spec.surum && hedefSurum !== spec.surum) nedenler.push(`sürüm uyuşmazlığı: şartname ${spec.surum}, hedef ${hedefSurum}`);
  const ilgiliNot = notlar.filter((n) => n.islem === b.islem);
  if (b.sonuc !== "hata") return { karar: b.sonuc, nedenler, kanitlar, notlar: ilgiliNot };
  return { karar: nedenler.length ? "supheli" : "kanitli_hata", nedenler, kanitlar, notlar: ilgiliNot };
}
