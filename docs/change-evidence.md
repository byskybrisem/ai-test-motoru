# İki sürüm arasında davranış denetimi

Önceki sürüm ve değişiklik önerisi için ZIP veya klasör verin. Node 24, Linux ve etkin yalıtım kullanın. İncelenen projeye bağımlılık kurulmaz. Motor için npm bağımlılıklarını kurun. Raporları iki projenin de dışında tutun.

```sh
npm ci --ignore-scripts
node cli.mjs scan yeni.zip --base onceki.zip --cikti rapor --butce 2000 --tohum 7
node cli.mjs scan yeni.zip --cikti genel --butce 2000 --tohum 7
```

İlk komut bir değişiklik incelemesidir. İkinci komut tek başına sözleşme denetimi yapar. Dosyaların kalıcı çıktısını korumak için farklı rapor dizinleri kullanın. Ağ ad alanı, kaynak sınırları veya Node izin modeli eksikse dinamik denetim yapılmaz. Yalıtımın da sınırlamaları vardır. Bilinmeyen projeleri sır içermeyen geçici bir sistemde çalıştırın.

## Karar nasıl okunur

- `rapor.json` içindeki `impact` değişen dosyaları, göreli bağımlılıkları, etki alanını, ayrıştırma sorunlarını ve örnek bağlamları gösterir. Değişiklik referansı verilmezse tüm kaynaklar adaydır.
- `delta.json` içinde her eşleşen metot için en fazla bir yeniden üretilmiş fark vardır. Kanıt türü `REPRODUCED_CHANGE`, hata kararı `UNVERIFIED` olarak kalır. İstenen özellik değişiklikleri de fark yaratabilir. Raporu okurken önce girdi, değişen alanlar ve iki sürümün dönüşünü kontrol edin.
- `delta.compared` kararlı, karşılaştırılabilir çift sayısıdır. `delta.unknown` yüklenemeyen, istisna veren, girdiyi değiştiren veya tüm beyan edilmiş alanlarda kararlı skaler çıktı üretmeyen çiftleri kapsar. `unstable` bağımsız tekrarı geçemeyen farkları, `skipped` tekrar sınırını aşanları gösterir.
- `eligible` uyumlu metot sayısıdır. Kapsam dışında kalan sıradan fonksiyon ve sınıflar bu sayıya dahil değildir. Sıfır fark tek başına tamamlanma veya hatasızlık kanıtı sağlamaz.
- `sonuc.bulgular` ve `sonuc.supheli` bağımsız sözleşme, mevcut test ve işlem denetimlerinin sonuçlarıdır. Değişim modunda bu denetimlerin bir bölümü daraltılır. Tam kapsam için genel komutu da çalıştırın.

## Mekanizma ve maliyet

Dosya içerikleri özetlenir. TypeScript derleyicisinin sözdizimi ağacı üzerinden göreli içe aktarmalar, yeniden dışa aktarmalar ve sabit yollu çağrılar izlenir. Değişen dosyalardan geri gidilerek çağıran modüller seçilir. Bir kod dışı dosya değişirse etki alanı tüm modüllere genişler. Bu yaklaşık bir modül grafiğidir. Dinamik yollar, tip takma adları, gölgelenen isimler ve tam çalışma zamanı çağrı akışı çözümlenmez. Projenin derleyici eklentileri çalıştırılmaz.

Karşılaştırma için dosya yolu, metot ve statik şema özeti iki tarafta eşleşmelidir. Varsayılan dışa aktarılan nesnede tek argümanlı tek metot ve örnekleri olan bir girdi şeması gerekir. TypeScript çalıştırma, Node tarafından doğrudan yüklenebilen ve türleri silinebilen kaynaklarla sınırlıdır. JSX, özel yükleyiciler ve tam derleme desteklenmez.

Bütçenin en fazla yarısı eşlenmiş girdilere ayrılır. Fast-check sabit tohumla örnekler, sınır komşuları ve değişken kombinasyonları üretir. Kod sabitleri yalnız girdi seçimini etkiler. Her sürüm ayrı bir işçi süreçte, her girdi iki kez çalışır. Fark çıkarsa iki tarafta da taze süreçte ilk görev olarak ikişer kez tekrar yapılır. Üst sınırlar metot başına 128 girdi ve tarama başına 128 tekrar adayıdır. Tüm kombinasyonlar veya karmaşık ortak önkoşullar garanti edilmez. Testler ve doğrulama tekrarları senaryo bütçesinin dışındadır.

Yerel model isteğe bağlıdır. `--sema-url http://127.0.0.1:8081/v1 --sema-cagri 6` ile şema planlayıcısına sözleşme ve sınırlı çağrı bağlamı gönderilir. 8.000 karakteri aşan istek atlanır. Model önerisi tek başına doğrulanmış bulgu olamaz. Sürüm karşılaştırması model gerektirmez. Kod parçaları hem raporda hem yerel model girdisinde bulunabilir. Yalnız güvenilir bir yerel sunucu kullanın ve raporları yetkisiz kişilerle paylaşmayın.
