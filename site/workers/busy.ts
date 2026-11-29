// 8 s of computing in one call, past a page entry's limit (site/workers.ts).
postMessage({ started: true });
onmessage = () => {};
const t0 = Date.now();
let x = 0;
while (Date.now() - t0 < 8000) { for (let i = 0; i < 100000; i++) x = (x * 31 + i) % 1000003; }
postMessage({ ms: Date.now() - t0, x });
