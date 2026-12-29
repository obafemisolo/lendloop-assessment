import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { unseal, seal } from "../lib/signing";
const router = httpRouter();
const json = (data: unknown, status = 200) =>
  new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json" },
  });
router.route({
  path: "/automation/overdue",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    let data;
    const secret = process.env.AUTOMATION_SECRET ?? "";
    try {
      data = await unseal(secret, await req.json());
      if (data.op !== "overdue") throw Error("Wrong operation");
    } catch {
      return json({ error: "Unauthorized" }, 401);
    }
    try {
      const items = await ctx.runMutation(internal.automation.overdue, {});
      return json(await seal(secret, { op: "overdue-result", items }));
    } catch {
      return json({ error: "Internal error" }, 500);
    }
  }),
});
router.route({
  path: "/automation/ack",
  method: "POST",
  handler: httpAction(async (ctx, req) => {
    let data;
    try {
      data = await unseal(
        process.env.AUTOMATION_SECRET ?? "",
        await req.json(),
      );
      if (
        data.op !== "ack" ||
        typeof data.eventId !== "string" ||
        data.eventId.length > 200
      )
        throw Error("Wrong operation");
    } catch {
      return json({ error: "Unauthorized" }, 401);
    }
    try {
      return json(
        await ctx.runMutation(internal.automation.acknowledge, {
          eventId: data.eventId as string,
        }),
      );
    } catch {
      return json({ error: "Unknown event" }, 400);
    }
  }),
});
export default router;
