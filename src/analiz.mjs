// Bulguları birleştirip önem sırasına koyar. Saf fonksiyonlar.

export const TURLER = {
  "ortulu-dugme": { agirlik: 3, baslik: "Başka bir şeyin altında kalan düğme",
    oneri: "Üstteki öğeyi düğmeden uzaklaştır ya da düğmeyi görünür alana kaydır; dokunuş şu an üstteki öğeye gidiyor." },
  "hedefe-ulasilamadi": { agirlik: 3, baslik: "Hedefe ulaşılamadı",
    oneri: "Hedef düğmeyi ilk ekranda, büyük ve tek başına göster; önündeki adımları azalt." },
  "js-hatasi": { agirlik: 3, baslik: "Sayfada JavaScript hatası",
    oneri: "Konsoldaki hatayı düzelt; hata bazı düğmelerin çalışmamasına yol açabilir." },
  "olu-dugme": { agirlik: 2, baslik: "Basılınca hiçbir şey olmayan düğme",
    oneri: "Düğmeye bir işlev bağla ya da devre dışıysa soluk göster ve neden kapalı olduğunu yaz." },
  "tuval-tepkisiz": { agirlik: 3, baslik: "Oyun ekranı dokunuşlara tepki vermiyor",
    oneri: "Tuval (canvas) dokunma/tıklama olaylarını dinliyor mu kontrol et; mobilde pointer/touch olaylarını ekle." },
  "cikmaz-ekran": { agirlik: 2, baslik: "Çıkışı olmayan ekran",
    oneri: "Bu ekrana geri ya da kapat düğmesi ekle." },
  "yavas-acilis": { agirlik: 2, baslik: "Yavaş açılış",
    oneri: "İlk ekranda gereken dosyaları küçült, büyük görselleri sonradan yükle." },
  "sabirsiz-cikti": { agirlik: 2, baslik: "Sabırsız oyuncu bıraktı",
    oneri: "İlk 20 saniyede oyuncuya görünür bir ilerleme ver (bir ödül, bir animasyon, bir sonraki adım)." },
  "yavas-tepki": { agirlik: 1, baslik: "Dokunuşa geç tepki",
    oneri: "Dokunur dokunmaz bir geri bildirim göster (basılma efekti, yükleniyor işareti)." },
  "tasan-yazi": { agirlik: 1, baslik: "Taşan ya da kesilen yazı",
    oneri: "Yazıyı kısalt, satıra sığmazsa alt satıra geçmesine izin ver." },
  "yatay-kayma": { agirlik: 1, baslik: "Sayfa yana kayıyor",
    oneri: "Ekrandan geniş öğeyi bul ve genişliğini ekrana sığdır." },
  "ag-hatasi": { agirlik: 1, baslik: "Yüklenemeyen dosya ya da istek",
    oneri: "Eksik dosyayı ya da hatalı isteği düzelt." },
  "tekrar-basma": { agirlik: 1, baslik: "Aynı yere art arda basma",
    oneri: "Oyuncu burada ne olduğunu anlamıyor olabilir; dokunuşa net bir sonuç göster." },
};

/** Ham olayları (her tarzdan) türe ve etikete göre birleştirir. */
export function birlestir(olaylar, hedef) {
  const gruplar = new Map();
  for (const o of olaylar) {
    const anahtar = o.tur + "|" + (o.etiket || "");
    let g = gruplar.get(anahtar);
    if (!g) {
      g = { tur: o.tur, etiket: o.etiket || "", ayrinti: o.ayrinti || "", tarzlar: new Set(), sayi: 0, ilkSaniye: o.saniye ?? null, kare: o.kare || null };
      gruplar.set(anahtar, g);
    }
    g.tarzlar.add(o.tarz);
    g.sayi++;
    if (!g.kare && o.kare) g.kare = o.kare;
    if (o.saniye != null && (g.ilkSaniye == null || o.saniye < g.ilkSaniye)) g.ilkSaniye = o.saniye;
  }
  const liste = [...gruplar.values()].map((g) => {
    const tanim = TURLER[g.tur] || { agirlik: 1, baslik: g.tur, oneri: "" };
    const hedefle = hedef && g.etiket && g.etiket.toLocaleLowerCase("tr").includes(hedef.toLocaleLowerCase("tr"));
    const puan = tanim.agirlik * 10 + g.tarzlar.size * 3 + Math.min(g.sayi, 5) + (hedefle ? 15 : 0);
    return { ...g, tarzlar: [...g.tarzlar].sort(), baslik: tanim.baslik, oneri: tanim.oneri, puan, hedefle: !!hedefle };
  });
  return liste.sort((a, b) => b.puan - a.puan || a.tur.localeCompare(b.tur));
}

export function enOnemli(liste, n = 3) {
  return liste.slice(0, n);
}

/** Kodlama aracına yapıştırılacak düzeltme isteği (AI'sız şablon). */
export function duzeltmeIstegi(liste, url) {
  const ust = enOnemli(liste);
  if (!ust.length) return "";
  const satirlar = ust.map((b, i) => {
    const etiket = b.etiket ? ` ("${b.etiket}")` : "";
    const ayrinti = b.ayrinti ? ` Ayrıntı: ${b.ayrinti}.` : "";
    return `${i + 1}. ${b.baslik}${etiket}.${ayrinti} Öneri: ${b.oneri}`;
  });
  return `${url} adresindeki uygulamada otomatik test şu sorunları buldu. Her birini düzelt, başka bir şeyi değiştirme:\n${satirlar.join("\n")}`;
}

// Tek bir botun gördüğü ve gürültüye açık bulgular doğrulanmamış sayılır (en az 3 bot çalıştıysa).
const GURULTULU = new Set(["ortulu-dugme", "olu-dugme", "tasan-yazi", "yatay-kayma", "cikmaz-ekran", "tekrar-basma"]);
export function ayir(bulgular, tarzSayisi) {
  const kesin = [], supheli = [];
  for (const b of bulgular) (tarzSayisi >= 3 && b.tarzlar.length === 1 && GURULTULU.has(b.tur) ? supheli : kesin).push(b);
  return { kesin, supheli };
}
