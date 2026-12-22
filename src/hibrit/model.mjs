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

function jsonDiziCikar(metin) {
  const s = metin.indexOf("["), e = metin.lastIndexOf("]");
  if (s < 0 || e <= s) return null;
  try { const d = JSON.parse(metin.slice(s, e + 1)); return Array.isArray(d) ? d : null; } catch { return null; }
}

// istem: { sistem, kullanici }; dogrula(senaryo) -> hata metni | null
export async function senaryoOner(istemci, istem, dogrula, { sicaklik = 0.2, tohum = 7, maksToken = 1500 } = {}) {
  const t0 = performance.now();
  const kayit = { no: istemci.cagrilar.length + 1, model: istemci.model, baslangic: new Date().toISOString() };
  try {
    const r = await fetch(istemci.kok + "/chat/completions", {
      method: "POST", headers: { "content-type": "application/json" },
      signal: AbortSignal.timeout(istemci.zamanAsimiMs),
      body: JSON.stringify({ model: istemci.model, temperature: sicaklik, seed: tohum, max_tokens: maksToken,
        messages: [{ role: "system", content: istem.sistem }, { role: "user", content: istem.kullanici }] })
    });
    const j = await r.json();
    const ham = j?.choices?.[0]?.message?.content ?? "";
    kayit.sureMs = Math.round(performance.now() - t0);
    kayit.istemToken = j?.usage?.prompt_tokens ?? null;
    kayit.yanitToken = j?.usage?.completion_tokens ?? null;
    kayit.hamCikti = ham;
    const dizi = jsonDiziCikar(ham) || [];
    const gecerli = [], reddedilen = [];
    for (const s of dizi) { const h = dogrula(s); if (h) reddedilen.push({ senaryo: s, neden: h }); else gecerli.push(s); }
    kayit.onerilen = dizi.length; kayit.gecerli = gecerli.length; kayit.reddedilen = reddedilen;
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
