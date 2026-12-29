import * as THREE from 'three';

/**
 * Silky, luminous 3D Huygens-Fresnel Optical & Matter-Wave Interference Field Shader.
 * Renders smooth cylindrical wavefronts radiating from Slit 1 & Slit 2, forming luminous
 * constructive interference rays that terminate seamlessly into the glowing fringes on
 * the observation screen, and calm dark nodal lanes along destructive directions.
 *
 * In Quantum single-particle mode (`uPulseMode = 1`), displays a clean traveling Gaussian
 * probability wavepacket moving coherently through BOTH open slits before collapsing on the screen.
 */
export function createWavefieldMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x22ff66) },
      uSlit1Open: { value: 1.0 },
      uSlit2Open: { value: 1.0 },
      uSlitHalfSep: { value: 0.24 },
      uSlitWidth: { value: 0.08 },
      uFieldLength: { value: 3.6 },
      uFieldWidth: { value: 2.45 },
      uVisualK: { value: 20.0 },
      uCoherence: { value: 1.0 }, // Signed Gamma in [-1, 1] from exact physics engine
      uOpacity: { value: 0.85 },
      uPulseMode: { value: 0.0 }, // 0 = continuous wave, 1 = quantum wavepacket pulse
      uPulseZ: { value: 0.5 },
      uVerticalFade: { value: 0.0 }, // 0 for horizontal ribbon, 1 for vertical volumetric fan
    },
    vertexShader: /* glsl */ `
      uniform float uTime;
      uniform float uSlit1Open;
      uniform float uSlit2Open;
      uniform float uSlitHalfSep;
      uniform float uFieldLength;
      uniform float uFieldWidth;
      uniform float uVisualK;
      uniform float uCoherence;
      uniform float uPulseMode;
      uniform float uPulseZ;
      uniform float uVerticalFade;

      varying vec2 vUv;

      void main() {
        vUv = uv;
        vec3 displaced = position;

        // Subtle, silky surface undulation on the horizontal wave plane (never jagged spikes)
        if (uVerticalFade < 0.5) {
          float x = (uv.x - 0.5) * uFieldWidth;
          float z = max(0.06, uv.y * uFieldLength);
          float r1 = length(vec2(x + uSlitHalfSep, z));
          float r2 = length(vec2(x - uSlitHalfSep, z));
          float e1 = uSlit1Open / sqrt(r1 + 0.45);
          float e2 = uSlit2Open / sqrt(r2 + 0.45);
          float ph1 = uVisualK * r1 - uTime * 6.2;
          float ph2 = uVisualK * r2 - uTime * 6.2;

          float sgn = uCoherence >= 0.0 ? 1.0 : -1.0;
          float cohW = e1 * cos(ph1) + sgn * e2 * cos(ph2);
          float incW = sqrt(max(0.0, e1 * e1 + e2 * e2)) * cos(uVisualK * length(vec2(x, z)) - uTime * 6.2);
          float wave = mix(incW, cohW, abs(uCoherence));

          float pulseEnv = uPulseMode > 0.5 ? (0.15 + 0.85 * exp(-pow((uv.y - uPulseZ) * 4.2, 2.0))) : 1.0;
          float zTap = smoothstep(0.0, 0.12, uv.y) * smoothstep(1.0, 0.92, uv.y);
          displaced.y += wave * 0.042 * pulseEnv * zTap;
        }

        gl_Position = projectionMatrix * modelViewMatrix * vec4(displaced, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      uniform float uTime;
      uniform float uSlit1Open;
      uniform float uSlit2Open;
      uniform float uSlitHalfSep;
      uniform float uFieldLength;
      uniform float uFieldWidth;
      uniform float uVisualK;
      uniform float uCoherence;
      uniform float uOpacity;
      uniform float uPulseMode;
      uniform float uPulseZ;

      varying vec2 vUv;

      void main() {
        float x = (vUv.x - 0.5) * uFieldWidth;
        float z = max(0.04, vUv.y * uFieldLength);

        float r1 = length(vec2(x + uSlitHalfSep, z));
        float r2 = length(vec2(x - uSlitHalfSep, z));

        // Smooth single-slit angular envelope
        float sin1 = (x + uSlitHalfSep) / r1;
        float sin2 = (x - uSlitHalfSep) / r2;
        float env1 = uSlit1Open * exp(-2.8 * sin1 * sin1) / sqrt(r1 + 0.32);
        float env2 = uSlit2Open * exp(-2.8 * sin2 * sin2) / sqrt(r2 + 0.32);

        float ph1 = uVisualK * r1 - uTime * 6.2;
        float ph2 = uVisualK * r2 - uTime * 6.2;
        float phaseDiff = uVisualK * (r1 - r2);

        // True two-slit interference envelope modulated by exact physical coherence Gamma
        float intensity = max(0.0, env1 * env1 + env2 * env2 + 2.0 * uCoherence * env1 * env2 * cos(phaseDiff));

        // Luminous traveling Huygens wavefront arcs
        float crest1 = 0.5 + 0.5 * cos(ph1);
        float crest2 = 0.5 + 0.5 * cos(ph2);
        float cohCrest = 0.5 + 0.5 * cos(0.5 * (ph1 + ph2));
        float incCrest = (env1 * env1 * crest1 + env2 * env2 * crest2) / max(1e-5, env1 * env1 + env2 * env2);
        float crest = mix(incCrest, cohCrest, abs(uCoherence));
        float sharpArc = pow(crest, 2.2);

        // Quantum wavepacket traveling pulse envelope
        float pulseEnv = 1.0;
        if (uPulseMode > 0.5) {
          float dz = vUv.y - uPulseZ;
          float wavePack = exp(-dz * dz * 18.0);
          // Subtle persistent faint guide + bright traveling probability packet
          pulseEnv = 0.16 + 0.84 * wavePack;
        }

        // Feathering near screen and slit margins
        float edgeX = smoothstep(0.0, 0.12, vUv.x) * smoothstep(1.0, 0.88, vUv.x);
        float edgeZ = smoothstep(0.0, 0.035, vUv.y) * smoothstep(1.0, 0.96, vUv.y);

        // Combine soft continuous ray glow + crisp traveling phase crests
        float rayGlow = intensity * (0.34 + 0.66 * sharpArc) * pulseEnv;
        float alpha = clamp(rayGlow * 0.78 * uOpacity * edgeX * edgeZ, 0.0, 0.85);
        if (alpha < 0.004) discard;

        // Subtle hot-white highlight on brightest constructive antinodes (triggers gentle bloom)
        vec3 col = mix(uColor * 0.92, mix(uColor, vec3(1.0), 0.52), clamp(rayGlow * 0.75, 0.0, 1.0));
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}

/**
 * Volumetric cylindrical optical beam shader from emitter -> collimator -> double-slit aperture.
 * Uses view-independent radial soft core + subtle animated phase wavefront shimmer.
 */
export function createIncidentBeamMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
    uniforms: {
      uTime: { value: 0 },
      uColor: { value: new THREE.Color(0x22ff66) },
      uOpacity: { value: 0.65 },
      uWaveDensity: { value: 22.0 },
      uPulseMode: { value: 0.0 },
      uPulseZ: { value: 0.5 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime;
      uniform vec3 uColor;
      uniform float uOpacity;
      uniform float uWaveDensity;
      uniform float uPulseMode;
      uniform float uPulseZ;

      varying vec2 vUv;

      void main() {
        // vUv.x wraps radial cross-section or ribbon width; vUv.y runs source -> slits
        float radial = abs(vUv.x - 0.5) * 2.0;
        float core = exp(-radial * radial * 4.8);
        float halo = exp(-radial * radial * 1.4) * 0.35;
        float crest = 0.74 + 0.26 * cos(vUv.y * uWaveDensity - uTime * 6.5);
        float endFade = smoothstep(0.0, 0.04, vUv.y) * smoothstep(1.0, 0.94, vUv.y);

        float pulse = 1.0;
        if (uPulseMode > 0.5) {
          float dz = vUv.y - uPulseZ;
          pulse = 0.2 + 0.8 * exp(-dz * dz * 18.0);
        }

        float strength = (core + halo) * crest * endFade * pulse * uOpacity;
        float alpha = clamp(strength, 0.0, 0.92);
        if (alpha < 0.004) discard;

        vec3 col = mix(uColor, vec3(1.0), core * 0.55);
        gl_FragColor = vec4(col, alpha);
      }
    `,
  });
}
