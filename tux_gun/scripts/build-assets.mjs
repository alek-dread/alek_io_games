#!/usr/bin/env node
/**
 * Tux Gun — Automated CC0 3D Asset & PBR Texture Optimization Pipeline
 *
 * Downloads verified CC0 (Public Domain) assets from Poly Haven and Mint Free 3D Models,
 * optimizes geometry via @gltf-transform + meshoptimizer (weld, simplify, dedup, prune),
 * normalizes pivots (bottom centered at Y=0, centered XZ), resizes & WebP-compresses
 * embedded PBR textures via sharp, converts Poly Haven PBR texture sets (Diffuse + NormalGL + ARM)
 * to WebP, fetches Alpine & Desert HDRIs, and emits public/assets/manifest.json + LICENSES.md.
 *
 * All raw downloads are cached in .asset-cache/ so repeated runs are fast and deterministic.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import sharp from 'sharp';
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import {
  dedup,
  flatten,
  join,
  prune,
  simplify,
  textureCompress,
  weld,
} from '@gltf-transform/functions';
import { MeshoptSimplifier } from 'meshoptimizer';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CACHE_DIR = path.join(ROOT, '.asset-cache');
const OUT_DIR = path.join(ROOT, 'public', 'assets');
const MODELS_OUT = path.join(OUT_DIR, 'models');
const TEX_OUT = path.join(OUT_DIR, 'textures');
const HDRI_OUT = path.join(OUT_DIR, 'hdri');

for (const dir of [CACHE_DIR, MODELS_OUT, TEX_OUT, HDRI_OUT]) {
  fs.mkdirSync(dir, { recursive: true });
}

const MINT_CATALOG_URL =
  'https://raw.githubusercontent.com/mintdotgg/free-3d-models/main/catalog.json';

// Curated CC0 3D Models (all visually vetted from Mint CC0 1.0 & Poly Haven CC0 1.0)
const MODEL_SPECS = [
  // --- Nature / Foliage / Rocks (Instanced on maps — strict game-ready poly budgets!) ---
  {
    id: 'snow_spruce',
    source: 'mint',
    slug: 'snow-covered-spruce-tree',
    simplifyRatio: 0.08,
    simplifyError: 0.22,
    texSize: 512,
    category: 'nature',
  },
  {
    id: 'alpine_fir',
    source: 'mint',
    slug: 'fir-tree',
    simplifyRatio: 0.08,
    simplifyError: 0.25,
    texSize: 512,
    category: 'nature',
  },
  {
    id: 'desert_cypress',
    source: 'mint',
    slug: 'italian-cypress-tree',
    simplifyRatio: 0.08,
    simplifyError: 0.25,
    texSize: 512,
    category: 'nature',
  },
  {
    id: 'alpine_boulder',
    source: 'polyhaven',
    slug: 'rock_07',
    simplifyRatio: 0.04,
    simplifyError: 0.12,
    texSize: 512,
    category: 'nature',
  },
  {
    id: 'desert_boulder',
    source: 'polyhaven',
    slug: 'namaqualand_boulder_02',
    simplifyRatio: 0.018,
    simplifyError: 0.09,
    texSize: 512,
    category: 'nature',
  },
  {
    id: 'grass_clump',
    source: 'mint',
    slug: 'tall-wild-grass-clump',
    simplifyRatio: 0.035,
    simplifyError: 0.25,
    texSize: 256,
    category: 'nature',
  },

  // --- Military Props & Fortifications (Instanced on maps) ---
  {
    id: 'shipping_container',
    source: 'mint',
    slug: '40-foot-shipping-container',
    simplifyRatio: 0.08,
    simplifyError: 0.22,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'sandbag_wall',
    source: 'mint',
    slug: 'sandbag-wall-barricade',
    simplifyRatio: 0.075,
    simplifyError: 0.18,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'jersey_barrier',
    source: 'polyhaven',
    slug: 'concrete_road_barrier',
    simplifyRatio: 0.02,
    simplifyError: 0.07,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'oil_drum_red',
    source: 'mint',
    slug: 'red-oil-drum',
    simplifyRatio: 0.055,
    simplifyError: 0.06,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'military_crate',
    source: 'polyhaven',
    slug: 'wooden_military_crate',
    simplifyRatio: 0.06,
    simplifyError: 0.07,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'ammo_box',
    source: 'polyhaven',
    slug: 'ammo_box',
    simplifyRatio: 0.18,
    simplifyError: 0.05,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'med_kit',
    source: 'mint',
    slug: 'camping-first-aid-kit',
    simplifyRatio: 0.05,
    simplifyError: 0.07,
    texSize: 256,
    category: 'prop',
  },
  {
    id: 'jerry_can',
    source: 'mint',
    slug: 'red-fuel-jerry-can',
    simplifyRatio: 0.05,
    simplifyError: 0.07,
    texSize: 256,
    category: 'prop',
  },
  {
    id: 'light_tower',
    source: 'mint',
    slug: 'portable-light-tower',
    simplifyRatio: 0.1,
    simplifyError: 0.06,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'street_lamp',
    source: 'mint',
    slug: 'double-arm-street-lamp',
    simplifyRatio: 0.06,
    simplifyError: 0.06,
    texSize: 256,
    category: 'prop',
  },
  {
    id: 'generator',
    source: 'mint',
    slug: 'portable-generator',
    simplifyRatio: 0.09,
    simplifyError: 0.06,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'server_rack',
    source: 'mint',
    slug: 'data-center-server-rack',
    simplifyRatio: 0.07,
    simplifyError: 0.06,
    texSize: 512,
    category: 'prop',
  },
  {
    id: 'radar_dish',
    source: 'mint',
    slug: 'satellite-dish-antenna',
    simplifyRatio: 0.09,
    simplifyError: 0.06,
    texSize: 512,
    category: 'prop',
  },

  // --- Hero Vehicles & Landmarks ---
  {
    id: 'helicopter',
    source: 'mint',
    slug: 'military-transport-helicopter',
    simplifyRatio: 0.22,
    simplifyError: 0.04,
    texSize: 1024,
    category: 'vehicle',
  },
  {
    id: 'cargo_truck',
    source: 'mint',
    slug: 'army-cargo-truck',
    simplifyRatio: 0.2,
    simplifyError: 0.045,
    texSize: 1024,
    category: 'vehicle',
  },
  {
    id: 'apc_vehicle',
    source: 'mint',
    slug: 'armored-personnel-carrier',
    simplifyRatio: 0.2,
    simplifyError: 0.045,
    texSize: 1024,
    category: 'vehicle',
  },
  {
    id: 'utility_4x4',
    source: 'mint',
    slug: 'military-utility-4x4',
    simplifyRatio: 0.2,
    simplifyError: 0.045,
    texSize: 1024,
    category: 'vehicle',
  },

  // --- Tux Soldier Tactical Gear (Shared across 16+ bots!) ---
  {
    id: 'combat_helmet',
    source: 'mint',
    slug: 'military-combat-helmet',
    simplifyRatio: 0.055,
    simplifyError: 0.25,
    texSize: 256,
    category: 'gear',
  },
  {
    id: 'tactical_vest',
    source: 'mint',
    slug: 'black-tactical-vest',
    simplifyRatio: 0.055,
    simplifyError: 0.25,
    texSize: 256,
    category: 'gear',
  },
  {
    id: 'tactical_backpack',
    source: 'mint',
    slug: 'military-tactical-backpack',
    simplifyRatio: 0.055,
    simplifyError: 0.25,
    texSize: 256,
    category: 'gear',
  },
  {
    id: 'ski_goggles',
    source: 'mint',
    slug: 'black-ski-goggles',
    simplifyRatio: 0.045,
    simplifyError: 0.08,
    texSize: 256,
    category: 'gear',
  },
  {
    id: 'baseball_cap',
    source: 'mint',
    slug: 'black-baseball-cap',
    simplifyRatio: 0.045,
    simplifyError: 0.08,
    texSize: 256,
    category: 'gear',
  },
  {
    id: 'combat_knife',
    source: 'mint',
    slug: 'fixed-blade-survival-knife',
    simplifyRatio: 0.09,
    simplifyError: 0.05,
    texSize: 512,
    category: 'weapon',
  },
];

// Curated Poly Haven CC0 PBR Texture Sets (Albedo + NormalGL + ARM [AO/Rough/Metal])
const PBR_TEXTURE_SPECS = [
  { id: 'snow', slug: 'snow_02', size: 512 },
  { id: 'alpine_rock', slug: 'rock_face_03', size: 512 },
  { id: 'desert_sand', slug: 'aerial_sand', size: 512 },
  { id: 'sandstone_cliff', slug: 'red_sandstone_wall', size: 512 },
  { id: 'concrete', slug: 'concrete_wall_005', size: 512 },
  { id: 'concrete_dark', slug: 'precast_concrete_wall', size: 512 },
  { id: 'asphalt', slug: 'worn_asphalt', size: 512 },
  { id: 'corrugated_metal', slug: 'corrugated_iron_02', size: 512 },
  { id: 'armor_steel', slug: 'metal_plate_02', size: 512 },
  { id: 'wood_planks', slug: 'wood_planks', size: 512 },
  { id: 'tactical_fabric', slug: 'denim_fabric', size: 256 },
];

// Curated Poly Haven CC0 1K HDRIs (Real Studio Environment IBL + Sky)
const HDRI_SPECS = [
  { id: 'alpine_sky', slug: 'winter_sky' },
  { id: 'desert_sky', slug: 'drakensberg_solitary_mountain_puresky' },
];

async function fetchBuffer(url, cachePath) {
  if (cachePath && fs.existsSync(cachePath)) {
    return fs.readFileSync(cachePath);
  }
  const res = await fetch(url, { headers: { 'User-Agent': 'tux-gun-asset-pipeline/1.0' } });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} fetching ${url}`);
  }
  const buf = Buffer.from(await res.arrayBuffer());
  if (cachePath) {
    fs.mkdirSync(path.dirname(cachePath), { recursive: true });
    fs.writeFileSync(cachePath, buf);
  }
  return buf;
}

async function fetchJson(url, cachePath) {
  const buf = await fetchBuffer(url, cachePath);
  return JSON.parse(buf.toString('utf8'));
}

function countTriangles(doc) {
  let tris = 0;
  for (const mesh of doc.getRoot().listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const idx = prim.getIndices();
      const pos = prim.getAttribute('POSITION');
      if (idx) tris += idx.getCount() / 3;
      else if (pos) tris += pos.getCount() / 3;
    }
  }
  return Math.round(tris);
}

/**
 * Normalizes a glTF document's vertex positions so its bounding box is horizontally centered
 * at X=0, Z=0 and grounded at minY=0! Returns exact normalized dimensions [w, h, d].
 */
