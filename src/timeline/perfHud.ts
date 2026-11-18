/**
 * `?perf=1` overlay: UX metrics measured in the user's own browser and data.
 * Loaded only when PERF_ENABLED, so it costs nothing otherwise. Prints to the
 * console too; `copy(tabistPerf())` in DevTools copies the summary as JSON.
 */

interface Interaction {
	name: string;
	duration: number;
	at: number;
}

const QUIET_MS = 2000;

export function startPerfHud(): void {
	const longTasks: { start: number; duration: number }[] = [];
	const frames: { start: number; duration: number; blocking: number }[] = [];
	const interactions = new Map<number, Interaction>();
	const paints: Record<string, number> = {};
	let interactiveAt: number | null = null;
	let quietTimer: ReturnType<typeof setTimeout> | undefined;

	const mark = (name: string) =>
		performance.getEntriesByName(`tabist:${name}`, "mark")[0]?.startTime;

	function observe(
		type: string,
		fn: (e: PerformanceEntry & Record<string, unknown>) => void,
		extra: Record<string, unknown> = {},
	) {
		try {
			new PerformanceObserver((list) => {
				for (const e of list.getEntries())
					fn(e as PerformanceEntry & Record<string, unknown>);
				render();
			}).observe({ type, buffered: true, ...extra } as PerformanceObserverInit);
		} catch {
			// entry type not supported here
		}
	}

	// Interactive: no long task for QUIET_MS after the rows painted
	function armInteractive() {
		if (interactiveAt !== null) return;
		clearTimeout(quietTimer);
		quietTimer = setTimeout(() => {
			const fmp = mark("rows-painted");
			if (fmp === undefined) return armInteractive();
			const last = longTasks.reduce(
				(m, t) => Math.max(m, t.start + t.duration),
				0,
			);
			interactiveAt = Math.max(fmp, last);
			console.log("[tabist perf] load", summary().load);
			render();
		}, QUIET_MS);
	}

	observe("longtask", (e) => {
		longTasks.push({ start: e.startTime, duration: e.duration });
		armInteractive();
	});
	observe("long-animation-frame", (e) =>
		frames.push({
			start: e.startTime,
			duration: e.duration,
			blocking: e.blockingDuration as number,
		}),
	);
	observe(
		"event",
		(e) => {
			const id = e.interactionId as number;
			if (!id) return;
			const prev = interactions.get(id);
			if (!prev || e.duration > prev.duration) {
				interactions.set(id, {
					name: e.name,
					duration: e.duration,
					at: e.startTime,
				});
			}
			if (!prev) {
				queueMicrotask(() => {
					const i = interactions.get(id);
					if (i)
						console.log(
							`[tabist perf] ${i.name} → next paint ${i.duration} ms`,
						);
				});
			}
		},
		{ durationThreshold: 16 },
	);
	observe("paint", (e) => {
		paints[e.name] = e.startTime;
	});
	observe("largest-contentful-paint", (e) => {
		paints.lcp = e.startTime;
	});

	function inp(): number | undefined {
		const d = [...interactions.values()].map((i) => i.duration);
		if (!d.length) return undefined;
		d.sort((a, b) => b - a);
		// Web Vitals: the worst interaction, ignoring one per 50
		return d[Math.min(d.length - 1, Math.floor(d.length / 50))];
	}

	function summary() {
		const round = (n: number | undefined) =>
			n === undefined ? null : Math.round(n);
		const mem = (
			performance as unknown as { memory?: { usedJSHeapSize: number } }
		).memory;
		return {
			load: {
				storageRead: round(
					(mark("storage-read-end") ?? 0) - (mark("storage-read-start") ?? 0),
				),
				firstRowsPainted: round(mark("rows-painted")),
				allRowsMounted: round(mark("all-mounted")),
				interactive: round(interactiveAt ?? undefined),
				fcp: round(paints["first-contentful-paint"]),
				lcp: round(paints.lcp),
				longTasks: longTasks.length,
				longestTask: round(Math.max(0, ...longTasks.map((t) => t.duration))),
			},
			inp: round(inp()),
			interactions: interactions.size,
			slowFrames: frames.length,
			worstFrame: round(Math.max(0, ...frames.map((f) => f.duration))),
			domNodes: document.getElementsByTagName("*").length,
			heapMB: mem ? Math.round(mem.usedJSHeapSize / 1048576) : null,
		};
	}
	(window as unknown as { tabistPerf: typeof summary }).tabistPerf = summary;

	const el = document.createElement("div");
	el.setAttribute("role", "status");
	el.style.cssText =
		"position:fixed;left:8px;bottom:8px;z-index:9999;padding:6px 8px;border-radius:6px;font:11px/1.45 ui-monospace,monospace;white-space:pre;background:var(--bg-sticky,#000c);color:var(--text-primary,#fff);border:1px solid var(--border-subtle,#8884);pointer-events:none;opacity:.92";
	document.body.append(el);

	let pending = false;
	function render() {
		if (pending) return;
		pending = true;
		requestAnimationFrame(() => {
			pending = false;
			const s = summary();
			const ms = (n: number | null) => (n === null ? "…" : `${n} ms`);
			el.textContent = [
				`rows painted  ${ms(s.load.firstRowsPainted)}`,
				`interactive   ${ms(s.load.interactive)}`,
				`all mounted   ${ms(s.load.allRowsMounted)}`,
				`storage read  ${ms(s.load.storageRead)}`,
				`long tasks    ${s.load.longTasks} (max ${ms(s.load.longestTask)})`,
				`INP           ${ms(s.inp)} / ${s.interactions} inputs`,
				`frames >50ms  ${s.slowFrames}`,
				`DOM nodes     ${s.domNodes}`,
			].join("\n");
		});
	}
	render();
	armInteractive();
}
