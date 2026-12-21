#!/usr/bin/env node
// Kullanım: node cli.mjs <adres> [--hedef-tikla "İLK ÜRETİMİ BAŞLAT"] [--hedef-metin "Tebrikler"] [--cikti rapor] [--tarzlar aceleci,merakli]
import { parseArgs } from "node:util";
import { calistir } from "./src/motor.mjs";
import { raporYaz } from "./src/rapor.mjs";

const { values, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    "hedef-tikla": { type: "string" },
    "hedef-metin": { type: "string" },
    cikti: { type: "string", default: "rapor" },
    tarzlar: { type: "string" },
    "sure-sn": { type: "string" },
    kapsam: { type: "string" },
  },
});
const url = positionals[0];
if (!url) { console.error("Adres ver: node cli.mjs https://..."); process.exit(2); }
const sonuc = await calistir(url, {
  hedefTikla: values["hedef-tikla"],
  hedefMetin: values["hedef-metin"],
  cikti: values.cikti,
  ...(values.tarzlar ? { tarzlar: values.tarzlar.split(",") } : {}),
  ...(values.kapsam ? { kapsam: values.kapsam } : {}),
  ...(values["sure-sn"] ? { sureSiniri: Number(values["sure-sn"]) * 1000 } : {}),
});
const { bulgular, ozet, ai } = await raporYaz(sonuc, values.cikti);
console.log(ozet);
console.log(`${bulgular.length} bulgu · tarayıcı ${sonuc.tarayiciSaniye} sn · ${ai ? "AI özetli" : "AI yok"} · ${values.cikti}/rapor.html`);
for (const b of bulgular.slice(0, 12)) console.log(`- [${b.puan}] ${b.tur} ${b.etiket ? `"${b.etiket}"` : ""} (${b.tarzlar.join(",")})${b.ayrinti ? " · " + b.ayrinti.slice(0, 140) : ""}`);

if (process.env.ATM_KARE_LOG) {
  const { readFileSync } = await import("node:fs");
  for (const b of bulgular.filter((x) => x.kare).slice(0, Number(process.env.ATM_KARE_LOG) || 3)) {
    console.log(`=====KARE ${b.kare}=====`);
    console.log(readFileSync(`${values.cikti}/kareler/${b.kare}`).toString("base64"));
    console.log("=====SON=====");
  }
}
