#!/bin/sh
# gfx/build.sh: builds sae-gfx, the GPU helper (gfx/main.ae), into
# target/build/bin/sae-gfx, beside sae, where sae looks for it.
#
#   gfx/build.sh                         # against the sibling checkout ../ae3d
#   AE3D_DIR=/path/to/ae3d gfx/build.sh  # against another (a worktree of a branch)
#
# ae3d needs ae3d.batch at version 13 (three.js's MeshPhysicalMaterial: its
# clearcoat, sheen and specular, their maps in four slots a draw; cubes of
# pixels, of half floats, read without mipmaps, as HDRCubeTextureLoader makes
# one; aether-lang-dev/ae3d#1418, on ae3d main; and, with no new version,
# its transmission, drawn through three.js's transmission pass,
# aether-lang-dev/ae3d#1433 (on ae3d main, d8c3ef5c), which sae's checks now take; version 12, a
# displacement map on the standard,
# Lambert and Phong materials, an orthographic camera's view direction, a texture's anisotropy,
# three point lights, was aether-lang-dev/ae3d#1411; version 11, a Lambert's or
# Phong's own envMap, a cube texture reflected or refracted and mixed in by
# its combine, was aether-lang-dev/ae3d#1397; version 10, three.js's FogExp2, and textures of
# pixels sent as they are: a DataTexture's, a CanvasTexture's, was aether-lang-dev/ae3d
# #1229; version 9, cube textures, environments of one,
# a draw's own environment, was aether-lang-dev/ae3d#1227;
# version 8, points, bare meshes, normal and
# additive blending, aether-lang-dev/ae3d#1226; version 7,
# the standard material's normal,
# roughness, metalness, occlusion and emissive maps, Ultra HDR images,
# environments of an equirectangular texture, a background drawn from one,
# ACES Filmic, was aether-lang-dev/ae3d#1220; version 6,
# environments: a scene the helper makes three.js's PMREM of, and the scene
# lit by it, was aether-lang-dev/ae3d#1219; version 5, instanced
# draws, instance sets of matrices and colours, a draw of some of a set's
# instances, was aether-lang-dev/ae3d#1218; version 4,
# point lights and their cube shadows,
# the Phong material 6, alpha maps and alpha tests, was aether-lang-dev/ae3d#1211; version 3, with its
# 48-word header, textures, maps, the basic and Lambert materials, spot and
# hemisphere lights, shadows, fog, tone mapping and lines, was
# aether-lang-dev/ae3d#1110; version 2, lights and the standard material,
# was #1109) and its deps/aephysics submodule checked out. Linux needs
# GLFW and the system's GL; macOS draws through CGL (no window, no GLFW at
# run time), with Homebrew's GLFW to link.
set -eu
here=$(cd "$(dirname "$0")" && pwd)
root=$(cd "$here/.." && pwd)
AE3D_DIR=${AE3D_DIR:-$root/../ae3d}
if [ ! -f "$AE3D_DIR/src/ae3d/batch/module.ae" ]; then
    echo "gfx/build.sh: $AE3D_DIR has no ae3d.batch (aether-lang-dev/ae3d#1102); set AE3D_DIR to an ae3d checkout with it" >&2
    exit 2
fi
if ! grep -q '^const VERSION = 13$' "$AE3D_DIR/src/ae3d/batch/module.ae" || ! grep -q '^const HEADER_WORDS = 48$' "$AE3D_DIR/src/ae3d/batch/module.ae" ||
   ! grep -q '^const DRAW_WORDS = 166$' "$AE3D_DIR/src/ae3d/batch/module.ae" || ! grep -q '^const ENV_HEAD_WORDS = 13 ' "$AE3D_DIR/src/ae3d/batch/module.ae" ||
   ! grep -q '^const BACKGROUND_WORDS = 13 ' "$AE3D_DIR/src/ae3d/batch/module.ae"; then
    echo "gfx/build.sh: $AE3D_DIR's ae3d.batch is not version 13 with a 48-word header, 166-word draws, 13-word environments and a 13-word background, which sae checks pages' batches against; set AE3D_DIR to an ae3d checkout with it" >&2
    exit 2
fi
if ! grep -q '^batch_transmission_passes' "$AE3D_DIR/src/ae3d/batch/module.ae"; then
    echo "gfx/build.sh: $AE3D_DIR's ae3d.batch refuses a transmission (no transmission pass: aether-lang-dev/ae3d#1433), which sae's checks take; set AE3D_DIR to an ae3d checkout with it" >&2
    exit 2
fi
if [ ! -f "$AE3D_DIR/deps/aephysics/aether.toml" ]; then
    echo "gfx/build.sh: $AE3D_DIR/deps/aephysics is empty (git -C $AE3D_DIR submodule update --init)" >&2
    exit 2
fi
AE3D_DIR=$(cd "$AE3D_DIR" && pwd)
ln -sfn "$AE3D_DIR" "$here/ae3d"
if [ "$(uname -s)" = Darwin ] && [ -d /opt/homebrew/lib ]; then
    export LIBRARY_PATH="/opt/homebrew/lib${LIBRARY_PATH:+:$LIBRARY_PATH}"
    export CPATH="/opt/homebrew/include${CPATH:+:$CPATH}"
fi
mkdir -p "$root/target/build/bin"
cd "$here"
ae build main.ae -o "$root/target/build/bin/sae-gfx"
echo "gfx/build.sh: $root/target/build/bin/sae-gfx (ae3d at $AE3D_DIR)"
