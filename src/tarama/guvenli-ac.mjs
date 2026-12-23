// Güvenli girdi alma: ZIP ya da klasörden yeni, boş bir geçici klasöre kopyalar. Hiçbir şey çalıştırılmaz.
// Engellenenler: mutlak yol, "..", ters bölü hileleri, sembolik bağlar, .git ve node_modules, gizli/kimlik dosyaları,
// arşiv bombası (oran, toplam ve dosya boyutu), çok sayıda dosya ve derinlik. ZIP64 ve şifreli ZIP desteklenmez (reddedilir).
import { readFileSync, writeFileSync, mkdirSync, lstatSync, readdirSync, mkdtempSync, statSync } from "node:fs";
import { join, resolve, sep, basename, dirname, relative } from "node:path";
import { tmpdir } from "node:os";
import { inflateRawSync } from "node:zlib";

export const SINIR = { arsivBayt: 64 * 1024 * 1024, dosya: 5000, dosyaBayt: 5 * 1024 * 1024, toplamBayt: 100 * 1024 * 1024, derinlik: 20, oran: 200 };
const ATLA_KLASOR = new Set([".git", "node_modules", ".hg", ".svn", ".cache", "coverage"]);
const GIZLI = [/^\.env(\..*)?$/i, /\.pem$/i, /\.key$/i, /^id_(rsa|dsa|ecdsa|ed25519)/i, /\.p12$/i, /\.pfx$/i, /^\.npmrc$/i, /^\.netrc$/i, /^credentials/i, /secret/i, /\.keystore$/i];

export function yolDenetle(ham) {
  const ad = ham.replace(/\\/g, "/");
  if (!ad || ad.includes("\0")) return { red: "geçersiz ad" };
  if (ad.startsWith("/") || /^[a-zA-Z]:/.test(ad)) return { red: "mutlak yol" };
  const parca = ad.split("/").filter((p) => p !== "" && p !== ".");
  if (parca.some((p) => p === "..")) return { red: "üst klasöre çıkan yol" };
  if (parca.length > SINIR.derinlik) return { red: "derinlik sınırı" };
  if (parca.slice(0, -1).some((p) => ATLA_KLASOR.has(p)) || ATLA_KLASOR.has(parca.at(-1))) return { atla: "bağımlılık/sürüm klasörü" };
  if (GIZLI.some((r) => r.test(parca.at(-1) || ""))) return { atla: "gizli/kimlik dosyası" };
  return { yol: parca.join("/") };
}

function hedefeYaz(kok, yol, veri) {
  const tam = resolve(kok, yol);
  if (!tam.startsWith(resolve(kok) + sep)) throw new Error("yol kök dışına çıkıyor: " + yol);
  mkdirSync(dirname(tam), { recursive: true });
  writeFileSync(tam, veri, { mode: 0o644, flag: "wx" });
}