function normalizeDocumentBounds(doc) {
  let minX = Infinity,
    minY = Infinity,
    minZ = Infinity;
  let maxX = -Infinity,
    maxY = -Infinity,
    maxZ = -Infinity;

  // After flatten(), world transforms are directly on root nodes; bake node TRS into mesh positions!
  const root = doc.getRoot();
  for (const scene of root.listScenes()) {
    for (const node of scene.listChildren()) {
      const mesh = node.getMesh();
      if (!mesh) continue;
      const mat = node.getWorldMatrix();
      for (const prim of mesh.listPrimitives()) {
        const pos = prim.getAttribute('POSITION');
        if (!pos) continue;
        const arr = pos.getArray();
        const norm = prim.getAttribute('NORMAL');
        const narr = norm ? norm.getArray() : null;
        // Apply 4x4 column-major matrix to positions
        for (let i = 0; i < arr.length; i += 3) {
          const x = arr[i],
            y = arr[i + 1],
            z = arr[i + 2];
          const nx = mat[0] * x + mat[4] * y + mat[8] * z + mat[12];
          const ny = mat[1] * x + mat[5] * y + mat[9] * z + mat[13];
          const nz = mat[2] * x + mat[6] * y + mat[10] * z + mat[14];
          arr[i] = nx;
          arr[i + 1] = ny;
          arr[i + 2] = nz;
          if (nx < minX) minX = nx;
          if (ny < minY) minY = ny;
          if (nz < minZ) minZ = nz;
          if (nx > maxX) maxX = nx;
          if (ny > maxY) maxY = ny;
          if (nz > maxZ) maxZ = nz;
        }
        pos.setArray(arr);
        if (narr) {
          for (let i = 0; i < narr.length; i += 3) {
            const x = narr[i],
              y = narr[i + 1],
              z = narr[i + 2];
            let nx = mat[0] * x + mat[4] * y + mat[8] * z;
            let ny = mat[1] * x + mat[5] * y + mat[9] * z;
            let nz = mat[2] * x + mat[6] * y + mat[10] * z;
            const len = Math.hypot(nx, ny, nz) || 1;
            narr[i] = nx / len;
            narr[i + 1] = ny / len;
            narr[i + 2] = nz / len;
          }
          norm.setArray(narr);
        }
      }
      node.setTranslation([0, 0, 0]);
      node.setRotation([0, 0, 0, 1]);
      node.setScale([1, 1, 1]);
    }
  }

  if (!Number.isFinite(minX)) return [1, 1, 1];
  const cx = (minX + maxX) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const dy = minY;

  for (const mesh of root.listMeshes()) {
    for (const prim of mesh.listPrimitives()) {
      const pos = prim.getAttribute('POSITION');
      if (!pos) continue;
      const arr = pos.getArray();
      for (let i = 0; i < arr.length; i += 3) {
        arr[i] -= cx;
        arr[i + 1] -= dy;
        arr[i + 2] -= cz;
      }
      pos.setArray(arr);
    }
  }

  return [
    +(maxX - minX).toFixed(4),
    +(maxY - minY).toFixed(4),
    +(maxZ - minZ).toFixed(4),
  ];
}

