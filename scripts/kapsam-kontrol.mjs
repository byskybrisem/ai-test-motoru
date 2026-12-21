// Site testi başlamadan önce ikinci kontrol: adres https mi, tam origin doğrulanan kapsamla aynı mı,
// ve alan adındaki _testbotlari TXT kaydı bu belirteci hâlâ içeriyor mu. Biri tutmazsa test başlamaz.
import { resolveTxt } from "node:dns/promises";
const { URL_ADRES = "", KAPSAM = "", BELIRTEC = "" } = process.env;
const dur = (neden) => { console.log("KAPSAM_RED " + neden); process.exit(1); };
let u;
try { u = new URL(URL_ADRES); } catch { dur("adres okunamadı"); }
if (u.protocol !== "https:") dur("https değil");
if (u.origin !== KAPSAM) dur("adres doğrulanan origin ile aynı değil");
if (!/^\d{10}\.[a-f0-9]{32}\.[a-f0-9]{40}$/.test(BELIRTEC)) dur("belirteç biçimi geçersiz");
if (Number(BELIRTEC.split(".")[0]) * 1000 <= Date.now()) dur("belirtecin süresi dolmuş");
let kayitlar = [];
try { kayitlar = (await resolveTxt(`_testbotlari.${u.hostname}`)).map((p) => p.join("")); } catch { dur("TXT kaydı bulunamadı"); }
if (!kayitlar.some((k) => k.trim() === `testbotlari=${BELIRTEC}`)) dur("TXT kaydı bu belirteci içermiyor");
console.log("KAPSAM_TAMAM " + u.origin);
