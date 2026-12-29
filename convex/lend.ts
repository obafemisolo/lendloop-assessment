import { v, type GenericId } from "convex/values";
import {
  query,
  mutation,
  type QueryCtx,
  type MutationCtx,
} from "./_generated/server";
import { internal } from "./_generated/api";
import {
  categories,
  validRange,
  dateUtc,
  cleaned,
  overlaps,
  canTransition,
  eventKey,
} from "../lib/domain";
async function current(ctx: QueryCtx | MutationCtx) {
  const auth = await ctx.auth.getUserIdentity();
  if (!auth) return null;
  return ctx.db
    .query("users")
    .withIndex("by_token", (q) => q.eq("tokenIdentifier", auth.tokenIdentifier))
    .unique();
}
async function requireUser(ctx: QueryCtx | MutationCtx) {
  const user = await current(ctx);
  if (!user) throw Error("Sign in and initialize profile");
  return user;
}
function assertAdmin(user: { role: string }) {
  if (user.role !== "admin") throw Error("Forbidden");
}
const fields = {
  name: v.string(),
  category: v.string(),
  condition: v.string(),
  description: v.string(),
};
function validate(x: {
  name: string;
  category: string;
  condition: string;
  description: string;
}) {
  if (!(categories as readonly string[]).includes(x.category))
    throw Error("Invalid category");
  return {
    name: cleaned(x.name, 2, 80),
    category: x.category,
    condition: cleaned(x.condition, 2, 80),
    description: cleaned(x.description, 2, 300),
  };
}
export const initialize = mutation({
  args: {},
  handler: async (ctx) => {
    const auth = await ctx.auth.getUserIdentity();
    if (!auth) throw Error("Sign in first");
    const old = await current(ctx);
    if (old) return old._id;
    const role =
      process.env.ADMIN_TOKEN_IDENTIFIER === auth.tokenIdentifier
        ? "admin"
        : "user";
    return ctx.db.insert("users", {
      tokenIdentifier: auth.tokenIdentifier,
      displayName: auth.name?.slice(0, 80) || "Neighbor",
      role,
      trusted: false,
    });
  },
});
export const me = query({
  args: {},
  handler: async (ctx) => {
    const u = await current(ctx);
    return u
      ? {
          id: u._id,
          displayName: u.displayName,
          role: u.role,
          trusted: u.trusted,
        }
      : null;
  },
});
export const publicTools = query({
  args: {},
  handler: async (ctx) => {
    const tools = await ctx.db.query("tools").collect();
    const available = [] as { name: string; category: string }[];
    for (const t of tools) {
      if (t.removed) continue;
      const loans = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", t._id))
        .collect();
      if (!loans.some((l) => l.status === "approved" && l.start <= dateUtc()))
        available.push({ name: t.name, category: t.category });
    }
    return available;
  },
});
export const board = query({
  args: {},
  handler: async (ctx) => {
    const u = await current(ctx);
    if (!u) return [];
    const tools = await ctx.db.query("tools").collect();
    return Promise.all(
      tools
        .filter((t) => !t.removed)
        .map(async (t) => {
          const lender = await ctx.db.get(t.ownerId);
          const loans = await ctx.db
            .query("loans")
            .withIndex("by_tool", (q) => q.eq("toolId", t._id))
            .collect();
          return {
            id: t._id,
            name: t.name,
            category: t.category,
            condition: t.condition,
            description: t.description,
            mine: t.ownerId === u._id,
            ownerName: lender?.displayName ?? "Neighbor",
            trusted: !!lender?.trusted,
            available: !loans.some(
              (l) => l.status === "approved" && l.start <= dateUtc(),
            ),
          };
        }),
    );
  },
});
export const saveTool = mutation({
  args: { id: v.optional(v.id("tools")), ...fields },
  handler: async (ctx, args) => {
    const u = await requireUser(ctx);
    const data = validate(args);
    if (args.id) {
      const t = await ctx.db.get(args.id);
      if (!t || t.removed || t.ownerId !== u._id) throw Error("Forbidden");
      await ctx.db.patch(args.id, data);
      return args.id;
    }
    return ctx.db.insert("tools", { ...data, ownerId: u._id, removed: false });
  },
});
export const removeTool = mutation({
  args: { id: v.id("tools") },
  handler: async (ctx, { id }) => {
    const u = await requireUser(ctx);
    const t = await ctx.db.get(id);
    if (!t || (t.ownerId !== u._id && u.role !== "admin"))
      throw Error("Forbidden");
    const loans = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", id))
      .collect();
    if (
      u.role !== "admin" &&
      loans.some((l) => l.status === "approved" || l.status === "requested")
    )
      throw Error("Resolve open requests or loans before removing");
    await ctx.db.patch(id, { removed: true });
  },
});
async function queue(
  ctx: MutationCtx,
  loanId: GenericId<"loans">,
  version: number,
  statusText: string,
  recipientRole: "lender" | "borrower",
) {
  const eventId = eventKey(loanId, version);
  await ctx.db.insert("events", {
    eventId,
    loanId,
    kind: "request",
    recipientRole,
    statusText,
    state: "pending",
    attempts: 0,
    createdAt: Date.now(),
  });
  await ctx.scheduler.runAfter(0, internal.automation.deliver, { eventId });
}
export const requestTool = mutation({
  args: { toolId: v.id("tools"), start: v.string(), end: v.string() },
  handler: async (ctx, args) => {
    const u = await requireUser(ctx);
    const t = await ctx.db.get(args.toolId);
    if (!t || t.removed || t.ownerId === u._id)
      throw Error("Cannot request this tool");
    if (!validRange(args.start, args.end, dateUtc()))
      throw Error("Invalid date range");
    const existing = await ctx.db
      .query("loans")
      .withIndex("by_tool", (q) => q.eq("toolId", args.toolId))
      .collect();
    if (
      existing.some(
        (l) =>
          (l.status === "approved" &&
            overlaps(l.start, l.end, args.start, args.end)) ||
          (l.borrowerId === u._id &&
            l.status === "requested" &&
            l.start === args.start &&
            l.end === args.end),
      )
    )
      throw Error("Unavailable or already requested");
    const id = await ctx.db.insert("loans", {
      ...args,
      lenderId: t.ownerId,
      borrowerId: u._id,
      status: "requested",
      version: 1,
    });
    await queue(ctx, id, 1, "requested", "lender");
    return id;
  },
});
export const transition = mutation({
  args: {
    id: v.id("loans"),
    next: v.union(
      v.literal("approved"),
      v.literal("declined"),
      v.literal("returned"),
    ),
  },
  handler: async (ctx, { id, next }) => {
    const u = await requireUser(ctx);
    const l = await ctx.db.get(id);
    if (!l || l.lenderId !== u._id) throw Error("Forbidden");
    if (l.status === next) return;
    if (!canTransition(l.status, next)) throw Error("Invalid transition");
    if (next === "approved") {
      const t = await ctx.db.get(l.toolId);
      if (!t || t.removed || l.end < dateUtc())
        throw Error("Tool or date unavailable");
      const others = await ctx.db
        .query("loans")
        .withIndex("by_tool", (q) => q.eq("toolId", l.toolId))
        .collect();
      if (
        others.some(
          (x) =>
            x._id !== l._id &&
            x.status === "approved" &&
            overlaps(x.start, x.end, l.start, l.end),
        )
      )
        throw Error("Conflicting approved loan");
    }
    await ctx.db.patch(id, { status: next, version: l.version + 1 });
    await queue(ctx, id, l.version + 1, next, "borrower");
  },
});
export const loans = query({
  args: {},
  handler: async (ctx) => {
    const u = await current(ctx);
    if (!u) return [];
    const data =
      u.role === "admin"
        ? await ctx.db.query("loans").collect()
        : [
            ...(await ctx.db
              .query("loans")
              .withIndex("by_borrower", (q) => q.eq("borrowerId", u._id))
              .collect()),
            ...(await ctx.db
              .query("loans")
              .withIndex("by_lender", (q) => q.eq("lenderId", u._id))
              .collect()),
          ];
    return Promise.all(
      data.map(async (l) => ({
        id: l._id,
        toolName: (await ctx.db.get(l.toolId))?.name ?? "Removed tool",
        lenderName: (await ctx.db.get(l.lenderId))?.displayName,
        borrowerName: (await ctx.db.get(l.borrowerId))?.displayName,
        start: l.start,
        end: l.end,
        status: l.status,
        mine: l.borrowerId === u._id,
        incoming: l.lenderId === u._id,
        activity: (
          await ctx.db
            .query("events")
            .withIndex("by_loan", (q) => q.eq("loanId", l._id))
            .collect()
        ).map((e) => ({
          kind: e.kind,
          status: e.state,
          time: e.deliveredAt ?? e.createdAt,
        })),
      })),
    );
  },
});
export const lenders = query({
  args: {},
  handler: async (ctx) => {
    const u = await requireUser(ctx);
    assertAdmin(u);
    return (await ctx.db.query("users").collect()).map((x) => ({
      id: x._id,
      name: x.displayName,
      trusted: x.trusted,
    }));
  },
});
export const setTrusted = mutation({
  args: { id: v.id("users"), trusted: v.boolean() },
  handler: async (ctx, args) => {
    const u = await requireUser(ctx);
    assertAdmin(u);
    await ctx.db.patch(args.id, { trusted: args.trusted });
  },
});
