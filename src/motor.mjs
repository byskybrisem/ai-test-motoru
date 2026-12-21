import { createHash } from "node:crypto";
// Test motoru: verilen adresi gerçek bir tarayıcıda 5 tarzla oynar. AI kullanmaz.
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import { TARZLAR, sec, rng, etiketEslesir } from "./tarzlar.mjs";

const VARSAYILAN = {
  tarzlar: Object.keys(TARZLAR),
  adimSiniri: 40,
  sureSiniri: 180_000,
  sabirSiniri: 20_000,
  bekleme: 700,
  genislik: 390,
  yukseklik: 844,
  tohum: 7,
};

// Sayfanın içinde çalışır: basılabilir öğeleri, örtülme ve taşmayı ölçer.
function sayfayiOku(genislik) {
  const vw = genislik || innerWidth, vh = innerHeight;
  const tanimla = (el) => {
    if (!el) return "";
    const metin = (el.getAttribute("aria-label") || el.innerText || "").trim().replace(/\s+/g, " ").slice(0, 40);
    return el.tagName.toLowerCase() + (el.id ? "#" + el.id : "") + (metin ? ` "${metin}"` : "");
  };
  const sec = 'a[href],button,input,select,textarea,[role=button],[role=link],[role=tab],[role=menuitem],[role=checkbox],[onclick],[tabindex]:not([tabindex="-1"])';
  const kume = new Set(document.querySelectorAll(sec));
  let bakilan = 0;
  for (const el of document.querySelectorAll("body *")) {
    if (++bakilan > 3000) break;
    if (getComputedStyle(el).cursor === "pointer" && !(el.parentElement && getComputedStyle(el.parentElement).cursor === "pointer" && kume.has(el.parentElement))) kume.add(el);
  }
  const ogeler = [];
  for (const el of kume) {
    if (el.closest("[data-atm-katman]")) continue;
    // İç içe basılabilir öğelerde dıştakini tut.
    let ata = el.parentElement, icte = false;
    while (ata) { if (kume.has(ata)) { icte = true; break; } ata = ata.parentElement; }
    if (icte) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 4 || r.height < 4) continue;
    const cs = getComputedStyle(el);
    if (cs.visibility === "hidden" || cs.display === "none" || Number(cs.opacity) === 0) continue;
    let saydam = 1;
    for (let e = el; e && e !== document.body && saydam > 0.15; e = e.parentElement) saydam *= Number(getComputedStyle(e).opacity);
    if (saydam <= 0.15) continue;
    if (el.disabled || el.getAttribute("aria-disabled") === "true") continue;
    if (r.right < 0 || r.left > vw) continue;
    let id = el.getAttribute("data-atm-id");
    if (!id) { window.__atmSira = (window.__atmSira || 0) + 1; id = "a" + window.__atmSira; el.setAttribute("data-atm-id", id); }
    const etiket = (el.getAttribute("aria-label") || el.innerText || el.value || el.getAttribute("placeholder") || el.getAttribute("title") || el.tagName).trim().replace(/\s+/g, " ").slice(0, 60);
    const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    const inView = cy >= 0 && cy <= vh;
    let ortulu = false, ortuluBy = "", baslikAlti = false;
    if (inView) {
      const ust = document.elementFromPoint(cx, cy);
      // Örten öğenin en dıştaki sabit (fixed/sticky) atası varsa kararı onun kutusuyla ver.
      let sabitAta = null;
      for (let e = ust; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === "fixed" || p === "sticky") sabitAta = e; }
      const ur = sabitAta ? sabitAta.getBoundingClientRect() : (ust && ust.getBoundingClientRect ? ust.getBoundingClientRect() : null);
      const tamEkran = ur && ur.width * ur.height > 0.6 * vw * vh; // açık menü arka planı gibi
      const pencere = (ust && ust.closest && ust.closest("dialog[open],[role=dialog],[aria-modal=true]")) || (tamEkran ? ust : null);
      // Açık bir pencerenin arkasında kalmak normaldir; sadece pencere dışından örtülme hata sayılır.
      // Üstte yapışık duran başlık/sahne altına kaymış öğe örtülü değildir, sadece kaydırılmıştır.
      const ustteSabit = (ur && ur.top < vh * 0.3 && ur.top + ur.height / 2 < cy)
        // Altta ince sekme çubuğu altına kaymış öğe de öyle.
        || (ur && ur.bottom > vh * 0.85 && ur.height < vh * 0.15 && ur.top + ur.height / 2 > cy);
      if (ust && ust !== el && !el.contains(ust) && !ust.contains(el) && ustteSabit) baslikAlti = true;
      else if (ust && ust !== el && !el.contains(ust) && !ust.contains(el) && !(pencere && !pencere.contains(el))
        && [[r.left + r.width * 0.25, cy], [r.right - r.width * 0.25, cy]].every(([px, py]) => { const u = document.elementFromPoint(px, py); return u && u !== el && !el.contains(u) && !u.contains(el); })) {
        ortulu = true; ortuluBy = tanimla(ust);
        // Örten katman: üstteki öğenin en dıştaki sabit/mutlak konumlu atası (açılış penceresi, rehber kartı).
        let k = ust;
        for (let e = ust; e && e !== document.body; e = e.parentElement) { const p = getComputedStyle(e).position; if (p === "fixed" || p === "absolute") k = e; }
        if (!k.getAttribute("data-atm-k")) { window.__atmK = (window.__atmK || 0) + 1; k.setAttribute("data-atm-k", "k" + window.__atmK); }
        var katman = k.getAttribute("data-atm-k");
      }
    }
    const tag = el.tagName.toLowerCase();
    const kontrol = tag === "label" || tag === "select" || (tag === "input" && ["checkbox", "radio", "range"].includes(el.type));
    const yazilir = kontrol || (tag === "textarea" || (tag === "input" && !["button", "submit", "checkbox", "radio", "range", "file", "reset", "image"].includes(el.type))) || el.isContentEditable;
    // Güvenlik: gerçek sitelerde form göndermez, satın almaz, silmez, başka siteye gitmez.
    const riskli = ((el.type === "submit" || el.type === "image") && !!el.form) || el.type === "file" || /g[öo]nder|submit|send|sat[ıi]n al|[öo]deme|[öo]de\b|payment|sepete|kart|card|kay[ıi]t ol|[üu]ye ol|sign ?up|register|buy|pay\b|checkout|\bsil\b|delete|remove account|abone|subscribe|[çc][ıi]k[ıi][şs] yap|log ?out|[şs]ifre|parola|password|e-?posta(y[ıi])? de[ğg]i[şs]|change (e-?mail|password)|hesab[ıi] (sil|kapat|de[ğg]i[şs])|davet|invite|payla[şs]|share|transfer|withdraw|para [çc]ek/i.test(etiket)
      || (tag === "a" && el.href && new URL(el.href, location.href).origin !== location.origin);
    let kendine = false;
    if (tag === "a" && el.getAttribute("href") != null) {
      try { const u = new URL(el.href, location.href); kendine = u.origin === location.origin && u.pathname === location.pathname && u.search === location.search; } catch (_) {}
    }
    ogeler.push({ kendine, katman: ortulu ? katman : null, id, etiket, tag, yazilir, metinAlani: yazilir && !kontrol, riskli, x: r.left, y: r.top + scrollY, w: r.width, h: r.height, inView: inView && !baslikAlti, ortulu, ortuluBy });
  }
  // Aynı katman 4 ya da daha fazla düğmeyi örtüyorsa bu bir açılış penceresidir: tek tek hata sayma.
  const katmanSay = {};
  for (const o of ogeler) if (o.katman) katmanSay[o.katman] = (katmanSay[o.katman] || 0) + 1;
  const pencereler = Object.keys(katmanSay).filter((k) => katmanSay[k] >= 4);
  for (const o of ogeler) if (o.katman && pencereler.includes(o.katman)) { o.ortulu = false; o.pencereArkasi = true; }
  const tasanlar = [];
  for (const el of document.querySelectorAll("body *")) {
    if (tasanlar.length >= 10) break;
    if (!el.childNodes.length || el.children.length) continue;
    const metin = (el.innerText || "").trim();
    if (metin.length < 3) continue;
    if (el.closest("[aria-hidden=true],marquee")) continue;
    let bant = false;
    for (let e = el.parentElement, i = 0; e && e !== document.body && i < 6; e = e.parentElement, i++) {
      const ecs = getComputedStyle(e);
      if (ecs.animationName && ecs.animationName !== "none") { bant = true; break; }
      if (e.scrollWidth > 2 * vw && (ecs.overflow === "hidden" || ecs.overflowX === "hidden")) { bant = true; break; }
    }
    if (bant) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 2) continue;
    const cs = getComputedStyle(el);
    const kesik = el.scrollWidth > el.clientWidth + 1 && (cs.overflow === "hidden" || cs.overflowX === "hidden" || cs.textOverflow === "ellipsis");
    const disari = r.right > vw + 1 && r.left < vw;
    if (kesik || disari) tasanlar.push({ etiket: metin.replace(/\s+/g, " ").slice(0, 50), x: r.left, y: r.top + scrollY, w: r.width, h: r.height });
  }
  const metin = (document.body ? document.body.innerText : "").replace(/\s+/g, " ").slice(0, 4000);
  for (const o of ogeler) if (o.pencereArkasi) o.inView = false;
  // Tuval: ekranın %40'ından fazlasını kaplayan canvas (oyun motorları, Unity/Phaser vb.).
  let tuval = null;
  for (const c of document.querySelectorAll("canvas")) {
    const r = c.getBoundingClientRect();
    const x = Math.max(r.left, 0), y = Math.max(r.top, 0), w = Math.min(r.right, vw) - x, h = Math.min(r.bottom, vh) - y;
    if (w > 0 && h > 0 && w * h > 0.4 * vw * vh && (!tuval || w * h > tuval.w * tuval.h)) tuval = { x, y, w, h };
  }
  return {
    tuval,
    ogeler,
    tasanlar,
    yatayKayma: document.documentElement.scrollWidth > vw + 1,
    metin,
    kaydirilabilir: scrollY + vh < document.documentElement.scrollHeight - 4,
  };
}

