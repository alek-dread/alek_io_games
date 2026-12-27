import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { AssetBank, type LoadedModelAsset } from '../src/engine/assetLoader';
import { CollisionWorld } from '../src/engine/collision';
import { attachWorldLods } from '../src/engine/worldLod';
import { buildDesertSkyAndMesas, buildSkyAndMountains, IRON_BASIN_TERRAIN } from '../src/engine/terrain';
import { bakeGroundShade, dressGround } from '../src/world/groundDetail';
import { InstancedPropCollector } from '../src/world/pbrWorldMaterials';

function createProps() {
  const bank = new AssetBank();
  const geometry = new THREE.BoxGeometry();
  const model: LoadedModelAsset = {
    id: 'snow_spruce',
    scene: new THREE.Group(),
    parts: [{ geometry, material: new THREE.MeshStandardMaterial() }],
    dims: new THREE.Vector3(1, 1, 1),
    box: new THREE.Box3(),
  };
  bank.models.set(model.id, model);
  function load(indices: number[]) {
    attachWorldLods(bank.models, new Uint16Array([
      model.id.length, ...Array.from(model.id, ch => ch.charCodeAt(0)),
      geometry.attributes.position.count, geometry.index!.count, indices.length, ...indices,
    ]));
  }
  return { bank, model, load };
}

describe('World rendering', () => {
  it('shares original attributes, falls back on invalid LODs and releases both index buffers', () => {
    const { bank, model, load } = createProps();
    const part = model.parts[0];
    load([0, 1, 65535]);
    expect(part.lod).toBeUndefined();
    load([0, 1, 2]);
    expect(part.lod!.attributes.position).toBe(part.geometry.attributes.position);
    expect(part.lod!.index!.count).toBe(3);
    let disposed = 0;
    part.geometry.addEventListener('dispose', () => disposed++);
    part.lod!.addEventListener('dispose', () => disposed++);
    bank.dispose();
    expect(disposed).toBe(2);
  });

  it('compacts tints with matrices, respects zoom, and skips uploads when the camera is stationary', () => {
    const { bank, model, load } = createProps();
    load([0, 1, 2]);
    const props = new InstancedPropCollector(bank);
    const group = new THREE.Group();
    props.addFitted(model.id, 0, 0, 8, 1, 1, 1, 0, 0xff0000);
    props.addFitted(model.id, 0, 0, -8, 1, 1, 1, 0, 0x00ff00);
    props.addFitted(model.id, 0, 0, -42, 1, 1, 1, 0, 0x0000ff);
    const release: (() => void)[] = [];
    props.flush(group, false, [], release);
    const near = group.getObjectByName(model.id) as THREE.InstancedMesh;
    const far = group.getObjectByName(model.id + '_lod') as THREE.InstancedMesh;
    const camera = new THREE.PerspectiveCamera(76, 1.6, 0.1, 720);
    const tint = new THREE.Color();
    props.visibility.prepareView(camera, 'low');
    expect(near.count).toBe(1);
    expect(far.count).toBe(1);
    near.getColorAt(0, tint);
    expect(tint.getHex()).toBe(0x00ff00);
    far.getColorAt(0, tint);
    expect(tint.getHex()).toBe(0x0000ff);
    const version = near.instanceMatrix.version;
    props.visibility.prepareView(camera, 'low');
    expect(near.instanceMatrix.version).toBe(version);
    camera.zoom = 4;
    camera.updateProjectionMatrix();
    props.visibility.prepareView(camera, 'low');
    expect(near.count).toBe(2);
    expect(far.visible).toBe(false);
    camera.rotation.y = Math.PI;
    props.visibility.prepareView(camera, 'low');
    expect(near.count).toBe(1);
    near.getColorAt(0, tint);
    expect(tint.getHex()).toBe(0xff0000);
    release.forEach(fn => fn());
    bank.dispose();
  });

  it('places contact darkening beneath grounded shapes only', () => {
    const world = new CollisionWorld();
    world.addBox(0, 2, 0, 2, 2, 2, 'concrete');
    world.addBox(8, 8, 0, 2, 2, 2, 'concrete');
    const shade = bakeGroundShade(world);
    const samples = shade.image.data as Uint8Array;
    const center = 512 * 1024 + 512;
    expect(samples[center]).toBeLessThan(150);
    expect(samples[center + 6]).toBeGreaterThan(samples[center]);
    expect(samples[center + 32]).toBe(255);
    shade.dispose();
  });

  it('keeps pier shadows on the canyon floor and excludes them from the viaduct', () => {
    const world = new CollisionWorld(IRON_BASIN_TERRAIN);
    world.addBox(9.4, -0.25, 15.2, 2.2, 8.5, 3.2, 'concrete');
    const floor = new THREE.MeshStandardMaterial();
    const apron = new THREE.MeshStandardMaterial();
    const dispose = dressGround(world, floor, apron);
    const compile = (material: THREE.Material) => {
      const shader = { ...THREE.ShaderLib.standard, uniforms: {} } as THREE.WebGLProgramParametersWithUniforms;
      material.onBeforeCompile(shader, {} as THREE.WebGLRenderer);
      return shader;
    };
    const ground = compile(floor);
    const deck = compile(apron);
    const shade = ground.uniforms.uContact.value as THREE.DataTexture;
    const texel = (x: number) => Math.floor((x / 400 + 0.5) * 1024);
    expect((shade.image.data as Uint8Array)[texel(15) * 1024 + texel(9)]).toBeLessThan(150);
    expect(ground.fragmentShader).not.toContain('viaduct');
    expect(deck.fragmentShader).toContain('float viaduct = step(p.y, 17.0) * step(p.x, 9.4)');
    expect(deck.fragmentShader).toContain('mix(contact, 1.0, viaduct)');
    dispose();
  });

  it('welds both panorama seams so adjacent faces share vertex normals', () => {
    for (const group of [buildSkyAndMountains(), buildDesertSkyAndMesas()]) {
      const geometry = (group.children[1] as THREE.Mesh).geometry;
      const index = geometry.index!;
      const count = geometry.attributes.position.count;
      const bands = 7;
      // The last sector joins the first directly. No duplicate column at 2π.
      expect(index.getX(index.count - 1)).toBe(bands - 1);
      expect(index.getX(index.count - 3)).toBe(count - 1);
      const normal = new THREE.Vector3();
      for (let i = 0; i < bands; i++) {
        expect(normal.fromBufferAttribute(geometry.attributes.normal, i).length()).toBeCloseTo(1);
      }
    }
  });
});
