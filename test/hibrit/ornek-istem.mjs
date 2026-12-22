export const istemler = () => [{ sistem: "Yalnız JSON dizi döndür.", kullanici: "İndirim kuralı için sınır girdileri öner." }];
export const dogrula = (s) => (s && typeof s.islem === "string" && s.girdi && typeof s.girdi === "object" ? null : "islem ve girdi gerekli");
