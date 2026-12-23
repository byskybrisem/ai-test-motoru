# AI test kullanıcıları: test motoru (ilk sürüm)

[İki ZIP arasında değişiklik denetimi](docs/change-evidence.md)

[ZIP ve kaynak taraması, yerel model ve sürüm karşılaştırması](docs/sema-taramasi.md)
[Referanssız denetimler, işlem örnekleri ve kanıt sınırları](docs/bagimsiz-denetimler.md)


Verilen web adresini gerçek bir tarayıcıda 5 kurallı test botuyla oynar, sorunları bulur, ekran görüntülü bir rapor yazar. Oynama kısmında AI yok.

**Botlar:** aceleci (ilk gördüğüne basar), okumayan (en büyük düğmeye basar), meraklı (her şeyi sırayla dener), sabırsız (20 saniye ilerleme yoksa bırakır), rastgele.

**Bulduğu sorunlar:** başka şeyin altında kalan düğme, basınca hiçbir şey olmayan düğme, çıkışı olmayan ekran, JavaScript hatası, yüklenemeyen dosya, taşan yazı, yana kayan sayfa, yavaş açılış, geç tepki, sabırsız oyuncunun bırakması, hedefe ulaşamama.

**Bulamadıkları:** yazının anlaşılmaması, sıkılma, eğlence. Tek bir tuvale (canvas) çizilen oyunların (Unity, Phaser) içini göremez.

## Çalıştırma

```
npm ci
npx playwright install chromium
node cli.mjs https://adres --hedef-tikla "İLK ÜRETİMİ BAŞLAT" --cikti rapor
```

Rapor `rapor/rapor.html`. AI özeti isteğe bağlı: `ATM_AI=1` ve bir Anthropic anahtarı ile tek çağrı yapılır (varsayılan model `claude-haiku-5-5`, `ATM_MODEL` ile değişir). Anahtar yoksa özet şablonla yazılır, maliyet sıfır.

GitHub'da her push'ta `.github/workflows/motor.yml` önce bilerek hatalı demo uygulamayı (`demo/index.html`, 8 hata) test eder, sonra `hedefler.json`'daki adresleri. Raporlar "test-raporlari" adlı dosya olarak indirilir.

## Testler

`npm test` tarayıcı olmadan çalışan mantık testleri. `node test/demo-dogrula.mjs` demo raporunda 8 hatadan kaçının bulunduğunu sayar.

## Telefondan link testi

GitHub'da depoda **Issues → New issue → Linki test et** formunu aç, adresi yapıştır, gönder. 5 bot çalışır, rapor birkaç dakikada aynı sayfaya yorum olarak gelir. Sadece depo sahibinin açtığı kayıtlar çalışır. Ekran görüntülü tam rapor, yorumdaki çalıştırma sayfasının altındaki **test-raporu** dosyasıdır.
