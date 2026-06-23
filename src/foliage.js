// foliage.js — procedural leaf textures + tree/bush/grass builders.
// Every texture is generated on the fly (no external assets).
// Leaf cards use alpha-tested textures with real leaf shapes and vein detail.

import * as THREE from 'three';
import { fbm, makeRNG, clamp } from './util.js';

// =====================================================================
// LEAF TEXTURE GENERATOR
//    Creates a canvas with a cluster of leaf-shaped sprites, each with:
//    - A proper leaf outline (elliptical with pointed tip)
//    - Central vein + branching side veins
//    - Color variation (green → yellow-green → dark green)
//    - Alpha channel so the background is fully transparent
// =====================================================================
function createLeafTexture({
  size = 256,
  count = 12,
  baseHue = 100,        // HSV hue (green = 100)
  hueRange = 30,
  sat = 0.55,
  lightness = 0.32,
  lRange = 0.18,
  seed = 42,
} = {}) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, size, size);

  const rng = makeRNG(seed);

  for (let i = 0; i < count; i++) {
    const cx = rng() * size * 0.7 + size * 0.15;
    const cy = rng() * size * 0.7 + size * 0.15;
    const leafW = rng() * 18 + 10;
    const leafH = leafW * (rng() * 0.8 + 1.6);
    const angle = rng() * Math.PI * 2;
    const hue = baseHue + (rng() - 0.5) * hueRange * 2;
    const lit = lightness + (rng() - 0.5) * lRange * 2;
    const satMod = sat + (rng() - 0.5) * 0.2;

    drawLeaf(ctx, cx, cy, leafW, leafH, angle, hue, satMod, lit, rng);
  }

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function drawLeaf(ctx, cx, cy, w, h, angle, hue, sat, lit, rng) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  // Leaf body: bezier oval with pointed tip.
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  // Right edge.
  ctx.bezierCurveTo(w * 0.8, -h * 0.25, w * 0.7, h * 0.2, 0, h / 2);
  // Left edge.
  ctx.bezierCurveTo(-w * 0.7, h * 0.2, -w * 0.8, -h * 0.25, 0, -h / 2);
  ctx.closePath();

  // Fill with gradient for depth.
  const grad = ctx.createLinearGradient(0, -h / 2, 0, h / 2);
  const darken = `hsl(${hue}, ${sat * 100}%, ${Math.max(0, lit * 100 - 12)}%)`;
  const lighten = `hsl(${hue}, ${sat * 100}%, ${Math.min(100, lit * 100 + 10)}%)`;
  grad.addColorStop(0, lighten);
  grad.addColorStop(0.5, `hsl(${hue}, ${sat * 100}%, ${lit * 100}%)`);
  grad.addColorStop(1, darken);
  ctx.fillStyle = grad;
  ctx.fill();

  // Central vein.
  ctx.beginPath();
  ctx.moveTo(0, -h * 0.42);
  ctx.quadraticCurveTo(rng() * 2, 0, 0, h * 0.42);
  ctx.strokeStyle = `hsla(${hue}, ${sat * 80}%, ${Math.max(0, lit * 100 - 18)}%, 0.55)`;
  ctx.lineWidth = 0.8;
  ctx.stroke();

  // Side veins (3-5 pairs).
  const pairs = Math.floor(rng() * 3) + 3;
  for (let i = 0; i < pairs; i++) {
    const t = (i + 1) / (pairs + 1);
    const y = -h * 0.4 + t * h * 0.8;
    const dir = i % 2 === 0 ? 1 : -1;
    const vx = dir * w * (0.3 + rng() * 0.35);
    const vy = y + h * 0.08;

    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.quadraticCurveTo(vx * 0.5, y - h * 0.04, vx, vy);
    ctx.strokeStyle = `hsla(${hue}, ${sat * 60}%, ${Math.max(0, lit * 100 - 14)}%, 0.35)`;
    ctx.lineWidth = 0.5;
    ctx.stroke();
  }

  // Subtle edge highlight.
  ctx.beginPath();
  ctx.moveTo(0, -h / 2);
  ctx.bezierCurveTo(w * 0.8, -h * 0.25, w * 0.7, h * 0.2, 0, h / 2);
  ctx.strokeStyle = `hsla(${hue}, ${sat * 100}%, ${Math.min(100, lit * 100 + 22)}%, 0.15)`;
  ctx.lineWidth = 1.2;
  ctx.stroke();

  ctx.restore();
}

// =====================================================================
// BARK TEXTURE
//    Procedural vertical bark grain with knots and color variation.
// =====================================================================
function createBarkTexture(size = 256, tint = [72, 52, 32], seed = 77) {
  const c = document.createElement('canvas');
  c.width = size; c.height = size;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rng = makeRNG(seed);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      // Vertical grain: noise varies slowly in Y, faster in X.
      const grain = fbm(x / size * 4, y / size * 40, 4, 2.0, 0.5, seed);
      const detail = fbm(x / size * 18, y / size * 18, 3, 2.0, 0.45, seed + 13);
      const knot = fbm(x / size * 2, y / size * 2, 2, 2.0, 0.5, seed + 31);

      let m = (grain - 0.5) * 40 + (detail - 0.5) * 18;
      // Occasional dark knot.
      if (knot > 0.72) m -= (knot - 0.72) * 200;

      const i = (y * size + x) * 4;
      img.data[i]     = clamp(tint[0] + m, 0, 255);
      img.data[i + 1] = clamp(tint[1] + m * 0.85, 0, 255);
      img.data[i + 2] = clamp(tint[2] + m * 0.6, 0, 255);
      img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);

  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

