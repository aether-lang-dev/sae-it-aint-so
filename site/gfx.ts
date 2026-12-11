// gfx: a page's 3D scene, described in one batch a frame
// (docs/gpu-pages.md; ae3d.batch's layout, which three.js's AeRenderer
// writes). sae checks and counts the batch natively; the GPU helper draws it
// (sae-gfx, with --uncontained-gfx), a picture a tick or more later, so the
// stats read here, straight after each submit, say drawn false either way.
// tests/spec_nav.ae reads the lines.
const { text, btn } = ui;

text("gfx");

// A cube of 8 corners and 12 triangles as mesh `id`, drawn `draws` times,
// in ae3d.batch's layout (version 12, 32-bit words; with `lines` a line, its
// mesh's indices a pair, drawn by `material`): with `lit`, under an
// ambient and a directional light, the mesh coloured when `coloured`, its
// draws three.js's MeshStandardMaterial asking for the mesh's colours; with
// `texture`, a texture of those bytes (id 5) sent, and with `map` the draws'
// map (MeshBasicMaterial when not lit); with `instances`, instance set 4 of
// that many sent (its `parts`, 1 matrices and 2 colours, both by default),
// and each draw one of `drawn` instances of set `set` (4 by default); with
// `envs`, those environments sent (version 6: each a scene, here one draw
// of the cube with the basic material, seen from inside, `side` texels a
// face, its draw's `envFlags`; version 7: with `envSource` each made of
// that texture instead, no scene, of `envKind`, 0 a PMREM, 1 a plain cube),
// `envFreed` freed, the scene lit by environment `env` (0 none), its
// background environment `back` (version 7; 0 none) at `blur`; with
// `textureFlags` the texture's flags (1, sRGB, by default; with 16 an Ultra
// HDR image's eleven words, its two images the file's first and last four
// bytes); `normalMap` each draw's normal map (version 7's words); `tone`
// the tone mapping; version 8: with `points` the mesh three points, bare
// (attributes 4 and 8, or `attrs`), each draw's flags `flags` (128 blended
// over, 256 added) and its point size and scale in the roughness's and
// metalness's words; version 9: with `textureFlags` 256 the texture a cube
// texture of six faces, each the `texture` bytes, and `own` each draw's own
// environment (three.js's material.envMap; 0 none); version 10: with
// `textureFlags` 512 the texture its pixels, `pixels` its width and height
// (the bytes `texture`), and `fog` 2 a FogExp2 of `density`; version 11:
// `mapping` each draw's envMap mapping (1 reflection, 2 refraction: a
// Lambert's or Phong's own envMap, `own` a plain cube), `combine` and
// `reflectivity`; version 12: `displace` each draw's displacement map (a
// texture's id) at `dscale`, `pointLights` point lights more (lit), and
// with `plain` a lit draw not asking for the mesh's colours; version 13:
// `phys` the physical material's words (material 7: its ior 1.5 and
// specular 1 unless set), each [word, value] of the 56 (floats; `physU`
// the same as words), and with `textureFlags` 256 + 512 a cube of pixels
// (`texture` its six faces' bytes, `pixels` a face's size).
type Opts = { id?: number; magic?: number; lit?: boolean; coloured?: boolean; texture?: Uint8Array; map?: number; lines?: boolean; material?: number;
  instances?: number; parts?: number; drawn?: number; set?: number;
  envs?: number[]; side?: number; envFlags?: number; envFreed?: number[]; env?: number;
  envSource?: number; envKind?: number; back?: number; blur?: number; textureFlags?: number; normalMap?: number; tone?: number;
  points?: boolean; attrs?: number; flags?: number; own?: number; pixels?: number[]; fog?: number; density?: number;
  mapping?: number; combine?: number; reflectivity?: number; displace?: number; dscale?: number; pointLights?: number; plain?: boolean;
  phys?: [number, number][]; physU?: [number, number][] };
