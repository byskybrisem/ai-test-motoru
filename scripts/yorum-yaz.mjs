// bulgular.json'dan issue yorumu (Markdown) üretir.
import { readFileSync } from "node:fs";
const [, , dosya, calistirmaAdresi] = process.argv;
let v;
try { v = JSON.parse(readFileSync(dosya, "utf8")); } catch {
  console.log(`Test tamamlanamadı, sayfa açılamamış olabilir. Ayrıntı: ${calistirmaAdresi}`);
  process.exit(0);
}
const ad = { aceleci: "Aceleci", okumayan: "Okumayan", merakli: "Meraklı", sabirsiz: "Sabırsız", rastgele: "Rastgele" };
const satirlar = [];
satirlar.push(`## Test raporu`);
satirlar.push(`**Adres:** ${v.url}${v.hedef ? ` · **Hedef:** “${v.hedef}”` : ""}`);
satirlar.push("");
satirlar.push(v.ozet);
satirlar.push("");
if (v.bulgular.length) {
  satirlar.push("### En önemli sorunlar");
  v.bulgular.slice(0, 5).forEach((b, i) => {
    satirlar.push(`${i + 1}. **${b.baslik}**${b.etiket ? ` (“${b.etiket.replace(/[<>]/g, "")}”)` : ""}: ${b.tarzlar.length}/${v.tarzlar.length} botta. ${b.ayrinti ? b.ayrinti.replace(/[<>]/g, "").slice(0, 160) + ". " : ""}Öneri: ${b.oneri}`);
  });
  satirlar.push("");
}
satirlar.push("### Botlar ne yaptı");
satirlar.push("| Bot | Adım | Hedef (sn) | En uzun boş süre (sn) |");
satirlar.push("|---|---|---|---|");
for (const t of v.tarzlar) satirlar.push(`| ${ad[t.tarz] || t.tarz} | ${t.adim} | ${t.hedefSaniye ?? (v.hedef ? "ulaşamadı" : "-")} | ${t.enUzunBosSaniye} |`);
const cerez = v.tarzlar.find((t) => t.cerez);
satirlar.push("");
if (cerez) satirlar.push(`Botlar önce çerez bandını kapattı (“${cerez.cerez}”).`);
if (v.ai) satirlar.push(`Özeti ${v.ai.model} yazdı.`);
satirlar.push(`Ekran görüntülü tam rapor: ${calistirmaAdresi} sayfasının altındaki **test-raporu** dosyası (içindeki rapor.html tek başına açılır).`);
satirlar.push("");
satirlar.push("_Kurallı test botları: yazıyı anlamaz, sıkılmayı ya da eğlenceyi ölçemez. Form göndermez, satın almaz, başka siteye gitmez._");
console.log(satirlar.join("\n"));
