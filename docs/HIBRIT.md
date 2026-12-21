# Hibrit iş mantığı testi (AR-GE)

Beş arayüz botu (`cli.mjs`, `src/motor.mjs`) olduğu gibi duruyor; bu katman onlardan ayrı çalışır.

## Üç aşama

| Aşama | Ne yapar | Karar verir mi? |
|---|---|---|
| Öneri | Sözleşmeyi okuyup yapılandırılmış girdi ve sınır senaryoları önerir. Bir AI ya da önceden yazılmış çevrimdışı fixture olabilir. Dosyada `canliAI: false` ise canlı AI çalışmamıştır. | Hayır |
| Motor | Uygulamanın gerçek çıktısını tarayıcıdan yakalar (`src/hibrit/tarayici-yakala.mjs`). Yalnız hedefin kendi origin'ine gider; başka her istek ve WebSocket engellenir, servis çalışanları kapalıdır. | Hayır |
| Kural | Bağımsız, denetlenebilir referans kurallar beklenen sonucu üretir ve karşılaştırır (`src/hibrit/karsilastir.mjs`). | Evet |

Her bulgu şunları taşır: `kuralKaynagi` (sözleşme cümlesi), `girdi`, `beklenen`, `gozlenen`, `kanit` (seçilen işlem kodu, sonuç metni, ekran görüntüsü).

## Sonuçlar

- `hata`: kural ile gözlenen uyuşmuyor ve kural bu girdi için tek anlamlı.
- `belirsiz`: çıktı yakalanamadı, sözleşme iki türlü okunabiliyor ve gözlenen yalnız ikinci okumaya uyuyor, ya da uyuşmazlık kuralın bir şema varsayımına dayanıyor. Belirsiz bulgu hata sayılmaz.
- `gecti`: uyuşuyor.

## Kural dosyası biçimi

```js
export const KURALLAR = {
  "islem-kodu": {
    kaynak: "Sözleşmedeki cümle",
    beklenen: (girdi) => ({ alan: 1 }),          // ya da { __belirsiz: true, birincil, alternatif, neden }
    sirasiz: false,                               // dizi sırası önemsizse true
    semaVarsayimi: (girdi, beklenen) => null,     // girdi bir varsayımı kullanıyorsa açıklama metni
    donustur: (gozlenen) => gozlenen,             // gözleneni karşılaştırılabilir biçime çevir
    karsilastir: (gozlenen, beklenen) => true     // özel karşılaştırma
  }
};
```

Gözlenendeki fazla alanlar yok sayılır; yalnız kuralın döndürdüğü alanlar karşılaştırılır.

## Çalıştırma

```bash
# Tarayıcıyla (önerilen):
node src/hibrit/calistir.mjs --kurallar kurallar.mjs --senaryolar senaryolar.json --hedef http://127.0.0.1:8080/ --cikti rapor-hibrit [--secici secici.json]
# Tarayıcısız ön sonuç (modül adaptörü, raporda "TARAYICI DEĞİL" yazar):
node src/hibrit/calistir.mjs --kurallar kurallar.mjs --senaryolar senaryolar.json --adaptor adaptor.mjs --cikti rapor-on
```

Çıktı: `girdiler.json`, `bulgular.json` (aşama süreleri ve sayıları dahil).

CI, bilerek iki hatalı kendi sentetik sayfamızda (`test/hibrit/sayfa/`) tarayıcı yakalamayı doğrular.
