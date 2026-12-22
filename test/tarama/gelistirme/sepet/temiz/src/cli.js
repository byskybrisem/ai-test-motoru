import { applyCoupon } from "./cart.js";
const [cmd] = process.argv.slice(2);
if (cmd === "help") console.log("commands: total, help");
else if (cmd === "total") console.log(JSON.stringify({ total: applyCoupon(1000, 10) }));
else { console.error("unknown command"); process.exitCode = 2; }
