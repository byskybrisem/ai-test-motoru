import { randomUUID } from "node:crypto";
// Yalıtılmış çalıştırma. Yabancı kod yalnız şu dört kat birlikte varsa çalışır:
//  1) ağ ad alanı (unshare -n): dış ağ yok   2) Node izin modeli (--permission): yalnız hedef klasörü okunur,
//     yazma, alt süreç, worker ve yerel eklenti yok   3) prlimit: yazılabilir bellek (RLIMIT_DATA) ve CPU sınırı   4) duvar saati zaman aşımı + SIGKILL.
// Biri eksikse dinamik çalıştırma kapalıdır ve rapor "yalnız statik" der. Ortam değişkenleri aktarılmaz.
import { spawn, spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
const ISCI = join(dirname(fileURLToPath(import.meta.url)), "isci.mjs");
let _yetenek = null;
// Kök değilsek ağ ad alanı için kullanıcı ad alanı da gerekir (-r: geçerli kullanıcıyı içeride köke eşler).
const UNSHARE = process.getuid?.() === 0 ? ["-n"] : ["-r", "-n"];
export function yetenek() {
  if (_yetenek) return _yetenek;
  const dene = (k, a) => { try { return spawnSync(k, a, { timeout: 10000, stdio: "pipe", env: {} }).status === 0; } catch { return false; } };
  const ag = dene("unshare", [...UNSHARE, "true"]);
  const sinir = dene("prlimit", ["--data=4000000000", "--", "true"]);
  const izin = dene(process.execPath, ["--permission", "-e", "1"]);
  const kacak = izin && !dene(process.execPath, ["--permission", "-e", "require('fs').readFileSync('/proc/self/status')"]);
  const eksik = [!ag && "ağ ad alanı (unshare -n)", !sinir && "kaynak sınırı (prlimit)", !(izin && kacak) && "Node izin modeli (--permission)"].filter(Boolean);
  _yetenek = { dinamik: eksik.length === 0, eksik, node: process.version };
  return _yetenek;
}
export function sandikta({ okunur, argv, stdin = "", cwd, zamanAsimiMs = 15000, bellekMB = 512, cpuSn = 20, cikisSiniri = 16 * 1024 * 1024 }) {
  const y = yetenek();
  if (!y.dinamik) return Promise.resolve({ calismadi: true, neden: "yalıtım eksik: " + y.eksik.join(", ") });
  const nodeArg = ["--permission", ...okunur.map((p) => "--allow-fs-read=" + p), "--max-old-space-size=" + bellekMB, "--disable-proto=delete", ...argv];
  // RLIMIT_DATA, yazılabilir özel belleği (yığın, Buffer, malloc) sınırlar. RLIMIT_AS kullanılmaz: Node 22'nin
  // TypeScript tip silme katmanı (WebAssembly) çok büyük ama erişilmeyen adres alanı ayırır ve --as ile
  // her .ts modülü sessizce yüklenemez hale geliyordu.
  const tam = [...UNSHARE, "prlimit", `--data=${(bellekMB + 2048) * 1024 * 1024}`, `--cpu=${cpuSn}`, "--core=0", "--", process.execPath, ...nodeArg];
  return new Promise((coz) => {
    const t0 = Date.now(); let out = "", err = "", tasti = false, bitti = false;
    const c = spawn("unshare", tam, { cwd, env: { TZ: "UTC", LANG: "C.UTF-8" }, stdio: ["pipe", "pipe", "pipe"] });
    const kes = setTimeout(() => { tasti = true; c.kill("SIGKILL"); }, zamanAsimiMs);
    c.stdout.setEncoding("utf8"); c.stderr.setEncoding("utf8");
    c.stdout.on("data", (d) => { out += d; if (out.length > cikisSiniri) { tasti = true; c.kill("SIGKILL"); } });
    c.stderr.on("data", (d) => { if (err.length < 65536) err += d; });
    c.on("error", (e) => { if (!bitti) { bitti = true; clearTimeout(kes); coz({ hata: String(e), sureMs: Date.now() - t0 }); } });
    c.on("close", (kod, sinyal) => { if (bitti) return; bitti = true; clearTimeout(kes); coz({ kod, sinyal, zamanAsimi: tasti, stdout: out, stderr: err, sureMs: Date.now() - t0 }); });
    c.stdin.on("error", () => {}); c.stdin.end(stdin);
  });
}
// Fonksiyon çağrılarını işçi süreçte yürütür; işçi takılırsa kalan görevler sıradaki partide yeniden denenir.
export async function cagrilariYurut(kok, gorevler, { parti = 200, zamanAsimiMs = 20000, maxFailures = Infinity } = {}) {
  const sonuc = new Array(gorevler.length).fill(null); let i = 0, cagri = 0, sureMs = 0, failures = 0;
  while (i < gorevler.length) {
    const nonce = randomUUID();
    const dilim = gorevler.slice(i, i + parti).map((g, k) => ({ ...g, no: i + k }));
    const r = await sandikta({ okunur: [kok, dirname(ISCI)], argv: [ISCI], stdin: JSON.stringify({ kok, nonce, gorevler: dilim }), cwd: kok, zamanAsimiMs });
    cagri++; sureMs += r.sureMs || 0;
    if (r.calismadi) return { calismadi: true, neden: r.neden };
    let son = -1;
    for (const satir of (r.stdout || "").split("\n")) { if (!satir.startsWith(nonce)) continue;
      try {
        const x = JSON.parse(satir.slice(nonce.length));
        if (x.no !== (son < 0 ? i : son + 1) || x.no >= i + dilim.length) continue;
        sonuc[x.no] = x; son = x.no;
      } catch {} }
    if (son < i) { sonuc[i] = { no: i, zamanAsimi: !!r.zamanAsimi, cokme: !r.zamanAsimi, cikisKodu: r.kod, stderr: (r.stderr || "").slice(0, 400) }; i += 1; }
    else i = son + 1;
    if ((r.zamanAsimi || r.kod !== 0 || son < dilim.at(-1).no) && ++failures >= maxFailures)
      return {sonuc,surecSayisi:cagri,sureMs,interrupted:true};
  }
  return { sonuc, surecSayisi: cagri, sureMs };
}
