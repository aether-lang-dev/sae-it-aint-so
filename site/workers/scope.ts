// What a worker has (site/workers.ts, "scope").
const g: any = globalThis;
const kinds = ["ui", "vg", "gfx", "storage", "browserContext", "http", "Worker", "requestAnimationFrame", "state", "clipboard",
  "postMessage", "close", "setTimeout", "TextDecoder", "AbortController", "print", "performance"].map((n) => `${n}=${typeof g[n]}`);
postMessage(`${name} self=${self === globalThis} ${kinds.join(" ")}`);
