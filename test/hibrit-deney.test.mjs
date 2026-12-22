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

import { createRequire } from "node:module";
const tsVar = ["/", "/opt/node-tools/"].some((y) => { try { createRequire(process.cwd() + y)("typescript"); return true; } catch { try { createRequire(y)("typescript"); return true; } catch { return false; } } });
test("AST eşikleri koddaki sabitleri bulur", { skip: !tsVar && "typescript bulunamadı (AST katmanı typescript ister)" }, () => {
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

test("birleşik mod: sahte yerel model ile bütçeli öneri, tekrar/şema eleme ve modül dağılımı", async () => {
  const http = await import("node:http");
  let n = 0;
  const sunucu = http.createServer((req, res) => {
    let g = ""; req.on("data", (c) => (g += c)); req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "sahte" }] }));
      const islem = /İŞLEM: (\S+)/.exec(JSON.parse(g).messages[1].content)[1]; n++;
      const oneri = islem === "kiosk.tarih" ? [{ islem, ad: "a", hucre: "hipotez:ay", girdi: { s: "31.06.2027 10:00" } }, { islem, ad: "b", girdi: { s: 5 } }] : [{ islem, ad: "x", girdi: {} }];
      res.end(JSON.stringify({ choices: [{ finish_reason: "stop", message: { content: JSON.stringify(oneri) } }], usage: { prompt_tokens: 10, completion_tokens: 5 } }));
    });
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  try {
    const { modelBaglan } = await import("../src/hibrit/model.mjs");
    const istemci = await modelBaglan(`http://127.0.0.1:${sunucu.address().port}/v1`);
    const r = await hibritDeney({ spec: SPEC, kurallar: KURALLAR, yakala: yakalayici(new Set(["K7"])), mod: "ai", istemci, butce: { cagri: 6, sureMs: 60000 }, sozlesme: SOZLESME });
    assert.equal(r.token.cagri, 6);
    assert.ok(r.ai.semaRed >= 1);
    assert.ok(Object.keys(r.ai.modulDagilimi).length >= 1);
    assert.ok(r.bulgular.some((b) => b.islem === "kiosk.tarih" && b.sonuc === "hata"), "AI önerisi K7'yi bulmalı");
  } finally { sunucu.close(); }
});

test("şartnameden JSON şeması: girdi zorunlu, işlem sabit, adet sınırlı", async () => {
  const { specJsonSema } = await import("../src/hibrit/sinir.mjs");
  const { SPEC } = await import("./hibrit/sentetik/sozlesme.mjs");
  for (const islem of Object.keys(SPEC.islemler)) {
    const s = specJsonSema(SPEC, islem, 3);
    const oge = s.properties.senaryolar.items;
    assert.ok(oge.required.includes("girdi"));
    assert.deepEqual(oge.properties.islem.enum, [islem]);
    assert.equal(s.properties.senaryolar.maxItems, 3);
  }
});
