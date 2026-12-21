import test from "node:test";
import assert from "node:assert/strict";
import { formatAddress, matchesAddress } from "../../shared/format-address";

test("street and location are displayed and searchable together", () => {
  const address = { address: " 43 TEST Way ", city: "Test City", state: "NY", zip: "01234" };
  assert.equal(formatAddress(address), "43 TEST Way, Test City, NY 01234");
  assert.ok(matchesAddress(address, "43 test way test city NY 01234"));
  assert.ok(matchesAddress(address, "01234"));
});

test("partial address never substitutes a client or default state", () => {
  assert.equal(formatAddress({state:"NY"}), "");
  assert.equal(formatAddress({city:"Test City", zip:"01234"}), "Test City, 01234");
  assert.equal(formatAddress({address:"15 TEST Rd"}), "15 TEST Rd");
});