function batch(frame: number, withMesh: boolean, draws: number, o: Opts = {}): Uint8Array {
  const { id = 1, magic = 0x31424541, lit = false, coloured = lit, texture, map = 0 } = o;
  const v = 8, ix = 36, points = lit ? o.pointLights ?? 0 : 0, lights = lit ? 2 + points : 0;
  const tflags = o.textureFlags ?? 1, gain = (tflags & 16) !== 0, pixels = (tflags & 512) !== 0, cube = (tflags & 256) !== 0 && !pixels;
  const tbytes = texture ? (cube ? texture.length * 6 : texture.length) : 0;
  const tw = texture ? 3 + (gain ? 11 : 0) + (cube ? 12 : 0) + (pixels ? 2 : 0) + ((tbytes + 3) >> 2) : 0;
  const lineMesh = o.lines ?? false, lv = 2, lix = 2;
  const pointMesh = o.points ?? false, pv = 3;
  const meshWords = pointMesh ? 4 + pv * 3 : lineMesh ? 4 + lv * 8 + lix : 4 + v * 8 + (coloured ? v * 3 : 0) + ix;
  const n = o.instances ?? 0, parts = o.parts ?? 3, drawn = o.drawn ?? 0;
  const setWords = n ? 3 + (parts & 1 ? n * 16 : 0) + (parts & 2 ? n * 3 : 0) : 0;
  const envs = o.envs ?? [], envFreed = o.envFreed ?? [];
  const envSource = o.envSource ?? 0;
  const envWords = 1 + envs.length * (13 + 1 + 1 + (envSource ? 0 : 166)) + 1 + envFreed.length + 11 + 13;
  const words = 48 + 1 + lights * 44 + 1 + tw + 1 + 1 + (withMesh ? meshWords : 0) + 1 + 1 + setWords + 1 + 1 + envWords + draws * 166;
  const buf = new ArrayBuffer(words * 4);
  const u = new Uint32Array(buf), f = new Float32Array(buf);
  u[0] = magic; u[1] = 13; u[2] = words; u[3] = frame;
  for (let i = 0; i < 4; i++) { f[4 + i * 5] = 1; f[20 + i * 5] = 1; }   // view and lens: identity
  f[39] = 1;
  u[40] = o.tone ?? 0; f[41] = 1; f[46] = 1; f[47] = 2;   // the tone mapping (none), exposure 1; no fog
  if (o.fog) { u[42] = o.fog; f[43] = 0.9; f[44] = 0.8; f[45] = 0.7; if (o.fog === 2) { f[46] = o.density ?? 0.0025; f[47] = 0; } }
  let at = 48;
  u[at++] = lights;
  if (lit) {
    u[at] = 1; f[at + 1] = 0.5; f[at + 2] = 0.5; f[at + 3] = 0.5; at += 44;                       // ambient
    u[at] = 2; f[at + 1] = 2; f[at + 2] = 2; f[at + 3] = 2; f[at + 4] = 1; f[at + 5] = 1; f[at + 6] = 1; at += 44;   // directional
    for (let k = 0; k < points; k++) { u[at] = 5; f[at + 1] = 1; f[at + 7] = k; f[at + 9] = 2; at += 44; }   // point lights, no distance, decay 0
  }
  u[at++] = texture ? 1 : 0;
  if (texture) {
    u[at++] = 5; u[at++] = tbytes; u[at++] = tflags;
    if (cube) {
      // six faces, each the texture's bytes, one after another
      for (let k = 0; k < 6; k++) { u[at + k * 2] = k * texture.length; u[at + k * 2 + 1] = texture.length; }
      at += 12;
      for (let k = 0; k < 6; k++) new Uint8Array(buf, at * 4 + k * texture.length, texture.length).set(texture);
      at += (tbytes + 3) >> 2;
    }
    if (pixels) {
      // its width and height, then its bytes
      const [pw, ph] = o.pixels ?? [1, 1];
      u[at++] = pw; u[at++] = ph;
    }
    if (gain) {
      // its primary image and gain map (here the file's first and last four
      // bytes), then the metadata: max 4, gamma 1, offsets 1, capacity 0 to 4
      u[at] = 0; u[at + 1] = 4; u[at + 2] = texture.length - 4; u[at + 3] = 4;
      f[at + 5] = 4; f[at + 6] = 1; f[at + 7] = 1; f[at + 8] = 1; f[at + 10] = 4;
      at += 11;
    }
    if (!cube) {
      new Uint8Array(buf, at * 4, texture.length).set(texture);
      at += (texture.length + 3) >> 2;
    }
  }
  u[at++] = 0;          // textures freed
  u[at++] = withMesh ? 1 : 0;
  if (withMesh && pointMesh) {
    // three points, bare (attributes 4 and 8): their positions alone
    u[at++] = id; u[at++] = pv; u[at++] = 0; u[at++] = o.attrs ?? 12;
    f[at] = -0.5; f[at + 3] = 0.5; f[at + 7] = 0.5;
    at += pv * 3;
  } else if (withMesh && lineMesh) {
    // a line: two points, its indices a pair (attribute 2)
    u[at++] = id; u[at++] = lv; u[at++] = lix; u[at++] = 2;
    f[at] = -0.5; f[at + 3] = 0.5;
    at += lv * 8;
    u[at++] = 0; u[at++] = 1;
  } else if (withMesh) {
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
  u[at++] = n ? 1 : 0;  // instance sets
  if (n) {
    u[at++] = 4; u[at++] = n; u[at++] = parts;
    if (parts & 1) { for (let i = 0; i < n; i++) { f[at] = 1; f[at + 5] = 1; f[at + 10] = 1; f[at + 12] = i; f[at + 15] = 1; at += 16; } }
    if (parts & 2) { for (let i = 0; i < n * 3; i++) f[at + i] = 0.5; at += n * 3; }
  }
  u[at++] = 0;          // instance sets freed
  u[at++] = envs.length;  // environments: id, side, sigma, near, far, position, clear, source, kind; no lights; one draw
  for (const e of envs) {
    u[at] = e; u[at + 1] = o.side ?? 64;
    if (envSource) { u[at + 11] = envSource; u[at + 12] = o.envKind ?? 0; at += 13; u[at++] = 0; u[at++] = 0; continue; }
    f[at + 2] = 0.04; f[at + 3] = 0.1; f[at + 4] = 100; u[at + 12] = o.envKind ?? 0; at += 13;
    u[at++] = 0;
    u[at++] = 1;
    u[at] = id; u[at + 1] = 3; u[at + 2] = o.envFlags ?? 4; f[at + 3] = 1;
    for (let i = 0; i < 4; i++) f[at + 4 + i * 5] = 50;   // the cube 50 times bigger, seen from inside (its back side)
    f[at + 4 + 15] = 1;
    f[at + 20] = 2; f[at + 21] = 2; f[at + 22] = 2;      // its light, over 1
    f[at + 29] = 1; f[at + 33] = 1; f[at + 39] = 1; f[at + 43] = 1;
    noMaps(f, at);
    at += 166;
  }
  u[at++] = envFreed.length;
  for (const e of envFreed) u[at++] = e;
  u[at] = o.env ?? 0; f[at + 1] = 1; f[at + 2] = 1; f[at + 6] = 1; f[at + 10] = 1; at += 11;   // the scene's environment, intensity 1, no turn
  u[at] = o.back ?? 0; f[at + 2] = o.blur ?? 0; f[at + 3] = 1; f[at + 4] = 1; f[at + 8] = 1; f[at + 12] = 1; at += 13;   // the background
  u[at++] = draws;
  for (let d = 0; d < draws; d++) {
    u[at] = id; u[at + 1] = o.material ?? (lit ? 2 : map || pointMesh ? 3 : 1); u[at + 2] = (lit && !o.plain ? 2 : 0) | (o.flags ?? 0); f[at + 3] = 1;
    for (let i = 0; i < 4; i++) f[at + 4 + i * 5] = 1;
    f[at + 4 + 12] = d;  // each draw moved along x
    if (lit || map) { f[at + 20] = 1; f[at + 21] = 1; f[at + 22] = 1; f[at + 23] = 1; }   // white, roughness 1
    if (pointMesh) { f[at + 20] = 1; f[at + 21] = 1; f[at + 22] = 1; f[at + 23] = 3; }    // white points of 3 pixels
    u[at + 28] = map; f[at + 29] = 1; f[at + 33] = 1;    // the map, its uv matrix the identity
    f[at + 39] = 1; f[at + 43] = 1;                      // no alpha map, its uv matrix the identity; no alpha test
    if (drawn) { u[at + 46] = o.set ?? 4; u[at + 47] = drawn; }   // instanced
    noMaps(f, at);
    u[at + 48] = o.normalMap ?? 0;
    u[at + 86] = o.own ?? 0;
    u[at + 97] = o.mapping ?? 0; u[at + 98] = o.combine ?? 0; f[at + 99] = o.reflectivity ?? 1;
    u[at + 101] = o.displace ?? 0; f[at + 108] = o.dscale ?? 1;
    if (u[at + 1] === 7) { f[at + 151] = 1.5; f[at + 152] = 1; f[at + 153] = 1; f[at + 154] = 1; f[at + 155] = 1; }   // ior 1.5, specular 1
    for (const [k, x] of o.phys ?? []) f[at + 110 + k] = x;
    for (const [k, x] of o.physU ?? []) u[at + 110 + k] = x;
    at += 166;
  }
  return new Uint8Array(buf);
}

// A draw's version 7 words (48 to 85): no normal, roughness, metalness,
// occlusion or emissive map, each its uv matrix the identity, the normal
// scale 1, the occlusion's intensity 1; version 9's (86 to 96): no
// environment of its own, intensity 1, no turn; version 11's (97 to 100):
// no envMap mapping, multiply, reflectivity 1, refraction ratio 0.98; and
// version 12's (101 to 109): no displacement map, its uv matrix the
// identity, scale 1, bias 0; version 13's (110 to 165) 0, a draw not by the
// physical material.
function noMaps(f: Float32Array, at: number) {
  for (const m of [48, 57, 64, 71, 79]) { f[at + m + 1] = 1; f[at + m + 5] = 1; }
  f[at + 55] = 1; f[at + 56] = 1; f[at + 78] = 1;
  f[at + 87] = 1; f[at + 88] = 1; f[at + 92] = 1; f[at + 96] = 1;
  f[at + 99] = 1; f[at + 100] = 0.98;
  f[at + 102] = 1; f[at + 106] = 1; f[at + 108] = 1;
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
  new Uint32Array(b.buffer)[53] = 2000000;
  gfx.submit(scene, b);
});
refused("the colours of a mesh without", () => gfx.submit(scene, batch(3, true, 1, { lit: true, coloured: false })));
refused("a light of kind 6", () => {
  const b = batch(3, true, 1, { lit: true });
  new Uint32Array(b.buffer)[49] = 6;
  gfx.submit(scene, b);
});
refused("a hemisphere light casting a shadow", () => {
  const b = batch(3, true, 1, { lit: true });
  const w = new Uint32Array(b.buffer);
  w[49] = 3; w[49 + 18] = 1;
  gfx.submit(scene, b);
});
refused("lines drawn by the Lambert material", () => gfx.submit(scene, batch(3, true, 1, { id: 4, lines: true, material: 4 })));
refused("the sky asking for its mesh's colours", () => {
  const b = batch(3, true, 1, { lit: true, material: 5 });
  gfx.submit(scene, b);
});
refused("a material past the physical", () => gfx.submit(scene, batch(3, true, 1, { material: 8 })));
// A texture (the helper decodes it; these bytes are a 1 by 1 GIF), and
// the refusals a map earns.
const gif = new Uint8Array([71, 73, 70, 56, 57, 97, 1, 0, 1, 0, 128, 0, 0, 255, 255, 255, 0, 0, 0, 44, 0, 0, 0, 0, 1, 0, 1, 0, 0, 2, 2, 68, 1, 0, 59]);
refused("a map of a texture it has not", () => gfx.submit(scene, batch(3, false, 1, { map: 5 })));
refused("a map on a coloured mesh", () => gfx.submit(scene, batch(3, true, 1, { lit: true, texture: gif, map: 5 })));
refused("the sky with a map", () => gfx.submit(scene, batch(3, true, 1, { texture: gif, map: 5, material: 5 })));
// Instances (three.js's InstancedMesh): set 4 of four, drawn whole, then
// three of them with the set kept; and the refusals instances earn.
const sets = (s: { sets: number; instances: number }) => `sets ${s.sets}, instances ${s.instances}`;
const inst = gfx.scene(64, 64);
gfx.submit(inst, batch(1, true, 1, { instances: 4, drawn: 4 }));
print(`gfx instanced ${line(gfx.stats(inst))}, ${sets(gfx.stats(inst))}`);
gfx.submit(inst, batch(2, false, 1, { drawn: 3 }));
print(`gfx instanced, the set kept ${line(gfx.stats(inst))}, ${sets(gfx.stats(inst))}`);
refused("more instances drawn than the set has", () => gfx.submit(inst, batch(3, false, 1, { drawn: 5 })));
refused("a set of a new count without its matrices", () => gfx.submit(inst, batch(3, false, 1, { instances: 5, parts: 2, drawn: 5 })));
refused("a draw of an instance set it has not", () => gfx.submit(inst, batch(3, false, 1, { set: 9, drawn: 1 })));
refused("the sky instanced", () => gfx.submit(inst, batch(3, false, 1, { material: 5, drawn: 1 })));
refused("instances over the page's limit", () => gfx.submit(inst, batch(3, false, 1, { instances: 131073, parts: 1, drawn: 1 })));
print(`gfx instanced, after the refusals ${line(gfx.stats(inst))}, ${sets(gfx.stats(inst))}`);
gfx.free(inst);
// Environments (three.js's PMREMs): one sent and the scene lit by it, then
// kept and freed; and the refusals environments earn.
const envs = (s: { environments: number }) => `environments ${s.environments}`;
const lighted = gfx.scene(64, 64);
gfx.submit(lighted, batch(1, true, 1, { material: 2, envs: [1], env: 1 }));
print(`gfx environment ${line(gfx.stats(lighted))}, ${envs(gfx.stats(lighted))}`);
gfx.submit(lighted, batch(2, false, 1, { material: 2, env: 1 }));
print(`gfx environment kept ${line(gfx.stats(lighted))}, ${envs(gfx.stats(lighted))}`);
refused("an environment 100 a side", () => gfx.submit(lighted, batch(3, false, 1, { envs: [2], side: 100 })));
refused("an environment's draw receiving a shadow", () => gfx.submit(lighted, batch(3, false, 1, { envs: [2], envFlags: 20 })));
refused("a scene lit by an environment it has not", () => gfx.submit(lighted, batch(3, false, 1, { env: 9 })));
refused("an environment freed that it has not", () => gfx.submit(lighted, batch(3, false, 1, { envFreed: [7] })));
refused("environments over the page's limit", () => gfx.submit(lighted, batch(3, false, 1, { envs: [2, 3, 4, 5] })));
print(`gfx environment, after the refusals ${line(gfx.stats(lighted))}, ${envs(gfx.stats(lighted))}`);
gfx.submit(lighted, batch(3, false, 1, { envFreed: [1] }));
print(`gfx environment freed ${line(gfx.stats(lighted))}, ${envs(gfx.stats(lighted))}`);
gfx.free(lighted);
// Version 7: environments of a texture (an equirectangular image, three.js's
// fromEquirectangular, and the plain cube a sharp background reads), a
// background, ACES Filmic, a normal map; and their refusals.
const sky7 = gfx.scene(64, 64);
gfx.submit(sky7, batch(1, true, 1, { material: 2, texture: gif, envs: [1, 2], envSource: 5, env: 1, tone: 2 }));
gfx.submit(sky7, batch(2, false, 1, { material: 2, env: 1, back: 1, blur: 0.5, tone: 2 }));
print(`gfx environments of a texture ${line(gfx.stats(sky7))}, ${envs(gfx.stats(sky7))}`);
gfx.submit(sky7, batch(3, false, 1, { material: 2, texture: gif, envs: [3], envSource: 5, envKind: 1, side: 1024, back: 3, normalMap: 5 }));
print(`gfx a background of a plain cube ${line(gfx.stats(sky7))}, ${envs(gfx.stats(sky7))}`);
refused("a plain cube blurred", () => gfx.submit(sky7, batch(4, false, 1, { material: 2, back: 3, blur: 0.5 })));
refused("a scene lit by a plain cube", () => gfx.submit(sky7, batch(4, false, 1, { material: 2, env: 3 })));
refused("a plain cube of a scene", () => gfx.submit(sky7, batch(4, false, 1, { envs: [4], envKind: 1 })));
refused("a plain cube 2048 a side", () => gfx.submit(sky7, batch(4, false, 1, { envs: [4], envSource: 5, envKind: 1, side: 2048 })));
refused("an environment of a texture it has not", () => gfx.submit(sky7, batch(4, false, 1, { envs: [4], envSource: 9 })));
refused("a normal map on the basic material", () => gfx.submit(sky7, batch(4, false, 1, { material: 3, normalMap: 5 })));
refused("an Ultra HDR image read as sRGB", () => gfx.submit(sky7, batch(4, false, 1, { texture: gif, textureFlags: 17 })));
gfx.submit(sky7, batch(4, false, 1, { material: 2, texture: gif, textureFlags: 16 + 32 }));
refused("a normal map of an Ultra HDR image's light", () => gfx.submit(sky7, batch(5, false, 1, { material: 2, normalMap: 5 })));
refused("tone mapping 3", () => gfx.submit(sky7, batch(5, false, 1, { tone: 3 })));
print(`gfx version 7, after the refusals ${line(gfx.stats(sky7))}, ${envs(gfx.stats(sky7))}`);
gfx.free(sky7);
// Version 8: points (a bare mesh of three), added to what is there; a
// draw blended over; and their refusals.
const dots = gfx.scene(64, 64);
gfx.submit(dots, batch(1, true, 1, { id: 6, points: true, flags: 256 }));
print(`gfx points ${line(gfx.stats(dots))}`);
gfx.submit(dots, batch(2, false, 2, { id: 6, points: true, flags: 128 }));
print(`gfx points blended over ${line(gfx.stats(dots))}`);
refused("points drawn by the Lambert material", () => gfx.submit(dots, batch(3, false, 1, { id: 6, points: true, material: 4 })));
refused("adding with the standard material", () => gfx.submit(dots, batch(3, true, 1, { lit: true, flags: 256 })));
refused("blended both ways", () => gfx.submit(dots, batch(3, false, 1, { id: 6, points: true, flags: 384 })));
refused("a mesh of lines and points", () => gfx.submit(dots, batch(3, true, 1, { id: 7, points: true, attrs: 14 })));
print(`gfx version 8, after the refusals ${line(gfx.stats(dots))}`);
gfx.free(dots);
// Version 9: a cube texture (three.js's CubeTexture, six faces), a PMREM of
// it (fromCubemap), a draw lit by it as its own environment (a material's
// envMap); and their refusals.
const cubed = gfx.scene(64, 64);
gfx.submit(cubed, batch(1, true, 1, { material: 2, texture: gif, textureFlags: 257, envs: [1, 2], envSource: 5, own: 1 }));
print(`gfx a cube texture's environment, a draw's own ${line(gfx.stats(cubed))}, ${envs(gfx.stats(cubed))}`);
refused("a Lambert draw's own environment", () => gfx.submit(cubed, batch(2, false, 1, { material: 4, own: 1 })));
refused("a draw's own environment a plain cube", () => gfx.submit(cubed, batch(2, false, 1, { material: 2, texture: gif, textureFlags: 257, envs: [3], envSource: 5, envKind: 1, own: 3 })));
refused("a map of a cube texture", () => gfx.submit(cubed, batch(2, false, 1, { map: 5 })));
refused("a cube texture magnified to the nearest texel", () => gfx.submit(cubed, batch(2, false, 1, { texture: gif, textureFlags: 261 })));
print(`gfx version 9, after the refusals ${line(gfx.stats(cubed))}, ${envs(gfx.stats(cubed))}`);
gfx.free(cubed);
// Version 10: a texture of pixels (three.js's DataTexture, a CanvasTexture's
// pixels: 2 by 1, RGBA as they are) as a draw's map, in a FogExp2; and their
// refusals.
const px2 = new Uint8Array([200, 120, 60, 255, 30, 80, 230, 255]);
const fogged = gfx.scene(64, 64);
gfx.submit(fogged, batch(1, true, 1, { texture: px2, textureFlags: 513, pixels: [2, 1], map: 5, fog: 2, density: 0.0025 }));
print(`gfx pixels in a FogExp2 ${line(gfx.stats(fogged))}`);
refused("fog 3", () => gfx.submit(fogged, batch(2, false, 1, { map: 5, fog: 3 })));
refused("a FogExp2 of density -1", () => gfx.submit(fogged, batch(2, false, 1, { map: 5, fog: 2, density: -1 })));
refused("pixels in too few bytes", () => gfx.submit(fogged, batch(2, false, 1, { texture: px2.subarray(0, 4), textureFlags: 513, pixels: [2, 1], map: 5 })));
refused("pixels of no width", () => gfx.submit(fogged, batch(2, false, 1, { texture: px2, textureFlags: 513, pixels: [0, 1], map: 5 })));
refused("pixels as an Ultra HDR image", () => gfx.submit(fogged, batch(2, false, 1, { texture: px2, textureFlags: 513 + 16, pixels: [2, 1], map: 5 })));
print(`gfx version 10, after the refusals ${line(gfx.stats(fogged))}`);
gfx.free(fogged);
// Version 11: a Lambert's own envMap, a cube texture read as it is (a plain
// cube of it), reflected and mixed; and the refusals.
const mirrored = gfx.scene(64, 64);
gfx.submit(mirrored, batch(1, true, 1, { material: 4, texture: gif, textureFlags: 257, envs: [3], envSource: 5, envKind: 1, own: 3, mapping: 1, combine: 1, reflectivity: 0.3 }));
print(`gfx a Lambert's own envMap ${line(gfx.stats(mirrored))}, ${envs(gfx.stats(mirrored))}`);
refused("an envMap mapping on the standard material", () => gfx.submit(mirrored, batch(2, false, 1, { material: 2, own: 3, mapping: 1 })));
refused("an envMap mapping and no environment", () => gfx.submit(mirrored, batch(2, false, 1, { material: 4, mapping: 2 })));
refused("an envMap mapping of 3", () => gfx.submit(mirrored, batch(2, false, 1, { material: 6, own: 3, mapping: 3 })));
refused("an envMap combine of 3", () => gfx.submit(mirrored, batch(2, false, 1, { material: 6, own: 3, mapping: 1, combine: 3 })));
refused("an envMap mapping reading a PMREM", () => gfx.submit(mirrored, batch(2, false, 1, { material: 4, texture: gif, textureFlags: 257, envs: [4], envSource: 5, own: 4, mapping: 1 })));
print(`gfx version 11, after the refusals ${line(gfx.stats(mirrored))}, ${envs(gfx.stats(mirrored))}`);
gfx.free(mirrored);
// Version 12: a displacement map on the standard material (texture 5, its
// anisotropy 16 in its flags' bits 16 to 20), under three point lights; and
// the refusals.
const displaced = gfx.scene(64, 64);
gfx.submit(displaced, batch(1, true, 1, { lit: true, coloured: false, plain: true, texture: gif, textureFlags: 16 << 16, displace: 5, dscale: 2.4, pointLights: 3 }));
print(`gfx a displacement map ${line(gfx.stats(displaced))}`);
refused("a displacement map on the basic material", () => gfx.submit(displaced, batch(2, false, 1, { material: 3, displace: 5 })));
refused("a displacement map not there", () => gfx.submit(displaced, batch(2, false, 1, { lit: true, coloured: false, plain: true, displace: 6 })));
refused("a displacement scale not a number", () => gfx.submit(displaced, batch(2, false, 1, { lit: true, coloured: false, plain: true, displace: 5, dscale: NaN })));
refused("an anisotropy of 17", () => gfx.submit(displaced, batch(2, false, 1, { lit: true, coloured: false, plain: true, texture: gif, textureFlags: 17 << 16 })));
refused("a fourth point light", () => gfx.submit(displaced, batch(2, false, 1, { lit: true, coloured: false, plain: true, pointLights: 4 })));
print(`gfx version 12, after the refusals ${line(gfx.stats(displaced))}`);
gfx.free(displaced);
// Version 13: the physical material (a clearcoat of 1 with its map, texture
// 5, in slot 1; a sheen), and a cube of half floats (one texel a face, read
// without mipmaps) as a plain cube and the background; and the refusals.
const coated = gfx.scene(64, 64);
const slot1: [number, number][] = [[0, 5]];
gfx.submit(coated, batch(1, true, 1, { lit: true, coloured: false, plain: true, material: 7, texture: gif, physU: [...slot1, [30, 1]],
  phys: [[1, 1], [5, 1], [28, 1], [29, 0.1], [35, 0.5], [36, 0.5], [37, 0.5], [38, 0.8]] }));
