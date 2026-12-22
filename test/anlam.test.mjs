// Anlam katmanı testleri: güvenli DSL, alıntı doğrulama, aday denetimi, gözlem karşılaştırma, önceki adımlar.
// Not: buradaki model yanıtları elle yazılmış sabit JSON'dur ve yalnız denetim kodunu sınar; canlı model sonucu değildir.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ayristir, yorumla, esit } from "../src/tarama/anlam/dsl.mjs";
import { belgeParcalari, dilimKur } from "../src/tarama/anlam/dilim.mjs";
import { alintiBul, adaylariDenetle, adayDenetle, kuralCumleleri, gorevYap, semaCumle, istemCumle } from "../src/tarama/anlam/anlam.mjs";
import { yetenek, cagrilariYurut } from "../src/tarama/kum-havuzu.mjs";

const ZORUNLU = process.env.TARAMA_KUM_ZORUNLU === "1";
const DINAMIK = yetenek().dinamik;

test("DSL: izinli ifadeler doğru yorumlanır", () => {
  const e = (m, o, ad = Object.keys(o)) => yorumla(ayristir(m, ad), o);
  assert.equal(e("sonuc == price * 0.95", { sonuc: 76, price: 80 }), true);
  assert.equal(e("sonuc.status == \"open\" && len(sonuc.title) > 0", { sonuc: { status: "open", title: "x" } }), true);
  assert.equal(e("sonuc <= price ve sonuc >= 0", { sonuc: 5, price: 4 }), false);
  assert.equal(e("sonuc == addDays(day, 14)", { sonuc: "2024-03-15", day: "2024-03-01" }), true);
  assert.equal(e("has(sonuc, \"b\") && sorted(sonuc) && unique(sonuc)", { sonuc: ["a", "b"] }), true);
  assert.equal(e("sonuc[1] == 2", { sonuc: [1, 2] }), true);
  assert.equal(esit(0.1 + 0.2, 0.3), true);
});

test("DSL: izinsiz sözdizimi reddedilir (eval/kabuk/prototip yok)", () => {
  for (const m of ["sonuc.constructor", "sonuc.__proto__", "process.exit(1)", "eval(\"1\")", "require(\"fs\")", "x = 1", "a; b", "sonuc == `x`", "bilinmeyen > 1", "Function(\"1\")()", "sonuc => 1", "x".repeat(301)]) {
    assert.throws(() => ayristir(m, ["price"]), undefined, m);
  }
  assert.throws(() => ayristir("(".repeat(40) + "1" + ")".repeat(40)), /derin|karmaşık/);
});

function proje() {
  const d = mkdtempSync(join(tmpdir(), "anlam-test-"));
  mkdirSync(join(d, "src"));
  writeFileSync(join(d, "README.md"), "# Shop\n\nThe module src/shop.js prices orders.\n\n## Discounts\n\nMembers get 5% off the price. `memberPrice` returns the price for a member.\nOrders cannot be edited once they are closed; `editOrder` refuses them with an error.\n\n## Other\n\nThe office opens at nine.\n");
  writeFileSync(join(d, "src", "shop.js"), "// Returns the price after the member discount.\nexport function memberPrice(price) { return price * 0.9; }\nexport function editOrder(order) { return { ...order, edited: true }; }\nexport function openOrder() { return { state: \"open\" }; }\nexport function closeOrder(order) { return { ...order, state: \"closed\" }; }\n");
  return d;
}
const FN = { ad: "memberPrice", dosya: "src/shop.js", satir: 2, params: [{ ad: "price" }], jsdoc: [], parametreAlanlari: {} };
const FN2 = { ad: "editOrder", dosya: "src/shop.js", satir: 3, params: [{ ad: "order" }], jsdoc: [], parametreAlanlari: { order: ["state"] } };

test("dilim: ilgili paragraf ve fonksiyon üstü yorum seçilir, gövde dilimde yok", () => {
  const d = proje(); const parcalar = belgeParcalari(d, ["README.md"]);
  const dl = dilimKur(d, FN, { parcalar, testler: [] });
  assert.ok(dl.metin.includes("Members get 5% off"));
  assert.ok(dl.metin.includes("comment above the function"));
  assert.ok(!dl.metin.includes("price * 0.9"));
  assert.ok(!dl.metin.includes("opens at nine"));
  const k = kuralCumleleri(dl, FN, 3);
  assert.ok(k.some((x) => x.cumle.startsWith("Members get 5% off the price.")));
  const ist = istemCumle(FN, k[0], [], null); assert.ok(!ist.includes("0.9;"));
  assert.equal(semaCumle(FN, [], null).properties.tests.maxItems, 2);
});

