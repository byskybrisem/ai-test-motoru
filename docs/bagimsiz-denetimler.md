# Referans sürüm gerektirmeyen denetimler

```sh
npm ci --ignore-scripts
node --test test/*.test.mjs
node cli.mjs scan /path/to/project.zip --butce 2000 --tohum 7 --cikti ../report
node cli.mjs scan /path/to/project --yalniz-statik --cikti ../static
```

Bu denetimler Linux üzerinde dinamik yalıtım sağlandığında varsayılan olarak çalışır. Model, API anahtarı, önceki sürüm ve bellek dosyası gerekmez. Paket kurulum betiklerini veya uygulamanın kendi npm betiklerini çalıştırmaz. Dinamik mod hedefin JS kodunu çalıştırır. Güvenilmeyen projeler için geçici, ayrı, hassas veri içermeyen bir ortam kullanın. Node izin modeli kötü niyetli kod için tek başına güvenlik sınırı oluşturmaz.

## Karar kaynakları

| Denetim | Gerekli kanıt | Karar sınırı |
|---|---|---|
| invariant.bounds | Çıktı tanımında açık alt veya üst değer | Çelişkili sınırlar atlanır. |
| invariant.floor ve invariant.ceiling | Kural metni, zorunlu sınırı belirten girdi tanımı ve aynı birimde tek bir uygun nihai çıktı | Tanınan İngilizce terimlerle sınırlı. |
| invariant.intersection | Aynı birimde iki sıralı zaman aralığı, kesişimi anlatan başlık veya kural ve ilişkili çıktı | Yalnız üst ve alt sınır. Çıktıdan alınan uçlar için bulgu iç tutarsızlığı kanıtlar. |
| transaction | Projenin testinden alınan gerçek sınıf, yazma metodu ve örnek üreticisi, belgede aynı API'ye bağlanmış taahhüt | Yerel kaynaktan adlandırılmış içe aktarma, sıfır argümanlı kurucu ve üretici, JSON ile kayıpsız gözlem gerektirir. |
| roundtrip | Doğrudan katı eşitlik sınamasıyla iç içe çağrılan iki fonksiyon | Genişletilen girdi alanı test başlığında açıkça belirtilmemişse yeni örnekler kesin alarm üretmez. |
| mevcutTest | İki ayrı çalışmada eşleşen Node test adı ve assertion bilgisi | TAP çıktısının desteklenen kısmı. Başarısız beklenti, testin kendisinin doğru olduğunu ispatlamaz. |

Sayısal ve ters işlem karşı örnekleri ilk süreçte iki çağrı ve yeni süreçte iki çağrı ile doğrulanır. Bir modelin ürettiği formüller bu kuralların kapsamını genişletmez. Modelin önerdiği geçerli girdiler sınanabilir. Genel bellek sadece doğrulanmış bulguların dönüşüm kategorilerini taşır.

## İşlem deneyi

Testlerde aynı modülden alınan bir sınıfın ve veri üreticisinin birlikte kullanıldığı bir çağrı aranır. Sınıfın dışarı açtığı durum gözlemi ile ayrı örnekler karşılaştırılır. Belge paragrafı API adıyla başlamalı ve desteklenen taahhütleri içermelidir. Metin yorumu dar kapsamlıdır. İstisnalar veya ek koşullar başka bir bölümde belirtilmiş olabilir.

- Atomiklik denetimi başarılı dizinin sonuna reddedilen bir öğe ekler. Reddedilmesine rağmen durum başarılı kontrolle aynıysa bulgu oluşturur. Başarısız deneme sayacı gibi belirsiz değişikliklerde çekimser kalır.
- Girdi kopyalama denetimi çağrıdan sonra ilk kaydı değiştirir. Önceden değiştirilmiş girdinin zaten reddedildiğini ve özgün girdinin kabul edildiğini sınar.
- Onay denetimi kabul ve ret geri çağrılarını ayrı örneklerde kullanır. Ret durumunda başarılı kontrolün durumunun aynen kaydedilip kaydedilmediğine bakar.
- Sıralama denetimi önce seri çalışmayı doğrular. Ardından ilk onayı bekletir ve ikinci gönderimin ilk onaydan önce başarıyla tamamlanıp tamamlanmadığını gözler. Zamanlamaya bağımlı ihlaller kaçabilir.

Her özellik yeni bir süreçte kontrol kollarıyla birlikte tekrarlanır. İki süreçten kararlı ve aynı gözlem alınması gerekir. Bir hata birden çok sözleşmeyi bozabilir.

## Raporu okuma

`rapor.json` içindeki `sonuc.properties` işlem ve ters işlem sayılarını, `sonuc.sema.invariantTests` sayısal özellik sınanan girdi sayısını verir. `sonuc.karar` tekil senaryoların ilk değerlendirmesidir. `sonuc.bulgular` doğrulama ve gruplamadan geçen kayıtları, `sonuc.supheli` inceleme adaylarını içerir. Bu paydalar ayrı tutulmalıdır. Fonksiyon çağrılması tüm yolların, tiplerin veya iş kurallarının sınandığı anlamına gelmez. Senaryo bütçesi bağımsız tekrarlara ve proje testlerine uygulanmaz.

`senaryolar.jsonl` gerçek veri ve anlık durum içerebilir. Raporları herkese açık depoya koymayın. Bu sürümde tam senaryo satırına ulaşmak için kaynak, metot ve kategori ile filtreleyin. Raporlanan sürüm farklarının yorumu için [şema taraması](sema-taramasi.md) belgesine bakın.
