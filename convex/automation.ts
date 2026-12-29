import { v } from "convex/values";
import {
  internalAction,
  internalMutation,
  internalQuery,
} from "./_generated/server";
import { internal } from "./_generated/api";
import { seal } from "../lib/signing";
import { dateUtc, reminderKey } from "../lib/domain";
export const getEvent = internalQuery({
  args: { eventId: v.string() },
  handler: (ctx, { eventId }) =>
    ctx.db
      .query("events")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .unique(),
});
export const retry = internalMutation({
  args: { eventId: v.string() },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db
      .query("events")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .unique();
    if (!e || e.state === "delivered") return;
    const attempts = e.attempts + 1;
    await ctx.db.patch(e._id, {
      attempts,
      lastError: "Automation request failed",
      state: attempts >= 5 ? "failed" : "pending",
    });
    if (attempts < 5)
      await ctx.scheduler.runAfter(
        2 ** attempts * 1000,
        internal.automation.deliver,
        { eventId },
      );
  },
});
export const deliver = internalAction({
  args: { eventId: v.string() },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.runQuery(internal.automation.getEvent, { eventId });
    if (!e || e.state === "delivered" || e.state === "failed") return;
    try {
      const envelope = await seal(process.env.AUTOMATION_SECRET ?? "", {
        op: "notify",
        eventId: e.eventId,
        loanId: e.loanId,
        status: e.statusText,
        recipientRole: e.recipientRole,
      });
      const response = await fetch(process.env.N8N_REQUEST_WEBHOOK_URL ?? "", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(envelope),
      });
      if (!response.ok) throw Error("Not accepted");
      const after = await ctx.runQuery(internal.automation.getEvent, {
        eventId,
      });
      if (after?.state !== "delivered") throw Error("No write-back");
    } catch {
      await ctx.runMutation(internal.automation.retry, { eventId });
    }
  },
});
export const overdue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const today = dateUtc();
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .collect();
    const result = [];
    for (const l of loans) {
      if (l.end >= today || l.lastReminderDay === today) continue;
      const eventId = reminderKey(l._id, today);
      const old = await ctx.db
        .query("events")
        .withIndex("by_event", (q) => q.eq("eventId", eventId))
        .unique();
      if (!old)
        await ctx.db.insert("events", {
          eventId,
          loanId: l._id,
          kind: "reminder",
          recipientRole: "borrower",
          statusText: "overdue",
          state: "pending",
          attempts: 0,
          createdAt: Date.now(),
        });
      if (old?.state === "delivered") continue;
      result.push({
        eventId,
        loanId: l._id,
        recipientRole: "borrower",
        status: "overdue",
      });
    }
    return result;
  },
});
export const acknowledge = internalMutation({
  args: { eventId: v.string() },
  handler: async (ctx, { eventId }) => {
    const e = await ctx.db
      .query("events")
      .withIndex("by_event", (q) => q.eq("eventId", eventId))
      .unique();
    if (!e) throw Error("Unknown event");
    if (e.state === "delivered") return { duplicate: true };
    const l = await ctx.db.get(e.loanId);
    if (!l) throw Error("Loan missing");
    if (e.kind === "reminder") {
      const day = e.eventId.split(":").at(-1)!;
      if (l.status !== "approved" || l.end >= dateUtc())
        return { skipped: true };
      if (!l.lastReminderDay || day > l.lastReminderDay)
        await ctx.db.patch(l._id, { lastReminderDay: day });
    }
    await ctx.db.patch(e._id, { state: "delivered", deliveredAt: Date.now() });
    return { duplicate: false };
  },
});
