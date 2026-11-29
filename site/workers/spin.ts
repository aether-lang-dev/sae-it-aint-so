// Runs until its page goes (tests/spec_workers.ae navigates away).
postMessage("spinning");
let x = 0;
for (;;) { x = (x + 1) % 1000003; }
