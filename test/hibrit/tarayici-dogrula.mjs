// CI: hibrit katmanın tarayıcı yakalaması, adaptörle aynı sonuçları vermeli ve kapsam dışı isteği engellemeli.
import { readFileSync } from "node:fs";
const r = JSON.parse(readFileSync(process.argv[2], "utf8"));
const beklenen = { "eşik": "hata", "üstü": "gecti", "eşik dahil": "hata", "altı": "gecti", "şema varsayımı": "belirsiz", "kuralsız": "belirsiz" };
const gercek = Object.fromEntries(r.bulgular.map((b) => [b.senaryo, b.sonuc]));
let ok = JSON.stringify(gercek) === JSON.stringify(beklenen);
if (r.asamalar.motor.yontem !== "tarayici") ok = false;
if (!(r.asamalar.motor.kapsamDisiEngellenen >= 1)) ok = false;
const h = r.bulgular.find((b) => b.senaryo === "eşik");
if (!h?.kanit?.ekranGoruntusu || h.kanit.secilenIslemKodu !== "indirim") ok = false;
console.log(JSON.stringify({ gercek, motor: r.asamalar.motor }, null, 2));
if (!ok) { console.error("Hibrit tarayıcı katmanı doğrulanamadı"); process.exit(1); }
console.log("Hibrit tarayıcı katmanı: tamam");