export function zipAc(zipYolu, kok, sinir = SINIR) {
  const st = statSync(zipYolu);
  if (st.size > sinir.arsivBayt) throw new Error("arşiv boyut sınırı aşıldı");
  const b = readFileSync(zipYolu);
  let eocd = -1;
  for (let i = b.length - 22; i >= Math.max(0, b.length - 65557); i--) if (b.readUInt32LE(i) === 0x06054b50) { eocd = i; break; }
  if (eocd < 0) throw new Error("ZIP sonu bulunamadı (geçerli ZIP değil)");
  const adet = b.readUInt16LE(eocd + 10), cdBoy = b.readUInt32LE(eocd + 12), cdOff = b.readUInt32LE(eocd + 16);
  if (adet === 0xffff || cdOff === 0xffffffff) throw new Error("ZIP64 desteklenmiyor");
  if (adet > sinir.dosya) throw new Error(`dosya sayısı sınırı aşıldı (${adet} > ${sinir.dosya})`);
  if (cdOff + cdBoy > b.length) throw new Error("bozuk merkez dizini");
  const yazilan = [], atlanan = []; let toplam = 0, p = cdOff;
  for (let k = 0; k < adet; k++) {
    if (b.readUInt32LE(p) !== 0x02014b50) throw new Error("bozuk merkez dizini kaydı");
    const yapan = b.readUInt8(p + 5), bayrak = b.readUInt16LE(p + 8), yontem = b.readUInt16LE(p + 10);
    const sikBoy = b.readUInt32LE(p + 20), boy = b.readUInt32LE(p + 24), nl = b.readUInt16LE(p + 28), el = b.readUInt16LE(p + 30), cl = b.readUInt16LE(p + 32);
    const dis = b.readUInt32LE(p + 38), yerel = b.readUInt32LE(p + 42);
    const ham = b.subarray(p + 46, p + 46 + nl).toString("utf8"); p += 46 + nl + el + cl;
    if (ham.endsWith("/")) continue;
    const mod = (dis >>> 16) & 0o170000;
    if (yapan === 3 && mod === 0o120000) { atlanan.push({ ad: ham, neden: "sembolik bağ" }); continue; }
    if (yapan === 3 && mod !== 0 && mod !== 0o100000) { atlanan.push({ ad: ham, neden: "olağan dosya değil" }); continue; }
    const d = yolDenetle(ham);
    if (d.red) throw new Error(`güvensiz yol reddedildi: ${ham} (${d.red})`);
    if (d.atla) { atlanan.push({ ad: ham, neden: d.atla }); continue; }
    if (bayrak & 1) throw new Error("şifreli ZIP desteklenmiyor");
    if (boy === 0xffffffff || sikBoy === 0xffffffff) throw new Error("ZIP64 desteklenmiyor");
    if (boy > sinir.dosyaBayt) { atlanan.push({ ad: ham, neden: "dosya boyut sınırı" }); continue; }
    if (boy > 1024 * 1024 && sikBoy > 0 && boy / sikBoy > sinir.oran) throw new Error("arşiv bombası şüphesi (sıkıştırma oranı)");
    toplam += boy; if (toplam > sinir.toplamBayt) throw new Error("toplam açılmış boyut sınırı aşıldı");
    if (b.readUInt32LE(yerel) !== 0x04034b50) throw new Error("bozuk yerel başlık");
    const bas = yerel + 30 + b.readUInt16LE(yerel + 26) + b.readUInt16LE(yerel + 28);
    const sik = b.subarray(bas, bas + sikBoy);
    let veri;
    if (yontem === 0) veri = sik;
    else if (yontem === 8) veri = inflateRawSync(sik, { maxOutputLength: boy + 1 });
    else throw new Error("desteklenmeyen sıkıştırma yöntemi " + yontem);
    if (veri.length !== boy) throw new Error("bildirilen ve gerçek boyut uyuşmuyor: " + ham);
    hedefeYaz(kok, d.yol, veri); yazilan.push(d.yol);
  }
  return { yazilan, atlanan, toplamBayt: toplam };
}

export function klasorKopyala(kaynak, kok, sinir = SINIR) {
  const yazilan = [], atlanan = []; let toplam = 0;
  const gez = (dir, rel) => {
    for (const ad of readdirSync(dir)) {
      const tam = join(dir, ad), r = rel ? rel + "/" + ad : ad, st = lstatSync(tam);
      if (st.isSymbolicLink()) { atlanan.push({ ad: r, neden: "sembolik bağ" }); continue; }
      const d = yolDenetle(r + (st.isDirectory() ? "/x" : ""));
      if (d.red) throw new Error(`güvensiz yol: ${r} (${d.red})`);
      if (d.atla) { atlanan.push({ ad: r, neden: d.atla }); continue; }
      if (st.isDirectory()) { gez(tam, r); continue; }
      if (!st.isFile()) { atlanan.push({ ad: r, neden: "olağan dosya değil" }); continue; }
      if (st.size > sinir.dosyaBayt) { atlanan.push({ ad: r, neden: "dosya boyut sınırı" }); continue; }
      if (yazilan.length >= sinir.dosya) throw new Error("dosya sayısı sınırı aşıldı");
      toplam += st.size; if (toplam > sinir.toplamBayt) throw new Error("toplam boyut sınırı aşıldı");
      hedefeYaz(kok, r, readFileSync(tam)); yazilan.push(r);
    }
  };
  gez(resolve(kaynak), "");
  return { yazilan, atlanan, toplamBayt: toplam };
}

// Girdiyi yeni geçici klasöre alır; tüm dosyalar tek bir üst klasördeyse kökü oraya indirir.
export function girdiAl(yol, { sinir = SINIR, geciciKok = tmpdir() } = {}) {
  const kok = mkdtempSync(join(geciciKok, "tarama-"));
  const st = lstatSync(yol);
  if (st.isSymbolicLink()) throw new Error("girdi sembolik bağ olamaz");
  const r = st.isDirectory() ? klasorKopyala(yol, kok, sinir) : zipAc(yol, kok, sinir);
  const ust = new Set(r.yazilan.map((y) => y.split("/")[0]));
  const tekUst = ust.size === 1 && r.yazilan.every((y) => y.includes("/")) ? [...ust][0] : null;
  return { kok: tekUst ? join(kok, tekUst) : kok, geciciKlasor: kok, tur: st.isDirectory() ? "klasor" : "zip", ...r, dosyalar: tekUst ? r.yazilan.map((y) => relative(tekUst, y)) : r.yazilan };
}
