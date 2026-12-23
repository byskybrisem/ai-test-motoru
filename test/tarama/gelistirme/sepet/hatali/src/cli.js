import { applyCoupon } from "./cart.js";
const [cmd] = process.argv.slice(2);
const opts = {};
if (cmd === "help") console.log("commands: total, help");
else if (cmd === "total") console.log(JSON.stringify({ total: applyCoupon(opts.cart.total, 10) }));
else { console.error("unknown command"); process.exitCode = 2; }
