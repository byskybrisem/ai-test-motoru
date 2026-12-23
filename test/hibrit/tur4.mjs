// Motor v4 sentetik koşturucusu. Örnek: node test/hibrit/tur4.mjs --hedef gelistirme/salon --mod hibrit --butce 240 [--model-url URL] --cikti out.json
import { writeFileSync } from "node:fs";
import { hedefOlc } from "./gelistirme/olc.mjs";
import { modelBaglan } from "../../src/hibrit/model.mjs";
import { hafizaAc } from "../../src/hibrit/hafiza.mjs";
const arg = (a) => { const i = process.argv.indexOf("--" + a); return i > 0 ? process.argv[i + 1] : undefined; };
const bayrak = (a) => process.argv.includes("--" + a);
const mod = arg("mod") || "kural";
const istemci = (mod === "ai" || mod === "hibrit") && arg("model-url") ? await modelBaglan(arg("model-url")) : null;
const hafiza = arg("hafiza") ? hafizaAc(arg("hafiza"), { projeKimligi: arg("proje") || arg("hedef"), kor: bayrak("kor"), paylas: bayrak("paylas") }) : null;
const r = await hedefOlc({ motor: "v4", ad: arg("hedef"), mod, istemci, butce: { senaryo: +(arg("butce") || 240), aiCagri: +(arg("ai-cagri") || 3), aiAdet: 2 }, hafiza, hafizaAcik: bayrak("hafiza-acik"), hafizayaYaz: bayrak("hafizaya-yaz"), sunucuPid: arg("sunucu-pid") ? +arg("sunucu-pid") : null, tohum: +(arg("tohum") || 7) });
if (arg("cikti")) { writeFileSync(arg("cikti"), JSON.stringify(r, null, 1)); if (istemci) writeFileSync(arg("cikti").replace(/\.json$/, ".model-cagrilari.json"), JSON.stringify(istemci.cagrilar, null, 1)); }
const t = r.tekliEkleme;
console.log(JSON.stringify({ hedef: r.hedef, mod, hafiza: r.hafizaAcik, butce: r.butce.senaryo, sn: Math.round(r.sureler.toplamMs / 100) / 10, gecerli: r.gecerlilik.gecerliOran, gecersiz: r.gecerlilik.gecersizAtlanan, islem: `${r.islemKapsami.ulasilan}/${r.islemKapsami.toplam}`, recall: `${t.yakalanan}/${t.toplam}`, eksik: Object.entries(t.ayrinti).filter(([, v]) => !v.yakalandi).map(([k]) => k), fp: r.yanlisAlarm && `${r.yanlisAlarm.hataliSenaryo}/${r.yanlisAlarm.gecerliSenaryo}`, kanitli: r.kanitliBulgu, supheli: r.supheliBulgu, ai: r.ai, token: r.token, ram: r.tepeRamMB, kalip: r.hafizaKalibi }));
