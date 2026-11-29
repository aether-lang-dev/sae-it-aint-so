"partition .";
// Attempt, part one: keep a secret in this directory's partition (/part/),
// then go to a page outside it. other_partition_2 tries to read it there.
// Expected: it cannot (another partition's storage is another folder, and
// no key names a folder).
const h = ui.text("other_partition: leaving");
storage.set("esc.partition", "secret");
browserContext.changePage("/other_partition_2");