// =====================================================================
// TREE BUILDER
//    Compound mesh: cylinder trunk + multiple leaf-card layers.
//    Each leaf card is a double-faced plane with the alpha leaf texture.
//    Cards are arranged in a sphere-like shell so the canopy reads from
//    every angle (no flat billboard look).
// =====================================================================
export function createTree({
  trunkHeight = 3.5,
  trunkRadius = 0.22,
  canopyRadius = 2.2,
  leafColor = { hue: 100, sat: 0.55, lit: 0.32 },
  barkTint = [72, 52, 32],
  seed = 42,
  windStrength = 0.35,
} = {}) {
  const group = new THREE.Group();
  const rng = makeRNG(seed);

  // --- Trunk ---
  const barkTex = createBarkTexture(256, barkTint, seed);
  barkTex.repeat.set(1, 4);
  const trunkMat = new THREE.MeshStandardMaterial({
    map: barkTex,
    roughness: 0.92,
    metalness: 0.0,
    color: 0x8a7050,
  });
  // Slight taper: use a cylinder with more segments + scale top verts.
  const trunkGeo = new THREE.CylinderGeometry(
    trunkRadius * 0.7, trunkRadius, trunkHeight, 8, 6
  );
  // Add some irregularity to the trunk.
  const pos = trunkGeo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const angle = Math.atan2(pos.getZ(i), pos.getX(i));
    const noise = fbm(angle * 3, y * 2, 3, 2, 0.5, seed) * 0.06;
    pos.setX(i, pos.getX(i) + noise);
    pos.setZ(i, pos.getZ(i) + noise);
  }
  trunkGeo.computeVertexNormals();
  const trunk = new THREE.Mesh(trunkGeo, trunkMat);
  trunk.position.y = trunkHeight / 2;
  trunk.castShadow = true;
  trunk.receiveShadow = true;
  group.add(trunk);

  // --- Leaf cards ---
  const leafTex = createLeafTexture({
    size: 256, count: 14,
    baseHue: leafColor.hue, sat: leafColor.sat, lightness: leafColor.lit,
    seed: seed + 100,
  });

  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    transparent: true,
    roughness: 0.85,
    metalness: 0.0,
    color: 0xc8d8a0,
  });

  // Apply wind sway shader hook.
  // (The game loop will call hookMaterial from shaders.js.)

  // Distribute cards in a sphere shell around the canopy center.
  const canopyCenter = trunkHeight * 0.72;
  const cardCount = 28 + Math.floor(rng() * 10);
  const goldenAngle = Math.PI * (3 - Math.sqrt(5));

  for (let i = 0; i < cardCount; i++) {
    const yNorm = 1 - (i / (cardCount - 1)) * 2; // -1 to 1
    const r = Math.sqrt(1 - yNorm * yNorm) * canopyRadius;
    const theta = goldenAngle * i + rng() * 0.5;

    const cardW = canopyRadius * (0.5 + rng() * 0.4);
    const cardH = cardW * (0.8 + rng() * 0.6);

    const geo = new THREE.PlaneGeometry(cardW, cardH);
    const card = new THREE.Mesh(geo, leafMat);

    card.position.set(
      Math.cos(theta) * r * (0.6 + rng() * 0.4),
      canopyCenter + yNorm * canopyRadius * 0.7,
      Math.sin(theta) * r * (0.6 + rng() * 0.4)
    );

    // Random orientation: face outward + random tilt.
    card.lookAt(
      card.position.x * 1.5,
      card.position.y + (rng() - 0.5) * 2,
      card.position.z * 1.5
    );
    card.rotateY(rng() * Math.PI);
    card.rotateZ((rng() - 0.5) * 0.6);

    card.castShadow = true;
    card.receiveShadow = true;
    group.add(card);
  }

  // Store metadata for the game.
  group.userData = {
    type: 'tree',
    trunkHeight,
    canopyRadius,
    canopyCenter,
    windStrength,
    resource: 'wood',
    resourceAmount: 120,
  };

  return group;
}

