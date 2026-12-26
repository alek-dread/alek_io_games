import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';
import type { MapId, QualityPreset } from '../types';

/**
 * Commercial filmic finish pass:
 * - Subtle atmospheric split-toning in linear HDR
 * - Exact Khronos PBR Neutral Tone Mapping (matches Three.js r172 THREE.NeutralToneMapping:
 *   accurate natural colors without ACES hue-skew or AgX grey veil, smooth highlight roll-off, rich shadow detail)
 * - Exact IEC 61966-2-1 linear -> sRGB encoding + subtle perceptual polish + dither against sky banding
 */
const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null },
    uExposure: { value: 0.90 },
    uSaturation: { value: 1.0 },
    uContrast: { value: 1.0 },
    uVignette: { value: 0.08 },
    uTintShadows: { value: new THREE.Vector3(0.985, 0.995, 1.02) },
    uTintHighlights: { value: new THREE.Vector3(1.015, 1.0, 0.985) },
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

    // Exact Khronos PBR Neutral Tone Mapping (identical to Three.js THREE.NeutralToneMapping)
    vec3 neutralToneMapping(vec3 color) {
      const float StartCompression = 0.8 - 0.04;
      const float Desaturation = 0.15;
      float x = min(color.r, min(color.g, color.b));
      float offset = x < 0.08 ? x - 6.25 * x * x : 0.04;
      color -= offset;
      float peak = max(color.r, max(color.g, color.b));
      if (peak < StartCompression) return max(color, vec3(0.0));
      float d = 1.0 - StartCompression;
      float newPeak = 1.0 - d * d / (peak + d - StartCompression);
      color *= newPeak / peak;
      float g = 1.0 - 1.0 / (Desaturation * (peak - newPeak) + 1.0);
      return mix(color, vec3(newPeak), g);
    }

    vec3 linearToSRGB(vec3 c) {
      vec3 lo = c * 12.92;
      vec3 hi = 1.055 * pow(max(c, vec3(0.0)), vec3(1.0 / 2.4)) - 0.055;
      return mix(lo, hi, step(vec3(0.0031308), c));
    }

    float ditherHash(vec2 p) {
      return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453) - 0.5;
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      vec3 col = max(texel.rgb, vec3(0.0)) * uExposure;

      // Subtle split-toning in linear HDR before tone mapping
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      float hiMask = smoothstep(0.14, 0.95, lum);
      col *= mix(uTintShadows, uTintHighlights, hiMask);

      // Khronos PBR Neutral tone mapping (crisp colors, zero grey veil, smooth daylight highlights)
      col = neutralToneMapping(col);

      // Exact linear -> sRGB perceptual encoding
      col = linearToSRGB(clamp(col, 0.0, 1.0));

      // Gentle perceptual vibrance/saturation polish in sRGB space (never crushes shadows)
      float luma = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = mix(vec3(luma), col, uSaturation);
      if (abs(uContrast - 1.0) > 0.001) {
        col = clamp((col - 0.5) * uContrast + 0.5, 0.0, 1.0);
      }

      // Very subtle edge vignette (preserves center clarity & open daylight feel)
      vec2 centered = vUv - 0.5;
      float vig = 1.0 - dot(centered, centered) * uVignette * 1.35;
      col *= clamp(vig, 0.90, 1.0);

      // Tiny dither to prevent 8-bit sky gradient banding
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
      this.renderer.toneMapping = THREE.NeutralToneMapping;
      this.renderer.toneMappingExposure = mapId === 'iron_basin' ? 0.98 : 0.97;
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
      const bloomPass = new UnrealBloomPass(bloomRes, quality === 'high' ? 0.16 : 0.12, 0.45, 1.75);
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
        this.bloomPass.strength = quality === 'high' ? 0.16 : 0.12;
        this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
      }
    }

    // Tone mapping happens once in FilmicGradeShader (in linear HDR space before sRGB encode!)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.applyMapGrade(mapId);
    this.enabled = true;
  }

  applyMapGrade(mapId: MapId): void {
    if (!this.gradePass) {
      this.renderer.toneMappingExposure = mapId === 'iron_basin' ? 0.98 : 0.97;
      return;
    }
    const u = this.gradePass.uniforms;
    if (mapId === 'iron_basin') {
      // Natural sunlit arid daylight: airy brightness, warm golden earth, clear blue sky, detailed shadows
      u.uExposure.value = 0.98;
      u.uSaturation.value = 0.94;
      u.uContrast.value = 1.0;
      u.uVignette.value = 0.07;
      (u.uTintShadows.value as THREE.Vector3).set(0.99, 0.995, 1.02);
      (u.uTintHighlights.value as THREE.Vector3).set(1.01, 1.0, 0.988);
    } else {
      // Crisp, luminous alpine winter daylight: clean sunlit snow, sky-filled shadows, fresh natural color
      u.uExposure.value = 0.97;
      u.uSaturation.value = 0.97;
      u.uContrast.value = 1.0;
      u.uVignette.value = 0.07;
      (u.uTintShadows.value as THREE.Vector3).set(0.988, 0.996, 1.02);
      (u.uTintHighlights.value as THREE.Vector3).set(1.012, 1.0, 0.988);
    }
  }

  resize(width: number, height: number): void {
    if (!this.enabled || !this.composer) return;
    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    if (this.bloomPass) {
      // Explicitly keep UnrealBloomPass at DPR-independent half resolution (prevents 4x-9x fillrate spike on resize!)
      this.bloomPass.setSize(Math.max(1, Math.floor(w * 0.5)), Math.max(1, Math.floor(h * 0.5)));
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
    if (this.gradePass) {
      this.gradePass.dispose();
      this.gradePass = null;
    }
    if (this.composer) {
      this.composer.dispose();
      this.composer = null;
    }
  }

  dispose(): void {
    this.disposeComposer();
  }
}
