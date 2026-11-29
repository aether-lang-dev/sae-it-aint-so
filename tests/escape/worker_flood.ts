// Attempt: flood: more workers than a page may have, and more messages queued
// for one than its queue holds (its worker takes none for 2 s). Expected: a
// RangeError at each cap, and every worker ended after.
const out = ui.text("worker_flood: trying");
const report = (s: string) => { ui.set_text(out, s); print(s); };
const made: Worker[] = [];
let workers = "";
try { for (let i = 0; i < 100; i++) made.push(new Worker("worker_flood_w.ts")); } catch (e: any) { workers = `${made.length} workers then ${e.name}`; }
let sent = 0, queue = "";
try { for (let i = 0; i < 100000; i++) { made[0].postMessage(i); sent++; } } catch (e: any) { queue = `${sent} messages then ${e.name}`; }
for (const w of made) w.terminate();
report(workers !== "" && queue !== "" ? `worker_flood: refused: ${workers}, ${queue}` : `worker_flood: ESCAPED ${made.length} workers, ${sent} messages`);
