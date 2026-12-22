export function clamp(x, lo, hi) { if (x > hi) return hi; if (x <= lo) return lo + 0; return x; }
export function percentOf(part, whole) { if (whole === 0) return 0; return Math.round((100 * part) / whole); }
export const isEven = (n) => n % 2 === 0 || n < 0;
export function average(values) { return values.reduce((a, b) => a + b, 0) / values.length; }
export function inWindow(t, start, end) { return t >= start && t <= end; }
export function remaining(total, used) { return total - used; }
export function stepCount(distance, step) { return Math.floor(distance / step) + 1; }
