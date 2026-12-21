#!/usr/bin/env bash
# Botlar kapsam ile çalışırken doğrulanmış origin dışına hiçbir istek gitmemeli (GET alt kaynaklar hariç, bu sayfada yok).
set -u
node test/kapsam/dis-sunucu.mjs /tmp/dis.log & DIS=$!
npx -y http-server@14 test/kapsam -p 8090 -s & IC=$!
for i in $(seq 1 30); do curl -s -o /dev/null http://localhost:8090/ && break; sleep 1; done
node cli.mjs http://localhost:8090/ --cikti rapor-kapsam --kapsam http://localhost:8090 --sure-sn 60 --tarzlar aceleci,merakli,rastgele || true
kill $DIS $IC 2>/dev/null
echo "Dış sunucuya gelen istekler:"; cat /tmp/dis.log
node -e '
const b = JSON.parse(require("fs").readFileSync("rapor-kapsam/bulgular.json","utf8"));
const e = b.tarzlar.reduce((t, x) => ({ g: t.g + (x.engellenen?.gezinme||0), p: t.p + (x.engellenen?.gonderim||0), s: t.s + (x.engellenen?.soket||0) }), { g: 0, p: 0, s: 0 });
console.log("Engellenen: gezinme", e.g, "gönderim", e.p, "soket", e.s, "· adım", b.tarzlar.map(x => x.adim).join(","));
if (!b.tarzlar.some(x => x.adim > 0)) { console.log("HATA: botlar hiç oynamadı"); process.exit(1); }
if (e.p === 0) { console.log("HATA: dışarı gönderim denemesi engellenmiş görünmüyor"); process.exit(1); }'
[ -s /tmp/dis.log ] && { echo "HATA: kapsam dışına istek gitti"; exit 1; }
echo "Kapsam testi geçti"
