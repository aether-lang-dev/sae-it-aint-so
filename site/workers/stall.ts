// Takes nothing for 2 s (site/workers.ts, the queue cap).
const t0 = Date.now();
while (Date.now() - t0 < 2000) {}
onmessage = () => {};
