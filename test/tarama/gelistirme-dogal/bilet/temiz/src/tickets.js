export function ticketPrice(age, basePrice) {
  if (age < 12) return 0;
  if (age >= 65) return basePrice / 2;
  return basePrice;
}

export function canSell(minutesUntilStart) {
  return minutesUntilStart >= 15;
}

export function groupTotal(size, unitPrice) {
  const total = size * unitPrice;
  return size >= 10 ? total * 0.9 : total;
}

export function seatLabel(row, seat) {
  return String.fromCharCode(64 + row) + seat;
}
