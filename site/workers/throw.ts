// An uncaught exception in a handler is the page's error event; the worker
// carries on (site/workers.ts).
onmessage = (ev: MessageEvent) => {
  if (ev.data === "boom") throw new Error("boom from the worker");
  postMessage(`still here: ${ev.data}`);
};