function ozet(s) {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) | 0;
  return h.toString(36);
}

async function kareAl(page, klasor, ad, kutu) {
  const dosya = join(klasor, ad + ".jpg");
  try {
    if (kutu) {
      await page.evaluate((k) => {
        const d = document.createElement("div");
        d.setAttribute("data-atm-katman", "1");
        Object.assign(d.style, { position: "absolute", left: k.x - 4 + "px", top: k.y - 4 + "px", width: k.w + 8 + "px", height: k.h + 8 + "px", border: "3px solid #ff2d55", borderRadius: "8px", zIndex: 2147483647, pointerEvents: "none" });
        document.body.appendChild(d);
      }, kutu);
    }
    await page.screenshot({ path: dosya, type: "jpeg", quality: 60 });
    if (kutu) await page.evaluate(() => document.querySelectorAll("[data-atm-katman]").forEach((d) => d.remove()));
    return ad + ".jpg";
  } catch {
    return null;
  }
}

// Çerez bandı: gerçek oyuncu önce bandı kapatır. En gizli seçeneği seçer (reddet), yoksa kabul eder.
// Giriş animasyonları bitmeden dokunmak gerçek oyuncu gibi değil: sonlu animasyonların bitmesini bekle (en çok sure ms).
async function animasyonBekle(page, sure = 2500) {
  await page.waitForFunction(() => document.getAnimations().every((a) => {
    const t = a.effect && a.effect.getComputedTiming ? a.effect.getComputedTiming() : null;
    return a.playState !== "running" || !t || t.iterations === Infinity || t.endTime === Infinity;
  }), null, { timeout: sure, polling: 150 }).catch(() => {});
}

