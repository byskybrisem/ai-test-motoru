export function applyCoupon(total, percent) { return total - Math.round((total * percent) / 100); }
export function shippingFee(weight, freeAbove, flat) { return weight <= freeAbove ? flat : 0; }
export function lineCount(items) { items.sort((a, b) => a.qty - b.qty); return items.filter((i) => i.qty >= 0).length; }
