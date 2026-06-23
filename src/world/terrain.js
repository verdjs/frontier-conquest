// terrain.js — heightmap terrain with procedural splat-map for 4-layer
// texture blending (grass / dirt / rock / sand) driven by height + slope.

import * as THREE from 'three';
import { MAP } from '../config.js';
import { fbm, clamp } from '../util.js';

export function buildTerrain(textures, seed = 12345) {
  const { size, terrainSegments: segs } = MAP;
  const geo = new THREE.PlaneGeometry(size, size, segs, segs);
  geo.rotateX(-Math.PI / 2);

  const pos = geo.attributes.position;
  const count = pos.count;

  // Height multipliers for different frequency bands.
  const heightData = new Float32Array(count);
  const splatData = new Float32Array(count * 4); // vec4 per vertex

  const half = size / 2;

  for (let i = 0; i < count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);

    // Normalized coordinates for noise.
    const nx = (x + half) / size;
    const nz = (z + half) / size;

    // Multi-octave height: large hills + medium ridges + fine detail.
    const continent = fbm(nx * 2.0, nz * 2.0, 3, 2.0, 0.5, seed) * 14;
    const hills    = fbm(nx * 5.0, nz * 5.0, 4, 2.0, 0.5, seed + 7) * 6;
    const detail   = fbm(nx * 14, nz * 14, 3, 2.0, 0.45, seed + 13) * 1.2;
    const mountains = fbm(nx * 3.0 + 10, nz * 3.0 + 10, 5, 2.2, 0.55, seed + 19);
    // Mountains only in certain regions (threshold).
    const mtFactor = clamp((mountains - 0.55) * 4, 0, 1) * 18;

    let h = continent + hills + detail + mtFactor;

    // Flatten near spawn points (player at -half+20, enemy at half-20).
    const distToPlayer = Math.sqrt((x + half - 20) ** 2 + (z + half - 20) ** 2);
    const distToEnemy  = Math.sqrt((x - half + 20) ** 2 + (z - half + 20) ** 2);
    const flatRadius = 18;
    const flatPlayer = clamp(1 - distToPlayer / flatRadius, 0, 1);
    const flatEnemy  = clamp(1 - distToEnemy / flatRadius, 0, 1);
    const flatBlend = Math.max(flatPlayer, flatEnemy);
    // Target height at spawn = 3.
    h = h * (1 - flatBlend) + 3 * flatBlend;

    // Water level.
    if (h < MAP.waterLevel) h = MAP.waterLevel - 0.3;

    pos.setY(i, h);
    heightData[i] = h;

    // ---- Splat-map: determine blend weights from height + slope ----
    // Compute slope via finite differences.
    const eps = size / segs;
    const hL = sampleHeight(x - eps, z, seed);
    const hR = sampleHeight(x + eps, z, seed);
    const hD = sampleHeight(x, z - eps, seed);
    const hU = sampleHeight(x, z + eps, seed);
    const slope = Math.sqrt(((hR - hL) / (2 * eps)) ** 2 + ((hU - hD) / (2 * eps)) ** 2);

    // Sand: near water level.
    const sandW = clamp(1 - (h - MAP.waterLevel) / 1.5, 0, 1);
    // Rock: high altitude or steep slope.
    const rockW = clamp((h - 12) / 8, 0, 1) * 0.7 + clamp((slope - 0.6) / 0.8, 0, 1) * 0.8;
    // Dirt: medium altitude, medium slope.
    const dirtW = clamp(1 - Math.abs(h - 6) / 6, 0, 1) * 0.5 + clamp((slope - 0.3) / 0.5, 0, 1) * 0.3;
    // Grass: default, dominant at low-flat areas.
    const grassW = clamp(1 - rockW - dirtW - sandW * 0.8, 0, 1) * 1.2;

    // Normalize.
    const total = grassW + dirtW + rockW + sandW + 0.001;
    splatData[i * 4 + 0] = grassW / total;
    splatData[i * 4 + 1] = dirtW / total;
    splatData[i * 4 + 2] = rockW / total;
    splatData[i * 4 + 3] = sandW / total;
  }

  geo.setAttribute('splat', new THREE.BufferAttribute(splatData, 4));
  geo.computeVertexNormals();

  // ---- Material: MeshStandard with splat shader hook ----
  const mat = new THREE.MeshStandardMaterial({
    color: 0xffffff,
    roughness: 0.92,
    metalness: 0.0,
    flatShading: false,
  });

  // Apply the splat shader via onBeforeCompile.
  mat.onBeforeCompile = (shader) => {
    // Merge uniforms.
    shader.uniforms.uGrassMap    = { value: textures.grass.map };
    shader.uniforms.uGrassNormal = { value: textures.grass.normalMap };
    shader.uniforms.uGrassRough  = { value: textures.grass.roughnessMap };
    shader.uniforms.uDirtMap     = { value: textures.dirt.map };
    shader.uniforms.uDirtNormal  = { value: textures.dirt.normalMap };
    shader.uniforms.uDirtRough   = { value: textures.dirt.roughnessMap };
    shader.uniforms.uRockMap     = { value: textures.rock.map };
    shader.uniforms.uRockNormal  = { value: textures.rock.normalMap };
    shader.uniforms.uRockRough   = { value: textures.rock.roughnessMap };
    shader.uniforms.uSandMap     = { value: textures.sand.map };
    shader.uniforms.uSandNormal  = { value: textures.sand.normalMap };
    shader.uniforms.uSandRough   = { value: textures.sand.roughnessMap };
    shader.uniforms.uTexScale    = { value: 24.0 };

    // Vertex: pass splat + scaled UV.
    shader.vertexShader = `
      attribute vec4 splat;
      varying vec4 vSplat;
      varying vec2 vUvScaled;
      varying vec3 vWorldPosition;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
       vSplat = splat;
       vUvScaled = uv * 24.0;
       vWorldPosition = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

    // Fragment: splat-blend the 4 layers, then do PBR lighting.
    shader.fragmentShader = /* glsl */`
      uniform sampler2D uGrassMap, uGrassNormal, uGrassRough;
      uniform sampler2D uDirtMap,  uDirtNormal,  uDirtRough;
      uniform sampler2D uRockMap,  uRockNormal,  uRockRough;
      uniform sampler2D uSandMap,  uSandNormal,  uSandRough;

      varying vec4 vSplat;
      varying vec2 vUvScaled;
      varying vec3 vWorldPosition;

      vec3 decodeNormal(vec4 n) { return normalize(n.rgb * 2.0 - 1.0); }

      void main() {
        // Sample all 4 layers.
        vec4 _ga = texture2D(uGrassMap, vUvScaled);
        vec4 _da = texture2D(uDirtMap,  vUvScaled);
        vec4 _ra = texture2D(uRockMap,  vUvScaled);
        vec4 _sa = texture2D(uSandMap,  vUvScaled);

        vec3 _gn = decodeNormal(texture2D(uGrassNormal, vUvScaled));
        vec3 _dn = decodeNormal(texture2D(uDirtNormal,  vUvScaled));
        vec3 _rn = decodeNormal(texture2D(uRockNormal,  vUvScaled));
        vec3 _sn = decodeNormal(texture2D(uSandNormal,  vUvScaled));

        float _gr = texture2D(uGrassRough, vUvScaled).r;
        float _dr = texture2D(uDirtRough,  vUvScaled).r;
        float _rr = texture2D(uRockRough,  vUvScaled).r;
        float _sr = texture2D(uSandRough,  vUvScaled).r;

        vec4 w = vSplat;
        float _tot = dot(w, vec4(1.0));
        if (_tot > 0.0) w /= _tot;

        vec3 albedo = _ga.rgb * w.r + _da.rgb * w.g + _ra.rgb * w.b + _sa.rgb * w.a;
        vec3 blendedNormal = normalize(_gn * w.r + _dn * w.g + _rn * w.b + _sn * w.a);
        float roughness = _gr * w.r + _dr * w.g + _rr * w.b + _sr * w.a;

        // PBR lighting (directional + ambient + fog).
        vec3 N = normalize(normalMatrix * blendedNormal);
        vec3 lightDir = normalize(vec3(0.45, 0.78, 0.32));
        vec3 viewDir = normalize(cameraPosition - vWorldPosition);
        vec3 halfDir = normalize(lightDir + viewDir);

        float NdotL = max(dot(N, lightDir), 0.0);
        float NdotH = max(dot(N, halfDir), 0.0);

        vec3 ambient = albedo * 0.2;
        vec3 diffuse = albedo * NdotL;

        float specPower = mix(6.0, 128.0, 1.0 - roughness);
        float spec = pow(NdotH, specPower) * (1.0 - roughness) * 0.35;
        vec3 specular = vec3(1.0, 0.97, 0.9) * spec;

        vec3 color = ambient + diffuse + specular;

        // Fog.
        float dist = length(vWorldPosition - cameraPosition);
        float fogFactor = 1.0 - exp(-dist * 0.0035);
        vec3 fogColor = vec3(0.74, 0.80, 0.88);
        color = mix(color, fogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(color, 1.0);
      }
    `;
  };

  const mesh = new THREE.Mesh(geo, mat);
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.userData = { type: 'terrain', heightData, size, segs };

  return { mesh, heightData, size, segs };
}

// Sample the height function at a given world x,z (used for splat slope calc).
function sampleHeight(x, z, seed) {
  const nx = (x + MAP.size / 2) / MAP.size;
  const nz = (z + MAP.size / 2) / MAP.size;
  const continent = fbm(nx * 2.0, nz * 2.0, 3, 2.0, 0.5, seed) * 14;
  const hills    = fbm(nx * 5.0, nz * 5.0, 4, 2.0, 0.5, seed + 7) * 6;
  const detail   = fbm(nx * 14, nz * 14, 3, 2.0, 0.45, seed + 13) * 1.2;
  const mountains = fbm(nx * 3.0 + 10, nz * 3.0 + 10, 5, 2.2, 0.55, seed + 19);
  const mtFactor = clamp((mountains - 0.55) * 4, 0, 1) * 18;
  let h = continent + hills + detail + mtFactor;
  if (h < MAP.waterLevel) h = MAP.waterLevel - 0.3;
  return h;
}

// Query terrain height at any world x,z (for placing entities).
export function getTerrainHeight(x, z, heightData, size, segs) {
  const half = size / 2;
  const gridX = ((x + half) / size) * segs;
  const gridZ = ((z + half) / size) * segs;
  const ix = Math.floor(clamp(gridX, 0, segs - 1));
  const iz = Math.floor(clamp(gridZ, 0, segs - 1));
  const fx = gridX - ix;
  const fz = gridZ - iz;
  const ix1 = Math.min(ix + 1, segs);
  const iz1 = Math.min(iz + 1, segs);
  const h00 = heightData[iz * (segs + 1) + ix];
  const h10 = heightData[iz * (segs + 1) + ix1];
  const h01 = heightData[iz1 * (segs + 1) + ix];
  const h11 = heightData[iz1 * (segs + 1) + ix1];
  return h00 * (1 - fx) * (1 - fz) + h10 * fx * (1 - fz) + h01 * (1 - fx) * fz + h11 * fx * fz;
}
