import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { seal, unseal } from "../lib/signing.ts";
const require = createRequire(import.meta.url);
const secret = "test-only-never-production-32-character-secret";
function workflow(file) {
  return JSON.parse(
    readFileSync(new URL("../n8n/" + file, import.meta.url), "utf8"),
  );
}
function run(flow, name, json) {
  const node = flow.nodes.find((n) => n.name === name);
  assert.ok(node);
  return new Function("require", "$env", "$input", node.parameters.jsCode)(
    require,
    { AUTOMATION_SECRET: secret },
    { first: () => ({ json }) },
  );
}
test("n8n request workflow understands Convex signature and signs write-back", async () => {
  const flow = workflow("request-notification.json");
  const envelope = await seal(secret, {
    op: "notify",
    eventId: "request:demo:1",
    loanId: "demo",
    status: "requested",
    recipientRole: "lender",
  });
  const [ack] = run(flow, "Verify and prepare mock notice", { body: envelope });
  assert.equal((await unseal(secret, ack.json)).eventId, "request:demo:1");
  assert.throws(() =>
    run(flow, "Verify and prepare mock notice", {
      body: {
        ...envelope,
        payload: envelope.payload.replace("demo", "changed"),
      },
    }),
  );
});
test("n8n overdue workflow signs query and checks signed reply before individual acknowledgements", async () => {
  const flow = workflow("overdue-reminders.json"),
    [query] = run(flow, "Sign overdue query", {});
  assert.equal((await unseal(secret, query.json)).op, "overdue");
  const envelope = await seal(secret, {
    op: "overdue-result",
    items: [
      { eventId: "reminder:loan1:2026-12-29", recipientRole: "borrower" },
    ],
  });
  const [ack] = run(flow, "Verify and prepare mock reminders", envelope);
  assert.equal(
    (await unseal(secret, ack.json)).eventId,
    "reminder:loan1:2026-12-29",
  );
  assert.throws(() =>
    run(flow, "Verify and prepare mock reminders", {
      ...envelope,
      signature: "0".repeat(64),
    }),
  );
});
