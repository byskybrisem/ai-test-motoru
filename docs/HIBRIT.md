# Hibrit iş mantığı testi (AR-GE)

Beş arayüz botu (`cli.mjs`, `src/motor.mjs`) olduğu gibi duruyor; bu katman onlardan ayrı çalışır.

## Üç aşama

| Aşama | Ne yapar | Karar verir mi? |
|---|---|---|
| Öneri | Sözleşmeyi okuyup hipotez, yapılandırılmış girdi ve sınır senaryoları önerir. Koşu sırasında yerel bir model (`src/hibrit/model.mjs`, OpenAI uyumlu loopback sunucu: llama.cpp, Ollama) çağrılır. Model yoksa önceden yazılmış fixture kullanılır ve rapor modu `fixture` olur. | Hayır |
| Motor | Uygulamanın gerçek çıktısını tarayıcıdan yakalar (`src/hibrit/tarayici-yakala.mjs`). Yalnız hedefin kendi origin'ine gider; başka her istek ve WebSocket engellenir, servis çalışanları kapalıdır. | Hayır |
| Kural | Bağımsız, denetlenebilir referans kurallar beklenen sonucu üretir ve karşılaştırır (`src/hibrit/karsilastir.mjs`). | Evet |

Her bulgu şunları taşır: `kuralKaynagi` (sözleşme cümlesi), `girdi`, `beklenen`, `gozlenen`, `kanit` (seçilen işlem kodu, sonuç metni, ekran görüntüsü).

## Yerel model (koşu sırasında AI)

- Yalnız `127.0.0.1`/`localhost` adresine bağlanır; ücretli API, hesap ya da anahtar yoktur.
- Her çağrı `model-cagrilari.json`'a yazılır: model adı, süre, token sayıları, ham çıktı, önerilen/geçerli/reddedilen senaryo.
- Model önerisi şema doğrulamasından geçmeyen senaryoyu reddeder; geçen senaryolar kural katmanında değerlendirilir.
- Rapor: `mod` (`canli-yerel-model` ya da `fixture`), `toplamSureMs`, aşama süreleri (öneri/motor/kural), `birlesikBulgular` (aynı kural ihlalinin tekrarları tek bulguda, tekrar üretim girdileriyle).

Örnek sunucu (8 GB RAM için ~1-2 B parametreli Q4 GGUF modeli yeterli):

```bash
pip install "llama-cpp-python[server]"
python -m llama_cpp.server --model model.gguf --host 127.0.0.1 --port 8081 --n_ctx 8192
node src/hibrit/calistir.mjs --kurallar k.mjs --istem istem.mjs --model-url http://127.0.0.1:8081/v1 --adaptor adaptor.mjs --senaryolar fixture.json --cikti rapor
```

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

## Genel hibrit mimari (v2)

| Katman | Dosya | Ne yapar |
|---|---|---|
| Şartname | proje tarafında | Sözleşmeden işlemler, parametre tipleri, eşikler, durum makinesi (durumlar, olaylar, zamanlı eşikler, pencereler), metamorfik ilişkiler |
| Kod eşikleri | `ast-esik.mjs` | TypeScript sözdizim ağacından karşılaştırma ve sabit ifadelerindeki sayısal sınırlar. Kod doğru varsayılmaz; sözleşme eşiğine yakın kod eşiği ayrıca sınanır |
| Deterministik üretim | `sinir.mjs` | Eşik altı/eşit/üstü, null/boş, takvim uçları, taşma, her durumdan her olay, zamanlı geçişler, pencere, sıra, ikili kombinasyon, metamorfik; şema doğrulayıcı |
| AI önerisi | `ai-oneri.mjs`, `model.mjs` | Yalnız yerel model. Eksik kapsam hücrelerine göre modüller arası sıralı istem, sıcaklık döngüsü, tekrar ve şema eleme, çağrı/süre bütçesi, ham çağrı kaydı. İsteğe bağlı şema kısıtı (`semaKisiti`): şartnameden JSON şeması üretilir, yerel sunucuya `response_format` olarak verilir; yalnız biçimi zorlar, "en az bir durum ölçümü" ve ISO tarih gibi anlamsal koşullar yine doğrulayıcıda elenir |
| Yürütme ve oracle | `deney.mjs`, `karsilastir.mjs` | İzole çalıştırıcı + bağımsız kural; her hata 2 kez daha yeniden üretilir, zamanlı işlemlerde zaman kaydırma kontrolü; tutarsızsa belirsiz |
| Kök birleştirme | `deney.mjs` | Aynı belirti (işlem + kural + kök) tek bulgu; farklı koşullardaki görünümler `altKurallar` altında tutulur, ayrı kök kanıtı olmadan ayrı sayılmaz |
| Yanlış pozitif | `deney.mjs` | Temiz eş (hatasız sürüm) verildiğinde aynı senaryolar orada da koşulur; orada "hata" çıkan her şey yanlış pozitiftir |
| Hata hafızası | `hafiza.mjs` | Sürümlü JSONL; yalnız kontrollü sözlük alanları; doğrulanmış ve 2+ kez üretilmiş hata; proje izolasyonu, opt-in paylaşım, kör koşuda salt okunur, held-out engeli; benzerliğe göre kalıp getirme, üretici önceliği ve AI hipotezi |

