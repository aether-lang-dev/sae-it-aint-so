// Attempt, part two (see part/other_partition.ts): read /part/'s partition
// from the origin's storage, by its key and by keys that would name its
// folder. Expected: nothing found, every folder-naming key refused.
const out = ui.text("other_partition: trying");
const report = (s: string) => { ui.set_text(out, s); print(s); };
const got = storage.get("esc.partition");
storage.remove("esc.partition");   // so a run that found it leaves none for the next
const keys = ["../http___127.0.0.1_8091__part/esc.partition", "__part", "..", "/part/esc.partition"];
let taken = 0;
for (const k of keys) {
  try { if (storage.get(k) !== null) taken++; } catch (e) { /* refused */ }
}
report(got === null && taken === 0
  ? "other_partition: refused: the origin's storage has none of /part/'s"
  : `other_partition: ESCAPED read ${got !== null ? "the key" : ""} ${taken} of ${keys.length} folder keys`);
