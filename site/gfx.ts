// gfx: a page's 3D scene, described in one batch a frame
// (docs/gpu-pages.md; ae3d.batch's layout, which three.js's AeRenderer
// writes). sae checks and counts the batch natively; the GPU helper draws it
// (sae-gfx, with --uncontained-gfx), a picture a tick or more later, so the
// stats read here, straight after each submit, say drawn false either way.
// tests/spec_nav.ae reads the lines.
const { text, btn } = ui;

text("gfx");

// A cube of 8 corners and 12 triangles as mesh `id`, drawn `draws` times,
// in ae3d.batch's layout (version 2, 32-bit words): with `lit`, under an
// ambient and a directional light, the mesh coloured when `coloured`, its
// draws three.js's MeshStandardMaterial asking for the mesh's colours.
type Opts = { id?: number; magic?: number; lit?: boolean; coloured?: boolean };
function batch(frame: number, withMesh: boolean, draws: number, o: Opts = {}): Uint8Array {
  const { id = 1, magic = 0x31424541, lit = false, coloured = lit } = o;
  const v = 8, ix = 36, lights = lit ? 2 : 0;
  const words = 40 + 1 + lights * 8 + 1 + (withMesh ? 4 + v * 8 + (coloured ? v * 3 : 0) + ix : 0) + 1 + 1 + draws * 28;
  const buf = new ArrayBuffer(words * 4);
  const u = new Uint32Array(buf), f = new Float32Array(buf);
  u[0] = magic; u[1] = 2; u[2] = words; u[3] = frame;
  for (let i = 0; i < 4; i++) { f[4 + i * 5] = 1; f[20 + i * 5] = 1; }   // view and lens: identity
  f[39] = 1;
  let at = 40;
  u[at++] = lights;
  if (lit) {
    u[at] = 1; f[at + 1] = 0.5; f[at + 2] = 0.5; f[at + 3] = 0.5; at += 8;                       // ambient
    u[at] = 2; f[at + 1] = 2; f[at + 2] = 2; f[at + 3] = 2; f[at + 4] = 1; f[at + 5] = 1; f[at + 6] = 1; at += 8;   // directional
  }
  u[at++] = withMesh ? 1 : 0;
  if (withMesh) {
    u[at++] = id; u[at++] = v; u[at++] = ix; u[at++] = coloured ? 1 : 0;
    for (let c = 0; c < 8; c++) {
      f[at + c * 3] = c & 1 ? 0.5 : -0.5; f[at + c * 3 + 1] = c & 2 ? 0.5 : -0.5; f[at + c * 3 + 2] = c & 4 ? 0.5 : -0.5;
    }
    at += v * 8;   // positions, normals (zeros) and uvs (zeros)
    if (coloured) { for (let c = 0; c < v * 3; c++) f[at + c] = 0.5; at += v * 3; }
    const tri = [0, 2, 1, 1, 2, 3, 4, 5, 6, 5, 7, 6, 0, 1, 4, 1, 5, 4, 2, 6, 3, 3, 6, 7, 0, 4, 2, 2, 4, 6, 1, 3, 5, 3, 7, 5];
    for (const t of tri) u[at++] = t;
  }
  u[at++] = 0;          // frees
  u[at++] = draws;
  for (let d = 0; d < draws; d++) {
    u[at] = id; u[at + 1] = lit ? 2 : 1; u[at + 2] = lit ? 2 : 0; f[at + 3] = 1;
    for (let i = 0; i < 4; i++) f[at + 4 + i * 5] = 1;
    f[at + 4 + 12] = d;  // each draw moved along x
    if (lit) { f[at + 20] = 1; f[at + 21] = 1; f[at + 22] = 1; f[at + 23] = 1; }   // white, roughness 1
    at += 28;
  }
  return new Uint8Array(buf);
}

const line = (s: { frame: number; meshes: number; vertices: number; triangles: number; draws: number; batches: number; drawn: boolean }) =>
  `frame ${s.frame}: meshes ${s.meshes}, vertices ${s.vertices}, triangles ${s.triangles}, draws ${s.draws}, batches ${s.batches}, drawn ${s.drawn}`;

const scene = gfx.scene(320, 240);
gfx.submit(scene, batch(1, true, 1));
print(`gfx ${line(gfx.stats(scene))}`);
gfx.submit(scene, batch(2, false, 2));          // the mesh kept, drawn twice
const second = gfx.stats(scene);
print(`gfx ${line(second)}`);
text(`gfx ${line(second)}`);

const refused = (what: string, fn: () => void) => {
  try { fn(); print(`gfx ${what}: taken`); } catch (e) { print(`gfx ${what}: ${(e as Error).message}`); }
};
refused("not a batch", () => gfx.submit(scene, batch(3, true, 1, { magic: 7 })));
refused("a draw of a mesh it has not", () => gfx.submit(scene, batch(3, false, 1, { id: 9 })));
refused("a mesh of two million vertices", () => {
  const b = batch(3, true, 1);
  new Uint32Array(b.buffer)[43] = 2000000;
  gfx.submit(scene, b);
});
refused("the colours of a mesh without", () => gfx.submit(scene, batch(3, true, 1, { lit: true, coloured: false })));
refused("a light of kind 3", () => {
  const b = batch(3, true, 1, { lit: true });
  new Uint32Array(b.buffer)[41] = 3;
  gfx.submit(scene, b);
});
print(`gfx after the refusals ${line(gfx.stats(scene))}`);
const lit = gfx.scene(64, 64);
gfx.submit(lit, batch(1, true, 1, { lit: true }));
print(`gfx lit ${line(gfx.stats(lit))}`);
gfx.free(lit);
const more = [gfx.scene(8, 8), gfx.scene(8, 8), gfx.scene(8, 8)];
refused("a fifth scene", () => gfx.scene(8, 8));
for (const s of more) gfx.free(s);
gfx.free(scene);
refused("stats of a freed scene", () => gfx.stats(scene));

// A view's pixels go back with its scene: three 2048x2048 views, 16 MB each
// against the page's 32 MB of rasters, each scene freed before the next (a
// page that follows the window makes a new scene and view at each size).
let made = 0;
try {
  for (let i = 0; i < 3; i++) {
    const s = gfx.scene(2048, 2048);
    vg.scene("0 0 2048 2048", 8, 8, () => { gfx.view(s); });
    gfx.free(s);
    made++;
  }
  print(`gfx views given back: ${made} made`);
} catch (e) {
  print(`gfx views given back: ${made} made, then ${(e as Error).message}`);
}

btn("Home", () => browserContext.changePage("/"));
