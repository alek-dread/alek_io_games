import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { MapId, QualityPreset } from '../types';

/**
 * Commercial filmic finish pass:
 * - Subtle atmospheric vignette
 * - Per-map cinematic color grading (crisp alpine cool-shadow/warm-sun OR sunlit arid amber contrast)
 * - ACES Filmic Tone Mapping + sRGB output encoding + subtle blue-noise-style dither to prevent sky banding!
 */
const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 1.04 },
    uSaturation: { value: 1.07 },
    uContrast: { value: 1.05 },
    uVignette: { value: 0.22 },
    uTintShadows: { value: new THREE.Vector3(0.95, 0.99, 1.05) },
    uTintHighlights: { value: new THREE.Vector3(1.03, 1.01, 0.96) },
  },
  vertexShader: `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: `
    uniform sampler2D tDiffuse;
    uniform float uExposure;
    uniform float uSaturation;
    uniform float uContrast;
    uniform float uVignette;
    uniform vec3 uTintShadows;
    uniform vec3 uTintHighlights;
    varying vec2 vUv;

    vec3 acesFilm(vec3 x) {
      const float a = 2.51;
      const float b = 0.03;
      const float c = 2.43;
      const float d = 0.59;
      const float e = 0.14;
      return clamp((x * (a * x + b)) / (x * (c * x + d) + e), 0.0, 1.0);
    }

    float ditherHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = texel.rgb * uExposure;

      // Subtle split-toning in linear HDR before ACES tone mapping
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.18, 1.15, lum);
      col *= mix(uTintShadows, uTintHighlights, hiMask);

      // ACES Filmic tone curve
      col = acesFilm(col);

      // Gentle contrast & vibrance polish
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);

      // Subtle cinematic edge vignette (keeps center crisp for FPS target readability!)
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 1.55;
      col *= clamp(vig, 0.80, 1.0);

      // Linear -> sRGB encoding + tiny dither against sky gradient banding
      col = pow(max(col, vec3(0.0)), vec3(1.0 / 2.2));
      col += ditherHash(gl_FragCoord.xy) / 255.0;

      gl_FragColor = vec4(clamp(col, 0.0, 1.0), texel.a);
    }
  `,
};

/**
 * Tiered Post-Processing Pipeline:
 * - high: WebGL2 4x MSAA HalfFloat HDR target + selective HDR UnrealBloomPass + Filmic Grade pass
 * - medium: WebGL2 2x MSAA HalfFloat HDR target + selective HDR UnrealBloomPass + Filmic Grade pass
 * - low / potato: Zero-overhead direct forward rendering (renderer.render)
 */
export class PostProcessPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer | null = null;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradePass: ShaderPass | null = null;
  private enabled = false;
  lastSceneCalls = 0;
  lastSceneTriangles = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  configure(quality: QualityPreset, mapId: MapId, width: number, height: number): void {
    const shouldEnable = quality === 'high' || quality === 'medium';
    if (!shouldEnable) {
      this.disposeComposer();
      this.enabled = false;
      this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
      this.renderer.toneMappingExposure = mapId === 'iron_basin' ? 0.90 : 0.86;
      return;
    }

    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = this.renderer.getPixelRatio();
    const samples = this.renderer.capabilities.isWebGL2 ? (quality === 'high' ? 4 : 2) : 0;

    // Rebuild composer if sample count or uninitialized
    if (!this.composer || !this.renderTarget || this.renderTarget.samples !== samples) {
      this.disposeComposer();
      const rt = new THREE.WebGLRenderTarget(Math.max(1, Math.floor(w * dpr)), Math.max(1, Math.floor(h * dpr)), {
        type: THREE.HalfFloatType,
        samples,
      });
      this.renderTarget = rt;

      const composer = new EffectComposer(this.renderer, rt);
      composer.setPixelRatio(dpr);
      composer.setSize(w, h);

      const renderPass = new RenderPass(this.scene, this.camera);
      // Capture accurate scene draw calls & triangles right after RenderPass before post-processing fullscreen quads!
      const origRender = renderPass.render.bind(renderPass);
      renderPass.render = (renderer, writeBuffer, readBuffer, deltaTime, maskActive) => {
        origRender(renderer, writeBuffer, readBuffer, deltaTime, maskActive);
        this.lastSceneCalls = renderer.info.render.calls;
        this.lastSceneTriangles = renderer.info.render.triangles;
      };

      // Strict HDR-only selective bloom (1.75): sunlit snow, trees & concrete NEVER bloom;
      // only emissive floodlights, glowing optics, tracers, muzzle flashes & fireballs glow softly!
      const bloomRes = new THREE.Vector2(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      const bloomPass = new UnrealBloomPass(bloomRes, quality === 'high' ? 0.20 : 0.14, 0.42, 1.75);
      const gradePass = new ShaderPass(FilmicGradeShader);

      composer.addPass(renderPass);
      composer.addPass(bloomPass);
      composer.addPass(gradePass);

      this.composer = composer;
      this.bloomPass = bloomPass;
      this.gradePass = gradePass;
    } else {
      this.composer.setPixelRatio(dpr);
      this.composer.setSize(w, h);
      if (this.bloomPass) {
        this.bloomPass.strength = quality === 'high' ? 0.20 : 0.14;
      }
    }

    // Tone mapping happens once in FilmicGradeShader (in linear HDR space before sRGB encode!)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.applyMapGrade(mapId);
    this.enabled = true;
  }

  applyMapGrade(mapId: MapId): void {
    if (!this.gradePass) return;
    const u = this.gradePass.uniforms;
    if (mapId === 'iron_basin') {
      // Balanced sunlit desert canyon look: rich ochre highlights + grounded readable shadows
      u.uExposure.value = 0.89;
      u.uSaturation.value = 1.07;
      u.uContrast.value = 1.03;
      u.uVignette.value = 0.15;
      (u.uTintShadows.value as THREE.Vector3).set(0.96, 0.98, 1.04);
      (u.uTintHighlights.value as THREE.Vector3).set(1.02, 1.0, 0.95);
    } else {
      // Crisp grounded alpine look: zero snow glare, readable weapon/asphalt shadows, sharp readability!
      u.uExposure.value = 0.86;
      u.uSaturation.value = 1.07;
      u.uContrast.value = 1.02;
      u.uVignette.value = 0.14;
      (u.uTintShadows.value as THREE.Vector3).set(0.94, 0.98, 1.05);
      (u.uTintHighlights.value as THREE.Vector3).set(1.01, 1.0, 0.97);
    }
  }

  resize(width: number, height: number): void {
    if (!this.enabled || !this.composer) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    if (this.bloomPass) {
      this.bloomPass.resolution.set(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
    }
  }

  render(): void {
    if (this.enabled && this.composer) {
      this.composer.render();
    } else {
      this.renderer.render(this.scene, this.camera);
      this.lastSceneCalls = this.renderer.info.render.calls;
      this.lastSceneTriangles = this.renderer.info.render.triangles;
    }
  }

  get isActive(): boolean {
    return this.enabled;
  }

  private disposeComposer(): void {
    if (this.bloomPass) {
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.renderTarget) {
      this.renderTarget.dispose();
      this.renderTarget = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
    this.gradePass = null;
  }

  dispose(): void {
    this.disposeComposer();
  }
}
