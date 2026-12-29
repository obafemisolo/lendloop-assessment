/// <reference types="vite/client" />
import { test, expect, vi } from "vitest";
import { convexTest } from "convex-test";
import schema from "./schema";
import { api, internal } from "./_generated/api";
import { seal } from "../lib/signing";
const modules = import.meta.glob(["./**/*.ts", "!./**/*.test.ts"]);
test("server-side ownership, transitions, and idempotent signed callback", async () => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-29T12:00:00Z"));
  process.env.AUTOMATION_SECRET = "test-secret-with-more-than-32-characters";
  try {
    const t = convexTest(schema, modules);
    const lender = t.withIdentity({ name: "Lender", subject: "lender" }),
      borrower = t.withIdentity({ name: "Borrower", subject: "borrower" }),
      other = t.withIdentity({ name: "Reader", subject: "reader" });
    await lender.mutation(api.lend.initialize, {});
    await borrower.mutation(api.lend.initialize, {});
    await other.mutation(api.lend.initialize, {});
    const id = await lender.mutation(api.lend.saveTool, {
      name: "Drill",
      category: "Power tools",
      condition: "Good",
      description: "Synthetic",
    });
    expect(await t.query(api.lend.publicTools, {})).toEqual([
      { name: "Drill", category: "Power tools" },
    ]);
    await expect(
      other.mutation(api.lend.saveTool, {
        id,
        name: "Stolen drill",
        category: "Power tools",
        condition: "Good",
        description: "Synthetic",
      }),
    ).rejects.toThrow("Forbidden");
    const loan = await borrower.mutation(api.lend.requestTool, {
      toolId: id,
      start: "2026-12-29",
      end: "2026-12-30",
    });
    expect(await other.query(api.lend.loans, {})).toEqual([]);
    await expect(
      borrower.mutation(api.lend.transition, { id: loan, next: "approved" }),
    ).rejects.toThrow("Forbidden");
    await lender.mutation(api.lend.transition, { id: loan, next: "approved" });
    const eventId = "request:" + loan + ":2";
    const signed = await seal(process.env.AUTOMATION_SECRET, {
      op: "ack",
      eventId,
    });
    const call = (x: unknown) =>
      t.fetch("/automation/ack", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(x),
      });
    expect((await call({ ...signed, signature: "0".repeat(64) })).status).toBe(
      401,
    );
    expect(await (await call(signed)).json()).toEqual({ duplicate: false });
    expect(await (await call(signed)).json()).toEqual({ duplicate: true });
    expect(
      (
        await t.run(async (ctx) =>
          ctx.db
            .query("events")
            .withIndex("by_event", (q) => q.eq("eventId", eventId))
            .collect(),
        )
      ).length,
    ).toBe(1);
    vi.setSystemTime(new Date("2027-01-01T12:00:00Z"));
    const reminders = await t.mutation(internal.automation.overdue, {});
    expect(reminders).toHaveLength(1);
    expect(await t.mutation(internal.automation.overdue, {})).toEqual(
      reminders,
    );
    await t.mutation(internal.automation.acknowledge, {
      eventId: reminders[0].eventId,
    });
    expect(await t.mutation(internal.automation.overdue, {})).toEqual([]);
    await lender.mutation(api.lend.transition, { id: loan, next: "returned" });
    expect((await borrower.query(api.lend.loans, {}))[0].status).toEqual(
      "returned",
    );
  } finally {
    vi.useRealTimers();
    delete process.env.AUTOMATION_SECRET;
  }
});