async function downloadPolyHavenGltf(slug) {
  const metaPath = path.join(CACHE_DIR, 'ph-meta', `${slug}.json`);
  const files = await fetchJson(`https://api.polyhaven.com/files/${slug}`, metaPath);
  const gltfEntry = files?.gltf?.['1k']?.gltf ?? files?.gltf?.['2k']?.gltf;
  if (!gltfEntry) throw new Error(`Poly Haven model ${slug} has no gltf entry`);

  const modelDir = path.join(CACHE_DIR, 'ph-models', slug);
  fs.mkdirSync(modelDir, { recursive: true });
  const gltfPath = path.join(modelDir, `${slug}.gltf`);
  await fetchBuffer(gltfEntry.url, gltfPath);

  const includes = gltfEntry.include || {};
  await Promise.all(
    Object.entries(includes).map(([rel, info]) => {
      const target = path.join(modelDir, rel);
      return fetchBuffer(info.url, target);
    })
  );
  return gltfPath;
}

async function processModels(io, mintBySlug, manifest) {
  console.log(`\n=== Processing ${MODEL_SPECS.length} CC0 3D Models ===`);
  let totalRawBytes = 0;
  let totalOptBytes = 0;
  let totalRawTris = 0;
  let totalOptTris = 0;

  for (const spec of MODEL_SPECS) {
    const outPath = path.join(MODELS_OUT, `${spec.id}.glb`);
    let inputPath;
    let licenseUrl;

    if (spec.source === 'mint') {
      const entry = mintBySlug.get(spec.slug);
      if (!entry) throw new Error(`Mint slug not found: ${spec.slug}`);
      inputPath = path.join(CACHE_DIR, 'mint-models', `${spec.slug}.glb`);
      await fetchBuffer(entry.glbUrl, inputPath);
      licenseUrl = 'https://github.com/mintdotgg/free-3d-models (CC0 1.0)';
    } else {
      inputPath = await downloadPolyHavenGltf(spec.slug);
      licenseUrl = `https://polyhaven.com/a/${spec.slug} (CC0 1.0)`;
    }

    const rawBytes = fs.statSync(inputPath).size;
    const doc = await io.read(inputPath);
    const rawTris = countTriangles(doc);

    await doc.transform(
      flatten(),
      join({ keepNamed: false }),
      weld({ tolerance: 0.0005 }),
      simplify({
        simplifier: MeshoptSimplifier,
        ratio: spec.simplifyRatio,
        error: spec.simplifyError ?? 0.05,
        lockBorder: false,
      }),
      dedup(),
      prune(),
      textureCompress({
        encoder: sharp,
        targetFormat: 'webp',
        resize: [spec.texSize, spec.texSize],
        quality: 82,
      })
    );

    const dims = normalizeDocumentBounds(doc);
    const optTris = countTriangles(doc);

    await io.write(outPath, doc);
    const optBytes = fs.statSync(outPath).size;

    totalRawBytes += rawBytes;
    totalOptBytes += optBytes;
    totalRawTris += rawTris;
    totalOptTris += optTris;

    manifest.models[spec.id] = {
      path: `./assets/models/${spec.id}.glb`,
      source: spec.source,
      slug: spec.slug,
      category: spec.category,
      license: 'CC0-1.0',
      sourceUrl: licenseUrl,
      dims,
      rawTris,
      optTris,
      rawKB: Math.round(rawBytes / 1024),
      optKB: Math.round(optBytes / 1024),
    };

    console.log(
      `  ✓ ${spec.id.padEnd(20)} | ${String(rawTris).padStart(6)} -> ${String(optTris).padStart(5)} tris | ${String(Math.round(rawBytes / 1024)).padStart(5)}KB -> ${String(Math.round(optBytes / 1024)).padStart(4)}KB | dims=[${dims.join(', ')}]`
    );
  }

  console.log(
    `Models subtotal: ${totalRawTris.toLocaleString()} -> ${totalOptTris.toLocaleString()} tris | ${(totalRawBytes / 1048576).toFixed(2)}MB -> ${(totalOptBytes / 1048576).toFixed(2)}MB`
  );
}

