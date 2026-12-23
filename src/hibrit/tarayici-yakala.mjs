// Tarayıcı yakalama katmanı: uygulamanın gerçek çıktısını arayüzden okur.
// Kapsam: yalnız hedefin kendi origin'i. Başka her istek (ve WebSocket) engellenir, servis çalışanları kapalı.
// Seçiciler yapılandırmadan gelir; uygulamanın iş mantığına hiç dokunulmaz.
import { chromium } from "playwright";

export const VARSAYILAN_SECICILER = {
  arama: "#filter",            // işlem kodunu yazıp listeyi daraltan kutu
  islemDugmesi: "#actions button", // işlem listesindeki düğmeler
  islemKodu: "#action-code",   // seçili işlemin kodunu gösteren alan (doğrulama için)
  girdi: "#payload",           // JSON girdi alanı
  calistir: "#run",            // çalıştır düğmesi
  sonuc: "#result",            // JSON sonuç alanı
  bildirim: "#notice"          // hata/uyarı metni (kanıt için)
};

export async function tarayiciAc(hedef, { kanitKlasoru = null } = {}) {
  const origin = new URL(hedef).origin;
  const tarayici = await chromium.launch();
  const baglam = await tarayici.newContext({ serviceWorkers: "block" });
  const engellenen = [];
  await baglam.route("**/*", (r) => {
    const u = r.request().url();
    if (u.startsWith("data:") || u.startsWith("blob:") || new URL(u).origin === origin) return r.continue();
    engellenen.push(u); return r.abort();
  });
  await baglam.routeWebSocket?.(/.*/, (ws) => { engellenen.push(ws.url()); ws.close(); });
  const sayfa = await baglam.newPage();
  const konsolHatalari = [];
  sayfa.on("pageerror", (e) => konsolHatalari.push(String(e.message || e)));
  await sayfa.goto(hedef, { waitUntil: "load" });
  return { tarayici, sayfa, engellenen, konsolHatalari, kanitKlasoru, origin };
}

export async function yakala(oturum, islem, girdi, secici = VARSAYILAN_SECICILER, no = 0) {
  const { sayfa } = oturum;
  const kanit = { yontem: "tarayici", islem };
  try {
    if (new URL(sayfa.url()).origin !== oturum.origin) throw new Error("sayfa kapsam dışına çıktı: " + sayfa.url());
    await islemSec(sayfa, secici, islem, kanit);
    await sayfa.fill(secici.girdi, JSON.stringify(girdi));
    const once = await sayfa.locator(secici.sonuc).innerText();
    await sayfa.click(secici.calistir);
    await sayfa.waitForFunction(([s, o]) => document.querySelector(s)?.innerText !== o, [secici.sonuc, once], { timeout: 3000 }).catch(() => {});
    const metin = (await sayfa.locator(secici.sonuc).innerText()).trim();
    if (secici.bildirim) kanit.bildirim = (await sayfa.locator(secici.bildirim).innerText().catch(() => "")).trim() || null;
    kanit.sonucMetni = metin.length > 2000 ? metin.slice(0, 2000) + "…" : metin;
    if (oturum.kanitKlasoru) { kanit.ekranGoruntusu = `${oturum.kanitKlasoru}/${String(no).padStart(3, "0")}-${islem}.png`; await sayfa.screenshot({ path: kanit.ekranGoruntusu }); }
    let gozlenen;
    try { gozlenen = JSON.parse(metin); } catch { return { ok: false, hata: "sonuç JSON değil", kanit }; }
    return { ok: true, gozlenen, kanit };
  } catch (e) {
    return { ok: false, hata: e.message, kanit };
  }
}

// Önce arama kutusuna işlem kodunu yazar; seçilen kod tutmazsa listedeki düğmeleri tek tek dener.
async function islemSec(sayfa, secici, islem, kanit) {
  const kod = async () => (await sayfa.locator(secici.islemKodu).innerText()).trim();
  if (secici.arama) {
    await sayfa.fill(secici.arama, islem);
    const ilk = sayfa.locator(secici.islemDugmesi).filter({ visible: true }).first();
    if (await ilk.count()) { await ilk.click({ timeout: 3000 }); if ((await kod()) === islem) { kanit.secilenIslemKodu = islem; return; } }
    await sayfa.fill(secici.arama, "");
  }
  const dugmeler = sayfa.locator(secici.islemDugmesi).filter({ visible: true });
  const n = await dugmeler.count();
  for (let i = 0; i < n; i++) {
    await dugmeler.nth(i).click({ timeout: 3000 });
    if ((await kod()) === islem) { kanit.secilenIslemKodu = islem; return; }
  }
  throw new Error("işlem arayüzde bulunamadı: " + islem);
}

export async function tarayiciKapat(oturum) { await oturum.tarayici.close(); }
