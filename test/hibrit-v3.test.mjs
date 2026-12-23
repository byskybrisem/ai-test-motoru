import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { hedefOlc } from "./hibrit/gelistirme/olc.mjs";
import { kucult, soyutYapi } from "../src/hibrit/kucult.mjs";
import { oracleDenetle } from "../src/hibrit/oracle-denetim.mjs";
import { hafizaAc, yapiOrnekle, yapiGecerli } from "../src/hibrit/hafiza.mjs";
import { durumDizileri } from "../src/hibrit/dizi.mjs";
import { mutasyonUret, prng } from "../src/hibrit/mutasyon.mjs";
import { specDogrulayici } from "../src/hibrit/sinir.mjs";
import { SPEC as KSPEC, KURALLAR as KKURAL } from "./hibrit/gelistirme/kargo/sozlesme.mjs";
import { yakalayici as kyak } from "./hibrit/gelistirme/kargo/adaptor.mjs";

test("v3 kural modu: tam senaryo kaydı, V8 blok kapsamı, temiz eşte 0 alarm", async () => {
  const r = await hedefOlc({ ad: "gelistirme/kargo", mod: "kural", butce: { senaryo: 240 } });
  assert.equal(r.senaryolar.length, 240);
  for (const s of r.senaryolar) { assert.ok("girdi" in s && "sonuc" in s && "gozlenen" in s && "beklenen" in s); }
  assert.ok(r.kapsam.blok.toplam > 20 && r.kapsam.blok.oran > 0.5);
  assert.equal(r.yanlisAlarm.hataliSenaryo, 0);
  assert.ok(r.tekliEkleme.yakalanan >= 8, JSON.stringify(r.tekliEkleme.ayrinti));
  assert.ok(r.bulgular.every((b) => b.minimal.length >= 1 && b.yenidenUretim === 3));
});

test("durum dizileri oracle ile geçiş sonrası eşik ve sayaç sıfırlama üretir", () => {
  const d = durumDizileri(KSPEC, KKURAL);
  assert.ok(d.some((x) => x.kategori === "sayac_sifirlama") && d.some((x) => x.kategori === "gecis_sonrasi_esik"));
  const dog = specDogrulayici(KSPEC); assert.ok(d.every((x) => dog(x) === null));
});

test("mutasyon deterministik ve şemaya uygun", () => {
  const s = { islem: "kargo.durum", ad: "x", girdi: { adimlar: [{ olay: "olustur" }, { olay: "al" }, { durum: true }] } };
  const a = mutasyonUret(KSPEC, s, prng(5)), b = mutasyonUret(KSPEC, s, prng(5));
  assert.deepEqual(a.girdi, b.girdi);
  assert.equal(specDogrulayici(KSPEC)(a), null);
});

test("minimal karşı örnek gereksiz adımları siler ve soyut yapı değer taşımaz", async () => {
  const y = kyak(new Set(["A4"]));
  const s = { islem: "kargo.durum", girdi: { adimlar: [{ olay: "olustur" }, { bekle_sn: 5 }, { olay: "al" }, { olay: "sorun" }, { bekle_sn: 7 }, { olay: "adres_sor" }, { durum: true }] } };
  const { degerlendir } = await import("../src/hibrit/karsilastir.mjs");
  const ayni = async (x) => degerlendir(KKURAL[x.islem], x.girdi, await y(x.islem, x.girdi)).sonuc === "hata";
  assert.ok(await ayni(s));
  const m = await kucult(KSPEC, s, ayni);
  assert.ok(m.girdi.adimlar.length < s.girdi.adimlar.length);
  assert.ok(yapiGecerli(m.yapi), JSON.stringify(m.yapi));
  assert.ok(!JSON.stringify(soyutYapi(KSPEC, s)).includes("adres_sor"));
});

