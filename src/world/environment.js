// environment.js — sky dome, sun (directional light + shadow), hemi fill,
// fog, and animated water plane.

import * as THREE from 'three';
import { MAP } from '../config.js';

export function buildEnvironment(scene, renderer) {
  // ---- Sky dome ----
  const skyGeo = new THREE.SphereGeometry(400, 32, 20);
  const skyMat = new THREE.ShaderMaterial({
    uniforms: {
      uSunDir: { value: new THREE.Vector3(0.45, 0.78, 0.32) },
      uSkyTop: { value: new THREE.Color(0x4a7ab5) },
      uSkyMid: { value: new THREE.Color(0x87aecf) },
      uSkyBot: { value: new THREE.Color(0xc8dce8) },
      uSunColor: { value: new THREE.Color(0xfff2d0) },
    },
    vertexShader: /* glsl */`
      varying vec3 vWorldPos;
      void main() {
        vWorldPos = (modelMatrix * vec4(position, 1.0)).xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */`
      uniform vec3 uSunDir;
      uniform vec3 uSkyTop, uSkyMid, uSkyBot;
      uniform vec3 uSunColor;
      varying vec3 vWorldPos;

      void main() {
        vec3 dir = normalize(vWorldPos - cameraPosition);
        float y = dir.y;

        // Gradient sky.
        vec3 col;
        if (y > 0.0) {
          col = mix(uSkyBot, uSkyMid, clamp(y * 2.5, 0.0, 1.0));
          col = mix(col, uSkyTop, clamp(y * 1.2 - 0.2, 0.0, 1.0));
        } else {
          col = mix(uSkyBot, uSkyBot * 0.6, clamp(-y * 3.0, 0.0, 1.0));
        }

        // Sun disk.
        float sunDot = max(dot(dir, normalize(uSunDir)), 0.0);
        float sunDisk = smoothstep(0.997, 0.999, sunDot);
        col = mix(col, uSunColor, sunDisk);

        // Sun glow.
        float glow = pow(sunDot, 32.0) * 0.3;
        col += uSunColor * glow;

        gl_FragColor = vec4(col, 1.0);
      }
    `,
    side: THREE.BackSide,
    depthWrite: false,
  });
  const sky = new THREE.Mesh(skyGeo, skyMat);
  sky.frustumCulled = false;
  scene.add(sky);

  // ---- Sun directional light with cascaded shadows ----
  const sunLight = new THREE.DirectionalLight(0xfff2d0, 2.2);
  sunLight.position.set(45, 65, 30);
  sunLight.target.position.set(0, 0, 0);
  sunLight.castShadow = true;
  sunLight.shadow.mapSize.set(2048, 2048);
  sunLight.shadow.camera.left = -80;
  sunLight.shadow.camera.right = 80;
  sunLight.shadow.camera.top = 80;
  sunLight.shadow.camera.bottom = -80;
  sunLight.shadow.camera.near = 1;
  sunLight.shadow.camera.far = 200;
  sunLight.shadow.bias = -0.0005;
  sunLight.shadow.normalBias = 0.02;
  scene.add(sunLight);
  scene.add(sunLight.target);

  // Warm fill from the opposite side.
  const fillLight = new THREE.DirectionalLight(0x8899bb, 0.4);
  fillLight.position.set(-30, 40, -20);
  scene.add(fillLight);

  // Hemisphere light for sky/ground color bleed.
  const hemiLight = new THREE.HemisphereLight(0x87aecf, 0x5a6640, 0.55);
  scene.add(hemiLight);

  // ---- Fog ----
  scene.fog = new THREE.FogExp2(0xc8dce8, 0.0035);
  scene.background = new THREE.Color(0xc8dce8);

  // ---- Water plane ----
  const waterGeo = new THREE.PlaneGeometry(MAP.size * 1.6, MAP.size * 1.6, 96, 96);
  waterGeo.rotateX(-Math.PI / 2);

  const waterColor = new THREE.Color(0x2a6078);
  const deepColor  = new THREE.Color(0x0e2a38);
  const waterMat = new THREE.MeshStandardMaterial({
    color: waterColor,
    transparent: true,
    opacity: 0.85,
    roughness: 0.15,
    metalness: 0.3,
  });

  // Apply water shader via onBeforeCompile.
  waterMat.onBeforeCompile = (shader) => {
    shader.uniforms.uTime      = { value: 0 };
    shader.uniforms.uWaveScale = { value: 0.14 };
    shader.uniforms.uWaveSpeed = { value: 0.8 };
    shader.uniforms.uSunDir    = { value: sunLight.position.clone().normalize() };
    shader.uniforms.uWaterColor= { value: waterColor };
    shader.uniforms.uDeepColor = { value: deepColor };
    shader.uniforms.uSpecPower = { value: 256.0 };

    // Vertex: wave displacement.
    shader.vertexShader = /* glsl */`
      uniform float uTime;
      uniform float uWaveScale;
      uniform float uWaveSpeed;
      varying vec3 vWorldPos;
      ${shader.vertexShader}
    `.replace(
      '#include <begin_vertex>',
      `float t = uTime * uWaveSpeed;
       float w1 = sin(worldPosition.x * 1.2 + t) * cos(worldPosition.z * 0.9 + t * 0.7);
       float w2 = sin(worldPosition.x * 0.5 - worldPosition.z * 1.4 + t * 1.3) * 0.6;
       float w3 = sin((worldPosition.x + worldPosition.z) * 2.0 + t * 2.1) * 0.25;
       #include <begin_vertex>
       transformed.y += (w1 + w2 + w3) * uWaveScale;
       vWorldPos = (modelMatrix * vec4(transformed, 1.0)).xyz;`
    );

    // Fragment: water color + sun specular.
    shader.fragmentShader = /* glsl */`
      uniform vec3 uSunDir;
      uniform vec3 uWaterColor;
      uniform vec3 uDeepColor;
      uniform float uSpecPower;
      varying vec3 vWorldPos;

      void main() {
        vec3 N = normalize(normal);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);
        vec3 sunDirN = normalize(uSunDir);

        // Fresnel blend.
        float fresnel = pow(1.0 - max(dot(viewDir, N), 0.0), 3.0);
        vec3 waterCol = mix(uWaterColor, uDeepColor, fresnel * 0.55);

        // Sun specular (Blinn-Phong).
        vec3 halfDir = normalize(sunDirN + viewDir);
        float spec = pow(max(dot(N, halfDir), 0.0), uSpecPower);
        vec3 specular = vec3(1.0, 0.95, 0.85) * spec * 0.7;

        // Fog.
        float dist = length(vWorldPos - cameraPosition);
        float fogFactor = 1.0 - exp(-dist * 0.0035);
        vec3 fogColor = vec3(0.74, 0.80, 0.88);
        vec3 color = mix(waterCol + specular, fogColor, clamp(fogFactor, 0.0, 1.0));

        gl_FragColor = vec4(color, 0.88);
      }
    `;

    // Store refs so the game loop can tick them.
    waterMat.userData._waterUniforms = shader.uniforms;
  };

  const water = new THREE.Mesh(waterGeo, waterMat);
  water.position.y = MAP.waterLevel;
  water.receiveShadow = true;
  scene.add(water);

  return { skyMat, sunLight, fillLight, hemiLight, water, waterMat };
}

// Per-frame update for water + sky.
export function updateEnvironment(env, time) {
  if (env.waterMat.userData._waterUniforms) {
    env.waterMat.userData._waterUniforms.uTime.value = time;
    env.waterMat.userData._waterUniforms.uSunDir.value.copy(env.sunLight.position).normalize();
  }
  env.skyMat.uniforms.uSunDir.value.copy(env.sunLight.position).normalize();
}
