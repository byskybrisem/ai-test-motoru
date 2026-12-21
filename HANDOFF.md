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
