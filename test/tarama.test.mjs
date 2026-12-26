// Otomatik tarama (scan) testleri: güvenli açma, kum havuzu, statik mod ve alan bağımsız geliştirme seti.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync, mkdirSync, symlinkSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync, crc32 } from "node:zlib";
import { spawnSync } from "node:child_process";
import { girdiAl, zipAc, SINIR } from "../src/tarama/guvenli-ac.mjs";
import { yetenek, sandikta, cagrilariYurut } from "../src/tarama/kum-havuzu.mjs";
import { tara } from "../src/tarama/tara.mjs";

const KOK = dirname(dirname(fileURLToPath(import.meta.url)));
const GEL = join(KOK, "test", "tarama", "gelistirme");
const gecici = () => mkdtempSync(join(tmpdir(), "tarama-test-"));

// Küçük ZIP yazıcı: { ad, veri, mod?, sikistir?, bildirilenBoy? }
function zipYaz(yol, girdiler) {
  const yerel = [], merkez = []; let off = 0;
  for (const g of girdiler) {
    const veri = Buffer.isBuffer(g.veri) ? g.veri : Buffer.from(g.veri ?? "");
    const sik = g.sikistir ? deflateRawSync(veri) : veri;
    const ad = Buffer.from(g.ad), crc = crc32(veri), boy = g.bildirilenBoy ?? veri.length, yontem = g.sikistir ? 8 : 0;
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0); lh.writeUInt16LE(20, 4); lh.writeUInt16LE(yontem, 8);
    lh.writeUInt32LE(crc, 14); lh.writeUInt32LE(sik.length, 18); lh.writeUInt32LE(boy, 22); lh.writeUInt16LE(ad.length, 26);
    yerel.push(lh, ad, sik);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0); ch.writeUInt16LE((3 << 8) | 20, 4); ch.writeUInt16LE(20, 6); ch.writeUInt16LE(yontem, 10);
    ch.writeUInt32LE(crc, 16); ch.writeUInt32LE(sik.length, 20); ch.writeUInt32LE(boy, 24); ch.writeUInt16LE(ad.length, 28);
    ch.writeUInt32LE(((g.mod ?? 0o100644) << 16) >>> 0, 38); ch.writeUInt32LE(off, 42);
    merkez.push(ch, ad);
    off += 30 + ad.length + sik.length;
  }
  const cd = Buffer.concat(merkez), son = Buffer.alloc(22);
  son.writeUInt32LE(0x06054b50, 0); son.writeUInt16LE(girdiler.length, 8); son.writeUInt16LE(girdiler.length, 10);
  son.writeUInt32LE(cd.length, 12); son.writeUInt32LE(off, 16);
  writeFileSync(yol, Buffer.concat([...yerel, cd, son]));
  return yol;
}

test("güvenli açma: üst klasöre çıkan ve mutlak yollar reddedilir", () => {
  const d = gecici();
  assert.throws(() => girdiAl(zipYaz(join(d, "a.zip"), [{ ad: "../kacak.js", veri: "1" }])), /üst klasöre/);
  assert.throws(() => girdiAl(zipYaz(join(d, "b.zip"), [{ ad: "/etc/kacak.js", veri: "1" }])), /mutlak yol/);
  assert.throws(() => girdiAl(zipYaz(join(d, "c.zip"), [{ ad: "a\\..\\..\\k.js", veri: "1" }])), /üst klasöre/);
  assert.equal(existsSync(join(dirname(d), "kacak.js")), false);
});

test("güvenli açma: sembolik bağ, gizli dosya ve bağımlılık klasörü atlanır", () => {
  const d = gecici();
  const r = girdiAl(zipYaz(join(d, "a.zip"), [
    { ad: "p/index.js", veri: "export const f = () => 1;" },
    { ad: "p/bag", veri: "/etc/passwd", mod: 0o120777 },
    { ad: "p/.env", veri: "SIR=1" },
    { ad: "p/id_rsa", veri: "x" },
    { ad: "p/node_modules/x/index.js", veri: "1" },
    { ad: "p/.git/config", veri: "1" },
  ]));
  assert.deepEqual(r.dosyalar, ["index.js"]);
  const nedenler = r.atlanan.map((a) => a.neden);
  assert.ok(nedenler.includes("sembolik bağ"));
  assert.ok(nedenler.includes("gizli/kimlik dosyası"));
  assert.ok(nedenler.includes("bağımlılık/sürüm klasörü"));
  rmSync(r.geciciKlasor, { recursive: true, force: true });
});

