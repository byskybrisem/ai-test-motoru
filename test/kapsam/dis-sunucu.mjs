// Kapsam dışı sunucu: gelen her isteği günlüğe yazar. Test sonunda burada hiçbir istek olmamalı.
import { createServer } from "node:http";
import { appendFileSync, writeFileSync } from "node:fs";
const kayit = process.argv[2] || "dis-sunucu.log";
writeFileSync(kayit, "");
const s = createServer((req, res) => { appendFileSync(kayit, `${req.method} ${req.url}\n`); res.end("ok"); });
s.on("upgrade", (req, sock) => { appendFileSync(kayit, `UPGRADE ${req.url}\n`); sock.destroy(); });
s.listen(8081, "127.0.0.1");