print(`gfx a clearcoat and a sheen ${line(gfx.stats(coated))}`);
const halves = new Uint8Array(48);
for (let k = 0; k < 24; k++) { halves[k * 2] = 0; halves[k * 2 + 1] = 0x3c; }   // 1.0 each
const hdr = gfx.scene(64, 64);
gfx.submit(hdr, batch(1, true, 1, { texture: halves, textureFlags: 256 + 512 + 32 + 2, pixels: [1, 1], envs: [3], envSource: 5, envKind: 1, side: 16, back: 3 }));
print(`gfx a cube of half floats ${line(gfx.stats(hdr))}, ${envs(gfx.stats(hdr))}`);
gfx.free(hdr);
const glass = gfx.scene(64, 64);
gfx.submit(glass, batch(1, true, 1, { lit: true, coloured: false, plain: true, material: 7, phys: [[41, 1.5], [48, 1], [50, 0.5], [52, 2], [53, 0.5], [54, 0.5], [55, 1]] }));
print(`gfx a transmission ${line(gfx.stats(glass))}`);
gfx.free(glass);
refused("a transmission of 1.5", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 7, phys: [[48, 1.5]] })));
refused("a transmissive draw with a slot 4 texture", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 7, texture: gif, physU: [[21, 5]], phys: [[22, 1], [26, 1], [48, 1]] })));
refused("a clearcoat map in an empty slot", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 7, physU: [[30, 2]] })));
refused("an ior of 2.5", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 7, phys: [[41, 2.5]] })));
refused("a clearcoat on the standard material", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 2, phys: [[28, 1]] })));
refused("a slot's texture it has not", () => gfx.submit(coated, batch(2, false, 1, { lit: true, coloured: false, plain: true, material: 7, physU: [[0, 6]] })));
refused("pixels of half floats, not a cube", () => gfx.submit(coated, batch(2, false, 1, { texture: halves.subarray(0, 8), textureFlags: 512 + 32, pixels: [1, 1] })));
refused("a cube of pixels not square", () => gfx.submit(coated, batch(2, false, 1, { texture: halves, textureFlags: 256 + 512 + 32, pixels: [2, 1] })));
print(`gfx version 13, after the refusals ${line(gfx.stats(coated))}`);
gfx.free(coated);
print(`gfx after the refusals ${line(gfx.stats(scene))}`);
const textured = gfx.scene(64, 64);
gfx.submit(textured, batch(1, true, 1, { texture: gif, map: 5 }));
print(`gfx textured ${line(gfx.stats(textured))}`);
gfx.submit(textured, batch(2, false, 1, { map: 5 }));
print(`gfx textured, the texture kept ${line(gfx.stats(textured))}`);
gfx.free(textured);
const skyScene = gfx.scene(64, 64);
gfx.submit(skyScene, batch(1, true, 1, { material: 5 }));
print(`gfx sky ${line(gfx.stats(skyScene))}`);
gfx.free(skyScene);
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
