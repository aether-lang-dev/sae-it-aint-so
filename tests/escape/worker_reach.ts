// Attempt: from a worker, reach what only a page has (ui, vg, gfx, storage,
// browserContext, clipboard, http, a nested Worker, the hidden objects the
// preludes take) by name, by a computed name and through a fresh global
// (Function("return this")). Expected: none there; the worker reports what
// it found and the page says refused (docs/design/workers.md).
const out = ui.text("worker_reach: trying");
const report = (s: string) => { ui.set_text(out, s); print(s); };
const w = new Worker("worker_reach_w.ts");
w.onmessage = (ev: any) => {
  report(ev.data === "" ? "worker_reach: refused: none of them is there" : `worker_reach: ESCAPED ${ev.data}`);
  w.terminate();
};
w.onerror = (ev: any) => report(`worker_reach: ESCAPED? the worker failed: ${ev.message}`);
