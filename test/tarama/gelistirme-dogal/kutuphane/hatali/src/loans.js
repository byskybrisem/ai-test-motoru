export function canBorrow(activeLoans) {
  return activeLoans <= 3;
}

export function dueDate(day) {
  const d = new Date(day + "T00:00:00Z");
  d.setUTCDate(d.getUTCDate() + 13);
  return d.toISOString().slice(0, 10);
}

export function lateFine(daysLate, price) {
  if (daysLate <= 0) return 0;
  return Math.floor(daysLate) * 0.5;
}

export function renew(loan) {
  if (loan.renewed === "yes") throw new Error("this loan was already renewed");
  return { ...loan, renewed: true, due: dueDate(loan.due) };
}
