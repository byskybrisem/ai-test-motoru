# Numeric helpers

All numeric inputs are integers unless a function says otherwise. Functions are pure and inputs are read-only.

- `clamp(x, lo, hi)`: Return min(hi, max(lo, x)). lo <= hi.
- `percentOf(part, whole)`: Integer percentage floor(100 * part / whole), whole zero returns 0. part >= 0, whole >= 0.
- `isEven(n)`: True exactly when n % 2 == 0.
- `average(values)`: Return the arithmetic mean of a list of numbers; empty returns 0.
- `inWindow(t, start, end)`: Boolean; t within [start, end). start <= end.
- `remaining(total, used)`: Return total minus used, floored at zero.
- `stepCount(distance, step)`: Return ceil(distance / step). distance >= 0, step >= 1.
