// textures.js — procedural canvas textures used as PBR maps.
// We generate albedo + normal + roughness for each terrain layer, plus a
// few detail textures. Everything is generated client-side (no asset loading).

import * as THREE from 'three';
import { valueNoise2D, fbm, makeRNG, clamp } from './util.js';

function canvas(w, h) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  return c;
}

// Convert a canvas to a tiling CanvasTexture.
function toTexture(c, { repeat = 1, anisotropy = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(repeat, repeat);
  t.anisotropy = anisotropy;
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
function toData(c) {
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t; // linear data (roughness/normal/etc.)
}

// ---- Generic noise-based albedo painter ----
function paintAlbedo(size, baseRGB, modFn, seed) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const rng = makeRNG(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const n = fbm(x / size * 6, y / size * 6, 5, 2.0, 0.55, seed);
      const d = fbm(x / size * 24, y / size * 24, 3, 2.0, 0.5, seed + 99);
      const [r, g, b] = modFn(baseRGB, n, d, rng);
      const i = (y * size + x) * 4;
      img.data[i] = r; img.data[i+1] = g; img.data[i+2] = b; img.data[i+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

// Cheap normal map from a heightfield canvas (Sobel).
function normalFromHeight(heightFn, size, strength = 2.0) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  const H = new Float32Array(size * size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++)
      H[y * size + x] = heightFn(x, y);
  const at = (x, y) => H[((y + size) % size) * size + ((x + size) % size)];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = (at(x+1,y) - at(x-1,y)) * strength;
      const dy = (at(x,y+1) - at(x,y-1)) * strength;
      const nx = -dx, ny = -dy, nz = 1.0;
      const len = Math.hypot(nx, ny, nz);
      const i = (y * size + x) * 4;
      img.data[i]   = (nx / len * 0.5 + 0.5) * 255;
      img.data[i+1] = (ny / len * 0.5 + 0.5) * 255;
      img.data[i+2] = (nz / len * 0.5 + 0.5) * 255;
      img.data[i+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return c;
}

function roughCanvas(size, base, varianceFn, seed) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) {
      const n = fbm(x/size*8, y/size*8, 4, 2.0, 0.5, seed);
      const v = clamp01(base + varianceFn(n)) * 255;
      const i = (y*size+x)*4;
      img.data[i] = img.data[i+1] = img.data[i+2] = v | 0; img.data[i+3] = 255;
    }
  ctx.putImageData(img, 0, 0);
  return c;
}
const clamp01 = v => v < 0 ? 0 : v > 1 ? 1 : v;

// ---------- Public texture set ----------
export function buildTextures(maxAniso) {
  const S = 256;

  // GRASS — green with dry patches and subtle blade variation
  const grassAlb = paintAlbedo(S, [60, 96, 45], (b, n, d) => {
    const m = (n - 0.5) * 26;
    const dry = Math.max(0, d - 0.45) * 60;
    return [
      clamp(b[0] + m + dry*0.8, 0, 255),
      clamp(b[1] + m - dry*0.3, 0, 255),
      clamp(b[2] + m*0.5 - dry*0.2, 0, 255),
    ];
  }, 11);
  const grassNor = normalFromHeight((x,y) => fbm(x/S*30, y/S*30, 3, 2, 0.5, 11)*0.5 + 0.5, S, 3);
  const grassRgh = roughCanvas(S, 0.92, n => (n-0.5)*0.1, 11);

  // DIRT — brown, grainy
  const dirtAlb = paintAlbedo(S, [96, 70, 44], (b, n, d) => {
    const m = (n - 0.5) * 30;
    const grain = (d - 0.5) * 24;
    return [clamp(b[0]+m+grain,0,255), clamp(b[1]+m+grain*0.7,0,255), clamp(b[2]+m*0.6,0,255)];
  }, 23);
  const dirtNor = normalFromHeight((x,y) => fbm(x/S*24, y/S*24, 4, 2, 0.5, 23), S, 2.4);
  const dirtRgh = roughCanvas(S, 0.98, n => (n-0.5)*0.05, 23);

  // ROCK — grey, cracked
  const rockAlb = paintAlbedo(S, [108, 104, 98], (b, n, d) => {
    const m = (n - 0.5) * 36;
    const crack = d < 0.38 ? -38 : 0;
    return [clamp(b[0]+m+crack,0,255), clamp(b[1]+m+crack,0,255), clamp(b[2]+m+crack,0,255)];
  }, 37);
  const rockNor = normalFromHeight((x,y) => fbm(x/S*16, y/S*16, 5, 2, 0.55, 37), S, 3.2);
  const rockRgh = roughCanvas(S, 0.95, n => (n-0.5)*0.08, 37);

  // SAND — pale, soft
  const sandAlb = paintAlbedo(S, [196, 178, 132], (b, n, d) => {
    const m = (n - 0.5) * 18;
    return [clamp(b[0]+m,0,255), clamp(b[1]+m,0,255), clamp(b[2]+m,0,255)];
  }, 51);
  const sandNor = normalFromHeight((x,y) => fbm(x/S*12, y/S*12, 3, 2, 0.5, 51), S, 1.6);
  const sandRgh = roughCanvas(S, 1.0, () => 0, 51);

  return {
    grass: { map: toTexture(grassAlb,{repeat:24,anisotropy:maxAniso}), normalMap: toData(grassNor), normalScale: 0.9, roughnessMap: toData(grassRgh) },
    dirt:  { map: toTexture(dirtAlb, {repeat:22,anisotropy:maxAniso}), normalMap: toData(dirtNor),  normalScale: 0.9, roughnessMap: toData(dirtRgh) },
    rock:  { map: toTexture(rockAlb, {repeat:18,anisotropy:maxAniso}), normalMap: toData(rockNor),  normalScale: 1.1, roughnessMap: toData(rockRgh) },
    sand:  { map: toTexture(sandAlb, {repeat:20,anisotropy:maxAniso}), normalMap: toData(sandNor),  normalScale: 0.6, roughnessMap: toData(sandRgh) },
  };
}

// A single shared wood material detail (for building planks / fences).
export function woodTexture(size = 256, tint = [120, 80, 45]) {
  const c = canvas(size, size);
  const ctx = c.getContext('2d');
  const img = ctx.createImageData(size, size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const grain = Math.sin(y / size * Math.PI * 28 + fbm(x/40,y/40,3)*4) * 0.5 + 0.5;
      const ring = fbm(x/size*3, y/size*40, 4, 2, 0.5, 7);
      const m = (grain*0.5 + ring*0.5 - 0.5) * 50;
      const i = (y*size+x)*4;
      img.data[i] = clamp(tint[0]+m,0,255);
      img.data[i+1] = clamp(tint[1]+m*0.8,0,255);
      img.data[i+2] = clamp(tint[2]+m*0.6,0,255);
      img.data[i+3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  return toTexture(c, { repeat: 1 });
}