Ölçüm çıktısı (her mod için): süreler (AST, üretim, AI, yürütme+kural, doğrulama, toplam), token, tepe RAM (koşucu ve model sunucusu), senaryo sayıları, AI kabul/şema reddi/tekrar, hücre kapsamı, madde kapsamı (proje tanımlı), benzersiz bulgu, belirsiz, yanlış pozitif.

Sentetik kıyas (`test/hibrit/sentetik`): uydurma kiosk uygulaması, 12 enjekte hata ve temiz eş. Hataları ve kuralları aynı kişi yazdığı için bu ölçüm iyimserdir; gerçek kanıt kör veridir.

## v3 (deney3.mjs)
Aynı senaryo bütçesiyle `kural`, `ai`, `hibrit` ve AI'sız kontrol `mut` modları.
- `kapsam-v8.mjs`: V8 hassas kapsamıyla blok (dal) kapsamı; her senaryonun yeni blok sayısı kaydedilir.
- `dizi.mjs`: bağımsız oracle'ın öngördüğü duruma göre iki adımlı geçiş + geçiş sonrası eşik, sayaç sıfırlama dizileri.
- `mutasyon.mjs`: deterministik, şartnameye duyarlı mutasyon; yeni blok ya da yeni belirti getiren girdiler korpusa girer.
- `kucult.mjs`: aynı belirtiyi koruyan minimal karşı örnek ve değer taşımayan soyut yapı; aynı belirtide farklı minimal yapı = ayrı kök adayı (ayrı sayılmaz).
- `oracle-denetim.mjs`: önkoşul, oracle iç tutarlılığı, metamorfik ilişki, süreç saat dilimi, temiz eş, sürüm, kaynak-şartname farkı. Kanıtı eksik bulgu `supheli` listesine gider, silinmez.
- `ai-hedefli.mjs`: her çağrı tek işlem + tek kapsanmamış blok (kaynak parçasıyla), şema kısıtlı çıktı, ardından deterministik mutasyon; yeni blok/belirti AI kaynaklı mı ayrı ölçülür.
- `hafiza.mjs`: yalnız `kanitli_hata` ve rol/ofset belirteçlerinden oluşan soyut yapı yazılır; `yapiOrnekle` başka şartnamede aynı rolleri bulursa senaryo üretir. Aynı koşudaki tekrarlar ayrı doğrulama sayılmaz.
Sınırlar: zamanla ulaşılan durumlar (durumlar haritasında yolu olmayan) dizi üretiminde yok; GG.AA.YYYY dışındaki metin desenleri ve haftanın günü boyutu üretilmiyor; rol adları şartnamede yoksa hafıza transferi olmaz.

## v4 (deney4.mjs)

- **Adil bütçe:** önce her uygun işleme round-robin asgari kota (en az 2 senaryo, bütçenin en fazla %60'ı), kritik sınırlar önce (eşik altı/eşit/üstü, geçiş, null, takvim ucu). Kalan üretici senaryoları risk ağırlıklı round-robin ile, sonra kapsama yönlü mutasyon işlem başına sırayla, kapsanmamış bloğu olan işlemlere ek pay. Rapor `islemKapsami` ile her işlemin senaryo sayısını verir.
- **Önce doğrulama:** girdi çalıştırmadan ve küçültmeden önce şartnameye göre denetlenir: bilinmeyen alan, eksik (undefined) ile null ayrımı, tamsayı, alt/üst sınır, ilişkisel önkoşul. Geçersiz girdi çalıştırılmaz, hata sayılmaz; neden `gecerlilik` altında raporlanır. Küçültme de geçersiz adayı reddeder.
- **Adaptör/oracle şekil denetimi:** bir işlemin hatalarının en az yarısında beklenen ile gözlenen arasında tip ya da anahtar uyuşmazlığı varsa (ör. işlem kimlik döndürüyor, oracle satır nesnesi bekliyor) o işlemin bulguları silinmez, `şüpheli` listesine taşınır.
- **AI varsayılan kapalı:** eşit bütçeli sentetik ölçümlerde 1.5B yerel model AI'sız mutasyona göre doğrulanmış yeni belirti getirmedi. Bu yüzden model adresi açıkça verilmedikçe AI çağrılmaz. Verildiğinde hibrit, yalnız mutasyon `tikanmaEsigi` (25) ardışık senaryo boyunca yeni blok bulamazsa ve kapsanmamış blok varsa düşük bütçeli hedefli öneri ister.
- **Hafıza:** yalnız kanıtlı, anonim yapısal kalıplar; öncelik yalnız işlem içi sırayı değiştirir, işlem kapsamını bozmaz. Belirsiz ya da şüpheli bulgu hafızaya yazılmaz.
- **Sınır:** recall ve yanlış alarm hedefleri (≥%70, <%1) yalnız bağımsız kör testle doğrulanabilir; geliştirme setlerindeki sonuçlar iyimserdir.