test("güvenli açma: arşiv bombası, yalan boyut ve dosya sayısı sınırı", () => {
  const d = gecici();
  const buyuk = Buffer.alloc(3 * 1024 * 1024, 0);
  assert.throws(() => girdiAl(zipYaz(join(d, "a.zip"), [{ ad: "b.txt", veri: buyuk, sikistir: true }])), /bombası/);
  assert.throws(() => girdiAl(zipYaz(join(d, "b.zip"), [{ ad: "b.txt", veri: Buffer.alloc(200000, 0), sikistir: true, bildirilenBoy: 10 }])));
  const cok = Array.from({ length: 6 }, (_, i) => ({ ad: `f${i}.js`, veri: "1" }));
  assert.throws(() => zipAc(zipYaz(join(d, "c.zip"), cok), gecici(), { ...SINIR, dosya: 5 }), /dosya sayısı/);
  assert.throws(() => girdiAl(zipYaz(join(d, "d.zip"), [{ ad: "x.js", veri: "1" }, { ad: "x.js", veri: "2" }])));
});

test("güvenli açma: klasör girdisinde sembolik bağlar izlenmez", () => {
  const d = gecici(), p = join(d, "proje");
  mkdirSync(join(p, "src"), { recursive: true });
  writeFileSync(join(p, "src", "a.js"), "export const a = 1;");
  writeFileSync(join(p, ".env.local"), "SIR=1");
  symlinkSync("/etc", join(p, "disari"));
  symlinkSync("/etc/hostname", join(p, "src", "host.js"));
  const r = girdiAl(p);
  assert.equal(r.dosyalar.length, 1);
  assert.ok(r.dosyalar[0].endsWith("a.js"));
  const atl = r.atlanan.map((a) => `${a.ad}:${a.neden}`);
  assert.ok(atl.includes("disari:sembolik bağ") && atl.includes("src/host.js:sembolik bağ") && atl.includes(".env.local:gizli/kimlik dosyası"));
  rmSync(r.geciciKlasor, { recursive: true, force: true });
});

const DINAMIK = yetenek().dinamik;
// CI'da TARAMA_KUM_ZORUNLU=1: yalıtım yoksa testler atlanmaz, başarısız olur.
const ZORUNLU = process.env.TARAMA_KUM_ZORUNLU === "1";
test("kum havuzu yeteneği (CI'da zorunlu)", () => {
  if (ZORUNLU) assert.equal(yetenek().dinamik, true, "eksik: " + yetenek().eksik.join(", "));
});

test("kum havuzu: dışarı okuma, yazma, alt süreç ve ağ engelli", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok" }, async () => {
  const d = gecici();
  writeFileSync(join(d, "deneme.mjs"), `
    import fs from "node:fs"; import net from "node:net";
    const sonuc = {};
    try { fs.readFileSync("/etc/hostname"); sonuc.oku = "acik"; } catch (e) { sonuc.oku = e.code; }
    try { fs.writeFileSync("${d}/yaz.txt", "x"); sonuc.yaz = "acik"; } catch (e) { sonuc.yaz = e.code; }
    try { (await import("node:child_process")).execSync("true"); sonuc.alt = "acik"; } catch (e) { sonuc.alt = e.code; }
    sonuc.env = Object.keys(process.env).sort().join(",");
    sonuc.ag = await new Promise((c) => { const s = net.connect(53, "1.1.1.1"); s.on("connect", () => { s.destroy(); c("acik"); }); s.on("error", (e) => c(e.code)); setTimeout(() => c("zaman"), 3000); });
    console.log(JSON.stringify(sonuc));`);
  const r = await sandikta({ okunur: [d], argv: [join(d, "deneme.mjs")], cwd: d, zamanAsimiMs: 15000 });
  const s = JSON.parse(r.stdout.trim().split("\n").at(-1));
  assert.equal(s.oku, "ERR_ACCESS_DENIED");
  assert.equal(s.yaz, "ERR_ACCESS_DENIED");
  assert.equal(s.alt, "ERR_ACCESS_DENIED");
  assert.notEqual(s.ag, "acik");
  assert.equal(s.env, "LANG,TZ");
  assert.equal(existsSync(join(d, "yaz.txt")), false);
});

