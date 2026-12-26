// Yabancı koddan gelen adlar (parametre, alan, fonksiyon adı) sözlük anahtarı olarak kullanılır.
// "constructor", "toString", "__proto__" gibi adlar düz nesnede Object.prototype üyelerine
// denk gelir; bu yüzden bu tür sözlükler prototipsiz kurulur ve okumalar yalnız kendi
// özelliklerine bakar.
export const sozluk = (giris) => {
  const o = Object.create(null);
  if (giris) for (const [k, v] of Object.entries(giris)) o[k] = v;
  return o;
};
export const oz = (o, k) => (o !== null && o !== undefined && typeof o === "object" && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);
// Tek bir fonksiyonun ya da aşamanın motor hatası taramayı durdurmasın: hata kaydedilir, iş sürer.
export const hataKaydi = (liste, asama, hata, ek = {}) => {
  liste.push({ asama, ...ek, hata: String(hata?.message || hata).slice(0, 300) });
};