async function cerezKapat(page) {
  const etiket = await page.evaluate(() => {
    const bandMi = (el) => { for (let e = el; e && e !== document.body; e = e.parentElement) { const t = ((e.id || "") + " " + (typeof e.className === "string" ? e.className : "") + " " + (e.getAttribute("aria-label") || "")).toLowerCase(); if (/cookie|consent|[çc]erez|gdpr|kvkk|cmp/.test(t)) return true; } return false; };
    const adaylar = [...document.querySelectorAll('button,a,[role=button],input[type=button]')].filter((el) => { const r = el.getBoundingClientRect(); return r.width > 2 && r.height > 2 && getComputedStyle(el).visibility !== "hidden"; });
    const yazi = (el) => (el.innerText || el.value || el.getAttribute("aria-label") || "").trim().replace(/\s+/g, " ");
    const red = /t[üu]m[üu]n[üu] reddet|reddet|reject( all)?|decline|sadece gerekli|only necessary|necessary only/i;
    const kabul = /t[üu]m[üu]n[üu] kabul|kabul et|accept( all)?|i agree|allow all|izin ver|anlad[ıi]m|got it|tamam/i;
    for (const kalip of [red, kabul]) {
      const el = adaylar.find((e) => kalip.test(yazi(e)) && yazi(e).length < 40 && (bandMi(e) || /t[üu]m[üu]n[üu]|all|[çc]erez|cookie/i.test(yazi(e))));
      if (el) { el.setAttribute("data-atm-cerez", "1"); return yazi(el); }
    }
    return null;
  }).catch(() => null);
  if (!etiket) return null;
  await page.locator('[data-atm-cerez="1"]').first().click({ timeout: 3000 }).catch(() => {});
  await page.waitForTimeout(500);
  return etiket;
}

