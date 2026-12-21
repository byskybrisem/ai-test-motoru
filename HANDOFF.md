# Devir notu

Son durum (2026-12-21):
- Motor: `src/` (5 kurallı bot), rapor tek HTML dosyası (görseller gömülü). AI özeti isteğe bağlı: depo sırrı `ANTHROPIC_API_KEY` eklenirse issue formunda çalışır.
- `demo/index.html`: bilerek 8 hata. Son çalıştırma 8/8 buldu, 5/5 bot hedefe ulaştı.
- FABRİKATÖR web derlemesi (1.3.2 / 44c, sabit commit) `fabrikator-demo.yml` ile oynatılıyor: 5 bottan 2'si ilk üretime ulaştı (en hızlı 6 sn), 22 bulgu. Rehber kartının içerik örtmesi en güçlü sinyal.
- Telefondan: Issues → "Linki test et" formu (sadece depo sahibi tetikler).

İş bölümü (Eren onayladı):
- Claude: `src/`, `scripts/`, `.github/`
- Ortak: sadece `site/` (tanıtım sayfası, TR/EN, sunucusuz) ve 10-15 herkese açık vibe coding uygulama linki. Ayrı dalda gönderir, main'e kendisi birleştirmez.

Kurallar: olvex.com.tr'ye yayın ve her türlü harcama Eren'in onayıyla. Depoya anahtar ya da sır yazılmaz.

Sıradaki: ortağın link listesiyle 10 gerçek uygulamada çalıştırıp yanlış alarmları azaltmak; FABRİKATÖR sonuçlarını canlı panel verisiyle karşılaştırmak.
