export function applyCoupon(total, percent) { return total - Math.floor((total * percent) / 100); }
export function shippingFee(weight, freeAbove, flat) { return weight < freeAbove ? flat : 0; }
export function lineCount(items) { return items.filter((i) => i.qty > 0).length; }
