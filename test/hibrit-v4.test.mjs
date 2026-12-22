import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { hedefOlc } from "./hibrit/gelistirme/olc.mjs";
import { specDogrulayici } from "../src/hibrit/sinir.mjs";
import { hibritDeney4 } from "../src/hibrit/deney4.mjs";
import { sekilUyusmazligi } from "../src/hibrit/sekil.mjs";
import { hafizaAc } from "../src/hibrit/hafiza.mjs";
import { SPEC as SSPEC } from "./hibrit/gelistirme/salon/sozlesme.mjs";

test("doğrulama: tamsayı, alt sınır, ilişkisel önkoşul, null/undefined ayrımı, şartnamede olmayan alan", () => {
  const d = specDogrulayici(SSPEC);
  const g = (islem, girdi) => d({ islem, girdi });
  assert.equal(g("sl.biletIndirim", { yas: 30 }), null);
  assert.match(g("sl.biletIndirim", { yas: 30.5 }), /tamsayı/);
  assert.match(g("sl.biletIndirim", { yas: -1 }), /alt sınır/);
  assert.match(g("sl.biletIndirim", {}), /eksik/);
  assert.match(g("sl.biletIndirim", { yas: null }), /null olamaz/);
  assert.match(g("sl.biletIndirim", { yas: 3, fazla: 1 }), /şartnamede yok/);
  assert.match(g("sl.oy", { gecerli: 4, toplam: 3 }), /önkoşul/);
  assert.equal(g("sl.haftaSonuMu", { epochGun: 3, ofsetGun: -6 }), null);
});

test("şekil denetimi: tip farkı ve eksik kimlik alanı yakalanır, null tek başına kanıt değildir", () => {
  assert.match(sekilUyusmazligi({ id: "r1", score: 5 }, "r1"), /tip farkı/);
  assert.match(sekilUyusmazligi({ id: "r1", score: 5 }, { score: 5 }), /eksik alan: id/);
  assert.equal(sekilUyusmazligi(5, null), null);
  assert.equal(sekilUyusmazligi(5, 6), null);
});

test("adaptör çıktı şekli uyuşmayan işlemin bulguları şüpheliye taşınır (silinmez)", async () => {
  const spec = { islemler: { "x.sec": { ozellikler: ["esikli_sayi"], parametreler: { a: { tur: "sayi", esikler: [5], zorunlu: true } }, temel: { a: 1 } } } };
  const kurallar = { "x.sec": { kaynak: "satırı döndür", beklenen: (g) => ({ id: "r1", a: g.a }) } };
  const yakala = async () => ({ ok: true, gozlenen: "r1", kanit: {} }); // gerçek imza kimlik döndürüyor
  const r = await hibritDeney4({ spec, kurallar, yakala, mod: "kural", butce: { senaryo: 20 } });
  assert.equal(r.kanitliBulgu, 0); assert.equal(r.supheliBulgu, 1);
  assert.match(r.supheliler[0].denetim.nedenler.join(" "), /şekli uyuşmuyor/);
});

for (const butce of [240, 300]) for (const mod of ["kural", "mut", "hibrit"]) {
  test(`v4 salon ${mod} ${butce}: tüm işlemler kapsanır, geçersiz girdi çalıştırılmaz, temiz eşte 0 alarm`, async () => {
    const r = await hedefOlc({ motor: "v4", ad: "gelistirme/salon", mod, butce: { senaryo: butce } });
    assert.equal(r.islemKapsami.ulasilan, 14);
    assert.ok(Object.values(r.islemKapsami.ayrinti).every((x) => x.senaryo >= 2));
    assert.equal(r.senaryolar.length, butce);
    assert.ok(r.gecerlilik.gecerliOran > 0 && r.gecerlilik.gecerliOran <= 1);
    const d = specDogrulayici(SSPEC); assert.ok(r.senaryolar.every((s) => d(s) === null));
    assert.equal(r.yanlisAlarm.hataliSenaryo, 0);
    if (mod === "hibrit") assert.equal(r.ai.cagri, 0); // model yokken AI çağrılmaz
    assert.ok(r.tekliEkleme.yakalanan >= 10, JSON.stringify(r.tekliEkleme.ayrinti));
  });
}

test("hafıza önceliği işlem kapsamını bozmaz", async () => {
  const yol = mkdtempSync(tmpdir() + "/h4-") + "/h.jsonl";
  const h = hafizaAc(yol, { projeKimligi: "a", paylas: true });
  h.adayKaydet({ aile: "esik_dahil_haric", risk: "karsilastirma_operatoru", tetikleyici: "esik_esit", ozellikler: ["esikli_sayi"], yenidenUretim: 2, sonuc: "hata", karar: "kanitli_hata" });
  const r = await hedefOlc({ motor: "v4", ad: "gelistirme/salon", mod: "kural", butce: { senaryo: 60 }, hafiza: hafizaAc(yol, { projeKimligi: "b", kor: true }), hafizaAcik: true });
  assert.ok(r.hafizaKalibi >= 1); assert.equal(r.islemKapsami.ulasilan, 14);
});

test("hibrit: AI yalnız tıkanınca ve kapsanmamış blok varken çağrılır", async () => {
  const istemci = { model: "sahte", kok: "x", cagrilar: [], zamanAsimiMs: 1000 };
  const eski = globalThis.fetch;
  globalThis.fetch = async () => ({ json: async () => ({ choices: [{ message: { content: '{"senaryolar":[]}' }, finish_reason: "stop" }], usage: { prompt_tokens: 1, completion_tokens: 1 } }) });
  try {
    const r = await hedefOlc({ motor: "v4", ad: "gelistirme/salon", mod: "hibrit", istemci, butce: { senaryo: 240, aiCagri: 2, tikanmaEsigi: 5 } });
    assert.ok(r.ai.cagri <= 2);
    assert.equal(r.ai.cagri, istemci.cagrilar.length);
  } finally { globalThis.fetch = eski; }
});
