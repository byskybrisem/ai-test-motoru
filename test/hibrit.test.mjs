import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { kismiEsit, degerlendir } from "../src/hibrit/karsilastir.mjs";
import { calistir } from "../src/hibrit/calistir.mjs";

test("kısmi eşitlik: fazla alan yok sayılır, sıra seçeneği", () => {
  assert.ok(kismiEsit({ a: 1, b: 2 }, { a: 1 }));
  assert.ok(!kismiEsit({ a: 1 }, { a: 2 }));
  assert.ok(kismiEsit([{ s: "B" }, { s: "A" }], [{ s: "A" }, { s: "B" }], { sirasiz: true }));
  assert.ok(!kismiEsit([{ s: "B" }, { s: "A" }], [{ s: "A" }, { s: "B" }]));
  assert.ok(!kismiEsit(0, false));
});

test("belirsiz kural: alternatifle eşleşme hata değil belirsiz", () => {
  const k = { kaynak: "x", beklenen: () => ({ __belirsiz: true, birincil: 1, alternatif: 2, neden: "iki okuma" }) };
  assert.equal(degerlendir(k, {}, { ok: true, gozlenen: 1 }).sonuc, "gecti");
  assert.equal(degerlendir(k, {}, { ok: true, gozlenen: 2 }).sonuc, "belirsiz");
  assert.equal(degerlendir(k, {}, { ok: true, gozlenen: 3 }).sonuc, "hata");
});

test("yakalanamayan çıktı hata değil belirsiz", () => {
  const r = degerlendir({ kaynak: "x", beklenen: () => 1 }, {}, { ok: false, hata: "zaman aşımı" });
  assert.equal(r.sonuc, "belirsiz");
});

test("uçtan uca: uydurma uygulamada iki hata, şema varsayımı ve kuralsız işlem belirsiz", async () => {
  const cikti = mkdtempSync(tmpdir() + "/hibrit-");
  const r = await calistir({ kurallarYolu: "test/hibrit/ornek-kurallar.mjs", senaryoYolu: "test/hibrit/senaryolar.json", cikti, adaptorYolu: "test/hibrit/ornek-uygulama.mjs" });
  const s = Object.fromEntries(r.bulgular.map((b) => [b.senaryo, b.sonuc]));
  assert.deepEqual(s, { "eşik": "hata", "üstü": "gecti", "eşik dahil": "hata", "altı": "gecti", "şema varsayımı": "belirsiz", "kuralsız": "belirsiz" });
  const h = r.bulgular.find((b) => b.senaryo === "eşik");
  for (const alan of ["kuralKaynagi", "girdi", "beklenen", "gozlenen", "kanit"]) assert.ok(alan in h, alan);
  assert.equal(r.asamalar.oneri.canliAI, false);
  assert.match(r.asamalar.motor.yontem, /TARAYICI DEĞİL/);
});

test("şema varsayımı yalnız girdi onu kullanıyorsa belirsiz yapar", () => {
  const k = { kaynak: "x", semaVarsayimi: (g) => (g.ozel ? "özel alan varsayımı" : null), beklenen: () => 1 };
  assert.equal(degerlendir(k, { ozel: true }, { ok: true, gozlenen: 2 }).sonuc, "belirsiz");
  assert.equal(degerlendir(k, {}, { ok: true, gozlenen: 2 }).sonuc, "hata");
});

test("yerel model modu: çağrı kaydı tutulur, geçersiz öneri reddedilir; model yoksa fixture ayrı modda", async () => {
  const http = await import("node:http");
  const sunucu = http.createServer((req, res) => {
    let g = ""; req.on("data", (c) => (g += c)); req.on("end", () => {
      res.setHeader("content-type", "application/json");
      if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "sahte-yerel-model" }] }));
      const icerik = 'İşte öneriler: [{"islem":"indirim","ad":"eşik","girdi":{"tutar":100}},{"islem":"kargo"}]';
      res.end(JSON.stringify({ choices: [{ message: { content: icerik } }], usage: { prompt_tokens: 12, completion_tokens: 30 } }));
    });
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  const port = sunucu.address().port;
  try {
    const cikti = mkdtempSync(tmpdir() + "/hibrit-model-");
    const r = await calistir({ kurallarYolu: "test/hibrit/ornek-kurallar.mjs", istemYolu: "test/hibrit/ornek-istem.mjs", modelUrl: `http://127.0.0.1:${port}/v1`, senaryoYolu: "test/hibrit/senaryolar.json", cikti, adaptorYolu: "test/hibrit/ornek-uygulama.mjs" });
    assert.equal(r.mod, "canli-yerel-model");
    assert.equal(r.asamalar.oneri.model, "sahte-yerel-model");
    assert.equal(r.asamalar.oneri.cagri, 1);
    assert.equal(r.asamalar.oneri.gecerli, 1);
    assert.equal(r.bulgular.length, 1);
    assert.equal(r.bulgular[0].sonuc, "hata");
    assert.equal(r.bulgular[0].kanit.islem, "indirim");
  } finally { sunucu.close(); }
  const cikti2 = mkdtempSync(tmpdir() + "/hibrit-yok-");
  const r2 = await calistir({ kurallarYolu: "test/hibrit/ornek-kurallar.mjs", istemYolu: "test/hibrit/ornek-istem.mjs", modelUrl: `http://127.0.0.1:${port}/v1`, senaryoYolu: "test/hibrit/senaryolar.json", cikti: cikti2, adaptorYolu: "test/hibrit/ornek-uygulama.mjs" });
  assert.equal(r2.mod, "fixture");
  assert.equal(r2.asamalar.oneri.canliAI, false);
  assert.ok(r2.asamalar.oneri.modelCalismadi);
});

test("dış model adresi reddedilir", async () => {
  const { modelBaglan } = await import("../src/hibrit/model.mjs");
  await assert.rejects(() => modelBaglan("https://api.example.com/v1"), /Yalnız yerel/);
});

test("tekrarlar birleşir", async () => {
  const { birlestir } = await import("../src/hibrit/karsilastir.mjs");
  const b = birlestir([{ no: 1, sonuc: "hata", islem: "a", kuralKaynagi: "k" }, { no: 2, sonuc: "hata", islem: "a", kuralKaynagi: "k" }, { no: 3, sonuc: "gecti", islem: "a" }]);
  assert.equal(b.length, 1); assert.equal(b[0].tekrarSayisi, 2);
});

test("yarıda kesilen model çıktısından tamamlanmış öneriler kurtarılır", async () => {
  const http = await import("node:http");
  const sunucu = http.createServer((req, res) => {
    res.setHeader("content-type", "application/json");
    if (req.url === "/v1/models") return res.end(JSON.stringify({ data: [{ id: "m" }] }));
    let g = ""; req.on("data", (c) => (g += c)); req.on("end", () => res.end(JSON.stringify({ choices: [{ finish_reason: "length", message: { content: '```json\n[{"islem":"indirim","girdi":{"tutar":100}},{"islem":"kargo","girdi":{"tut' } }] })));
  });
  await new Promise((r) => sunucu.listen(0, "127.0.0.1", r));
  try {
    const { modelBaglan, senaryoOner } = await import("../src/hibrit/model.mjs");
    const ist = await modelBaglan(`http://127.0.0.1:${sunucu.address().port}/v1`);
    const s = await senaryoOner(ist, { sistem: "", kullanici: "" }, () => null);
    assert.equal(s.length, 1);
    assert.equal(ist.cagrilar[0].kismiKurtarma, true);
    assert.equal(ist.cagrilar[0].bitisNedeni, "length");
  } finally { sunucu.close(); }
});