test("oracle denetimi: temiz eşte de alarm ve saat dilimi bağımlılığı şüpheli sayılır", async () => {
  const spec = { islemler: { "x.saat": { saatDilimiBagimsiz: true, parametreler: { t: { tur: "zaman" } } } } };
  const kural = { kaynak: "k", beklenen: (g) => new Date(g.t).getHours() }; // oracle süreç saat dilimine bağlı (bilerek hatalı)
  const yak = async (i, g) => ({ ok: true, gozlenen: new Date(g.t).getUTCHours() });
  const { degerlendir } = await import("../src/hibrit/karsilastir.mjs");
  const calis = async (s, y) => ({ ...degerlendir(kural, s.girdi, await y(s.islem, s.girdi)), islem: s.islem });
  const s = { islem: "x.saat", girdi: { t: "2027-01-01T10:00:00Z" } };
  const eski = process.env.TZ; process.env.TZ = "Asia/Tokyo";
  const r = await oracleDenetle({ islem: "x.saat", sonuc: "hata", _s: s }, { spec, kural, yakala: yak, temizYakala: yak, calis, belirti: () => "b" });
  if (eski === undefined) delete process.env.TZ; else process.env.TZ = eski;
  assert.equal(r.karar, "supheli");
  assert.ok(r.nedenler.some((n) => /saat dilimi/.test(n)) && r.nedenler.some((n) => /temiz eşte/.test(n)));
});

test("hafıza: yalnız kanıtlı soyut yapı, yeniden açılışta korunur, başka şartnamede örneklenir; kör/held-out yazmaz", async () => {
  const yol = mkdtempSync(tmpdir() + "/h3-") + "/h.jsonl";
  const yapi = [{ tur: "olay", rol: "baslat" }, { tur: "bekle", esikRol: "islem_suresi", ofset: "esit" }, { tur: "olcum" }];
  const h = hafizaAc(yol, { projeKimligi: "a", paylas: true });
  assert.equal(h.adayKaydet({ aile: "zamanli_gecis_eksik", risk: "durum_tablosu", tetikleyici: "gecis", ozellikler: ["zamanli_durum_makinesi"], yenidenUretim: 2, sonuc: "hata", karar: "supheli", yapi }).yazildi, false);
  assert.equal(h.adayKaydet({ aile: "zamanli_gecis_eksik", risk: "durum_tablosu", tetikleyici: "gecis", ozellikler: ["zamanli_durum_makinesi"], yenidenUretim: 2, sonuc: "hata", karar: "kanitli_hata", yapi: [{ tur: "olay", rol: "x; drop" }, { tur: "olcum" }] }).yazildi, false);
  assert.equal(h.adayKaydet({ aile: "zamanli_gecis_eksik", risk: "durum_tablosu", tetikleyici: "gecis", ozellikler: ["zamanli_durum_makinesi"], yenidenUretim: 2, sonuc: "hata", karar: "kanitli_hata", yapi }).yazildi, true);
  assert.equal(h.adayKaydet({ aile: "zamanli_gecis_eksik", risk: "durum_tablosu", tetikleyici: "gecis", ozellikler: ["zamanli_durum_makinesi"], yenidenUretim: 2, sonuc: "hata", karar: "kanitli_hata", yapi }).yazildi, false); // aynı koşu
  const h2 = hafizaAc(yol, { projeKimligi: "b", kor: true });
  const k = h2.ilgiliKaliplar(["zamanli_durum_makinesi"]);
  assert.equal(k.length, 1); assert.equal(k[0].durum, "aday");
  const orn = yapiOrnekle(KSPEC, k[0]);
  assert.equal(orn.length, 1); assert.deepEqual(orn[0].girdi.adimlar, [{ olay: "olustur" }, { bekle_sn: 72 * 3600 }, { durum: true }]);
  assert.equal(h2.adayKaydet({ aile: "zamanli_gecis_eksik", risk: "durum_tablosu", tetikleyici: "gecis", ozellikler: [], yenidenUretim: 2, sonuc: "hata", karar: "kanitli_hata", yapi }).yazildi, false);
});
