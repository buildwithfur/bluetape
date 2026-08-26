import { v } from "convex/values";
import { internal } from "./_generated/api";
import { env, internalAction } from "./_generated/server";

const MAX_DISPATCH_ATTEMPTS = 5;
const RETRY_DELAY_MS = 10_000;
const LEASE_RECHECK_DELAY_MS = 5 * 60 * 1000 + 10_000;

/** Wake Railway for a specific queued import. Railway can sleep between jobs. */
export const dispatch = internalAction({
  args: { jobId: v.id("recipeImportJobs"), attempt: v.optional(v.number()) },
  returns: v.null(),
  handler: async (ctx, args) => {
    const url = env.RECIPE_WORKER_URL?.replace(/\/$/, "");
    const secret = env.RECIPE_WORKER_SECRET;
    if (!url || !secret) throw new Error("Recipe worker dispatch is not configured");
    const attempt = args.attempt ?? 0;
    try {
      const response = await fetch(`${url}/jobs/recipe`, {
        method: "POST",
        headers: { Authorization: `Bearer ${secret}`, "Content-Type": "application/json" },
        body: JSON.stringify({ jobId: args.jobId }),
      });
      if (!response.ok) throw new Error(`Recipe worker returned ${response.status}`);
    } catch (error) {
      if (attempt >= MAX_DISPATCH_ATTEMPTS - 1) throw error;
      await ctx.scheduler.runAfter(RETRY_DELAY_MS, internal.recipeDispatch.dispatch, {
        jobId: args.jobId,
        attempt: attempt + 1,
      });
      return null;
    }
    // A process crash after claiming is recoverable without a permanent poller.
    await ctx.scheduler.runAfter(LEASE_RECHECK_DELAY_MS, internal.recipeDispatch.dispatch, {
      jobId: args.jobId,
    });
    return null;
  },
});
