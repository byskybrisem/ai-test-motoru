export function padNumber(n, width) { return String(n).padStart(width, "0"); }
export function countWords(text) { const t = text.trim(); return t === "" ? 0 : t.split(/\s+/).length; }
export function uniqueSorted(names) { return [...new Set(names)].sort(); }
export function initials(fullName) { return fullName.split(/\s+/).filter(Boolean).map((w) => w[0].toUpperCase()).join(""); }
export function isShortCode(code) { return code.length === 3; }
