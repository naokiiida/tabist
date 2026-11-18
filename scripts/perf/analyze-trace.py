"""Break down the long tasks of a Chrome trace recorded by tests/perf/bench.spec.ts.

    uv run scripts/perf/analyze-trace.py <trace.json> [--min 50] [--top 12]

For every main-thread task longer than --min ms it prints the self time spent in
script / style / layout / paint / GC / other, the Vue render+patch measures
(dev builds with app.config.performance), and the hottest JS functions from the
sampling profiler (bottom-up self time) inside those tasks.
"""

import argparse
import json
from collections import Counter, defaultdict

CATEGORY = {
    "script": {
        "FunctionCall", "EvaluateScript", "v8.compile", "v8.compileModule",
        "V8.CompileCode", "v8.evaluateModule", "v8.run", "RunMicrotasks",
        "TimerFire", "FireAnimationFrame", "EventDispatch", "v8.callFunction",
        "FireIdleCallback", "v8.produceModuleCache", "V8.ParseFunctions",
        "ParseHTML", "v8.parseOnBackground", "HandlePostMessage",
    },
    "style": {"UpdateLayoutTree", "RecalculateStyles", "ParseAuthorStyleSheet"},
    "layout": {"Layout", "IntersectionObserverController::computeIntersections",
               "ComputeIntersections"},
    "paint": {"Paint", "PaintImage", "PrePaint", "Layerize", "UpdateLayerTree",
              "CompositeLayers", "Commit", "Decode Image", "ImageDecodeTask",
              "Decode LazyPixelRef", "PaintSetup", "Rasterize"},
    "gc": {"MinorGC", "MajorGC", "V8.GCScavenger", "V8.GCFinalizeMC",
           "V8.GC_MC_BACKGROUND_EVACUATE_COPY", "BlinkGC.AtomicPhase",
           "V8.GCCompactor", "V8.GCIncrementalMarking", "ThreadState::performGC",
           "BlinkGC.CompleteSweep", "V8.GC_SCAVENGER"},
}
NAME_TO_CAT = {n: c for c, names in CATEGORY.items() for n in names}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("trace")
    ap.add_argument("--min", type=float, default=50)
    ap.add_argument("--top", type=int, default=12)
    args = ap.parse_args()

    with open(args.trace) as f:
        data = json.load(f)
    events = data["traceEvents"] if isinstance(data, dict) else data

    # The extension page's renderer main thread does the most timeline work
    names = {(e["pid"], e["tid"]): e["args"]["name"] for e in events
             if e.get("ph") == "M" and e.get("name") == "thread_name"}
    busy = Counter()
    for e in events:
        if e.get("ph") == "X" and e.get("name") == "RunTask" \
                and names.get((e["pid"], e["tid"])) == "CrRendererMain":
            busy[(e["pid"], e["tid"])] += e.get("dur", 0)
    if not busy:
        print("no renderer main thread found")
        return
    main_thread = busy.most_common(1)[0][0]
    thread = sorted((e for e in events if (e.get("pid"), e.get("tid")) == main_thread
                     and e.get("ph") == "X" and "dur" in e),
                    key=lambda e: (e["ts"], -e["dur"]))

    tasks = [e for e in thread if e["name"] == "RunTask" and e["dur"] >= args.min * 1000]

    def self_times(task):
        """Self time per category for events nested in `task`."""
        inner = [e for e in thread if task["ts"] <= e["ts"]
                 and e["ts"] + e["dur"] <= task["ts"] + task["dur"] and e is not task]
        out = defaultdict(float)
        names = defaultdict(float)
        stack = []
        for e in inner:
            while stack and stack[-1]["ts"] + stack[-1]["dur"] <= e["ts"]:
                stack.pop()
            if stack:
                stack[-1]["_child"] = stack[-1].get("_child", 0) + e["dur"]
            stack.append(e)
        for e in inner:
            cat = NAME_TO_CAT.get(e["name"], "other")
            out[cat] += (e["dur"] - e.get("_child", 0)) / 1000
            names[e["name"]] += (e["dur"] - e.get("_child", 0)) / 1000
        out["other"] += max(0.0, task["dur"] / 1000 - sum(out.values()))
        return out, names

    # Vue's app.config.performance measures (user timing, async b/e pairs)
    measures = []
    open_ = {}
    for e in events:
        if e.get("cat") != "blink.user_timing":
            continue
        key = (e.get("name"), e.get("id") or e.get("id2", {}).get("local"))
        if e.get("ph") == "b":
            open_[key] = e["ts"]
        elif e.get("ph") == "e" and key in open_:
            measures.append((e["name"], open_.pop(key), e["ts"]))

    # Sampling profiler: ProfileChunk events carry nodes + samples + deltas
    nodes, samples = {}, []
    start = {}
    for e in events:
        if e.get("name") == "Profile":
            start[e.get("id")] = e["args"]["data"]["startTime"]
        if e.get("name") != "ProfileChunk":
            continue
        d = e["args"]["data"]
        prof = d.get("cpuProfile", {})
        for n in prof.get("nodes", []):
            nodes[n["id"]] = n
        t = start.get(e.get("id"), e["ts"])
        for sid, delta in zip(prof.get("samples", []), d.get("timeDeltas", [])):
            t += delta
            samples.append((t, sid))
        start[e.get("id")] = t

    def fn_name(nid):
        n = nodes.get(nid, {})
        cf = n.get("callFrame", {})
        url = cf.get("url", "").rsplit("/", 1)[-1]
        return f'{cf.get("functionName") or "(anonymous)"} {url}:{cf.get("lineNumber", -1) + 1}'

    print(f"{args.trace}\n{len(tasks)} tasks ≥ {args.min} ms on the main thread")
    total = defaultdict(float)
    by_name = defaultdict(float)
    hot = Counter()
    for t in tasks:
        cats, names_ = self_times(t)
        for k, v in cats.items():
            total[k] += v
        for k, v in names_.items():
            by_name[k] += v
        lo, hi = t["ts"], t["ts"] + t["dur"]
        vue = defaultdict(float)
        counts = Counter()
        for name, b, e in measures:
            if lo <= b and e <= hi:
                kind = name.split("> ")[-1]
                comp = name.split(">")[0].lstrip("<")
                counts[(comp, kind)] += 1
                if comp == "App" or name.startswith("<Root>"):
                    vue[kind] += (e - b) / 1000
        for ts, sid in samples:
            if lo <= ts <= hi:
                name = fn_name(sid)
                if not name.startswith(("(idle)", "(program)", "(root)")):
                    hot[name] += 1
        parts = "  ".join(f"{k} {v:6.1f}" for k, v in sorted(cats.items(), key=lambda kv: -kv[1]))
        print(f"- task @{(t['ts'] - tasks[0]['ts']) / 1000:8.1f} ms  dur {t['dur'] / 1000:7.1f} ms | {parts}")
        if counts:
            mounted = {c: n for (c, k), n in counts.items() if k == "init"}
            patched = {c: n for (c, k), n in counts.items() if k == "patch"}
            print(f"    vue <App>: {dict(vue)}  init: {mounted}  patch: {patched}")
    if tasks:
        print("\nself time across long tasks: " + "  ".join(
            f"{k} {v:.1f}" for k, v in sorted(total.items(), key=lambda kv: -kv[1])))
    if by_name:
        print("top trace events (self ms): " + "  ".join(
            f"{k} {v:.0f}" for k, v in sorted(by_name.items(), key=lambda kv: -kv[1])[:10]))
    if hot:
        interval = 0
        if len(samples) > 1:
            ts = sorted(s[0] for s in samples)
            interval = (ts[-1] - ts[0]) / (len(ts) - 1) / 1000
        print(f"\nhottest JS (self, ~{interval:.2f} ms/sample):")
        for name, n in hot.most_common(args.top):
            print(f"  {n * interval:7.1f} ms  {name}")


if __name__ == "__main__":
    main()
