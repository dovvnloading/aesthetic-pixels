import * as THREE from 'three';
import { WAVE_GLSL } from '../sim/waves.ts';
import { ART_DIRECTION, type ArtPalette } from './art-direction.ts';

export function createOcean(palette: ArtPalette): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  // The camera-aligned patch keeps the original 1.25 m crest sampling while
  // removing almost half of the off-screen triangles from the first pass.
  const geometry = new THREE.PlaneGeometry(240, 240, 192, 192);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uDirection: { value: 1 },
      uDeep: { value: new THREE.Color(palette.deep) },
      uWater: { value: new THREE.Color(palette.water) },
      uShallow: { value: new THREE.Color(palette.shallow) },
      uFoam: { value: new THREE.Color(palette.foam) },
      uSand: { value: new THREE.Color(palette.sand) },
      uSun: { value: new THREE.Vector3(-0.42, 0.83, -0.28).normalize() },
      uCoast: { value: ART_DIRECTION.coast.map(([x, z]) => new THREE.Vector2(x, z)) },
      uNight: { value: 0 },
    },
    vertexShader: `
      uniform float uTime;
      uniform float uDirection;
      varying vec3 vWorld;
      varying vec3 vNormal;
      ${WAVE_GLSL}
      void main() {
        vec3 p = (modelMatrix * vec4(position, 1.0)).xyz;
        p.y = waveHeight(p.xz, uTime, uDirection);
        float hx = waveHeight(p.xz + vec2(0.22, 0.0), uTime, uDirection);
        float hz = waveHeight(p.xz + vec2(0.0, 0.22), uTime, uDirection);
        vNormal = normalize(vec3(p.y - hx, 0.22, p.y - hz));
        vWorld = p;
        gl_Position = projectionMatrix * viewMatrix * vec4(vWorld, 1.0);
      }
    `,
    fragmentShader: `
      uniform float uTime;
      uniform float uDirection;
      uniform float uNight;
      uniform vec3 uDeep;
      uniform vec3 uWater;
      uniform vec3 uShallow;
      uniform vec3 uFoam;
      uniform vec3 uSand;
      uniform vec3 uSun;
      uniform vec2 uCoast[17];
      varying vec3 vWorld;
      varying vec3 vNormal;
      ${WAVE_GLSL}
      float hash21(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float noise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash21(i), hash21(i + vec2(1, 0)), f.x), mix(hash21(i + vec2(0, 1)), hash21(i + 1.0), f.x), f.y);
      }
      float fbm(vec2 p) { return noise(p) * 0.63 + noise(p * 2.03 + 17.8) * 0.27 + noise(p * 4.01) * 0.1; }
      float segmentDistance(vec2 p, vec2 a, vec2 b) {
        vec2 ab = b - a;
        return length(p - a - clamp(dot(p - a, ab) / dot(ab, ab), 0.0, 1.0) * ab);
      }
      float reefDistance(vec2 p) {
        // Authored submerged shelves, branching fingers and sandy channels.
        // They share the fixed coastline coordinates, rather than scrolling.
        float d = segmentDistance(p, vec2(-29.0,-13.0), vec2(-17.0,-5.0)) - 2.4;
        d = min(d, segmentDistance(p, vec2(-24.0,-10.0), vec2(-16.0,-17.0)) - 1.4);
        d = min(d, segmentDistance(p, vec2(-20.0,-7.0), vec2(-11.0,-9.0)) - 1.6);
        d = min(d, segmentDistance(p, vec2(-20.0,-7.0), vec2(-14.0,1.0)) - 1.8);
        d = min(d, segmentDistance(p, vec2(-14.0,1.0), vec2(-7.0,-1.0)) - 0.9);
        d = min(d, segmentDistance(p, vec2(-31.0,13.0), vec2(-23.0,20.0)) - 2.5);
        d = min(d, segmentDistance(p, vec2(-27.0,16.0), vec2(-20.0,10.0)) - 1.1);
        d = min(d, segmentDistance(p, vec2(-25.0,18.0), vec2(-17.0,22.0)) - 1.3);
        d = min(d, segmentDistance(p, vec2(-23.0,20.0), vec2(-23.0,28.0)) - 1.1);
        d = min(d, segmentDistance(p, vec2(-17.0,-29.0), vec2(-9.0,-23.0)) - 1.8);
        d = min(d, segmentDistance(p, vec2(-12.0,-25.0), vec2(-6.0,-30.0)) - 0.9);
        return d;
      }
      void main() {
        vec2 p = vWorld.xz;
        vec4 wave = waveInfo(p, uTime, uDirection);
        float coast = 200.0;
        for (int i = 0; i < 17; i++) coast = min(coast, segmentDistance(p, uCoast[i], uCoast[(i+1)%17]));
        float reef = fbm(p * 0.055 + vec2(8.0, 3.0));
        float shelves = exp(-pow((p.x + 24.0 + sin(p.y * 0.065) * 5.0) / 16.0, 2.0));
        float shallow = exp(-coast * 0.085) * 0.91 + shelves * 0.10;
        vec3 color = mix(uDeep, uWater, clamp(shallow * 1.1 + 0.18, 0.0, 1.0));
        color = mix(color, uShallow, smoothstep(0.16, 0.94, shallow) * (0.7 + reef * 0.3));
        color *= 0.95 + reef * 0.10;
        float bottom = smoothstep(0.48, 0.71, reef) * shallow;
        color *= 1.0 - bottom * 0.12;
        float sandbars = smoothstep(0.69, 0.88, shallow) * (0.4 + 0.6 * noise(p * 0.1));
        color = mix(color, uSand, sandbars * 0.26);
        if (coast < 42.0) {
          float rd = reefDistance(p) + (noise(p * 0.59) - 0.5) * 1.1;
          float coral = 1.0 - smoothstep(-0.5, 1.5, rd);
          float porous = 0.78 + noise(p * 1.25) * 0.22;
          color = mix(color, mix(uDeep, uWater, 0.62) * 0.88, coral * porous * shallow * 0.58);
          float rim = (1.0 - smoothstep(0.0, 1.7, abs(rd))) * shallow;
          color = mix(color, uShallow, rim * 0.14);
          vec2 warp = vec2(noise(p * 0.16), noise(p * 0.16 + 23.0)) * 1.5;
          float caustic = 1.0 - smoothstep(0.015, 0.075, abs(noise(p * 1.22 + warp + uTime * 0.025) - 0.51));
          color = mix(color, uFoam, caustic * shallow * shallow * 0.15);
        }
        // Low, connected contour ripples replace detached sparkle triangles.
        vec2 ribbonFlow = vec2(p.x * 0.74 + uTime * 0.018, p.y * 1.48 - uTime * 0.028);
        ribbonFlow.x += noise(p * 0.07) * 1.2;
        float rippleContour = 1.0 - smoothstep(0.012, 0.045, abs(noise(ribbonFlow) - 0.52));
        float rippleClusters = smoothstep(0.56, 0.80, noise(p * 0.12 + 37.0));
        color = mix(color, uShallow, rippleContour * rippleClusters * 0.045 * (0.2 + shallow * 0.8));
        vec3 n = normalize(vNormal);
        float light = clamp(dot(n, uSun), 0.0, 1.0);
        color *= 0.76 + light * 0.29;
        // A narrow luminous lip, a clear inclined face and a darker trough.
        // No coarse shading quantization: it produced broad wallpaper bands.
        float face = wave.y;
        float faceWindow = smoothstep(0.2, 1.2, face) * (1.0 - smoothstep(3.5, 6.0, face));
        float faceLight = faceWindow * wave.w * (0.16 + reef * 0.10);
        color = mix(color, uShallow, faceLight);
        float troughShade = exp(-pow((face - 7.6) / 2.7, 2.0)) * wave.w;
        color *= 1.0 - troughShade * 0.14;
        float glassLip = exp(-pow((face + 0.10) / 0.52, 2.0)) * wave.w;
        color = mix(color, uShallow, glassLip * 0.34);
        // Connected foam advects with the simulation's breaking crest.
        vec2 flow = vec2(p.x * 0.53, face * 0.72 + uTime * 0.15);
        float foamNoise = fbm(flow) * 0.70 + noise(flow * 3.2) * 0.30;
        float lip = (1.0 - smoothstep(0.10, 0.53, abs(face + 0.07))) * wave.z;
        float wake = smoothstep(-8.4, -1.0, face) * (1.0 - smoothstep(-0.8, 0.9, face));
        float connectedFoam = smoothstep(0.31, 0.58, foamNoise + wake * 0.13);
        float foam = clamp(lip * (0.65 + foamNoise * 0.45) + wake * connectedFoam * wave.z * 0.84, 0.0, 1.0);
        float shorePhase = coast - (sin(uTime * 0.48 + p.y * 0.045) + 1.0) * 0.65;
        float shoreFoam = (1.0 - smoothstep(0.13, 0.57, abs(shorePhase - 1.1))) * smoothstep(0.23, 0.55, noise(p * 0.67));
        foam = max(foam, shoreFoam * 0.82);
        color = mix(color, uFoam, foam);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
  const ocean = new THREE.Mesh(geometry, material);
  ocean.frustumCulled = false;
  return ocean;
}
