# Nesne metotları için tarama ve sürüm karşılaştırması

Node 22+ ve Linux kullanın. Dinamik tarama izin modeli, ağ ad alanı ve kaynak sınırları gerektirir. Yalıtım sağlanmazsa raporda yalnız statik inceleme görünür. Bilinmeyen kodu ayrıca tek kullanımlık, sır içermeyen bir ortamda inceleyin. Raporları proje dizininin dışında tutun.

```sh
npm ci --ignore-scripts
npm test
node cli.mjs scan uygulama.zip --cikti yeni --butce 2000
node cli.mjs scan onceki-surum --cikti eski --butce 2000
node cli.mjs compare yeni eski > farklar.json
```

İlk tarama tek başına çalışır. Referansla kıyaslama isteğe bağlıdır. Her iki sürüm de aynı tohum, bütçe ve varsa aynı planlarla ayrı ayrı taranır. Karşılaştırma yalnız kaydedilmiş raporları okur. Modül, metot, sözleşme özeti ve girdi eşleşmeli, her iki çalışmada da ardışık iki sonuç aynı olmalıdır. Tekrarlı kayıtlar dışlanır. Yalnız sayısal, mantıksal ve metin alanları karşılaştırılır. Karşılaştırılabilir alan yoksa çıkış kodu 2 olur. Aynı metottaki çok sayıda fark tek hatadan kaynaklanabilir. Eski sürüm de hatalı olabilir.

## Kapsam

Tarayıcı statik JS nesnesi olarak doğrudan varsayılan dışa aktarımı, tek argümanlı tek metodu ve sabit alan tanımlarını destekler. Girdi için `inputs` veya `parameters`, çıktı için `outputs`, `measures` veya `results`, açıklama için `policy`, `contract` veya `description` kabul edilir. Her girdinin bir `example` değeri olmalıdır. Bağımlılık isteyen metotlar, iç içe durum geçişleri, dinamik şema üretimi ve alanlar arasındaki tüm ortak önkoşullar desteklenmez. Kaynak gövdesi beklenti olarak kullanılmaz.

Şema taraması mevcut senaryo bütçesini fonksiyonlarla paylaşır. Metot başına en fazla 48 farklı girdi denenir. Örnek girdi, mantıksal ters değerler, alt ve üst sınırlar, komşu sayılar ve varsa modelden gelen en çok dört yama kullanılır. Alan sınırları tek başına iş açısından geçerlilik sağlamaz. Fırlatılan hatalar ve kararsız yanıtlar şema kanıtı sayılmaz.

## İsteğe bağlı model

```sh
node cli.mjs scan uygulama.zip --yalniz-statik --cikti kesif
node cli.mjs scan uygulama.zip --sema-plan a.json --sema-karsi b.json --cikti hibrit
node cli.mjs scan uygulama.zip --sema-url http://127.0.0.1:8081/v1 --sema-cagri 6 --cikti yerel
```

Çevrimdışı çalışmada iki ayrı oturuma yalnız `kesif/contracts.json` verin. Her oturumdan JSON dizisi alın. Her elemanda kaynakla birebir aynı `hash` ve `policy`, çıktı adı ile formül metnini eşleyen `rules` nesnesi ve isteğe bağlı kısmi girdi nesnelerinden oluşan `probes` dizisi bulunur. Model çalıştırma süresi bu modda tarama süresine dahil olmaz. Ayrı dosya yolları modellerin bağımsızlığını garanti etmez.

Yerel mod OpenAI uyumlu sohbet uç noktasını iki bağımsız istemle çağırır. Aynı model iki kez yanılabilir. Model kurulumu, indirme ve harici API anahtarı gerekmeden deterministik tarama kullanılabilir. Yerel uç nokta açıkça seçildiğinde çıkarılan sözleşme ve sınırlı kaynak kodu bağlamı gönderilir. Güvenilir ve dışarı veri göndermeyen bir sunucu kullanın. Model hata verirse biçim ve tip denetimi sürer.

Formül dili yalnız girdi isimleri, tamsayı ve mantıksal sabitler, dört işlem, kalan, karşılaştırma, mantıksal işlemler ve `min max abs floor ceil round choose daysBetween` çağrılarını destekler. Yuvarlama yarımda sıfırdan uzağa yapılır. Gün farkı UTC takvim tarihlerine dayanır. En az üç farklı girdide iki türetme aynı sonuçları vermeli ve beklenen değer en az bir kez değişmelidir. Bir ara işlem geçersizse o alan için çekimser kalınır.

## Kanıt ve bellek

- `rapor.json` içindeki `sonuc.sema` değerleri metot çağrılarını, plan kabullerini, test sayılarını ve çalışma şeklini ayırır. `senaryolar.jsonl` karşı örnekleri ve alan denetimlerini içerir. Girdi ve çıktılar hassas olabilir.
- `semaModel` bulguları inceleme adayıdır. `4/4` aynı davranışın iki süreçte ikişer kez gözlendiğini gösterir. En fazla 64 farklı alan bulgusu taze süreçte tekrar edilir.
- `semaTip` yalnız açık zorunlu alan ya da tür ihlalinin yeniden üretilmesiyle kanıtlı sayılır. Sınırların tümünün anlamsal geçerliliği ve belgenin doğruluğu yine kullanıcıya bağlıdır.
- `--hafiza oruntu.jsonl --hafiza-yaz` yalnız kanıtlı bulguların genel girdi kategorisini ve denetim türünü kaydeder. `--hafiza oruntu.jsonl` bu dönüşümlere sonraki taramada öncelik verir. Model tahminleri veya eski beklenen değerler bellekten karara taşınmaz. Kör ölçümlerde yazmayı kapatın.
- `compare` içindeki `model.corroborated` aynı girdide referansın beklentiyle eşleştiği aday sayısıdır. `same` aynı gözlemi iki sürümün de verdiğini, `unknown` yeterli kanıt bulunmadığını belirtir. Sonuçlar karar motoruna geri beslenmez.

## Yerel GGUF modeliyle tek komut

```sh
node cli.mjs scan uygulama.zip --cikti yerel --sema-model qwen.gguf --llm-python /yol/python --sema-cagri 90 [--onbellek klasör]
```

Model 127.0.0.1'de başlatılır, tarama bitince kapatılır. Modele yalnız sözleşme (başlık, kural metni, alan tanımları) gider; kaynak kodu veya çağrı bağlamı gönderilmez. Çıktı, sözleşmeye göre kurulan kesin bir JSON şemasıyla sınırlanır. Kendi küçük hatalı/temiz geliştirme setimizde (`test/tarama/gelistirme-sema`) Qwen2.5 1.5B ve 3B iki türetmede aynı yanlış formülde uyuşabildi ("yukarı yuvarla" yerine `round`, mutlak değer gibi). Bu yüzden `semaModel` sonuçları aday olarak kalır, kanıtlı bulguya terfi etmez.