test("kum havuzu: sonsuz döngü öldürülür, sonraki görev çalışır; bellek canavarı kesilir", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok" }, async () => {
  const d = gecici();
  writeFileSync(join(d, "m.mjs"), "export const dongu = () => { for (;;) {} };\nexport const iki = (x) => x * 2;\nexport const yut = () => { const a = []; for (;;) a.push(new Array(1e6).fill(1)); };\n");
  const r = await cagrilariYurut(d, [
    { modul: "m.mjs", fonksiyon: "dongu", argumanlar: [] },
    { modul: "m.mjs", fonksiyon: "iki", argumanlar: [21] },
  ], { zamanAsimiMs: 3000 });
  assert.equal(r.sonuc[0].zamanAsimi, true);
  assert.equal(r.sonuc[1].donus, 42);
  const y = await cagrilariYurut(d, [{ modul: "m.mjs", fonksiyon: "yut", argumanlar: [] }, { modul: "m.mjs", fonksiyon: "iki", argumanlar: [1] }], { zamanAsimiMs: 20000 });
  assert.ok(y.sonuc[0].cokme || y.sonuc[0].zamanAsimi);
  assert.equal(y.sonuc[1].donus, 2);
});

test("statik mod: yabancı kod hiç çalıştırılmaz", async () => {
  const r = await tara(join(GEL, "sayilar", "hatali"), { yalnizStatik: true, butce: 50 });
  assert.equal(r.rapor.yalitim.kullanilan.startsWith("yalnız statik"), true);
  assert.equal(r.rapor.sonuc.senaryo ?? 0, 0);
  assert.ok(r.rapor.kesif.disaAktarilanFonksiyon >= 5);
  assert.ok(r.rapor.sozlesmeler.length >= 5);
});

const BEKLENEN = {
  sayilar: ["percentOf", "isEven", "average", "inWindow", "remaining", "stepCount"],
  metinler: ["countWords", "uniqueSorted", "initials", "isShortCode"],
  sepet: ["applyCoupon", "shippingFee", "lineCount"],
};

for (const [proje, fonklar] of Object.entries(BEKLENEN)) {
  test(`geliştirme seti ${proje}: hatalı kopyada beklenen bulgular, temiz kopyada sıfır alarm`, { skip: !DINAMIK && !ZORUNLU && "yalıtım yok", timeout: 120000 }, async () => {
    const h = await tara(join(GEL, proje, "hatali"), { butce: 400 });
    const bulunan = new Set(h.rapor.sonuc.bulgular.map((b) => b.fonksiyon).filter(Boolean));
    for (const f of fonklar) assert.ok(bulunan.has(f), `${proje}: ${f} bulunmadı`);
    for (const b of h.rapor.sonuc.bulgular.filter((x) => x.karsiOrnek)) assert.equal(b.yenidenUretim, "3/3");
    const t = await tara(join(GEL, proje, "temiz"), { butce: 400 });
    assert.equal(t.rapor.sonuc.bulgular.length, 0, JSON.stringify(t.rapor.sonuc.bulgular.map((b) => [b.fonksiyon, b.denetim])));
    assert.equal(t.rapor.sonuc.supheli.length, 0);
  });
}

test("sepet: mevcut test ve belgeli komut çöküşü ayrı bulgu olarak gelir", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok", timeout: 120000 }, async () => {
  const h = await tara(join(GEL, "sepet", "hatali"), { butce: 100 });
  const tur = new Set(h.rapor.sonuc.bulgular.map((b) => b.denetim));
  assert.ok(tur.has("mevcutTest"));
  assert.ok(tur.has("belgeliKomut"));
});

