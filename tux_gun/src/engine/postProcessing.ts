import * as THREE from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import type { MapId, QualityPreset } from '../types';

const BLUR_DIR_X = new THREE.Vector2(1, 0);
const BLUR_DIR_Y = new THREE.Vector2(0, 1);

/**
 * Commercial filmic finish pass:
 * - Optional half-res HDR bloom composited directly in linear space (avoids a 2nd MSAA resolve)
 * - Perceptual-space edge AA on Medium preset (smooths dark/mid silhouettes without blurring snow)
 * - Subtle atmospheric split-toning in linear HDR
 * - Exact Khronos PBR Neutral Tone Mapping (matches Three.js r172 THREE.NeutralToneMapping)
 * - Exact IEC 61966-2-1 linear -> sRGB encoding + subtle perceptual polish + dither against sky banding
 */
const FilmicGradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    tBloom: { value: null as THREE.Texture | null },
    uTexel: { value: new THREE.Vector2() },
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
    #ifdef USE_BLOOM
      uniform sampler2D tBloom;
    #endif
    uniform vec2 uTexel;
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

    float perceptualLuma(vec3 rgb) {
      float l = max(dot(rgb * uExposure, vec3(0.2126, 0.7152, 0.0722)), 0.0);
      return sqrt(l / (1.0 + l));
    }

    void main() {
      vec4 texel = texture2D(tDiffuse, vUv);
      // On Medium resolve high-contrast stair-steps in perceptual luma space,
      // catching dark/mid silhouettes while leaving flat sunlit snow crisp.
      #ifdef EDGE_FILTER
        float n = perceptualLuma(texture2D(tDiffuse, vUv + vec2(0.0, uTexel.y)).rgb);
        float s = perceptualLuma(texture2D(tDiffuse, vUv - vec2(0.0, uTexel.y)).rgb);
        float e = perceptualLuma(texture2D(tDiffuse, vUv + vec2(uTexel.x, 0.0)).rgb);
        float w = perceptualLuma(texture2D(tDiffuse, vUv - vec2(uTexel.x, 0.0)).rgb);
        vec2 tangent = vec2(n - s, w - e);
        float strength = length(tangent);
        if (strength > 0.045) {
          vec2 offset = tangent * (0.65 / strength) * uTexel;
          vec3 pair = texture2D(tDiffuse, vUv + offset).rgb + texture2D(tDiffuse, vUv - offset).rgb;
          texel.rgb = mix(texel.rgb, pair * 0.5, 0.58 * smoothstep(0.045, 0.22, strength));
        }
      #endif
      vec3 col = max(texel.rgb, vec3(0.0));
      #ifdef USE_BLOOM
        col += max(texture2D(tBloom, vUv).rgb, vec3(0.0));
      #endif
      col *= uExposure;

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
 * Single-Target Tiered Post-Processing Pipeline (no EffectComposer ping-pong duplication):
 * - high: Single WebGL2 4x MSAA HalfFloat HDR target + half-res selective HDR bloom
 *         composited directly in FilmicGradeShader (halves VRAM & eliminates 2nd MSAA resolve)
 * - medium: Single-sample HalfFloat HDR target with perceptual edge AA folded into grade pass
 * - low / potato: Zero-overhead direct forward rendering (renderer.render)
 */
export class PostProcessPipeline {
  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private renderTarget: THREE.WebGLRenderTarget | null = null;
  private bloomPass: UnrealBloomPass | null = null;
  private gradeMaterial: THREE.ShaderMaterial | null = null;
  private gradeQuad: FullScreenQuad | null = null;
  private oldClearColor = new THREE.Color();
  private enabled = false;
  lastSceneCalls = 0;
  lastSceneTriangles = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.PerspectiveCamera) {
    this.renderer = renderer;
    this.scene = scene;
    this.camera = camera;
  }

  configure(quality: QualityPreset, mapId: MapId, width: number, height: number): void {
    const shouldEnable = (quality === 'high' || quality === 'medium')
      && this.renderer.extensions.has('EXT_color_buffer_float');
    if (!shouldEnable) {
      this.disposePipeline();
      this.enabled = false;
      this.renderer.toneMapping = THREE.NeutralToneMapping;
      this.renderer.toneMappingExposure = mapId === 'iron_basin' ? 0.98 : 0.97;
      return;
    }

    const w = Math.max(1, Math.floor(width));
    const h = Math.max(1, Math.floor(height));
    const dpr = this.renderer.getPixelRatio();
    const samples = quality === 'high' ? Math.min(4, this.renderer.capabilities.maxSamples) : 0;
    const useBloom = quality === 'high';

    // Rebuild single HDR target & passes only when sample count or bloom mode changes
    if (!this.renderTarget || this.renderTarget.samples !== samples || Boolean(this.bloomPass) !== useBloom) {
      this.disposePipeline();
      const rtW = Math.max(1, Math.floor(w * dpr));
      const rtH = Math.max(1, Math.floor(h * dpr));
      this.renderTarget = new THREE.WebGLRenderTarget(rtW, rtH, {
        type: THREE.HalfFloatType,
        samples,
      });

      const defines: Record<string, number> = {};
      if (useBloom) {
        const bloom = new UnrealBloomPass(
          new THREE.Vector2(Math.max(32, Math.floor(rtW / 2)), Math.max(32, Math.floor(rtH / 2))),
          0.16,
          0.45,
          1.75
        );
        for (const target of [bloom.renderTargetBright, ...bloom.renderTargetsHorizontal, ...bloom.renderTargetsVertical]) {
          target.depthBuffer = false;
        }
        this.bloomPass = bloom;
        defines.USE_BLOOM = 1;
      } else {
        defines.EDGE_FILTER = 1;
      }

      const gradeMat = new THREE.ShaderMaterial({
        uniforms: THREE.UniformsUtils.clone(FilmicGradeShader.uniforms),
        vertexShader: FilmicGradeShader.vertexShader,
        fragmentShader: FilmicGradeShader.fragmentShader,
        defines,
        depthTest: false,
        depthWrite: false,
      });
      this.gradeMaterial = gradeMat;
      this.gradeQuad = new FullScreenQuad(gradeMat);
    }

    this.enabled = true;
    this.resize(w, h);

    // Tone mapping happens once in FilmicGradeShader (in linear HDR space before sRGB encode!)
    this.renderer.toneMapping = THREE.NoToneMapping;
    this.applyMapGrade(mapId);
  }

  applyMapGrade(mapId: MapId): void {
    if (!this.gradeMaterial) {
      this.renderer.toneMappingExposure = mapId === 'iron_basin' ? 0.98 : 0.97;
      return;
    }
    const u = this.gradeMaterial.uniforms;
    if (mapId === 'iron_basin') {
      u.uExposure.value = 0.98;
      u.uSaturation.value = 0.94;
      u.uContrast.value = 1.0;
      u.uVignette.value = 0.07;
      (u.uTintShadows.value as THREE.Vector3).set(0.99, 0.995, 1.02);
      (u.uTintHighlights.value as THREE.Vector3).set(1.01, 1.0, 0.988);
    } else {
      u.uExposure.value = 0.97;
      u.uSaturation.value = 0.97;
      u.uContrast.value = 1.0;
      u.uVignette.value = 0.07;
      (u.uTintShadows.value as THREE.Vector3).set(0.988, 0.996, 1.02);
      (u.uTintHighlights.value as THREE.Vector3).set(1.012, 1.0, 0.988);
    }
  }

  resize(width: number, height: number): void {
    if (!this.enabled || !this.renderTarget) return;
    const dpr = this.renderer.getPixelRatio();
    const rtW = Math.max(1, Math.floor(Math.max(1, Math.floor(width)) * dpr));
    const rtH = Math.max(1, Math.floor(Math.max(1, Math.floor(height)) * dpr));
    if (this.renderTarget.width !== rtW || this.renderTarget.height !== rtH) {
      this.renderTarget.setSize(rtW, rtH);
    }
    if (this.bloomPass) {
      this.bloomPass.setSize(Math.max(32, Math.floor(rtW / 2)), Math.max(32, Math.floor(rtH / 2)));
    }
    if (this.gradeMaterial) {
      this.gradeMaterial.uniforms.uTexel.value.set(1 / rtW, 1 / rtH);
    }
  }

  private renderBloomExtractAndBlur(sceneTex: THREE.Texture): THREE.Texture {
    const bloom = this.bloomPass!;
    const renderer = this.renderer;
    renderer.getClearColor(this.oldClearColor);
    const oldClearAlpha = renderer.getClearAlpha();
    const oldAutoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setClearColor(bloom.clearColor, 0);

    // 1. Bright-pass extract (reads already-resolved sceneTex once)
    const highPass = bloom.highPassUniforms as Record<string, THREE.IUniform>;
    highPass['tDiffuse'].value = sceneTex;
    highPass['luminosityThreshold'].value = bloom.threshold;
    bloom.fsQuad.material = bloom.materialHighPassFilter;
    renderer.setRenderTarget(bloom.renderTargetBright);
    renderer.clear();
    bloom.fsQuad.render(renderer);

    // 2. Progressive separable mip blur
    let inputTarget = bloom.renderTargetBright;
    for (let i = 0; i < bloom.nMips; i++) {
      const blurMat = bloom.separableBlurMaterials[i];
      bloom.fsQuad.material = blurMat;
      blurMat.uniforms['colorTexture'].value = inputTarget.texture;
      blurMat.uniforms['direction'].value = BLUR_DIR_X;
      renderer.setRenderTarget(bloom.renderTargetsHorizontal[i]);
      renderer.clear();
      bloom.fsQuad.render(renderer);

      blurMat.uniforms['colorTexture'].value = bloom.renderTargetsHorizontal[i].texture;
      blurMat.uniforms['direction'].value = BLUR_DIR_Y;
      renderer.setRenderTarget(bloom.renderTargetsVertical[i]);
      renderer.clear();
      bloom.fsQuad.render(renderer);

      inputTarget = bloom.renderTargetsVertical[i];
    }

    // 3. Composite blur mips into horizontal[0] (NEVER writes back to MSAA scene RT!)
    bloom.fsQuad.material = bloom.compositeMaterial;
    bloom.compositeMaterial.uniforms['bloomStrength'].value = bloom.strength;
    bloom.compositeMaterial.uniforms['bloomRadius'].value = bloom.radius;
    bloom.compositeMaterial.uniforms['bloomTintColors'].value = bloom.bloomTintColors;
    renderer.setRenderTarget(bloom.renderTargetsHorizontal[0]);
    renderer.clear();
    bloom.fsQuad.render(renderer);

    renderer.setClearColor(this.oldClearColor, oldClearAlpha);
    renderer.autoClear = oldAutoClear;
    return bloom.renderTargetsHorizontal[0].texture;
  }

  render(): void {
    if (this.enabled && this.renderTarget && this.gradeMaterial && this.gradeQuad) {
      const renderer = this.renderer;
      renderer.setRenderTarget(this.renderTarget);
      renderer.clear();
      renderer.render(this.scene, this.camera);
      this.lastSceneCalls = renderer.info.render.calls;
      this.lastSceneTriangles = renderer.info.render.triangles;

      if (this.bloomPass) {
        this.gradeMaterial.uniforms.tBloom.value = this.renderBloomExtractAndBlur(this.renderTarget.texture);
      }

      this.gradeMaterial.uniforms.tDiffuse.value = this.renderTarget.texture;
      renderer.setRenderTarget(null);
      this.gradeQuad.render(renderer);
    } else {
      this.renderer.render(this.scene, this.camera);
      this.lastSceneCalls = this.renderer.info.render.calls;
      this.lastSceneTriangles = this.renderer.info.render.triangles;
    }
  }

  get isActive(): boolean {
    return this.enabled;
  }

  private disposePipeline(): void {
    if (this.bloomPass) {
      this.bloomPass.materialHighPassFilter.dispose();
      this.bloomPass.dispose();
      this.bloomPass = null;
    }
    if (this.renderTarget) {
      this.renderTarget.dispose();
      this.renderTarget = null;
    }
    if (this.gradeQuad) {
      this.gradeQuad.dispose();
      this.gradeQuad = null;
    }
    if (this.gradeMaterial) {
      this.gradeMaterial.dispose();
      this.gradeMaterial = null;
    }
  }

  dispose(): void {
    this.disposePipeline();
  }
}
