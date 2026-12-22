import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { hibritDeney } from "../src/hibrit/deney.mjs";
import { sinirTestleriUret, specDogrulayici } from "../src/hibrit/sinir.mjs";
import { astEsikleri } from "../src/hibrit/ast-esik.mjs";
import { hafizaAc } from "../src/hibrit/hafiza.mjs";
import { SPEC, KURALLAR, BELIRTI, SOZLESME } from "./hibrit/sentetik/sozlesme.mjs";
import { yakalayici } from "./hibrit/sentetik/adaptor.mjs";
import { HATALAR } from "./hibrit/sentetik/uygulama.mjs";

test("sınır üreticisi: eşik altı/eşit/üstü, null, takvim, geçiş, sıra, kombinasyon; şema geçerli", () => {
  const s = sinirTestleriUret(SPEC);
  const kat = new Set(s.map((x) => x.kategori));
  for (const k of ["esik_alti", "esik_esit", "esik_ustu", "null", "takvim_ucu", "gecersiz", "gecis", "sira", "kombinasyon"]) assert.ok(kat.has(k), k);
  const dog = specDogrulayici(SPEC);
  assert.deepEqual(s.filter((x) => dog(x)).map((x) => [x.ad, dog(x)]), []);
});

test("AST eşikleri koddaki sabitleri bulur", () => {
  const d = mkdtempSync(tmpdir() + "/ast-"); writeFileSync(d + "/a.ts", "const PENCERE = (4 * 3600 + 180) * 1000;\nif (x > 45 * 1000) y();\n");
  const e = astEsikleri([d + "/a.ts"]);
  assert.ok(e.some((x) => x.deger === 14580000)); assert.ok(e.some((x) => x.deger === 45000));
});

test("kural-only: temiz eşte yanlış pozitif yok; hatalı eşte enjekte hataların çoğu yakalanır", async () => {
  const r = await hibritDeney({ spec: SPEC, kurallar: KURALLAR, yakala: yakalayici(new Set(HATALAR)), temizYakala: yakalayici(new Set()), mod: "kural", sozlesme: SOZLESME });
  assert.equal(r.yanlisPozitif.hata, 0);
  const yakalanan = HATALAR.filter((h) => r.bulgular.some((b) => b.sonuc === "hata" && (b.altKurallar || [b.altKural]).some((a) => BELIRTI[h]({ ...b, altKural: a }))));
  assert.ok(yakalanan.length >= 9, "yakalanan: " + yakalanan.join(","));
});

test("hafıza: yeniden açılınca kalıcı; kör koşu yazmaz; doğrulanmamış yazılmaz; izolasyon", async () => {
  const yol = mkdtempSync(tmpdir() + "/hafiza-") + "/h.jsonl";
  const h1 = hafizaAc(yol, { projeKimligi: "proje-A" });
  assert.equal(h1.adayKaydet({ aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", tetikleyici: "esik_esit", ozellikler: ["esikli_sayi"], yenidenUretim: 1, sonuc: "hata" }).yazildi, false);
  assert.equal(h1.adayKaydet({ aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", tetikleyici: "esik_esit", ozellikler: ["esikli_sayi"], yenidenUretim: 3, sonuc: "belirsiz" }).yazildi, false);
  assert.equal(h1.adayKaydet({ aile: "özel metin <script>", tetikleyici: "esik_esit", yenidenUretim: 3, sonuc: "hata" }).yazildi, false);
  assert.equal(h1.adayKaydet({ aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", tetikleyici: "esik_esit", ozellikler: ["esikli_sayi"], yenidenUretim: 3, sonuc: "hata" }).yazildi, true);
  const h2 = hafizaAc(yol, { projeKimligi: "proje-A" });
  assert.equal(h2.sayi(), 1);
  assert.equal(h2.ilgiliKaliplar(["esikli_sayi"]).length, 1);
  const baska = hafizaAc(yol, { projeKimligi: "proje-B" });
  assert.equal(baska.ilgiliKaliplar(["esikli_sayi"]).length, 0, "paylaşım onayı yokken başka projeye dönmemeli");
  const kor = hafizaAc(yol, { projeKimligi: "proje-C", kor: true });
  assert.equal(kor.adayKaydet({ aile: "esik_dahil_haric", tetikleyici: "esik_esit", yenidenUretim: 3, sonuc: "hata" }).yazildi, false);
  const ho = hafizaAc(yol, { projeKimligi: "proje-D", heldOut: ["vaka-7"] });
  assert.equal(ho.adayKaydet({ aile: "esik_dahil_haric", tetikleyici: "esik_esit", yenidenUretim: 3, sonuc: "hata", caseAnahtari: "vaka-7" }).yazildi, false);
  const kayit = JSON.stringify(hafizaAc(yol, { projeKimligi: "x" }).tum());
  assert.ok(!/proje-A|vaka|script/.test(kayit), "kayıtta proje adı, vaka anahtarı ya da serbest metin olmamalı");
});
