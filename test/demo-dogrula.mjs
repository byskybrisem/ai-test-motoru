// Demo uygulamaya bilerek konan 8 hatadan kaçını motorun bulduğunu sayar.
import { readFile } from "node:fs/promises";
const veri = JSON.parse(await readFile(process.argv[2] || "rapor-demo/bulgular.json", "utf8"));
const var_ = (tur, etiket) => veri.bulgular.some((b) => b.tur === tur && (!etiket || b.etiket.includes(etiket)));
const beklenen = [
  ["1 Rehber kartı başlat düğmesini örtüyor", var_("ortulu-dugme", "İLK ÜRETİMİ")],
  ["2 MAĞAZA basınca bir şey olmuyor", var_("olu-dugme", "MAĞAZA")],
  ["3 Ürün adı kesiliyor", var_("tasan-yazi", "Ultra")],
  ["4 GÖREVLER ekranından çıkış yok", var_("cikmaz-ekran")],
  ["5 AYARLAR JavaScript hatası", var_("js-hatasi")],
  ["6 SAT geç tepki veriyor", var_("yavas-tepki", "SAT")],
  ["7 Sayfa yana kayıyor", var_("yatay-kayma")],
  ["8 Eksik görsel (404)", var_("ag-hatasi")],
];
for (const [ad, ok] of beklenen) console.log(`${ok ? "BULDU " : "KAÇIRDI"} ${ad}`);
const hedefli = veri.tarzlar.filter((t) => t.hedefSaniye != null).length;
console.log(`Hedefe ulaşan bot: ${hedefli}/${veri.tarzlar.length} · tarayıcı ${veri.tarayiciSaniye} sn`);
const bulunan = beklenen.filter(([, ok]) => ok).length;
console.log(`Sonuç: 8 hatadan ${bulunan} tanesi bulundu`);
process.exit(bulunan >= 6 ? 0 : 1);
