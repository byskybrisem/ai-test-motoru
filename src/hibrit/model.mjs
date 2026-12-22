// Öneri katmanı için yerel model istemcisi (OpenAI uyumlu /v1/chat/completions: llama.cpp sunucusu, Ollama vb.).
// Yalnız bu makinedeki (loopback) bir sunucuya bağlanır: ücretli API, hesap ya da anahtar kullanılmaz.
// Model yalnız senaryo/girdi ÖNERİR; doğru/yanlış kararını kural katmanı verir.
// Her çağrı kaydedilir: süre, token sayıları, ham çıktı, geçerli senaryo sayısı.

const LOOPBACK = new Set(["127.0.0.1", "localhost", "::1", "[::1]"]);

export async function modelBaglan(url = "http://127.0.0.1:8081/v1", { zamanAsimiMs = 600000 } = {}) {
  const u = new URL(url);
  if (!LOOPBACK.has(u.hostname)) throw new Error("Yalnız yerel model sunucusuna bağlanılır: " + u.hostname);
  const kok = url.replace(/\/+$/, "");
  const r = await fetch(kok + "/models", { signal: AbortSignal.timeout(10000) });
  if (!r.ok) throw new Error("Model sunucusu yanıt vermedi: " + r.status);
  const liste = await r.json();
  const model = liste?.data?.[0]?.id;
  if (!model) throw new Error("Model sunucusunda yüklü model yok");
  return { kok, model, zamanAsimiMs, cagrilar: [] };
}

// Model çıktısından JSON dizisini çıkarır. Dizi yarıda kesildiyse tamamlanmış nesneleri kurtarır.
function jsonDiziCikar(metin) {
  try { const o = JSON.parse(metin); if (Array.isArray(o)) return { dizi: o, kurtarildi: false }; if (o && Array.isArray(o.senaryolar)) return { dizi: o.senaryolar, kurtarildi: false }; } catch {}
  const s = metin.indexOf("[");
  if (s < 0) return { dizi: null, kurtarildi: false };
  const e = metin.lastIndexOf("]");
  if (e > s) { try { const d = JSON.parse(metin.slice(s, e + 1)); if (Array.isArray(d)) return { dizi: d, kurtarildi: false }; } catch {} }
  const nesneler = []; let derin = 0, bas = -1, tirnak = false, kac = false;
  for (let i = s + 1; i < metin.length; i++) {
    const c = metin[i];
    if (tirnak) { if (kac) kac = false; else if (c === "\\") kac = true; else if (c === '"') tirnak = false; continue; }
    if (c === '"') tirnak = true;
    else if (c === "{") { if (derin === 0) bas = i; derin++; }
    else if (c === "}") { derin--; if (derin === 0 && bas >= 0) { try { nesneler.push(JSON.parse(metin.slice(bas, i + 1))); } catch {} bas = -1; } }
  }
  return { dizi: nesneler, kurtarildi: true };
}

// istem: { sistem, kullanici }; dogrula(senaryo) -> hata metni | null
// duzelt (isteğe bağlı): yalnız yapısal onarım (ör. dizi verilmişse nesneye sarmak). Kaç senaryonun onarıldığı kaydedilir.
export async function senaryoOner(istemci, istem, dogrula, { sicaklik = 0.2, tohum = 7, maksToken = 2500, duzelt = null, jsonSema = null } = {}) {
  const t0 = performance.now();
  const kayit = { no: istemci.cagrilar.length + 1, model: istemci.model, baslangic: new Date().toISOString() };
  try {
    const r = await fetch(istemci.kok + "/chat/completions", {
      method: "POST", headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(istemci.zamanAsimiMs),
      body: JSON.stringify({ model: istemci.model, temperature: sicaklik, seed: tohum, max_tokens: maksToken,
        // İsteğe bağlı şema kısıtı: yerel sunucu yanıtı bu JSON şemasına uyan dilbilgisiyle üretir.
        ...(jsonSema ? { response_format: { type: "json_object", schema: jsonSema } } : {}),
        messages: [{ role: "system", content: istem.sistem }, { role: "user", content: istem.kullanici }] })
    });
    const j = await r.json();
    const ham = j?.choices?.[0]?.message?.content ?? "";
    kayit.sureMs = Math.round(performance.now() - t0);
    kayit.istemToken = j?.usage?.prompt_tokens ?? null;
    kayit.yanitToken = j?.usage?.completion_tokens ?? null;
    kayit.hamCikti = ham;
    kayit.bitisNedeni = j?.choices?.[0]?.finish_reason ?? null;
    kayit.semaKisiti = !!jsonSema;
    const { dizi, kurtarildi } = jsonDiziCikar(ham);
    kayit.kismiKurtarma = kurtarildi;
    const gecerli = [], reddedilen = []; let onarilan = 0;
    for (const ham of dizi || []) {
      let s = ham;
      if (duzelt) { const d = duzelt(structuredClone(ham)); if (JSON.stringify(d) !== JSON.stringify(ham)) onarilan++; s = d; }
      const h = dogrula(s); if (h) reddedilen.push({ senaryo: ham, neden: h }); else gecerli.push(s);
    }
    kayit.onerilen = (dizi || []).length; kayit.yapisalOnarim = onarilan; kayit.gecerli = gecerli.length; kayit.reddedilen = reddedilen;
    istemci.cagrilar.push(kayit);
    return gecerli;
  } catch (e) {
    kayit.sureMs = Math.round(performance.now() - t0); kayit.hata = e.message;
    istemci.cagrilar.push(kayit);
    return [];
  }
}

export function cagriOzeti(istemci) {
  const c = istemci?.cagrilar ?? [];
  return {
    model: istemci?.model ?? null,
    cagri: c.length,
    basarili: c.filter((x) => !x.hata).length,
    toplamSureMs: c.reduce((a, x) => a + (x.sureMs || 0), 0),
    istemToken: c.reduce((a, x) => a + (x.istemToken || 0), 0),
    yanitToken: c.reduce((a, x) => a + (x.yanitToken || 0), 0),
    onerilen: c.reduce((a, x) => a + (x.onerilen || 0), 0),
    gecerli: c.reduce((a, x) => a + (x.gecerli || 0), 0)
  };
}