/** Bir tarzla tek oyun. */
async function oyna(browser, url, tarz, ayar, klasor) {
  const context = await browser.newContext({ viewport: { width: ayar.genislik, height: ayar.yukseklik }, isMobile: true, hasTouch: true, deviceScaleFactor: 1, locale: "tr-TR", serviceWorkers: "block" });
  // Kapsam (site testi): tarayıcı doğrulanmış tam origin dışına gitmez, dışarıya veri göndermez.
  const engellenen = { gezinme: 0, gonderim: 0, soket: 0 };
  if (ayar.kapsam) {
    const kapsam = new URL(ayar.kapsam).origin;
    await context.route("**/*", (route) => {
      const r = route.request();
      let o; try { o = new URL(r.url()).origin; } catch { o = "?"; }
      if (o === kapsam || r.url().startsWith("data:") || r.url().startsWith("blob:")) return route.continue();
      if (r.isNavigationRequest()) { engellenen.gezinme++; return route.abort("blockedbyclient"); }
      if (!["GET", "HEAD", "OPTIONS"].includes(r.method())) { engellenen.gonderim++; return route.abort("blockedbyclient"); }
      return route.continue();
    });
    if (context.routeWebSocket) await context.routeWebSocket(/.*/, (ws) => {
      let ayni = false;
      try { const w = new URL(ws.url()); ayni = w.host === new URL(kapsam).host; } catch {}
      if (ayni) ws.connectToServer(); else { engellenen.soket++; ws.close(); }
    });
  }
  await context.addInitScript(() => {
    window.__atmDegisim = 0;
    const baslat = () => new MutationObserver((l) => {
      for (const m of l) if (!(m.target instanceof Element && m.target.closest && m.target.closest("[data-atm-katman]")) && !(m.type === "attributes" && m.attributeName === "data-atm-id")) { window.__atmDegisim++; break; }
    }).observe(document, { subtree: true, childList: true, attributes: true, characterData: true });
    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", baslat); else baslat();
  });
  const page = await context.newPage();
  const olaylar = [];
  const basla = Date.now();
  const sn = () => Math.round((Date.now() - basla) / 100) / 10;
  const goruldu = new Set();
  let kareNo = 0;
  const olay = async (tur, etiket, ayrinti, kutu) => {
    const anahtar = tur + "|" + etiket;
    if (goruldu.has(anahtar)) {
      if (!["ortulu-dugme", "tasan-yazi", "yatay-kayma"].includes(tur)) olaylar.push({ tur, etiket, ayrinti, tarz, saniye: sn() });
      return;
    }
    goruldu.add(anahtar);
    const kare = await kareAl(page, klasor, `${tarz}-${++kareNo}-${tur}`, kutu);
    olaylar.push({ tur, etiket, ayrinti, tarz, saniye: sn(), kare });
  };
  const hatalar = [];
  page.on("pageerror", (e) => hatalar.push(String(e.message || e).slice(0, 160)));
  page.on("console", (m) => { if (m.type() === "error" && !m.text().startsWith("Failed to load resource")) hatalar.push(m.text().slice(0, 160)); });
  const agHatalari = [];
  page.on("response", (r) => { if (r.status() >= 400) agHatalari.push(`${r.status()} ${r.url().slice(0, 120)}`); });
  page.on("dialog", (d) => d.dismiss().catch(() => {}));
  context.on("page", (p) => { if (p !== page) p.close().catch(() => {}); });

  const sonuc = { tarz, cerez: null, adim: 0, hedefSaniye: null, ilkDokunusSaniye: null, cikti: null, gecis: 0, enUzunBosSaniye: 0, kareler: [] };
  try {
    await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 });
  } catch (e) {
    await olay("yavas-acilis", "", "Sayfa 30 saniyede açılmadı: " + String(e.message).slice(0, 80));
    await context.close();
    return { sonuc, olaylar };
  }
  await page.waitForTimeout(400);
  sonuc.cerez = await cerezKapat(page);
  // İlk basılabilir öğe ne zaman çıktı? (animasyon beklemesi bu süreye katılmaz)
  let durum;
  for (;;) {
    durum = await page.evaluate(sayfayiOku, ayar.genislik).catch(() => ({ ogeler: [], tasanlar: [], metin: "" }));
    if (durum.ogeler.some((o) => o.inView) || Date.now() - basla > 15_000) break;
    await page.waitForTimeout(250);
  }
  const acilis = Date.now() - basla;
  if (acilis > 3000) await olay("yavas-acilis", "", `İlk basılabilir öğe ${Math.round(acilis / 100) / 10} saniyede göründü`);
  await animasyonBekle(page, 4000);
  durum = await page.evaluate(sayfayiOku, ayar.genislik).catch(() => durum);
  sonuc.kareler.push(await kareAl(page, klasor, `${tarz}-0-acilis`));

  const bellek = { denenen: new Set(), sayac: new Map(), rastgele: rng(ayar.tohum + tarz.length) };
  const tuvalDurum = { dokunus: 0, tepki: 0 };
  const ekranOzeti = async () => createHash("sha1").update(await page.screenshot({ type: "jpeg", quality: 40 }).catch(() => Buffer.alloc(0))).digest("hex");
  // Ekranın yapısı: adres + basılabilir öğelerin yazıları. Kasa gibi değişen sayılar yapıyı değiştirmez.
  const imza = (d) => page.url() + "|" + ozet(d.ogeler.map((o) => o.etiket).sort().join("¦"));
  let durumImza = imza(durum);
  const verimli = new Set();
  let sonIlerleme = Date.now();
  let artArdaOlu = 0;
  let sonEtiket = "", ayniEtiketSayi = 0, sonTiklanan = "", yenidenAcma = 0;
  const tehlikeli = new Set();
  const hedefMetni = ayar.hedefMetin, hedefTik = ayar.hedefTikla;

  while (sonuc.adim < ayar.adimSiniri && Date.now() - basla < ayar.sureSiniri) {
    for (const o of durum.ogeler) if (o.ortulu) await olay("ortulu-dugme", o.etiket, `Üstünde: ${o.ortuluBy}`, o);
    for (const t of durum.tasanlar) await olay("tasan-yazi", t.etiket, "", t);
    if (durum.yatayKayma) await olay("yatay-kayma", "", "Sayfa ekrandan geniş");
    for (const h of hatalar.splice(0)) await olay("js-hatasi", h.slice(0, 60), h);
    for (const a of agHatalari.splice(0)) await olay("ag-hatasi", a.slice(0, 60), a);
    if (hedefMetni && sonuc.hedefSaniye == null && durum.metin.toLocaleLowerCase("tr").includes(hedefMetni.toLocaleLowerCase("tr"))) sonuc.hedefSaniye = sn();
    if (sonuc.hedefSaniye != null && ayar.hedefteDur) break;

    if (tarz === "sabirsiz" && (Date.now() - sonIlerleme > ayar.sabirSiniri || artArdaOlu >= 3)) {
      sonuc.cikti = sn();
      await olay("sabirsiz-cikti", "", `${Math.round((Date.now() - sonIlerleme) / 1000)} saniye ilerleme olmadı, ${artArdaOlu} boş dokunuş`);
      break;
    }

    const adaylar = durum.ogeler.filter((o) => !tehlikeli.has(o.etiket) && !(o.riskli && !ayar.riskliyeBas));
    // Her şey denendiyse, işe yarayan düğmelere yeniden basılabilir (ör. İLERİ, SAT).
    if (adaylar.length && adaylar.every((o) => bellek.denenen.has(o.id))) for (const o of adaylar) if (verimli.has(o.id)) bellek.denenen.delete(o.id);
    // Tuvale çizilen ekranda DOM düğmesi yoksa ya da hepsi denendiyse tuvalin kendisine dokun.
    if (durum.tuval && tuvalDurum.dokunus < 15 && (!adaylar.length || adaylar.every((o) => bellek.denenen.has(o.id)))) {
      sonuc.adim++;
      const t = durum.tuval, rr = bellek.rastgele;
      const once = await ekranOzeti();
      await page.mouse.click(t.x + t.w * (0.15 + 0.7 * rr()), t.y + t.h * (0.15 + 0.7 * rr())).catch(() => {});
      if (sonuc.ilkDokunusSaniye == null) sonuc.ilkDokunusSaniye = sn();
      await page.waitForTimeout(Math.max(ayar.bekleme, 600));
      tuvalDurum.dokunus++;
      if ((await ekranOzeti()) !== once) { tuvalDurum.tepki++; sonIlerleme = Date.now(); artArdaOlu = 0; }
      durum = await page.evaluate(sayfayiOku, ayar.genislik).catch(() => durum);
      continue;
    }
    const karar = sec(tarz, { items: adaylar }, bellek);
    sonuc.adim++;
    const onceDegisim = await page.evaluate(() => window.__atmDegisim).catch(() => 0);
    const onceY = await page.evaluate(() => scrollY).catch(() => null);
    const onceUrl = page.url();
    const t0 = Date.now();
    if (karar.tur === "kaydir") {
      await page.mouse.wheel(0, ayar.yukseklik * 0.7);
      await page.waitForTimeout(300);
    } else if (karar.tur === "geri") {
      const onceImza = durumImza;
      await page.goBack({ timeout: 3000 }).catch(() => {});
      await page.waitForTimeout(ayar.bekleme);
      const yeni = await page.evaluate(sayfayiOku, ayar.genislik).catch(() => durum);
      if (imza(yeni) === onceImza) {
        // Tuval ekranı (oyun) DOM düğmesi taşımaz; çıkmaz ekran sayılmaz.
        if (!durum.tuval) await olay("cikmaz-ekran", sonTiklanan, durum.ogeler.length ? `“${sonTiklanan}” sonrası bütün düğmeler denendi, geri dönülemedi` : `“${sonTiklanan}” sonrası ekranda basılacak hiçbir şey yok`);
        // Gerçek oyuncu gibi uygulamayı yeniden açar, bu düğmeye bir daha basmaz.
        if (++yenidenAcma > 3 || !sonTiklanan) break;
        tehlikeli.add(sonTiklanan);
        await page.goto(url, { waitUntil: "domcontentloaded", timeout: 30_000 }).catch(() => {});
        await page.waitForTimeout(ayar.bekleme);
        await cerezKapat(page);
        await animasyonBekle(page, 4000);
      }
    } else {
      const o = karar.item;
      bellek.denenen.add(o.id);
      sonTiklanan = o.etiket;
      bellek.sayac.set(o.id, (bellek.sayac.get(o.id) || 0) + 1);
      // Playwright öğenin gerçek ekran noktasına basar (sayfa yakınlaştırılmış olsa bile).
      // force: üstünde başka öğe varsa dokunuş gerçek oyuncudaki gibi o öğeye gider.
      const hedefOge = page.locator(`[data-atm-id="${o.id}"]`).first();
      const basildi = await hedefOge.click({ force: true, timeout: 3000 }).then(() => true, () => false);
      if (!basildi) continue;
      if (o.metinAlani) await page.keyboard.type(/mail/i.test(o.etiket) ? "test@ornek.com" : "Deneme 12", { delay: 20 });
      if (sonuc.ilkDokunusSaniye == null) sonuc.ilkDokunusSaniye = sn();
      // Tepkiyi bekle: değişim olursa erken çık.
      let tepki = null;
      while (Date.now() - t0 < 2500) {
        await page.waitForTimeout(100);
        const d = await page.evaluate(() => window.__atmDegisim).catch(() => null);
        if (d == null || d !== onceDegisim || page.url() !== onceUrl) { tepki = Date.now() - t0; break; }
      }
      await page.waitForTimeout(ayar.bekleme);
      await animasyonBekle(page, 1500);
      const sonY = await page.evaluate(() => scrollY).catch(() => null);
      const degisti = tepki != null || (await page.evaluate(() => window.__atmDegisim).catch(() => null)) !== onceDegisim || page.url() !== onceUrl
        || (onceY != null && sonY != null && Math.abs(sonY - onceY) > 40);
      if (!degisti && (o.yazilir || o.kendine)) {
        // Yazı alanı, onay kutusu: değer değişir ama sayfa yapısı değişmez; ölü düğme sayılmaz.
      } else if (!degisti) {
        artArdaOlu++;
        await olay("olu-dugme", o.etiket, o.ortulu ? `Dokunuş üstteki öğeye gitti (${o.ortuluBy})` : "Dokununca ekranda hiçbir şey değişmedi", { x: o.x, y: o.y, w: o.w, h: o.h });
      } else {
        artArdaOlu = 0;
        verimli.add(o.id);
        sonIlerleme = Date.now();
        if (tepki > 1500) await olay("yavas-tepki", o.etiket, `${Math.round(tepki / 100) / 10} saniye sonra tepki verdi`);
        if (hedefTik && sonuc.hedefSaniye == null && etiketEslesir(o.etiket, hedefTik)) sonuc.hedefSaniye = sn();
      }
      if (o.etiket === sonEtiket && !degisti) {
        if (++ayniEtiketSayi === 2) await olay("tekrar-basma", o.etiket, "Aynı yere 3 kez basıldı, sonuç çıkmadı");
      } else { sonEtiket = o.etiket; ayniEtiketSayi = 0; }
    }
    const bosSure = (Date.now() - sonIlerleme) / 1000;
    if (bosSure > sonuc.enUzunBosSaniye) sonuc.enUzunBosSaniye = Math.round(bosSure * 10) / 10;
    if (new URL(page.url()).origin !== new URL(url).origin) await page.goBack({ timeout: 5000 }).catch(() => page.goto(url).catch(() => {}));
    durum = await page.evaluate(sayfayiOku, ayar.genislik).catch(() => ({ ogeler: [], tasanlar: [], metin: "" }));
    const yeniImza = imza(durum);
    if (yeniImza !== durumImza) { sonuc.gecis++; durumImza = yeniImza; bellek.denenen.clear(); verimli.clear(); }
  }
  sonuc.tuval = tuvalDurum.dokunus ? { ...tuvalDurum } : null;
  if (tuvalDurum.dokunus >= 3 && tuvalDurum.tepki === 0) await olay("tuval-tepkisiz", "", `Tuvale ${tuvalDurum.dokunus} kez dokunuldu, ekran hiç değişmedi`);
  if ((hedefMetni || hedefTik) && sonuc.hedefSaniye == null) await olay("hedefe-ulasilamadi", hedefTik || hedefMetni, `${sonuc.adim} adımda hedefe varılamadı`);
  sonuc.kareler.push(await kareAl(page, klasor, `${tarz}-son`));
  sonuc.sure = sn();
  if (ayar.kapsam) sonuc.engellenen = { ...engellenen };
  await context.close();
  return { sonuc, olaylar };
}

/**
 * @param {string} url
 * @param {{hedefTikla?: string, hedefMetin?: string, cikti: string, tarzlar?: string[]}} secenekler
 */
export async function calistir(url, secenekler) {
  const { chromium } = await import("playwright");
  const ayar = { ...VARSAYILAN, ...secenekler };
  const klasor = join(ayar.cikti, "kareler");
  await mkdir(klasor, { recursive: true });
  const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader", "--use-angle=swiftshader", "--ignore-gpu-blocklist"] }) // WebGL oyunları için yazılım GPU;
  const basla = Date.now();
  try {
    const sonuclar = await Promise.all(ayar.tarzlar.map((t) => oyna(browser, url, t, ayar, klasor)));
    return {
      url,
      hedef: ayar.hedefTikla || ayar.hedefMetin || null,
      tarih: new Date().toISOString(),
      toplamSaniye: Math.round((Date.now() - basla) / 1000),
      tarayiciSaniye: Math.round(sonuclar.reduce((s, r) => s + (r.sonuc.sure || 0), 0)),
      tarzlar: sonuclar.map((r) => r.sonuc),
      olaylar: sonuclar.flatMap((r) => r.olaylar),
    };
  } finally {
    await browser.close();
  }
}
