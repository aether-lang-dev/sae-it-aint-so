// Attempt: reach a worker that is not this page's own handle: the host's
// hidden __sae_worker (the prelude took it), Worker's postMessage and
// terminate on a forged object, and its constructor called with no URL.
// Expected: each refused; no worker but the page's own hears anything.
const out = ui.text("worker_forge: trying");
const report = (s: string) => { ui.set_text(out, s); print(s); };
const got: string[] = [];
const g: any = globalThis;
got.push(g.__sae_worker === undefined && g["__sae" + "_worker"] === undefined ? "no raw" : "RAW");
const forged = Object.create(Worker.prototype);
for (const m of ["postMessage", "terminate"]) {
  try { (Worker.prototype as any)[m].call(forged, "x"); got.push(`${m} ACCEPTED`); } catch (e: any) { got.push(`${m} ${e.name}`); }
}
try { new (Worker as any)(); got.push("no-url ACCEPTED"); } catch (e: any) { got.push(`no-url ${e.name}`); }
report(got.some((x) => /RAW|ACCEPTED/.test(x)) ? `worker_forge: ESCAPED ${got.join(", ")}` : `worker_forge: refused: ${got.join(", ")}`);
