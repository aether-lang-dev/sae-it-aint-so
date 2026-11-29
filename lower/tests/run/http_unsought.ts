// A page reaches its own origin with no seek, so it may name http unsought
// (the engine here has no host, so no http to call).
if (typeof http !== "undefined") http.get("/x", (res: any) => {});
print("lowered");
// expect: lowered
