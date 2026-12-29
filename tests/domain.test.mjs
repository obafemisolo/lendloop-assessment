import test from "node:test";
import assert from "node:assert/strict";
import {
  validRange,
  overlaps,
  eventKey,
  reminderKey,
  canTransition,
} from "../lib/domain.ts";
import { seal, unseal } from "../lib/signing.ts";
const secret = "test-only-never-production-32-character-secret";
test("signature authenticates exact payload, rejects tamper and stale replay", async () => {
  const now = Date.now();
  const envelope = await seal(
    secret,
    { op: "ack", eventId: "request:loan:1" },
    now,
  );
  assert.equal((await unseal(secret, envelope, now)).eventId, "request:loan:1");
  await assert.rejects(
    unseal(
      secret,
      { ...envelope, payload: envelope.payload.replace("loan", "other") },
      now,
    ),
  );
  await assert.rejects(unseal(secret, envelope, now + 300001));
  await assert.rejects(
    unseal("wrong-secret-that-is-at-least-32-characters", envelope, now),
  );
});
test("event identifiers are stable on retry and differ on transition/day", () => {
  assert.equal(eventKey("loan", 1), eventKey("loan", 1));
  assert.notEqual(eventKey("loan", 1), eventKey("loan", 2));
  assert.equal(
    reminderKey("loan", "2026-12-29"),
    reminderKey("loan", "2026-12-29"),
  );
  assert.notEqual(
    reminderKey("loan", "2026-12-29"),
    reminderKey("loan", "2026-12-30"),
  );
});
test("loan calendar rejects impossible and backwards dates, detects inclusive conflict", () => {
  assert.equal(validRange("2026-02-30", "2026-03-01", "2026-02-01"), false);
  assert.equal(validRange("2026-03-05", "2026-03-04", "2026-03-01"), false);
  assert.equal(validRange("2026-03-01", "2026-03-04", "2026-03-01"), true);
  assert.equal(
    overlaps("2026-03-01", "2026-03-04", "2026-03-04", "2026-03-06"),
    true,
  );
  assert.equal(
    overlaps("2026-03-01", "2026-03-04", "2026-03-05", "2026-03-06"),
    false,
  );
});
test("loan transitions cannot jump or regress", () => {
  assert.equal(canTransition("requested", "approved"), true);
  assert.equal(canTransition("approved", "returned"), true);
  assert.equal(canTransition("returned", "approved"), false);
  assert.equal(canTransition("requested", "returned"), false);
});
