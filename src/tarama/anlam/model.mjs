// Yerel model çalıştırıcısı: hazır bir GGUF dosyasıyla llama-cpp-python sunucusunu yalnız 127.0.0.1'de başlatır,
// tarama bitince kapatır. Dış ağ, API anahtarı ya da ücretli çağrı yok. Yanıtlar istem özetine göre önbelleğe alınır.
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync, mkdirSync, statSync, openSync, readSync, closeSync } from "node:fs";
import { join, basename } from "node:path";

const bosPort = () => new Promise((coz, red) => { const s = createServer(); s.unref(); s.on("error", red); s.listen(0, "127.0.0.1", () => { const { port } = s.address(); s.close(() => coz(port)); }); });

// Büyük dosyada tam özet yerine kimlik: boyut + ilk/son 4 MB özeti (tam SHA ayrıca istenirse hesaplanır)
export function modelKimligi(dosya) {
  const st = statSync(dosya); const h = createHash("sha256"); const fd = openSync(dosya, "r"); const parca = Buffer.alloc(4 * 1024 * 1024);
  try { let n = readSync(fd, parca, 0, parca.length, 0); h.update(parca.subarray(0, n)); n = readSync(fd, parca, 0, parca.length, Math.max(0, st.size - parca.length)); h.update(parca.subarray(0, n)); } finally { closeSync(fd); }
  return { ad: basename(dosya), boyut: st.size, kimlik: h.digest("hex").slice(0, 16) };
}

export async function modelBaslat({ dosya, python = process.env.TARAMA_LLM_PYTHON || "python3", baglam = 4096, is = 4, bekleSn = 180 }) {
  if (!existsSync(dosya)) throw new Error("model dosyası yok: " + dosya);
  const port = await bosPort();
  const c = spawn(python, ["-m", "llama_cpp.server", "--model", dosya, "--host", "127.0.0.1", "--port", String(port), "--n_ctx", String(baglam), "--n_threads", String(is)], { stdio: ["ignore", "ignore", "pipe"], env: { PATH: process.env.PATH, HOME: process.env.HOME || "/tmp", HF_HUB_OFFLINE: "1" } });
  let err = ""; c.stderr.on("data", (d) => { if (err.length < 20000) err += d; });
  const oldur = () => { try { c.kill("SIGKILL"); } catch {} }; process.once("exit", oldur);
  for (const sg of ["SIGTERM", "SIGINT", "SIGHUP"]) process.once(sg, () => { oldur(); process.exit(128 + ({ SIGTERM: 15, SIGINT: 2, SIGHUP: 1 })[sg]); });
  const url = `http://127.0.0.1:${port}/v1`;
  const t0 = Date.now();
  while (Date.now() - t0 < bekleSn * 1000) {
    if (c.exitCode !== null) throw new Error("model sunucusu kapandı: " + err.slice(-400));
    try { const r = await fetch(url + "/models"); if (r.ok) break; } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  if (Date.now() - t0 >= bekleSn * 1000) { c.kill("SIGKILL"); throw new Error("model sunucusu zamanında açılmadı"); }
  const tepeRSS = () => { try { const m = /VmHWM:\s+(\d+)/.exec(readFileSync(`/proc/${c.pid}/status`, "utf8")); return m ? Math.round(+m[1] / 1024) : null; } catch { return null; } };
  return { url, pid: c.pid, acilisMs: Date.now() - t0, kimlik: modelKimligi(dosya), tepeRSS, kapat: () => { const r = tepeRSS(); try { c.kill("SIGTERM"); } catch {} setTimeout(() => { try { c.kill("SIGKILL"); } catch {} }, 3000).unref(); return r; } };
}

export async function sohbet({ url, sistem, istem, sema, maxToken = 450, tohum = 7, onbellek = null, modelEtiketi = "yerel", zamanAsimiMs = 300000 }) {
  const govde = { model: "yerel", messages: [{ role: "system", content: sistem }, { role: "user", content: istem }], temperature: 0, seed: tohum, max_tokens: maxToken, response_format: { type: "json_object", schema: sema } };
  const anahtar = createHash("sha256").update(modelEtiketi + "\n" + JSON.stringify(govde)).digest("hex");
  const yol = onbellek ? join(onbellek, anahtar.slice(0, 2), anahtar + ".json") : null;
  if (yol && existsSync(yol)) { try { return { ...JSON.parse(readFileSync(yol, "utf8")), onbellekten: true }; } catch {} }
  const t0 = Date.now(); const ac = new AbortController(); const z = setTimeout(() => ac.abort(), zamanAsimiMs);
  try {
    const r = await fetch(url.replace(/\/$/, "") + "/chat/completions", { method: "POST", redirect: "error", signal: ac.signal, headers: { "content-type": "application/json" }, body: JSON.stringify(govde) });
    const j = await r.json();
    const sonuc = { anahtar, sureMs: Date.now() - t0, ham: j.choices?.[0]?.message?.content ?? "", bitis: j.choices?.[0]?.finish_reason ?? null, token: { istem: j.usage?.prompt_tokens ?? null, yanit: j.usage?.completion_tokens ?? null }, model: modelEtiketi };
    if (yol) { mkdirSync(join(onbellek, anahtar.slice(0, 2)), { recursive: true }); writeFileSync(yol, JSON.stringify(sonuc)); }
    return { ...sonuc, onbellekten: false };
  } catch (e) { return { anahtar, sureMs: Date.now() - t0, hata: String(e?.message || e), ham: "", token: { istem: 0, yanit: 0 }, onbellekten: false }; } finally { clearTimeout(z); }
}
