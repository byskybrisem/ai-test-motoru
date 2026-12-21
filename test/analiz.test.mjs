import { test } from "node:test";
import assert from "node:assert/strict";
import { birlestir, duzeltmeIstegi } from "../src/analiz.mjs";
import { sec, rng, etiketEslesir } from "../src/tarzlar.mjs";
import { sablonOzet } from "../src/rapor.mjs";

const oge = (id, x, y, w, h, inView = true) => ({ id, label: id, etiket: id, x, y, w, h, inView });

test("aceleci okuma sırasıyla ilk denenmemiş öğeye basar", () => {
  const items = [oge("b", 200, 10, 50, 40), oge("a", 10, 10, 50, 40), oge("c", 10, 300, 50, 40)];
  const bellek = { denenen: new Set(), sayac: new Map(), rastgele: rng(1) };
  assert.equal(sec("aceleci", { items }, bellek).item.id, "a");
  bellek.denenen.add("a");
  assert.equal(sec("aceleci", { items }, bellek).item.id, "b");
});

test("okumayan en büyük düğmeyi seçer, hepsi denenince kaydırır ya da geri döner", () => {
  const items = [oge("kucuk", 0, 0, 20, 20), oge("buyuk", 0, 50, 300, 60), oge("asagi", 0, 900, 50, 50, false)];
  const bellek = { denenen: new Set(), sayac: new Map(), rastgele: rng(1) };
  assert.equal(sec("okumayan", { items }, bellek).item.id, "buyuk");
  bellek.denenen.add("buyuk"); bellek.denenen.add("kucuk");
  assert.equal(sec("okumayan", { items }, bellek).tur, "kaydir");
  bellek.denenen.add("asagi");
  assert.equal(sec("okumayan", { items }, bellek).tur, "geri");
});

test("meraklı en az denenen öğeyi seçer, ekran dışındakiler dahil", () => {
  const items = [oge("a", 0, 0, 10, 10), oge("b", 0, 900, 10, 10, false)];
  const bellek = { denenen: new Set(), sayac: new Map([["a", 2]]), rastgele: rng(1) };
  assert.equal(sec("merakli", { items }, bellek).item.id, "b");
});

test("rastgele aynı tohumla aynı sırayı verir", () => {
  const items = [oge("a", 0, 0, 10, 10), oge("b", 0, 20, 10, 10), oge("c", 0, 40, 10, 10)];
  const yol = (t) => { const b = { denenen: new Set(), sayac: new Map(), rastgele: rng(t) }; return Array.from({ length: 6 }, () => { const k = sec("rastgele", { items }, b); return k.item?.id || k.tur; }).join(); };
  assert.equal(yol(42), yol(42));
});

test("Türkçe büyük/küçük harf eşleşmesi", () => {
  assert.ok(etiketEslesir("İLK ÜRETİMİ BAŞLAT", "ilk üretimi"));
  assert.ok(!etiketEslesir("MAĞAZA", "ilk"));
});

test("birleştirme: hedefle ilgili örtülü düğme en üste çıkar", () => {
  const olaylar = [
    { tur: "tasan-yazi", etiket: "Ultra Lüks", tarz: "aceleci" },
    { tur: "olu-dugme", etiket: "MAĞAZA", tarz: "aceleci" },
    { tur: "olu-dugme", etiket: "MAĞAZA", tarz: "merakli" },
    { tur: "ortulu-dugme", etiket: "İLK ÜRETİMİ BAŞLAT", tarz: "okumayan", kare: "x.png" },
  ];
  const l = birlestir(olaylar, "İLK ÜRETİMİ BAŞLAT");
  assert.equal(l[0].tur, "ortulu-dugme");
  assert.equal(l[0].hedefle, true);
  assert.equal(l.find((b) => b.tur === "olu-dugme").tarzlar.length, 2);
  assert.match(duzeltmeIstegi(l, "https://ornek.app"), /1\. Başka bir şeyin altında kalan düğme \("İLK ÜRETİMİ BAŞLAT"\)/);
});

test("şablon özet hedef sonucunu söyler", () => {
  const sonuc = { hedef: "X", tarzlar: [{ hedefSaniye: 4.2 }, { hedefSaniye: null }] };
  assert.match(sablonOzet(sonuc, []), /2 test botundan 1 tanesi hedefe ulaştı \(en hızlısı 4.2 saniyede\)/);
});

import { ayir } from "../src/analiz.mjs";
test("tek botun gördüğü gürültülü bulgu doğrulanmamış sayılır, hata kesin kalır", () => {
  const b = (tur, tarzlar) => ({ tur, tarzlar, etiket: "x" });
  const { kesin, supheli } = ayir([b("ortulu-dugme", ["merakli"]), b("ortulu-dugme", ["aceleci", "merakli"]), b("js-hatasi", ["rastgele"])], 5);
  assert.deepEqual(kesin.map((x) => x.tur), ["ortulu-dugme", "js-hatasi"]);
  assert.deepEqual(supheli.map((x) => x.tarzlar), [["merakli"]]);
  assert.equal(ayir([b("olu-dugme", ["merakli"])], 1).kesin.length, 1);
});
