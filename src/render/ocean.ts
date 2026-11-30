import * as THREE from 'three';
import { WAVE_GLSL } from '../sim/waves.ts';
import { ART_DIRECTION, type ArtPalette } from './art-direction.ts';

export function createOcean(palette: ArtPalette): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const geometry = new THREE.PlaneGeometry(330, 330, 264, 264);
  geometry.rotateX(-Math.PI / 2);
  const material = new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 }, uDirection: { value: 1 },
      uDeep: { value: new THREE.Color(palette.deep) },
      uWater: { value: new THREE.Color(palette.water) },
      uShallow: { value: new THREE.Color(palette.shallow) },
      uFoam: { value: new THREE.Color(palette.foam) },
      uSand: { value: new THREE.Color(palette.sand) },
      uSun: { value: new THREE.Vector3(-0.42, 0.83, 0.34).normalize() },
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
        vec3 p = position;
        p.y = waveHeight(p.xz, uTime, uDirection);
        float hx = waveHeight(p.xz + vec2(0.22, 0.0), uTime, uDirection);
        float hz = waveHeight(p.xz + vec2(0.0, 0.22), uTime, uDirection);
        vNormal = normalize(vec3(p.y - hx, 0.22, p.y - hz));
        vWorld = (modelMatrix * vec4(p, 1.0)).xyz;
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
      void main() {
        vec2 p = vWorld.xz;
        vec4 wave = waveInfo(p, uTime, uDirection);
        float coast = 200.0;
        for (int i = 0; i < 16; i++) coast = min(coast, segmentDistance(p, uCoast[i], uCoast[i+1]));
        float reef = fbm(p * 0.055 + vec2(8.0, 3.0));
        float shelves = exp(-pow((p.x + 24.0 + sin(p.y * 0.065) * 5.0) / 16.0, 2.0));
        float shallow = exp(-coast * 0.047) * 0.89 + shelves * 0.12;
        vec3 color = mix(uDeep, uWater, clamp(shallow * 1.1 + 0.18, 0.0, 1.0));
        color = mix(color, uShallow, smoothstep(0.16, 0.94, shallow) * (0.7 + reef * 0.3));
        float bottom = smoothstep(0.48, 0.71, reef) * shallow;
        color *= 1.0 - bottom * 0.17;
        float sandbars = smoothstep(0.69, 0.88, shallow) * (0.4 + 0.6 * noise(p * 0.1));
        color = mix(color, uSand, sandbars * 0.26);
        vec3 n = normalize(vNormal);
        float light = dot(n, uSun);
        float facet = floor(clamp(light, 0.0, 1.0) * 7.0) / 7.0;
        color *= 0.72 + facet * 0.37;
        float faceLight = smoothstep(0.0, 2.6, wave.x) * max(0.0, n.z) * 0.40;
        color = mix(color, uShallow, faceLight);
        float glint = sin(p.x * 2.9 + sin(p.y * 0.6 + uTime * 0.28) * 1.2) * sin(p.y * 2.1 + uTime * 0.45);
        float glintMask = smoothstep(0.76, 0.95, noise(p * 0.18));
        color += uFoam * step(0.93, glint) * glintMask * (0.10 + shallow * 0.09);
        // Connected foam advects with the simulation's breaking crest.
        float face = wave.y;
        vec2 flow = vec2(p.x * 0.53, face * 0.72 + uTime * 0.15);
        float foamNoise = fbm(flow) * 0.70 + noise(flow * 3.2) * 0.30;
        float lip = (1.0 - smoothstep(0.16, 0.80, abs(face + 0.07))) * wave.z;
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
