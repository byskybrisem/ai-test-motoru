// Bağlam dilimleme: her dışa aktarılan fonksiyon için küçük, satır numaralı bir kanıt dilimi kurar.
// Kaynaklar: belge paragrafları (README, GUIDE, docs/*.md…), fonksiyonun üstündeki yorum/JSDoc satırları,
// mevcut testlerde fonksiyonun geçtiği satırlar. Fonksiyon GÖVDESİ modele verilmez: beklenen değer koddan değil
// belgeden gelmeli. İmza veya formül önkoşulu yoktur; ilgililik ad/modül/parametre sözcükleriyle puanlanır.
import { readFileSync } from "node:fs";
import { join, basename, extname } from "node:path";

const kelimeler = (ad) => String(ad || "").replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase().split(/\s+/).filter((w) => w.length >= 4);
const kac = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export function belgeParcalari(kok, belgeler) {
  const parca = [];
  for (const b of belgeler) {
    let satirlar; try { satirlar = readFileSync(join(kok, b), "utf8").split("\n"); } catch { continue; }
    let bas = null, kodBlogu = false, baslik = "";
    const kapat = (son) => { if (bas !== null) { const metin = satirlar.slice(bas, son + 1).join("\n").trim(); if (metin) parca.push({ dosya: b, bas: bas + 1, son: son + 1, metin, baslik }); } bas = null; };
    satirlar.forEach((s, i) => {
      if (/^\s*```/.test(s)) { if (!kodBlogu) { kapat(i - 1); bas = i; kodBlogu = true; } else { kodBlogu = false; kapat(i); } return; }
      if (kodBlogu) return;
      if (/^\s*#{1,6}\s/.test(s)) { kapat(i - 1); baslik = s.replace(/^\s*#+\s*/, "").trim(); bas = i; return; }
      if (!s.trim()) { kapat(i - 1); return; }
      if (bas === null) bas = i;
      if (i - bas >= 14) kapat(i);
    });
    kapat(satirlar.length - 1);
  }
  return parca;
}

function yorumSatirlari(kok, fn) {
  let satirlar; try { satirlar = readFileSync(join(kok, fn.dosya), "utf8").split("\n"); } catch { return null; }
  const out = []; let i = fn.satir - 2, blok = false;
  while (i >= 0 && out.length < 16) {
    const s = satirlar[i];
    if (/\*\/\s*$/.test(s)) blok = true;
    if (blok || /^\s*\/\//.test(s)) { out.unshift({ no: i + 1, s }); if (/^\s*\/\*/.test(s)) blok = false; i--; continue; }
    if (!s.trim() && out.length === 0) { i--; continue; }
    break;
  }
  return out.length ? { dosya: fn.dosya, bas: out[0].no, son: out.at(-1).no, metin: out.map((x) => x.s).join("\n"), tur: "yorum" } : null;
}

function testSatirlari(kok, testler, fn) {
  const re = new RegExp(`\\b${kac(fn.ad)}\\b`); const out = [];
  for (const t of testler) {
    let satirlar; try { satirlar = readFileSync(join(kok, t), "utf8").split("\n"); } catch { continue; }
    satirlar.forEach((s, i) => { if (out.length < 10 && re.test(s)) out.push({ dosya: t, bas: i + 1, son: i + 1, metin: s, tur: "test" }); });
  }
  return out;
}

export function puanla(p, fn) {
  const m = p.metin.toLowerCase(); let puan = 0; const neden = [];
  if (new RegExp(`\\b${kac(fn.ad.toLowerCase())}\\b`).test(m)) { puan += 10; neden.push("ad"); }
  for (const w of kelimeler(fn.ad)) if (m.includes(w)) { puan += 2; neden.push(w); }
  const modul = basename(fn.dosya, extname(fn.dosya));
  for (const w of new Set([modul.toLowerCase(), ...kelimeler(modul)])) if (w.length >= 4 && new RegExp(`\\b${kac(w)}`).test(m)) { puan += 3; neden.push("modül:" + w); }
  for (const pr of fn.params) for (const w of kelimeler(pr.ad || "")) if (m.includes(w)) { puan += 1; neden.push("param:" + w); }
  return { puan, neden };
}

const numarali = (p) => p.metin.split("\n").map((s, i) => `${p.bas + i}| ${s}`).join("\n");

// fn için dilim: { metin (modele giden, satır numaralı), kaynaklar: [{dosya,bas,son,metin,tur,puan}], puan }
export function dilimKur(kok, fn, { parcalar, testler, sinirKarakter = 1800 }) {
  const secili = [];
  const yorum = yorumSatirlari(kok, fn); if (yorum) secili.push({ ...yorum, puan: 6 });
  const belge = parcalar.map((p) => ({ ...p, tur: "belge", ...puanla(p, fn) })).filter((p) => p.puan >= 3).sort((a, b) => b.puan - a.puan);
  let uzunluk = secili.reduce((a, p) => a + p.metin.length, 0);
  for (const p of belge) { if (uzunluk + p.metin.length > sinirKarakter) continue; secili.push(p); uzunluk += p.metin.length; if (secili.length >= 6) break; }
  for (const t of testSatirlari(kok, testler, fn)) { if (uzunluk + t.metin.length > sinirKarakter + 400) break; secili.push({ ...t, puan: 4 }); uzunluk += t.metin.length; }
  const metin = secili.map((p) => `[${p.dosya}:${p.bas}-${p.son}${p.tur === "test" ? " (test)" : p.tur === "yorum" ? " (comment above the function)" : ""}]\n${numarali(p)}`).join("\n\n");
  const puan = Math.max(0, ...secili.map((p) => p.puan));
  return { metin, kaynaklar: secili.map(({ dosya, bas, son, metin, tur, puan }) => ({ dosya, bas, son, metin, tur, puan })), puan };
}
