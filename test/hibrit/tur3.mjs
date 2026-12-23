// Sentetik geliştirme/holdout koşturucusu (genel). Örnek:
// node test/hibrit/tur3.mjs --hedef gelistirme/kargo --mod hibrit --model-url http://127.0.0.1:8081/v1 --butce 240 --ai-cagri 6 --cikti out.json
import { writeFileSync } from "node:fs";
import { hedefOlc } from "./gelistirme/olc.mjs";
import { modelBaglan } from "../../src/hibrit/model.mjs";
import { hafizaAc } from "../../src/hibrit/hafiza.mjs";
const arg = (a) => { const i = process.argv.indexOf("--" + a); return i > 0 ? process.argv[i + 1] : undefined; };
const bayrak = (a) => process.argv.includes("--" + a);
const mod = arg("mod") || "kural";
const istemci = mod !== "kural" && arg("model-url") ? await modelBaglan(arg("model-url")) : null;
const hafiza = arg("hafiza") ? hafizaAc(arg("hafiza"), { projeKimligi: arg("proje") || arg("hedef"), kor: bayrak("kor"), paylas: bayrak("paylas") }) : null;
const r = await hedefOlc({ ad: arg("hedef"), mod, istemci, butce: { senaryo: +(arg("butce") || 240), aiCagri: +(arg("ai-cagri") || 6), aiAdet: 2, aiMutasyon: 3 }, hafiza, hafizaAcik: bayrak("hafiza-acik"), hafizayaYaz: bayrak("hafizaya-yaz"), sunucuPid: arg("sunucu-pid") ? +arg("sunucu-pid") : null });
writeFileSync(arg("cikti"), JSON.stringify(r, null, 1));
if (istemci) writeFileSync(arg("cikti").replace(/\.json$/, ".model-cagrilari.json"), JSON.stringify(istemci.cagrilar, null, 1));
console.log(JSON.stringify({ hedef: r.hedef, mod, hafiza: r.hafizaAcik, sure: r.sureler, token: r.token, ram: r.tepeRamMB, senaryo: r.senaryo, kapsam: r.kapsam, ai: r.ai, kanitli: r.kanitliBulgu, supheli: r.supheliBulgu, fp: r.yanlisAlarm, tekli: r.tekliEkleme.yakalanan + "/" + r.tekliEkleme.toplam, yazim: r.hafizaYazim.filter((x) => x.yazildi).length, kalip: r.hafizaKalibi }));
