// İsteğe bağlı yerel model önerisi (OpenAI uyumlu yerel uç, ör. llama-cpp-python). API anahtarı yok, dış ağ yok.
// Model YALNIZ belge metninden test girdisi önerir; hiçbir zaman doğru/yanlış kararı vermez. Öneriler aynı geçerlilik
// süzgecinden ve aynı oracle'dan geçer. Her çağrının ham çıktısı, süresi ve token sayısı kaydedilir.
const jsonTip = (t) => t.tur === "sayi" ? { type: t.tamsayi ? "integer" : "number" } : t.tur === "boolean" ? { type: "boolean" } : t.tur === "dizi" ? { type: "array" } : t.tur === "nesne" ? { type: "object" } : { type: "string" };
export async function modelOner(url, s, belgeMetni, { adet = 4, tohum = 7, zamanAsimiMs = 180000 } = {}) {
  const params = Object.keys(s.params);
  const sema = { type: "object", properties: { cagrilar: { type: "array", maxItems: adet, items: { type: "object", properties: Object.fromEntries(params.map((p) => [p, jsonTip(s.params[p])])), required: params } } }, required: ["cagrilar"] };
  const istem = `Function ${s.fonksiyon}(${params.join(", ")}). Documentation: ${belgeMetni || "(none)"}\nPropose ${adet} different argument sets that test boundaries, equality edges, zero, empty and unusual but documented-valid inputs. Respond as JSON {"cagrilar":[{${params.map((p) => `"${p}":...`).join(",")}}]}.`;
  const t0 = Date.now(); const ac = new AbortController(); const z = setTimeout(() => ac.abort(), zamanAsimiMs);
  try {
    const r = await fetch(url.replace(/\/$/, "") + "/chat/completions", { method: "POST", signal: ac.signal, headers: { "content-type": "application/json" }, body: JSON.stringify({ model: "yerel", messages: [{ role: "system", content: "You propose test inputs as JSON only." }, { role: "user", content: istem }], temperature: 0.2, seed: tohum, max_tokens: 500, response_format: { type: "json_object", schema: sema } }) });
    const j = await r.json(); const ham = j.choices?.[0]?.message?.content ?? "";
    let oneriler = []; try { oneriler = JSON.parse(ham).cagrilar || []; } catch {}
    return { fonksiyon: s.fonksiyon, sureMs: Date.now() - t0, istem, ham, oneriler: oneriler.filter((x) => x && typeof x === "object"), token: { istem: j.usage?.prompt_tokens ?? null, yanit: j.usage?.completion_tokens ?? null }, model: j.model ?? null };
  } catch (e) { return { fonksiyon: s.fonksiyon, sureMs: Date.now() - t0, hata: String(e?.message || e), oneriler: [] }; } finally { clearTimeout(z); }
}
