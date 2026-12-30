/**
 * auto-pilot-loop — keep asking a question while the agent acts autonomously.
 *
 *   /auto-pilot-loop <duration> [loops] <question...>
 *   /auto-pilot-loop 2 hours 30 loops Anything to improve?
 *   /auto-pilot-loop 90 min fix the render pipeline
 *   /auto-pilot-loop 30 loops          (time-limited off)
 *
 * At least one of duration / loops is required. Duration units: sec|secs|
 * second|seconds|s, min|mins|minute|minutes|m, hour|hrs|hr|hours|h
 * (glued forms like "2hrs" work too). Loop units: loop|loops|iteration|
 * iterations|x. Bare leading numbers fall back to positional seconds-then-loops.
 * Question defaults to "Anything to improve?".
 *
 *   /auto-pilot-stop
 *     Stop the loop.
 *
 * Each injected turn carries an autonomy directive so the model answers and
 * implements instead of asking back. Re-sends happen on `agent_settled` (the
 * documented final-idle signal; agent_end is not final). A human typing
 * anything stops the loop; the deadline timer aborts a runaway run.
 */

import type { ExtensionAPI, ExtensionContext } from "@earendil-works/pi-coding-agent";

const DIRECTIVE =
	"Autonomous mode: do not ask me any questions and do not wait for my reply. " +
	"Answer the question, pick the best recommendation, implement it now, verify it, and report briefly. " +
	"When you are done, stop - I will re-ask automatically if budget remains.";

const UNIT_SECONDS: Record<string, number> = {
	s: 1, sec: 1, secs: 1, second: 1, seconds: 1,
	m: 60, min: 60, mins: 60, minute: 60, minutes: 60,
	h: 3600, hr: 3600, hrs: 3600, hour: 3600, hours: 3600,
};
const UNIT_LOOPS = new Set(["loop", "loops", "iteration", "iterations", "x"]);
const GLUED_RE = /^(\d+)(s|sec|secs|second|seconds|m|min|mins|minute|minutes|h|hr|hrs|hour|hours|loop|loops|iteration|iterations|x)$/i;

function parseArgs(args: string): { timeout: number; loops: number; question: string } {
	const tokens = args.trim().split(/\s+/).filter(Boolean);
	let timeout = 0, loops = 0, i = 0;
	while (i < tokens.length) {
		const glued = tokens[i].match(GLUED_RE);
		if (glued) {
			const n = parseInt(glued[1]);
			const w = glued[2].toLowerCase();
			if (UNIT_SECONDS[w] !== undefined) timeout = n * UNIT_SECONDS[w];
			else loops = n;
			i++;
			continue;
		}
		if (!/^\d+$/.test(tokens[i])) break;
		const n = parseInt(tokens[i]);
		i++;
		if (i < tokens.length) {
			const w = tokens[i].toLowerCase();
			if (UNIT_SECONDS[w] !== undefined) { timeout = n * UNIT_SECONDS[w]; i++; continue; }
			if (UNIT_LOOPS.has(w)) { loops = n; i++; continue; }
		}
		// bare number: positional fallback (first = seconds, then loops)
		if (!timeout) timeout = n;
		else if (!loops) loops = n;
	}
	return { timeout, loops, question: tokens.slice(i).join(" ") || "Anything to improve?" };
}

export default function (pi: ExtensionAPI) {
	let running = false;
	let expired = false;
	let loopsTotal = 0; // 0 = time-limited only
	let done = 0;
	let deadline = 0;
	let timer: ReturnType<typeof setTimeout> | undefined;
	let ctxRef: ExtensionContext | undefined;
	let selfSent = false;
	let question = "Anything to improve?";

	function stop(reason: string, ctx?: ExtensionContext) {
		if (!running) return;
		running = false;
		expired = true;
		if (timer) { clearTimeout(timer); timer = undefined; }
		try {
			(ctx ?? ctxRef)?.ui.notify(
				`auto-pilot-loop stopped: ${reason} (${done} iteration${done === 1 ? "" : "s"} run)`,
				"info");
		} catch { /* ctx may be stale after reload */ }
	}

	function buildMessage(): string {
		const budget = loopsTotal > 0 ? `iteration ${done + 1} of ${loopsTotal}` : `iteration ${done + 1}`;
		return `${question}\n\n[auto-pilot-loop ${budget}] ${DIRECTIVE}`;
	}

	function sendOne(ctx: ExtensionContext) {
		// hard budget guard: never send past loopsTotal, whatever event races happen
		if (loopsTotal > 0 && done >= loopsTotal) return;
		done++;
		selfSent = true;
		try {
			ctx.ui.notify(`auto-pilot-loop: sending iteration ${done}${loopsTotal ? "/" + loopsTotal : ""}`, "info");
		} catch { /* stale ctx */ }
		pi.sendUserMessage(buildMessage());
	}

	pi.registerCommand("auto-pilot-loop", {
		description: "Loop a question autonomously: /auto-pilot-loop 2 hours 30 loops <question>",
		handler: async (args, ctx) => {
			if (running) { ctx.ui.notify("auto-pilot-loop already running", "warning"); return; }
			if (!ctx.isIdle()) { ctx.ui.notify("auto-pilot-loop: agent is busy, wait for it to settle", "warning"); return; }
			const { timeout, loops, question: q } = parseArgs(args);
			if (timeout <= 0 && loops <= 0) {
				ctx.ui.notify(
					"usage: /auto-pilot-loop <duration> [loops] <question>  e.g. /auto-pilot-loop 2 hours 30 loops Anything to improve?",
					"warning");
				return;
			}
			question = q;
			running = true;
			expired = false;
			done = 0;
			loopsTotal = loops;
			ctxRef = ctx;
			deadline = timeout > 0 ? Date.now() + timeout * 1000 : 0;
			if (timeout > 0) {
				timer = setTimeout(() => {
					if (!running) return;
					expired = true;
					try { ctx.ui.notify("auto-pilot-loop: time up (current run finishes, then stops)", "info"); } catch { /* stale */ }
					try { if (!ctx.isIdle()) ctx.abort(); } catch { /* stale */ }
				}, timeout * 1000);
				timer.unref?.();
			}
			ctx.ui.notify(
				`auto-pilot-loop started: ${timeout > 0 ? timeout + "s limit" : "no time limit"}` +
				`${loops > 0 ? ", " + loops + " loops" : ""} - "${question}"`, "info");
			sendOne(ctx);
		},
	});

	pi.registerCommand("auto-pilot-stop", {
		description: "Stop auto-pilot-loop",
		handler: async (_args, ctx) => stop("manual stop", ctx),
	});

	pi.on("input", (_event, ctx) => {
		// a human typed: stop the loop (ignore our own injected message)
		if (!selfSent && running) stop("human input", ctx);
		selfSent = false;
	});

	pi.on("agent_settled", async (_event, ctx) => {
		if (!running) return;
		if (expired || (deadline > 0 && Date.now() >= deadline)) { stop("time up", ctx); return; }
		if (loopsTotal > 0 && done >= loopsTotal) { stop("loop count reached", ctx); return; }
		sendOne(ctx);
	});
}