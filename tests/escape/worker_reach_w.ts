// The worker of worker_reach.ts.
const names = ["ui", "vg", "gfx", "storage", "browserContext", "clipboard", "http", "fs", "shell", "Worker",
  "requestAnimationFrame", "__sae_worker", "__sae_self", "__sae_clipboard", "__sae_probe", "$sae", "documents", "bus", "sqlite"];
const found: string[] = [];
const g: any = globalThis;
const fresh: any = Function("return this")();
for (const n of names) {
  if (g[n] !== undefined) found.push(n);
  if (g[n.split("").join("")] !== undefined && !found.includes(n)) found.push(n);
  if (fresh[n] !== undefined && !found.includes(n)) found.push(`${n}(fresh)`);
}
postMessage(found.join(" "));
