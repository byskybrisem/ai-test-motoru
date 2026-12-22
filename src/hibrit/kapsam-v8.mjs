// V8 hassas kapsamı ile dal (blok) kapsamı ölçer. Ek paket gerektirmez (node:inspector).
// Her senaryodan sonra sayaçlar sıfırlanır; senaryonun hedef dosyalarda çalıştırdığı bloklar kaydedilir.
// Blok kimliği: dosya:başlangıç-bitiş (derlenmiş koddaki konum). Toplam yalnız V8'in raporladığı bloklardır.
import { Session } from "node:inspector/promises";

export async function kapsamOlcer(filtre) {
  const s = new Session(); s.connect();
  await s.post("Profiler.enable");
  await s.post("Profiler.startPreciseCoverage", { callCount: true, detailed: true });
  const betikler = new Map();
  s.on("Debugger.scriptParsed", (m) => { if (m.params.url) betikler.set(m.params.url, m.params.scriptId); });
  await s.post("Debugger.enable");
  const kaynakOnbellek = new Map();
  async function kaynak(url) { if (kaynakOnbellek.has(url)) return kaynakOnbellek.get(url); const id = betikler.get(url); if (!id) return null; const r = await s.post("Debugger.getScriptSource", { scriptId: id }); kaynakOnbellek.set(url, r.scriptSource); return r.scriptSource; }
  // Kapsanmamış bloğun kaynak parçası (AI'a hedef olarak verilir)
  async function parca(id, pay = 160) { const b = evren.get(id); if (!b) return null; const k = await kaynak(b.url); if (!k) return null; return k.slice(Math.max(0, b.start - pay), Math.min(k.length, b.end + 40)).slice(0, 600); }
  const evren = new Map(); // id -> { url, start, end, fn }
  const uyar = (url) => (typeof filtre === "function" ? filtre(url) : filtre.some((p) => url.includes(p)));
  async function al() {
    const r = await s.post("Profiler.takePreciseCoverage");
    const ham = [];
    for (const sc of r.result) {
      if (!uyar(sc.url)) continue;
      for (const fn of sc.functions) {
        for (const rg of fn.ranges) { const id = `${sc.url.split("/").pop()}:${rg.startOffset}-${rg.endOffset}`; if (!evren.has(id)) evren.set(id, { url: sc.url, start: rg.startOffset, end: rg.endOffset, fn: fn.functionName }); }
        ham.push({ url: sc.url, ranges: fn.ranges });
      }
    }
    return ham;
  }
  // Ham aralıklardan kapsanan blok kümesi: bloğu içeren en içteki raporlanmış aralığın sayısı > 0 ise kapsandı.
  function kapsanan(ham) {
    const out = new Set();
    for (const [id, b] of evren) {
      let enIc = null;
      for (const f of ham) if (f.url === b.url) for (const r of f.ranges) if (r.startOffset <= b.start && r.endOffset >= b.end && (!enIc || r.endOffset - r.startOffset <= enIc.endOffset - enIc.startOffset)) enIc = r;
      if (enIc && enIc.count > 0) out.add(id);
    }
    return out;
  }
  await al(); // yükleme gürültüsünü at
  return { al, kapsanan, evren, parca, kapat: async () => { await s.post("Profiler.stopPreciseCoverage"); await s.post("Debugger.disable"); s.disconnect(); } };
}
