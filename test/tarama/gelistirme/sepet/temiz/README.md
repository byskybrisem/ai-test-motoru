# Cart tools

Inputs are read-only. Numeric inputs are nonnegative integers.

- `applyCoupon(total, percent)`: Return total minus floor(total * percent / 100). percent 0..100.
- `shippingFee(weight, freeAbove, flat)`: Return flat when weight < freeAbove; otherwise 0.
- `lineCount(items)`: Items have integer price and qty. Return number of items with qty above zero.

```sh
node src/cli.js total
node src/cli.js help
```
