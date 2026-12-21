// Motorun bulgularından rapor yapar. AI isteğe bağlı: anahtar yoksa şablonla, ücretsiz.
import { readFile, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { TARZLAR } from "./tarzlar.mjs";
import { ayir, birlestir, enOnemli, duzeltmeIstegi } from "./analiz.mjs";

const kacis = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export function sablonOzet(sonuc, bulgular) {
  const tarzSayisi = sonuc.tarzlar.length;
  const hedefli = sonuc.tarzlar.filter((t) => t.hedefSaniye != null);
  const satirlar = [];
  if (sonuc.hedef) {
    satirlar.push(hedefli.length
      ? `${tarzSayisi} test botundan ${hedefli.length} tanesi hedefe ulaştı (en hızlısı ${Math.min(...hedefli.map((t) => t.hedefSaniye))} saniyede).`
      : `${tarzSayisi} test botunun hiçbiri hedefe ulaşamadı.`);
  }
  const ust = enOnemli(bulgular);
  if (!ust.length) satirlar.push("Botlar ciddi bir sorun bulmadı.");
  else satirlar.push(`En önemli sorun: ${ust[0].baslik.toLocaleLowerCase("tr")}${ust[0].etiket ? ` ("${ust[0].etiket}")` : ""}, ${ust[0].tarzlar.length} botta görüldü.`);
  return satirlar.join(" ");
}

/** İsteğe bağlı tek AI çağrısı. ANTHROPIC_API_KEY ya da `ant auth login` yoksa null döner. */
export async function aiOzet(sonuc, bulgular, klasor) {
  if (!process.env.ATM_AI) return null;
  const { default: Anthropic } = await import("@anthropic-ai/sdk");
  const client = new Anthropic();
  const ust = enOnemli(bulgular, 5);
  const icerik = [];
  for (const b of ust.slice(0, 4)) {
    if (!b.kare) continue;
    const data = (await readFile(join(klasor, "kareler", b.kare))).toString("base64");
    icerik.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
  }
  icerik.push({
    type: "text",
    text:
      "Bir web uygulamasını kurallı test botları oynadı. Aşağıdaki bulguları ve ekran görüntülerini, uygulamayı yapan kişi için " +
      "sade Türkçe, en fazla 120 kelimelik bir özet olarak yaz: en önemli sorun, neden önemli, ilk ne düzeltilmeli. " +
      "Botlar anlam okuyamaz; bulgularda olmayan bir şey uydurma.\n\n" +
      JSON.stringify({ url: sonuc.url, hedef: sonuc.hedef, tarzlar: sonuc.tarzlar, bulgular: ust.map(({ kare, ...b }) => b) }),
  });
  try {
    const yanit = await client.messages.create({
      model: process.env.ATM_MODEL || "claude-haiku-5-5",
      max_tokens: 2000,
      output_config: { effort: "low" },
      messages: [{ role: "user", content: icerik }],
    });
    if (yanit.stop_reason === "refusal") return null;
    const metin = yanit.content.filter((b) => b.type === "text").map((b) => b.text).join("\n").trim();
    return metin ? { metin, model: yanit.model, kullanim: yanit.usage } : null;
  } catch (e) {
    if (e instanceof Anthropic.APIError) { console.error(`AI özeti alınamadı (${e.status}): ${e.message}`); return null; }
    throw e;
  }
}

export async function raporYaz(sonuc, klasor) {
  const { kesin: bulgular, supheli } = ayir(birlestir(sonuc.olaylar, sonuc.hedef), sonuc.tarzlar.length);
  const ai = await aiOzet(sonuc, bulgular, klasor);
  const ozet = ai?.metin || sablonOzet(sonuc, bulgular);
  const istek = duzeltmeIstegi(bulgular, sonuc.url);
  const ust = enOnemli(bulgular);

  // Tek dosya: görselleri sayfanın içine göm, rapor tek başına paylaşılabilsin.
  const gorsel = new Map();
  for (const b of bulgular) if (b.kare && !gorsel.has(b.kare)) {
    try { gorsel.set(b.kare, "data:image/jpeg;base64," + (await readFile(join(klasor, "kareler", b.kare))).toString("base64")); } catch {}
  }
  const tarzSatirlari = sonuc.tarzlar.map((t) => `<tr><td>${kacis(TARZLAR[t.tarz] || t.tarz)}</td><td>${t.adim}</td><td>${t.ilkDokunusSaniye ?? "-"}</td><td>${t.hedefSaniye ?? (sonuc.hedef ? "ulaşamadı" : "-")}</td><td>${t.enUzunBosSaniye}</td><td>${t.cikti != null ? t.cikti + " sn'de çıktı" : "-"}</td></tr>`).join("");
  const kart = (b) => `<div class="kart"><div class="metin"><h3>${kacis(b.baslik)}${b.etiket ? ` <span>“${kacis(b.etiket)}”</span>` : ""}</h3><p>${kacis(b.ayrinti)}</p><p class="kucuk">${b.tarzlar.length} botta, ${b.sayi} kez görüldü${b.ilkSaniye != null ? `, ilk ${b.ilkSaniye}. saniyede` : ""}.</p><p><b>Öneri:</b> ${kacis(b.oneri)}</p></div>${b.kare && gorsel.has(b.kare) ? `<img src="${gorsel.get(b.kare)}" alt="">` : ""}</div>`;
  const html = `<!doctype html><html lang="tr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Test raporu</title>
<style>body{font:15px/1.5 -apple-system,system-ui,sans-serif;max-width:860px;margin:0 auto;padding:20px;background:#0f1115;color:#e8e8ea}h1{font-size:22px}h2{font-size:17px;margin-top:28px}.ozet{background:#1a1d24;border-radius:12px;padding:14px}.kart{display:flex;gap:14px;background:#1a1d24;border-radius:12px;padding:14px;margin:10px 0}.kart img{width:170px;border-radius:8px;align-self:flex-start}.kart h3{margin:0 0 6px;font-size:16px}.kart h3 span{color:#9aa}.kucuk{color:#9aa;font-size:13px}table{width:100%;border-collapse:collapse;font-size:13px}td,th{border-bottom:1px solid #2a2e37;padding:6px;text-align:left}pre{white-space:pre-wrap;background:#1a1d24;padding:12px;border-radius:12px;font-size:13px}.not{color:#9aa;font-size:12px}</style></head><body>
<h1>Test raporu</h1><p class="kucuk">${kacis(sonuc.url)} · ${kacis(sonuc.tarih)}${sonuc.hedef ? ` · hedef: “${kacis(sonuc.hedef)}”` : ""}</p>
<div class="ozet">${kacis(ozet).replace(/\n/g, "<br>")}</div>
<h2>En önemli sorunlar</h2>${ust.length ? ust.map(kart).join("") : "<p>Ciddi sorun bulunmadı.</p>"}
<h2>Botlar ne yaptı</h2><table><tr><th>Bot</th><th>Adım</th><th>İlk dokunuş (sn)</th><th>Hedef (sn)</th><th>En uzun boş süre (sn)</th><th>Bıraktı mı</th></tr>${tarzSatirlari}</table>
${bulgular.length > 3 ? `<h2>Diğer bulgular</h2>${bulgular.slice(3).map(kart).join("")}` : ""}
${supheli.length ? `<details><summary>Tek botun gördüğü, doğrulanmamış ${supheli.length} bulgu</summary>${supheli.map(kart).join("")}</details>` : ""}
${sonuc.tarzlar.some((t) => t.tuval) ? `<p class="not">Ekran tuvale çizilmiş (oyun motoru). Botlar tuvale ${sonuc.tarzlar.reduce((n, t) => n + (t.tuval?.dokunus || 0), 0)} kez dokundu, ekran ${sonuc.tarzlar.reduce((n, t) => n + (t.tuval?.tepki || 0), 0)} kez değişti.</p>` : ""}
<h2>Kodlama aracına yapıştır</h2><pre>${kacis(istek)}</pre>
${sonuc.tarzlar.some((t) => t.cerez) ? `<p class="not">Botlar önce çerez bandını kapattı (“${kacis(sonuc.tarzlar.find((t) => t.cerez).cerez)}”).</p>` : ""}
<p class="not">Bu raporu kurallı test botları üretti. ${ai ? `Özeti ${kacis(ai.model)} yazdı.` : "Özet şablonla yazıldı, AI kullanılmadı."}</p>
</body></html>`;
  await writeFile(join(klasor, "rapor.html"), html);
  await writeFile(join(klasor, "bulgular.json"), JSON.stringify({ ...sonuc, bulgular, supheli, ozet, ai: ai ? { model: ai.model, kullanim: ai.kullanim } : null }, null, 2));
  return { bulgular, ozet, ai };
}
