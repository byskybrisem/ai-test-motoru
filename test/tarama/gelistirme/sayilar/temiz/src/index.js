export function clamp(x, lo, hi) { return Math.min(hi, Math.max(lo, x)); }
export function percentOf(part, whole) { if (whole === 0) return 0; return Math.floor((100 * part) / whole); }
export const isEven = (n) => n % 2 === 0;
export function average(values) { if (values.length === 0) return 0; return values.reduce((a, b) => a + b, 0) / values.length; }
export function inWindow(t, start, end) { return t >= start && t < end; }
export function remaining(total, used) { return Math.max(0, total - used); }
export function stepCount(distance, step) { return Math.ceil(distance / step); }