test("alıntı: uydurma reddedilir, gerçek alıntı dosya ve satırla bulunur", () => {
  const d = proje(); const dl = dilimKur(d, FN, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  assert.match(alintiBul(d, "Members get 10% off every price forever.", dl.kaynaklar).red, /uydurma/);
  const a = alintiBul(d, "Members get 5% off the price.", dl.kaynaklar);
  assert.equal(a.dosya, "README.md"); assert.equal(a.bas, 7);
  assert.match(alintiBul(d, "Members", dl.kaynaklar).red, /kısa/);
});

test("aday denetimi: şema dışı, eksik parametre, çelişki ve desteksiz olumsuz beklenti ayrılır", () => {
  const d = proje(); const dl = dilimKur(d, FN, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  const cumle = kuralCumleleri(dl, FN, 3)[0];
  const ham = JSON.stringify({ tests: [
    { input: { price: 80 }, expect: { kind: "check", check: "sonuc == price * 0.95" }, certain: true },
    { input: { price: { value: 40 } }, expect: { kind: "value", value: 38 }, certain: true },
    { input: { price: 40 }, expect: { kind: "value", value: 30 }, certain: true },
    { input: {}, expect: { kind: "returns" }, certain: true },
  ] });
  const r = adaylariDenetle(d, FN, dl, [], ham, cumle);
  assert.equal(r.sayac.gecersizGirdi, 1);
  assert.equal(r.sayac.duzeltilen, 1);
  assert.equal(r.sayac.celiskili, 2);
  assert.equal(r.adaylar.length, 1);
  assert.equal(r.adaylar[0].beklenti.tur, "check");
  const r2 = adaylariDenetle(d, FN, dl, [], JSON.stringify({ tests: [{ input: { price: 5 }, expect: { kind: "throws" }, certain: true }] }), cumle);
  assert.match(r2.adaylar[0].desteksiz, /yasak|hata/);
  const r3 = adaylariDenetle(d, FN, dl, [], "bozuk json", cumle);
  assert.equal(r3.sayac.ayristirilamadi, 1);
});

test("aday denetimi: fonksiyonla ilgisiz alıntı desteksiz sayılır", () => {
  const d = proje(); const dl = dilimKur(d, FN2, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  const ilgisiz = { cumle: "Members get 5% off the price.", kaynak: dl.kaynaklar.find((k) => k.metin.includes("Members")) };
  const r = adaylariDenetle(d, FN2, dl, [], JSON.stringify({ tests: [{ input: { order: { state: "closed" } }, expect: { kind: "returns" }, certain: true }] }), ilgisiz);
  assert.match(r.adaylar[0].desteksiz, /anmıyor/);
});

test("gözlem karşılaştırma: değer, koşul, hata ve önceki adım durumları", () => {
  const aday = (b, girdi = { price: 80 }) => ({ girdi, oncesi: [], beklenti: b, kosulAst: b.tur === "check" ? ayristir(b.kosul, Object.keys(girdi)) : null });
  assert.equal(adayDenetle(aday({ tur: "check", kosul: "sonuc == price * 0.95" }), { donus: 72 }).karar, "hata");
  assert.equal(adayDenetle(aday({ tur: "check", kosul: "sonuc == price * 0.95" }), { donus: 76 }).karar, "gecti");
  assert.equal(adayDenetle(aday({ tur: "value", deger: 0 }), { firlatti: { ad: "Error" } }).karar, "hata");
  assert.equal(adayDenetle(aday({ tur: "throws" }), { donus: 1 }).karar, "hata");
  assert.equal(adayDenetle(aday({ tur: "throws" }), { firlatti: { ad: "Error" } }).karar, "gecti");
  assert.equal(adayDenetle(aday({ tur: "returns" }), { oncekiHatasi: { mesaj: "x" } }).karar, "belirsiz");
  assert.equal(adayDenetle(aday({ tur: "check", kosul: "sonuc.x.y > 1" }), { donus: null }).karar, "hata");
});

test("önceki adımlar: kum havuzunda sırayla çalışır, sonuç sonraki çağrıya geçer", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok" }, async () => {
  const d = proje();
  const fnClose = { ad: "closeOrder", params: [{ ad: "order" }] }, fnOpen = { ad: "openOrder", params: [] };
  const aday = { modul: "src/shop.js", fonksiyon: "editOrder", girdi: { order: { __onceki: 1 } }, oncesi: [{ fonksiyon: "openOrder", girdi: {} }, { fonksiyon: "closeOrder", girdi: { order: { __onceki: 0 } } }], beklenti: { tur: "throws" } };
  const g = gorevYap(aday, FN2, { closeOrder: fnClose, openOrder: fnOpen });
  const r = await cagrilariYurut(d, [g]);
  assert.deepEqual(r.sonuc[0].onceki[1], { state: "closed" });
  assert.equal(adayDenetle(aday, r.sonuc[0]).karar, "hata");
});

test("model ulaşılamazsa anlam katmanı bulgu üretmez, tarama sürer (sahte başarı yok)", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok", timeout: 120000 }, async () => {
  const { tara } = await import("../src/tarama/tara.mjs");
  const r = await tara(proje(), { butce: 40, anlamUrl: "http://127.0.0.1:9/v1", onbellek: mkdtempSync(join(tmpdir(), "anlam-ob-")) });
  const a = r.rapor.sonuc.anlam;
  assert.ok(a.cagri >= 1);
  assert.equal(a.gercekCagri, 0);
  assert.equal(a.sayac.cagriHatasi, a.cagri);
  assert.equal(a.kanitli, 0);
  assert.equal(r.rapor.sonuc.bulgular.filter((b) => b.kaynakTuru === "anlam").length, 0);
});

test("yanlış alarm korumaları: biçim farkı belirsiz, kuralda olmayan sabit desteksiz, başka fonksiyonun cümlesi seçilmez", () => {
  const aday = (b) => ({ girdi: { task: { status: "x" } }, oncesi: [], beklenti: b, kosulAst: b.tur === "check" ? ayristir(b.kosul, ["task"]) : null });
  assert.equal(adayDenetle(aday({ tur: "check", kosul: "sonuc == 'done'" }), { donus: { status: "done" } }).karar, "belirsiz");
  assert.equal(adayDenetle(aday({ tur: "value", deger: "done" }), { donus: { status: "done" } }).karar, "belirsiz");
  const d = proje(); const dl = dilimKur(d, FN, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  const cumle = kuralCumleleri(dl, FN, 3).find((x) => x.cumle.startsWith("Members"));
  const r = adaylariDenetle(d, FN, dl, [], JSON.stringify({ tests: [{ input: { price: 80 }, expect: { kind: "check", check: "sonuc == price * 2" }, certain: true }] }), cumle);
  assert.match(r.adaylar[0].desteksiz, /sabit/);
  const r2 = adaylariDenetle(d, FN, dl, [], JSON.stringify({ tests: [{ input: { price: 80 }, expect: { kind: "check", check: "sonuc == price * 0.95" }, certain: true }] }), cumle);
  assert.equal(r2.adaylar[0].desteksiz, null);
  const dl2 = dilimKur(d, FN2, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  assert.ok(!kuralCumleleri(dl2, FN2, 5, ["memberPrice", "editOrder"]).some((x) => x.cumle.includes("`memberPrice`")));
});

test("girdiye dair koşul parçası ve kod bloğu/komut satırı kural sayılmaz", () => {
  const d = proje(); const dl = dilimKur(d, FN, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  const cumle = kuralCumleleri(dl, FN, 3).find((x) => x.cumle.startsWith("Members"));
  const r = adaylariDenetle(d, FN, dl, [], JSON.stringify({ tests: [{ input: { price: 80 }, expect: { kind: "check", check: "sonuc == 0 && price == 80" }, certain: true }] }), cumle);
  assert.equal(r.sayac.gecersizKosul, 1);
  const sahte = { kaynaklar: [{ dosya: "README.md", bas: 1, son: 3, tur: "belge", metin: "```sh\nnode src/cli.js price 5 # members get 5% off\n```" }, { dosya: "README.md", bas: 5, son: 5, tur: "belge", metin: "Run node src/cli.js memberPrice 80 to see 5% off." }] };
  assert.equal(kuralCumleleri(sahte, FN, 3).length, 0);
});

test("başka fonksiyonun paragrafı seçilmez; belgelenmiş terimin yanlış yazımı reddedilir", () => {
  const d = mkdtempSync(join(tmpdir(), "anlam-terim-")); mkdirSync(join(d, "src"));
  writeFileSync(join(d, "README.md"), "# Board\n\n`startJob` moves an idle job to \"in progress\". Only idle jobs can be started.\n\n`stopJob` stops a job that is \"in progress\"; idle jobs cannot be stopped.\n");
  writeFileSync(join(d, "src", "jobs.js"), "export function startJob(job) { return job; }\nexport function stopJob(job) { return job; }\n");
  const stop = { ad: "stopJob", dosya: "src/jobs.js", satir: 2, params: [{ ad: "job" }], jsdoc: [], parametreAlanlari: { job: ["state"] } };
  const dl = dilimKur(d, stop, { parcalar: belgeParcalari(d, ["README.md"]), testler: [] });
  const k = kuralCumleleri(dl, stop, 5, ["startJob", "stopJob"]);
  assert.ok(k.length > 0 && !k.some((x) => /started/.test(x.cumle)));
  const r = adaylariDenetle(d, stop, dl, ["startJob"], JSON.stringify({ tests: [{ input: { job: { state: "inprogress" } }, expect: { kind: "returns" }, certain: true }] }), k[0]);
  assert.equal(r.sayac.gecersizGirdi, 1);
});

test("tablo satırı ve ad listesi kural sayılmaz; kısa adlar yalnız kod biçimiyle eşleşir", () => {
  const dl = { kaynaklar: [{ dosya: "R.md", bas: 1, son: 4, tur: "belge", metin: "Commands: calendar, conflicts, openings, utilization.\n| openings | needs a bounded interval of at most 5 days |\nUse `id(value)` to build an id; it returns the id at most once.\nEvery id is checked at most once per day." }] };
  const ac = kuralCumleleri(dl, { ad: "openings", params: [{ ad: "entries" }] }, 3, ["openings", "id"]);
  assert.equal(ac.length, 0);
  const kisa = kuralCumleleri(dl, { ad: "id", params: [{ ad: "value" }] }, 3, ["openings", "id"]);
  assert.ok(kisa.some((x) => x.cumle.startsWith("Use `id(value)`")));
});
