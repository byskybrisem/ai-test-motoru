// Uydurma "salon" uygulaması (geliştirme seti): küçük saf fonksiyonlar. hatalar: enjekte hata kimlikleri; boş küme = temiz eş.
export function uygulama(hatalar = new Set()) {
  const h = (k) => hatalar.has(k);
  return {
    etkinlikCakisir: (a, b) => (h("S1") ? a.start < b.end && b.start < a.end : a.start <= b.end && b.start <= a.end),
    biletIndirim: (yas) => (yas < 12 ? 50 : (h("S2") ? yas > 65 : yas >= 65) ? 30 : 0),
    koltukNo: (sira, koltuk, koltukPerSira) => (h("S3") ? (sira - 1) : sira) * koltukPerSira + koltuk,
    kalanKoltuk: (kapasite, satilan) => (h("S4") ? kapasite - satilan : Math.max(0, kapasite - satilan)),
    enIyiTeklif: (teklifler) => { if (!teklifler.length) return null; const s = [...teklifler].sort((x, y) => (h("S5") ? y.fiyat - x.fiyat : x.fiyat - y.fiyat) || x.zaman - y.zaman); return s[0].id; },
    sureMetni: (sn) => `${Math.floor(sn / 60)}:${h("S6") ? sn % 60 : String(sn % 60).padStart(2, "0")}`,
    gecikmeCezasi: (dakika, birim, tavan) => (dakika === 0 ? 0 : Math.min(tavan, (h("S7") ? Math.floor(dakika / birim) : Math.ceil(dakika / birim)) * 100)),
    haftaSonuMu: (epochGun, ofsetGun) => { const g = (((epochGun + ofsetGun) % 7) + 7) % 7; /* 0 = Perşembe */ return g === 2 || g === 3 || (h("S8") && g === 1); },
    oy: (gecerli, toplam) => (toplam === 0 ? 0 : (h("S9") ? Math.round : Math.floor)((gecerli * 100) / toplam)),
    uyeSeviye: (puan) => (puan < 100 ? "bronz" : (h("S10") ? puan <= 500 : puan < 500) ? "gumus" : "altin"),
    birlestir: (varsayilan, kullanici) => { const o = { ...varsayilan }; for (const [k, v] of Object.entries(kullanici)) { if (v === null && !h("S11")) delete o[k]; else o[k] = v; } return o; },
    grupKabul: (ids, dolu) => (ids.length === 0 ? !h("S12") : ids.every((x) => !dolu.includes(x))),
    bakiye: (borc, odeme) => (h("S13") ? Math.max(0, odeme - borc) : Math.max(0, borc - odeme)),
    siraNo: (liste, id) => { const s = [...liste].sort((x, y) => y.oncelik - x.oncelik); const i = s.findIndex((x) => x.id === id); return i < 0 ? null : h("S14") ? i : i + 1; }
  };
}
