# Devir notu

Son durum (2026-12-21):
- Motor: `src/` (5 kurallı bot), rapor tek HTML dosyası (görseller gömülü). AI özeti isteğe bağlı: depo sırrı `ANTHROPIC_API_KEY` eklenirse issue formunda çalışır.
- `demo/index.html`: bilerek 8 hata. Son çalıştırma 8/8 buldu, 5/5 bot hedefe ulaştı.
- FABRİKATÖR web derlemesi (1.3.2 / 44c, sabit commit) `fabrikator-demo.yml` ile oynatılıyor: 5 bottan 2'si ilk üretime ulaştı (en hızlı 6 sn), 22 bulgu. Rehber kartının içerik örtmesi en güçlü sinyal.
- Telefondan: Issues → "Linki test et" formu (sadece depo sahibi tetikler).

İş bölümü: ortak bu işte yok (Eren, 21 Aralık). Hepsini Claude yapıyor.
- `site/index.html`: TR/EN statik tanıtım sayfası. Yayınlanmadı; bekleme listesi adresi boş (Eren belirleyecek).
- `toplu-hedefler.json` + `toplu-test.yml`: 9 herkese açık Lovable/Bolt uygulaması + olvex.com.tr. `src/**` değişince yeniden koşar.
- Toplu test, ilk tur 186 bulgu; logo linki, kaydırma, kayan bant, iki noktalı örtülme düzeltmeleriyle 111'e indi (demo 8/8 korundu).

Kurallar: olvex.com.tr'ye yayın ve her türlü harcama Eren'in onayıyla. Depoya anahtar ya da sır yazılmaz.

Sıradaki: kalan yanlış alarmlar (geçici bildirim kutusu, sabit nav), FABRİKATÖR sonuçlarını canlı panel verisiyle karşılaştırmak, Eren onaylarsa olvex.com.tr'den link girişi.

## 21 Aralık akşam
- olvex.com.tr ana sayfası = Test Botları (OLVEX deposu main 7e11365). Test et kutusu: OLVEX'te functions/api/bot-test.js -> bu depoda site-test.yml (workflow_dispatch) -> sonuç iş kaydındaki ATM_SONUC_JSON satırından okunur. Sınırlar: günde 30, kişi başı 3, aynı anda 4. DB yok.
- Kutu, Cloudflare Pages'te BOT_TEST_GITHUB_TOKEN sırrı (yalnız bu depo, Actions okuma+yazma) tanımlanana kadar "yakında" der. Sırrı Eren ekler.
- Yanlış alarm: tek botun gördüğü gürültülü bulgular ayrı (analiz.ayir). 10 uygulamada 90 -> 34 bulgu, demo 8/8.
- Tuval: kod var (ekranın %40'ından büyük canvas'a dokunma), ama yılan oyununda canvas hiç algılanmadı; çözülmedi.

## 21 Aralık gece: beta güvenlik modeli
- Yalnız sahipliği doğrulanmış https test ortamları. OLVEX hesabı gerekir. Kod: hesap + tam origin, 24 saat, tek kullanımlık
  (tek kullanım mevcut auth_rate_limits tablosunda işaretlenir, göç yok). Kanıt: /.well-known/testbotlari.txt (varsayılan) ya da _testbotlari TXT.
  Doğrula -> 7 günlük imzalı yetki. Her testte yetki + kanıt yeniden okunur; iş akışı da kapsam-kontrol.mjs ile ikinci kez bakar.
- Bot: --kapsam ile origin dışı gezinme, dışarıya GET olmayan istek ve soket engelli; riskli düğmeler (ödeme, şifre, davet, paylaş vb.) basılmaz.
- "Demoyu dene": girişsiz, hedef iş akışında sabit (olvex.com.tr/test-ortami), 6 saat önbellek.
- Canlı: OLVEX main'de, ama BOT_TEST_GITHUB_TOKEN Cloudflare sırrı olmadan tüm uçlar 503 "kapalı". Sırrı ekleme Eren'in işi.
- Doğrulandı: OLVEX 12 birim testi + verify/browser/admin smoke; motor kapsam testi (dışarı 0 istek); doğrulanmamış hedef ve kapsam dışı adres iş akışında bot başlamadan reddedildi; sabit demo canlı test ortamında rapor döndürdü.
