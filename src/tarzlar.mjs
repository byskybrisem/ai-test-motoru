// Oyun tarzları: AI yok, her tarz basit bir kurala göre bir sonraki dokunuşu seçer.
// Saf fonksiyonlar: tarayıcı olmadan test edilebilir.

export const TARZLAR = {
  aceleci: "İlk gördüğüne basan aceleci",
  okumayan: "En büyük düğmeye basan, açıklama okumayan",
  merakli: "Her şeyi sırayla deneyen meraklı",
  sabirsiz: "20 saniye ilerleme olmazsa çıkan sabırsız",
  rastgele: "Rastgele basan",
};

export function rng(tohum) {
  let s = tohum >>> 0 || 1;
  return () => {
    s ^= s << 13; s >>>= 0;
    s ^= s >> 17;
    s ^= s << 5; s >>>= 0;
    return s / 4294967296;
  };
}

const okumaSirasi = (a, b) => (Math.abs(a.y - b.y) > 8 ? a.y - b.y : a.x - b.x);

/**
 * @param {string} tarz
 * @param {{items: Array<{id:string,label:string,x:number,y:number,w:number,h:number,inView:boolean}>}} durum
 * @param {{denenen: Set<string>, sayac: Map<string,number>, rastgele: () => number}} bellek
 * @returns {{tur:'tikla', item:object} | {tur:'kaydir'} | {tur:'geri'}}
 */
export function sec(tarz, durum, bellek) {
  const gorunen = durum.items.filter((i) => i.inView);
  const denenmemis = (l) => l.filter((i) => !bellek.denenen.has(i.id));
  if (tarz === "aceleci" || tarz === "sabirsiz") {
    const aday = denenmemis(gorunen).sort(okumaSirasi)[0];
    if (aday) return { tur: "tikla", item: aday };
    return denenmemis(durum.items).length ? { tur: "kaydir" } : { tur: "geri" };
  }
  if (tarz === "okumayan") {
    const aday = denenmemis(gorunen).sort((a, b) => b.w * b.h - a.w * a.h)[0];
    if (aday) return { tur: "tikla", item: aday };
    return denenmemis(durum.items).length ? { tur: "kaydir" } : { tur: "geri" };
  }
  if (tarz === "merakli") {
    const aday = denenmemis(durum.items).sort(
      (a, b) =>
        (bellek.sayac.get(a.id) || 0) - (bellek.sayac.get(b.id) || 0) || okumaSirasi(a, b),
    )[0];
    return aday ? { tur: "tikla", item: aday } : { tur: "geri" };
  }
  if (tarz === "rastgele") {
    const havuz = gorunen.length ? gorunen : durum.items;
    if (!havuz.length) return { tur: "geri" };
    if (bellek.rastgele() < 0.08) return { tur: "kaydir" };
    return { tur: "tikla", item: havuz[Math.floor(bellek.rastgele() * havuz.length)] };
  }
  throw new Error("Bilinmeyen tarz: " + tarz);
}

export function etiketEslesir(etiket, aranan) {
  if (!aranan) return false;
  const k = (s) => String(s).toLocaleLowerCase("tr").replace(/\s+/g, " ").trim();
  return k(etiket).includes(k(aranan));
}
