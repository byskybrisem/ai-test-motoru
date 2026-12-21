// GitHub form gövdesinden adres ve hedefi okur, güvenli mi diye bakar. Çıktı: GITHUB_OUTPUT'a url= ve hedef=
import { appendFileSync } from "node:fs";
const govde = process.env.ISSUE_BODY || "";
const alan = (baslik) => {
  const m = govde.match(new RegExp(`###\\s*${baslik}[^\\n]*\\n+([^\\n]+)`, "i"));
  const v = m ? m[1].trim() : "";
  return v === "_No response_" ? "" : v;
};
const ham = alan("Adres");
const hedef = alan("Hedef düğme").slice(0, 60).replace(/[\r\n"`$\\]/g, "");
let hata = "";
let url = "";
try {
  const u = new URL(ham);
  if (!/^https?:$/.test(u.protocol)) hata = "Adres http ya da https ile başlamalı.";
  else if (/^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[)/i.test(u.hostname) || !u.hostname.includes(".")) hata = "Yerel ya da iç ağ adresleri test edilmez.";
  else url = u.href;
} catch { hata = "Adres okunamadı. Örnek: https://ornek.com"; }
const cikti = process.env.GITHUB_OUTPUT;
const yaz = (k, v) => (cikti ? appendFileSync(cikti, `${k}=${v}\n`) : console.log(`${k}=${v}`));
yaz("url", url); yaz("hedef", hedef); yaz("hata", hata);
