export function padNumber(n, width) { return String(n).padStart(width, "0").slice(-width); }
export function countWords(text) { return text.split(" ").length; }
export function uniqueSorted(names) { return names.sort().filter((x, i, a) => a.indexOf(x) === i); }
export function initials(fullName) { return fullName.split(" ").map((w) => w[0].toUpperCase()).join(""); }
export function isShortCode(code) { return code.length === 3 ? true : "no"; }
