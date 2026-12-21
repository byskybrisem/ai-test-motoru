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