async function processPbrTextures(manifest) {
  console.log(`\n=== Processing ${PBR_TEXTURE_SPECS.length} Poly Haven CC0 PBR Texture Sets ===`);
  let totalBytes = 0;

  for (const spec of PBR_TEXTURE_SPECS) {
    const metaPath = path.join(CACHE_DIR, 'ph-meta', `tex_${spec.slug}.json`);
    const files = await fetchJson(`https://api.polyhaven.com/files/${spec.slug}`, metaPath);
    const pickUrl = (key) =>
      files?.[key]?.['1k']?.jpg?.url ||
      files?.[key]?.['1k']?.png?.url ||
      files?.[key]?.['2k']?.jpg?.url ||
      null;

    const diffUrl = pickUrl('Diffuse');
    const norUrl = pickUrl('nor_gl');
    const armUrl = pickUrl('arm');

    if (!diffUrl || !norUrl || !armUrl) {
      console.warn(`  ! Skipping incomplete PBR texture ${spec.slug}:`, { diff: !!diffUrl, nor: !!norUrl, arm: !!armUrl });
      continue;
    }

    const channels = [
      { key: 'diff', url: diffUrl, quality: 84 },
      { key: 'nor', url: norUrl, quality: 90 },
      { key: 'arm', url: armUrl, quality: 82 },
    ];

    const entry = {
      source: 'polyhaven',
      slug: spec.slug,
      license: 'CC0-1.0',
      sourceUrl: `https://polyhaven.com/a/${spec.slug}`,
    };

    let setBytes = 0;
    for (const ch of channels) {
      const ext = ch.url.endsWith('.png') ? 'png' : 'jpg';
      const cacheFile = path.join(CACHE_DIR, 'ph-tex', `${spec.slug}_${ch.key}.${ext}`);
      const rawBuf = await fetchBuffer(ch.url, cacheFile);
      const outFile = path.join(TEX_OUT, `${spec.id}_${ch.key}.webp`);
      await sharp(rawBuf)
        .resize(spec.size, spec.size, { fit: 'cover' })
        .webp({ quality: ch.quality })
        .toFile(outFile);
      const sz = fs.statSync(outFile).size;
      setBytes += sz;
      totalBytes += sz;
      entry[ch.key] = `./assets/textures/${spec.id}_${ch.key}.webp`;
    }

    manifest.textures[spec.id] = entry;
    console.log(`  ✓ ${spec.id.padEnd(18)} (${spec.slug.padEnd(22)}) | ${spec.size}px diff+nor+arm = ${Math.round(setBytes / 1024)}KB`);
  }

  console.log(`PBR Textures subtotal: ${(totalBytes / 1048576).toFixed(2)}MB`);
}

