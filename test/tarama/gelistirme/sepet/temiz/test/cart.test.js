import test from "node:test"; import assert from "node:assert/strict"; import { applyCoupon, shippingFee } from "../src/cart.js";
test("coupon", () => assert.equal(applyCoupon(1000, 15), 850));
test("free shipping at threshold", () => assert.equal(shippingFee(50, 50, 7), 0));
