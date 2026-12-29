import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";
export const status = v.union(
  v.literal("requested"),
  v.literal("approved"),
  v.literal("declined"),
  v.literal("returned"),
);
export default defineSchema({
  users: defineTable({
    tokenIdentifier: v.string(),
    displayName: v.string(),
    role: v.union(v.literal("user"), v.literal("admin")),
    trusted: v.boolean(),
  }).index("by_token", ["tokenIdentifier"]),
  tools: defineTable({
    ownerId: v.id("users"),
    name: v.string(),
    category: v.string(),
    condition: v.string(),
    description: v.string(),
    removed: v.boolean(),
  }).index("by_owner", ["ownerId"]),
  loans: defineTable({
    toolId: v.id("tools"),
    lenderId: v.id("users"),
    borrowerId: v.id("users"),
    start: v.string(),
    end: v.string(),
    status,
    version: v.number(),
    lastReminderDay: v.optional(v.string()),
  })
    .index("by_tool", ["toolId"])
    .index("by_borrower", ["borrowerId"])
    .index("by_lender", ["lenderId"])
    .index("by_status", ["status"]),
  events: defineTable({
    eventId: v.string(),
    loanId: v.id("loans"),
    kind: v.union(v.literal("request"), v.literal("reminder")),
    recipientRole: v.union(v.literal("lender"), v.literal("borrower")),
    statusText: v.string(),
    state: v.union(
      v.literal("pending"),
      v.literal("delivered"),
      v.literal("failed"),
    ),
    attempts: v.number(),
    createdAt: v.number(),
    deliveredAt: v.optional(v.number()),
    lastError: v.optional(v.string()),
  })
    .index("by_event", ["eventId"])
    .index("by_loan", ["loanId"]),
});
