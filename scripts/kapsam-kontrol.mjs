// Site testi başlamadan önce ikinci kontrol (sunucudaki kontrolden bağımsız):
// adres https mi, tam origin doğrulanan kapsamla aynı mı, özel ağ değil mi,
// ve kanıt (/.well-known/testbotlari.txt dosyası ya da _testbotlari TXT kaydı) bu kodu hâlâ içeriyor mu.
import { resolveTxt } from "node:dns/promises";
const { URL_ADRES = "", KAPSAM = "", KANIT = "", KOD = "" } = process.env;
const dur = (neden) => { console.log("KAPSAM_RED " + neden); process.exit(1); };
let u;
try { u = new URL(URL_ADRES); } catch { dur("adres okunamadı"); }
if (u.protocol !== "https:") dur("https değil");
if (u.origin !== KAPSAM) dur("adres doğrulanan origin ile aynı değil");
const h = u.hostname;
if (!h.includes(".") || /^\d+\.\d+\.\d+\.\d+$/.test(h) || h.startsWith("[") || /(^|\.)(localhost|local|internal)$/i.test(h)) dur("özel ağ ya da IP adresi");
if (!/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{40}$/.test(KOD)) dur("kod biçimi geçersiz");
const aranan = `testbotlari-kod=${KOD}`;
let bulundu = false;
if (KANIT === "dns") {
  try { bulundu = (await resolveTxt(`_testbotlari.${h}`)).map((p) => p.join("")).some((k) => k.includes(aranan)); } catch {}
} else if (KANIT === "dosya") {
  try {
    const r = await fetch(u.origin + "/.well-known/testbotlari.txt", { redirect: "manual", signal: AbortSignal.timeout(10000) });
    bulundu = r.status === 200 && (await r.text()).slice(0, 2048).includes(aranan);
  } catch {}
} else dur("bilinmeyen kanıt türü");
if (!bulundu) dur("kanıt bu kodu içermiyor");
console.log("KAPSAM_TAMAM " + u.origin);
