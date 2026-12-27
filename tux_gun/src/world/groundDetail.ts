import * as THREE from 'three';
import type { CollisionWorld } from '../engine/collision';

// Bake soft contact darkening once per map. One mipmapped R8 texture covers
// both the terrain and paved aprons, including presets without shadow maps.
export function bakeGroundShade(world: CollisionWorld): THREE.DataTexture {
  const size = 1024;
  const scale = size / (2 * world.terrain.halfSize);
  const pixels = new Uint8Array(size * size).fill(255);
  function stamp(x: number, z: number, rx: number, rz: number, blur: number, round: boolean) {
    const cx = x * scale + size / 2 - 0.5;
    const cz = z * scale + size / 2 - 0.5;
    const w = (rx + blur) * scale;
    const h = (rz + blur) * scale;
    for (let j = Math.max(0, Math.ceil(cz - h)); j <= Math.min(size - 1, cz + h); j++) {
      for (let i = Math.max(0, Math.ceil(cx - w)); i <= Math.min(size - 1, cx + w); i++) {
        const dx = Math.abs(i - cx) / scale;
        const dz = Math.abs(j - cz) / scale;
        const distance = round
          ? (Math.sqrt((dx / rx) ** 2 + (dz / rz) ** 2) - 1) * Math.min(rx, rz)
          : Math.sqrt(Math.max(0, dx - rx) ** 2 + Math.max(0, dz - rz) ** 2);
        const weight = Math.max(0, 1 - Math.max(0, distance) / blur);
        const index = j * size + i;
        pixels[index] = Math.min(pixels[index], 255 - 150 * weight * weight);
      }
    }
  }
  for (const b of world.boxes) {
    const x = (b.minX + b.maxX) * 0.5;
    const z = (b.minZ + b.maxZ) * 0.5;
    // Don't bake destructibles, elevated walkways, roofs or trim into the floor.
    if (b.tag || b.minY > world.terrain.getHeight(x, z) + 0.9 || b.maxY - b.minY < 0.5) continue;
    stamp(x, z, (b.maxX - b.minX) * 0.5, (b.maxZ - b.minZ) * 0.5, 1.35, false);
  }
  for (const c of world.cylinders) {
    if (!c.tag && c.minY < world.terrain.getHeight(c.x, c.z) + 0.7) {
      stamp(c.x, c.z, c.radius, c.radius, c.surface === 'wood' ? 2.4 : 1.2, true);
    }
  }
  for (const e of world.ellipsoids) stamp(e.cx, e.cz, e.rx, e.rz, 1.7, true);
  const texture = new THREE.DataTexture(pixels, size, size, THREE.RedFormat);
  texture.generateMipmaps = true;
  texture.minFilter = THREE.LinearMipmapLinearFilter;
  texture.magFilter = THREE.LinearFilter;
  texture.needsUpdate = true;
  return texture;
}

export function dressGround(
  world: CollisionWorld,
  terrain: THREE.Material,
  pavement: THREE.Material
): () => void {
  const shade = bakeGroundShade(world);
  const desert = world.terrain.mapId === 'iron_basin';
  const span = (world.terrain.halfSize * 2).toFixed(1);
  for (const material of [terrain, pavement]) {
    const compile = material.onBeforeCompile;
    const cacheKey = material.customProgramCacheKey();
    const paved = material === pavement;
    material.customProgramCacheKey = () => cacheKey + '_shade_' + span + '_' + paved;
    material.onBeforeCompile = function (shader, renderer) {
      compile.call(this, shader, renderer);
      shader.uniforms.uContact = { value: shade };
      shader.vertexShader = 'varying vec2 vGround;\n' + shader.vertexShader.replace(
        '#include <begin_vertex>', '#include <begin_vertex>\n vGround = position.xz;'
      );
      shader.fragmentShader = 'uniform sampler2D uContact; varying vec2 vGround;\n' + shader.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        ${paved ? pavementPaint(desert) : ''}
        float contact = texture2D(uContact, vGround / ${span} + 0.5).r;
        // The pier footprints belong to the canyon floor, not the elevated deck.
        diffuseColor.rgb *= ${paved && desert ? 'mix(contact, 1.0, viaduct)' : 'contact'};`
      );
    };
  }
  return () => shade.dispose();
}

// Analytic, anti-aliased road paint on the flat HQ aprons and the viaduct.
// Coordinates are in metres. Asphalt variation shows through the faded paint.
function pavementPaint(desert: boolean): string {
  return `
    vec2 p = abs(vGround);
    vec2 aa = max(fwidth(vGround), vec2(0.005));
    float yard = step(${desert ? '135.0' : '83.0'}, p.y);
    float edge = abs(p.x - ${desert ? '6.8' : '4.6'});
    float stripe = 1.0 - smoothstep(0.07, 0.07 + aa.x, edge);
    float dash = (1.0 - smoothstep(0.11, 0.11 + aa.x, p.x)) *
                 (1.0 - smoothstep(1.2, 1.2 + aa.y, abs(mod(p.y, 5.0) - 2.5)));
    float bar = (1.0 - smoothstep(0.18, 0.18 + aa.y, abs(p.y - ${desert ? '138.0' : '85.0'}))) *
                step(${desert ? '7.5' : '5.2'}, p.x);
    float worn = clamp(0.24 + dot(diffuseColor.rgb, vec3(1.1)), 0.28, 0.84);
    float fade = 1.0 - smoothstep(0.07, 0.36, max(aa.x, aa.y));
    float viaduct = ${desert ? 'step(p.y, 17.0) * step(p.x, 9.4)' : '0.0'};
    float paint = max(stripe, max(dash, bar)) * max(yard, viaduct);
    vec3 baseGrey = vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1)));
    diffuseColor.rgb = mix(diffuseColor.rgb, baseGrey * vec3(0.97, 1.07, 1.19), ${desert ? '0.46' : '0.86'}) + vec3(0.038);
    diffuseColor.rgb = mix(diffuseColor.rgb, mix(vec3(0.78, 0.82, 0.81), vec3(0.98, 0.59, 0.09), stripe), worn * fade * paint);
  `;
}