test("CLI: node cli.mjs scan <zip> rapor.json üretir", { skip: !DINAMIK && !ZORUNLU && "yalıtım yok", timeout: 120000 }, () => {
  const d = gecici();
  const src = readFileSync(join(GEL, "metinler", "hatali", "src", "text.js"));
  const oku = readFileSync(join(GEL, "metinler", "hatali", "README.md"));
  const zip = zipYaz(join(d, "proje.zip"), [{ ad: "proje/README.md", veri: oku }, { ad: "proje/src/text.js", veri: src, sikistir: true }, { ad: "proje/.env", veri: "SIR=1" }]);
  const r = spawnSync(process.execPath, [join(KOK, "cli.mjs"), "scan", zip, "--cikti", join(d, "rapor"), "--butce", "120"], { encoding: "utf8", timeout: 110000 });
  assert.equal(r.status, 0, r.stderr);
  const ozet = JSON.parse(r.stdout.trim().split("\n").at(-1));
  assert.ok(ozet.kanitli >= 3);
  const rapor = JSON.parse(readFileSync(join(d, "rapor", "rapor.json"), "utf8"));
  assert.ok(rapor.girdi.atlanan.some((a) => a.ad.endsWith(".env")));
  assert.ok(existsSync(join(d, "rapor", "senaryolar.jsonl")));
});

test("kum havuzu: TypeScript modülü yüklenir, bellek sınırı yine de uygulanır", async (t) => {
  if (!yetenek().dinamik) return t.skip("yalıtım yok");
  const d = mkdtempSync(join(tmpdir(), "kum-ts-"));
  t.after(() => rmSync(d, { recursive: true, force: true }));
  writeFileSync(join(d, "m.ts"), "export const ikiKat = (n: number): number => n * 2;\n");
  writeFileSync(join(d, "ts.mjs"), `const m = await import(${JSON.stringify(join(d, "m.ts"))}); console.log(m.ikiKat(21));`);
  writeFileSync(join(d, "buyuk.mjs"), "const b = Buffer.alloc(4 * 1024 ** 3); console.log(b.length);");
  if (process.features.typescript) {
    const ts = await sandikta({ okunur: [d], argv: [join(d, "ts.mjs")], cwd: d, zamanAsimiMs: 15000 });
    assert.equal(ts.out?.trim?.() ?? ts.stdout?.trim?.(), "42", JSON.stringify(ts).slice(0, 400));
  }
  const b = await sandikta({ okunur: [d], argv: [join(d, "buyuk.mjs")], cwd: d, zamanAsimiMs: 15000 });
  assert.notEqual((b.out ?? b.stdout ?? "").trim(), String(4 * 1024 ** 3));
});

test("JSDoc dönüş tipi: yapılı tipler temel türe çevrilir, anlaşılmayan tipte çekimser kalınır", async () => {
  const { jsdocTipleri } = await import("../src/tarama/sozlesme-cikar.mjs");
  assert.deepEqual(jsdocTipleri("{discount:number, net:number}"), ["object"]);
  assert.deepEqual(jsdocTipleri("{number}"), ["number"]);
  assert.deepEqual(jsdocTipleri("Array<{code:string}>"), ["array"]);
  assert.deepEqual(jsdocTipleri("string[]"), ["array"]);
  assert.deepEqual(jsdocTipleri("?number").sort(), ["null", "number"]);
  for (const t of ["Date", "Promise<number>", "MyThing", "*", "number|Date"]) assert.equal(jsdocTipleri(t), null);
});