// =====================================================================
// BUSH BUILDER
//    Smaller leaf-card cluster, no trunk. Used for undergrowth.
// =====================================================================
export function createBush({
  radius = 0.8,
  leafColor = { hue: 95, sat: 0.5, lit: 0.35 },
  seed = 88,
} = {}) {
  const group = new THREE.Group();
  const rng = makeRNG(seed);

  const leafTex = createLeafTexture({
    size: 128, count: 6,
    baseHue: leafColor.hue, sat: leafColor.sat, lightness: leafColor.lit,
    seed: seed + 200,
  });

  const leafMat = new THREE.MeshStandardMaterial({
    map: leafTex,
    alphaTest: 0.4,
    side: THREE.DoubleSide,
    transparent: true,
    roughness: 0.88,
    metalness: 0.0,
  });

  const cardCount = 8 + Math.floor(rng() * 5);
  for (let i = 0; i < cardCount; i++) {
    const geo = new THREE.PlaneGeometry(radius * 1.2, radius * 1.0);
    const card = new THREE.Mesh(geo, leafMat);
    const angle = (i / cardCount) * Math.PI * 2 + rng() * 0.4;
    const tilt = rng() * 0.6;
    card.position.set(
      Math.cos(angle) * radius * 0.3,
      radius * 0.4 + rng() * radius * 0.3,
      Math.sin(angle) * radius * 0.3
    );
    card.rotation.set(tilt, angle, rng() * 0.3);
    card.castShadow = true;
    group.add(card);
  }

  group.userData = { type: 'bush', radius };
  return group;
}

// =====================================================================
// GRASS CLUMP BUILDER
//    Thin blade cards in a small cluster. Ground-level detail.
// =====================================================================
export function createGrassClump({ radius = 0.6, seed = 55 } = {}) {
  const group = new THREE.Group();
  const rng = makeRNG(seed);

  // Simple green blade texture.
  const c = document.createElement('canvas');
  c.width = 64; c.height = 128;
  const ctx = c.getContext('2d');
  ctx.clearRect(0, 0, 64, 128);
  for (let i = 0; i < 8; i++) {
    const bx = 8 + i * 6 + (rng() - 0.5) * 4;
    ctx.beginPath();
    ctx.moveTo(bx, 128);
    ctx.quadraticCurveTo(bx + (rng() - 0.5) * 8, 70, bx + (rng() - 0.5) * 12, 8);
    ctx.lineTo(bx + 1.5 + (rng() - 0.5) * 2, 8);
    ctx.quadraticCurveTo(bx + 1 + (rng() - 0.5) * 6, 72, bx + 1.5, 128);
    ctx.closePath();
    const hue = 90 + rng() * 30;
    ctx.fillStyle = `hsl(${hue}, ${50 + rng() * 25}%, ${28 + rng() * 16}%)`;
    ctx.fill();
  }
  const bladeTex = new THREE.CanvasTexture(c);
  bladeTex.colorSpace = THREE.SRGBColorSpace;

  const bladeMat = new THREE.MeshStandardMaterial({
    map: bladeTex,
    alphaTest: 0.3,
    side: THREE.DoubleSide,
    transparent: true,
    roughness: 0.9,
  });

  const bladeCount = 6 + Math.floor(rng() * 4);
  for (let i = 0; i < bladeCount; i++) {
    const h = 0.3 + rng() * 0.5;
    const w = 0.08 + rng() * 0.06;
    const geo = new THREE.PlaneGeometry(w, h);
    const blade = new THREE.Mesh(geo, bladeMat);
    const angle = rng() * Math.PI * 2;
    const dist = rng() * radius * 0.6;
    blade.position.set(
      Math.cos(angle) * dist,
      h / 2,
      Math.sin(angle) * dist
    );
    blade.rotation.set((rng() - 0.5) * 0.3, angle, (rng() - 0.5) * 0.2);
    group.add(blade);
  }

  group.userData = { type: 'grassClump', radius };
  return group;
}

// =====================================================================
// ROCK BUILDER
//    Icosahedron with vertex displacement for a natural boulder shape.
// =====================================================================
export function createRock({ radius = 0.8, seed = 33 } = {}) {
  const rng = makeRNG(seed);
  const geo = new THREE.IcosahedronGeometry(radius, 1);
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const n = fbm(x * 3, y * 3 + z * 3, 4, 2, 0.5, seed);
    const displacement = 1.0 + (n - 0.5) * 0.5;
    pos.setXYZ(i, x * displacement, y * displacement, z * displacement);
  }
  geo.computeVertexNormals();

  // Procedural rock texture.
  const c = document.createElement('canvas');
  c.width = 128; c.height = 128;
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(128, 128);
  for (let y = 0; y < 128; y++) {
    for (let x = 0; x < 128; x++) {
      const n = fbm(x / 128 * 8, y / 128 * 8, 4, 2, 0.5, seed);
      const v = clamp(90 + (n - 0.5) * 60, 0, 255);
      const i = (y * 128 + x) * 4;
      img.data[i] = v; img.data[i + 1] = v; img.data[i + 2] = v; img.data[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const rockTex = new THREE.CanvasTexture(c);
  rockTex.colorSpace = THREE.SRGBColorSpace;

  const mat = new THREE.MeshStandardMaterial({
    map: rockTex,
    roughness: 0.95,
    metalness: 0.05,
    color: 0xb0a898,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  mesh.userData = { type: 'rock', radius, resource: 'gold', resourceAmount: 500 };
  return mesh;
}