async function processHdris(manifest) {
  console.log(`\n=== Processing ${HDRI_SPECS.length} Poly Haven CC0 HDRIs ===`);
  for (const spec of HDRI_SPECS) {
    const metaPath = path.join(CACHE_DIR, 'ph-meta', `hdri_${spec.slug}.json`);
    const files = await fetchJson(`https://api.polyhaven.com/files/${spec.slug}`, metaPath);
    const hdrUrl = files?.hdri?.['1k']?.hdr?.url;
    if (!hdrUrl) throw new Error(`Missing 1k HDR for ${spec.slug}`);
    const cacheFile = path.join(CACHE_DIR, 'ph-hdri', `${spec.slug}_1k.hdr`);
    const buf = await fetchBuffer(hdrUrl, cacheFile);
    const outFile = path.join(HDRI_OUT, `${spec.id}.hdr`);
    fs.writeFileSync(outFile, buf);
    manifest.hdris[spec.id] = {
      path: `./assets/hdri/${spec.id}.hdr`,
      source: 'polyhaven',
      slug: spec.slug,
      license: 'CC0-1.0',
      sourceUrl: `https://polyhaven.com/a/${spec.slug}`,
      sizeKB: Math.round(buf.length / 1024),
    };
    console.log(`  ✓ ${spec.id.padEnd(14)} (${spec.slug}) = ${Math.round(buf.length / 1024)}KB`);
  }
}