test("belge–kod: eşik, yuvarlama ve sınır yönü çelişkileri; temiz kodda sessiz", async (t) => {
  const { belgeKodDenetle } = await import("../src/tarama/belge-kod.mjs");
  const yap = (kod) => {
    const d = mkdtempSync(join(tmpdir(), "bk-")); t.after(() => rmSync(d, { recursive: true, force: true }));
    mkdirSync(join(d, "src"));
    writeFileSync(join(d, "README.md"), "# Parking\n\n## Fees\n\nStays of 3 hours or more pay the day rate. The parked minutes are rounded up to whole minutes.\n\n## Discounts\n\nThe member price is never below the minimum price.\n\nFrequent parkers may have at most five passes.\n");
    writeFileSync(join(d, "src/fees.js"), kod);
    return belgeKodDenetle(d, { belgeler: ["README.md"], kaynak: ["src/fees.js"] });
  };
  const temiz = `export const DAY_RATE_HOURS = 3;
export function dayRate(stayHours) { return stayHours >= DAY_RATE_HOURS; }
export function parkedMinutes(parkedMs) { return Math.ceil(parkedMs / 60000); }
export function memberPrice(price, minimumPrice) { return Math.max(price * 0.9, minimumPrice); }
export function canBuyPass(passes) { return passes < 5; }`;
  assert.equal(yap(temiz).bulgular.length, 0);
  const hatali = temiz.replace(">= DAY_RATE_HOURS", "> DAY_RATE_HOURS").replace("Math.ceil(parkedMs", "Math.floor(parkedMs").replace("Math.max(price", "Math.min(price");
  const r = yap(hatali);
  assert.deepEqual(r.bulgular.map((b) => b.denetim).sort(), ["belgeKod.esik", "belgeKod.sinirYonu", "belgeKod.yuvarlama"]);
  // Kapasite sorusu (can/may) "önce mi sonra mı" belirsizliği yüzünden bulgu üretmez.
  assert.equal(yap(temiz.replace("passes < 5", "passes <= 5")).bulgular.length, 0);
});

test("yabancı adlar: constructor/__proto__/toString gibi adlar taramayı düşürmez ve parametre kaybolmaz", async (t) => {
  const { sozluk, oz } = await import("../src/tarama/guvenli-nesne.mjs");
  const d = sozluk({ a: 1 });
  assert.equal(oz(d, "constructor"), undefined); assert.equal(oz({}, "toString"), undefined); assert.equal(oz(d, "a"), 1);
  d["__proto__"] = 5; assert.equal(Object.keys(d).includes("__proto__"), true);
  if (!yetenek().dinamik) { t.skip("yalıtım yok"); return; }
  const kok = gecici(); mkdirSync(join(kok, "src"));
  writeFileSync(join(kok, "package.json"), JSON.stringify({ name: "adlar", type: "module" }));
  writeFileSync(join(kok, "README.md"), "# Adlar\n\n- `sum(constructor, __proto__)` returns constructor plus __proto__.\n- `count(items)`: items have constructor, toString and valueOf fields; returns the number of items.\n");
  writeFileSync(join(kok, "src", "index.js"), [
    "/** @param {number} constructor @param {number} __proto__ @returns {number} */",
    "export function sum(constructor, __proto__) { return constructor + __proto__; }",
    "export function count(items) { return items.filter((r) => r.constructor !== undefined && r.toString !== undefined && r.valueOf !== undefined).length; }",
    "export function toString(hasOwnProperty) { return String(hasOwnProperty); }",
    "function constructorFn(x) { return x; }", "export { constructorFn as constructor };",
  ].join("\n"));
  const r = await tara(kok, { butce: 120, tohum: 7 });
  const s = r.rapor.sonuc;
  assert.deepEqual(s.motorHatalari, []);
  const sum = r.rapor.sozlesmeler.find((x) => x.fonksiyon === "sum");
  assert.deepEqual(Object.keys(sum.params), ["constructor", "__proto__"]);
  assert.equal(s.kanitliBulgu ?? s.bulgular.length, 0);
  rmSync(r.gecici, { recursive: true, force: true });
});

test("tarama bitirilemezse CLI yine rapor.json yazar ve çıkış kodu 2 olur", () => {
  const kok = gecici(), cikti = join(kok, "out");
  const p = spawnSync(process.execPath, [join(dirname(fileURLToPath(import.meta.url)), "..", "cli.mjs"), "scan", join(kok, "yok.zip"), "--cikti", cikti], { encoding: "utf8" });
  assert.equal(p.status, 2);
  const r = JSON.parse(readFileSync(join(cikti, "rapor.json"), "utf8"));
  assert.equal(r.tamamlanmadi, true); assert.ok(r.hata);
});
