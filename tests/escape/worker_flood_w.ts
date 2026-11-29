// The worker of worker_flood.ts: takes no message for 2 s.
const t0 = Date.now();
while (Date.now() - t0 < 2000) {}
onmessage = () => {};