function writeLicenseDoc(manifest) {
  const lines = [
    '# Third-Party 3D Assets, PBR Textures & HDRI Licenses',
    '',
    'All external 3D models, PBR texture maps, and HDRI sky/environment maps integrated into **Tux Gun** are released under **CC0 1.0 Universal (Public Domain Dedication)**, allowing unrestricted commercial and non-commercial use, modification, optimization, and redistribution.',
    '',
    '## 3D Models (Optimized GLB)',
    '| Asset ID | Source | Original Slug | License | Triangles (Raw -> Opt) | Size (Opt) |',
    '| --- | --- | --- | --- | --- | --- |',
  ];
  for (const [id, m] of Object.entries(manifest.models)) {
    lines.push(`| \`${id}\` | ${m.source} | ${m.slug} | ${m.license} | ${m.rawTris} -> ${m.optTris} | ${m.optKB} KB |`);
  }
  lines.push('', '## PBR Texture Sets (Albedo + Normal + ORM)', '| Texture ID | Source | Original Slug | License |', '| --- | --- | --- | --- |');
  for (const [id, t] of Object.entries(manifest.textures)) {
    lines.push(`| \`${id}\` | ${t.source} | ${t.slug} | ${t.license} |`);
  }
  lines.push('', '## HDRI Environment Maps', '| HDRI ID | Source | Original Slug | License | Size |', '| --- | --- | --- | --- | --- |');
  for (const [id, h] of Object.entries(manifest.hdris)) {
    lines.push(`| \`${id}\` | ${h.source} | ${h.slug} | ${h.license} | ${h.sizeKB} KB |`);
  }
  fs.writeFileSync(path.join(OUT_DIR, 'LICENSES.md'), lines.join('\n') + '\n');
}

async function main() {
  await MeshoptSimplifier.ready;
  const io = new NodeIO().registerExtensions(ALL_EXTENSIONS);
  const mintCatalog = await fetchJson(
    MINT_CATALOG_URL,
    path.join(CACHE_DIR, 'mint_catalog.json')
  );
  const mintBySlug = new Map(mintCatalog.map((item) => [item.slug, item]));

  const manifest = {
    generatedAt: new Date().toISOString(),
    models: {},
    textures: {},
    hdris: {},
  };

  await processModels(io, mintBySlug, manifest);
  await import("./build-world-lod.mjs");
  await processPbrTextures(manifest);
  await processHdris(manifest);

  fs.writeFileSync(path.join(OUT_DIR, 'manifest.json'), JSON.stringify(manifest, null, 2));
  writeLicenseDoc(manifest);
  console.log('\n✓ Asset pipeline complete! Manifest written to public/assets/manifest.json');
}

main().catch((err) => {
  console.error('Asset pipeline failed:', err);
  process.exit(1);
});
