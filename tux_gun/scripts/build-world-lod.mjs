// Run independently after changing a GLB, or as the final step of assets:build.
// The browser reuses the original vertex attributes. Only lower-detail indices
// are shipped, so materials, wind and instance tints stay identical at distance.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { MeshoptSimplifier } from 'meshoptimizer/simplifier';
import { writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';

const models = [
  'alpine_fir', 'snow_spruce', 'desert_cypress', 'grass_clump', 'desert_boulder',
  'shipping_container', 'sandbag_wall', 'jersey_barrier', 'military_crate', 'light_tower',
];

await MeshoptSimplifier.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
const words = [];
for (const id of models) {
  const file = new URL(`../public/assets/models/${id}.glb`, import.meta.url);
  const root = (await io.read(fileURLToPath(file))).getRoot();
  const parts = root.listMeshes().flatMap(mesh => mesh.listPrimitives());
  if (parts.length !== 1) throw new Error(`Expected a single primitive in ${id}`);
  const pos = parts[0].getAttribute('POSITION');
  const uv = parts[0].getAttribute('TEXCOORD_0');
  const indices = new Uint32Array(parts[0].getIndices().getArray());
  const [lod] = MeshoptSimplifier.simplifyWithAttributes(
    indices, pos.getArray(), 3, uv.getArray(), 2, [0.09, 0.09], null,
    Math.floor(indices.length / 24) * 3, 0.022, ['Permissive', 'Prune']
  );
  if (pos.getCount() > 65535 || indices.length > 65535) throw new Error(`16-bit limit exceeded by ${id}`);
  // Repeated uint16 records. Keep the two source counts for a stale-cache check.
  words.push(id.length, ...Array.from(id, c => c.charCodeAt(0)), pos.getCount(), indices.length, lod.length, ...lod);
}
await writeFile(new URL('../public/assets/world-lod.bin', import.meta.url), new Uint16Array(words));
