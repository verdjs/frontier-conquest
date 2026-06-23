// main.js — initialization, world generation, game loop.

import * as THREE from 'three';
import { MAP, START } from './config.js';
import { buildTextures } from './textures.js';
import { buildTerrain, getTerrainHeight } from './world/terrain.js';
import { buildEnvironment, updateEnvironment } from './world/environment.js';
import { createUnit, createBuilding, createResourceNode } from './entities/factories.js';
import { createGrassClump } from './foliage.js';
import { createGameState, updateEntityInGrid } from './game/state.js';
import { tickSimulation, startTraining, startAgeUp, startConstruction } from './game/simulation.js';
import { createAI } from './game/ai.js';
import { createInput } from './game/input.js';
import { createHUD } from './game/hud.js';
import { setupMinimapClick } from './game/minimap.js';
import { makeRNG } from './util.js';
import './style.css';

const SEED = 12345;

// =====================================================================
// RENDERER + SCENE + CAMERA
// =====================================================================
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.1;
document.getElementById('app').appendChild(renderer.domElement);

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.5, 500);
const state = createGameState();

// =====================================================================
// SHARED REFERENCES (mutated during world build)
// =====================================================================
const ti = { heightData: null, size: MAP.size, segs: 0 };

// Input ref — camera control methods we need before input is created.
const camCtrl = {
  setPlacementMode: () => {},
  getPlacementMode: () => null,
  getCamTarget: () => null,
  getCamDist: () => 55,
  updateCamera: () => {},
};

// =====================================================================
// HUD (created early so loading screen works)
// =====================================================================
const hud = createHUD({
  state, scene, camera,
  terrainInfo: ti,  // mutable — patched after terrain build
  actions: {
    onTrainUnit: (building, unitType) => startTraining(state, building, unitType),
    onAgeUp: () => startAgeUp(state),
    onStartPlacement: (type, x, z) => startConstruction(state, type, x, z, 'player', ti),
    inputRef: camCtrl,
  },
});

// =====================================================================
// BUILD WORLD
// =====================================================================
const rng = makeRNG(SEED);

hud.setLoadProgress(5);
const maxAniso = renderer.capabilities.getMaxAnisotropy();
const textures = buildTextures(maxAniso);

hud.setLoadProgress(15);
const terrainResult = buildTerrain(textures, SEED);
scene.add(terrainResult.mesh);
ti.heightData = terrainResult.heightData;
ti.size = terrainResult.size;
ti.segs = terrainResult.segs;

hud.setLoadProgress(30);
const env = buildEnvironment(scene, renderer);

// --- Scatter resources ---
hud.setLoadProgress(40);

function scatterResources() {
  const treePositions = [], berryPositions = [], goldPositions = [];
  for (let i = 0; i < 350; i++) {
    const x = (rng() - 0.5) * MAP.size * 0.92;
    const z = (rng() - 0.5) * MAP.size * 0.92;
    const y = getTerrainHeight(x, z, ti.heightData, ti.size, ti.segs);
    if (y < 1) continue;
    const d1 = Math.sqrt((x + MAP.size / 2 - 20) ** 2 + (z + MAP.size / 2 - 20) ** 2);
    const d2 = Math.sqrt((x - MAP.size / 2 + 20) ** 2 + (z - MAP.size / 2 + 20) ** 2);
    if (d1 < 22 || d2 < 22) continue;
    treePositions.push({ x, z, seed: rng() * 1e9 | 0 });
  }
  for (let i = 0; i < 60; i++) {
    const x = (rng() - 0.5) * MAP.size * 0.85;
    const z = (rng() - 0.5) * MAP.size * 0.85;
    if (getTerrainHeight(x, z, ti.heightData, ti.size, ti.segs) < 1) continue;
    berryPositions.push({ x, z, seed: rng() * 1e9 | 0 });
  }
  for (let i = 0; i < 30; i++) {
    const x = (rng() - 0.5) * MAP.size * 0.8;
    const z = (rng() - 0.5) * MAP.size * 0.8;
    if (getTerrainHeight(x, z, ti.heightData, ti.size, ti.segs) < 1) continue;
    goldPositions.push({ x, z, seed: rng() * 1e9 | 0 });
  }

  for (const pos of treePositions) {
    const tree = createResourceNode('tree', pos.x, pos.z, 120, pos.seed);
    if (tree) {
      const y = getTerrainHeight(pos.x, pos.z, ti.heightData, ti.size, ti.segs);
      tree.position.set(pos.x, y, pos.z);
      tree.userData.x = pos.x; tree.userData.z = pos.z; tree.userData.id = state.nextId++;
      scene.add(tree); state.entities.push(tree); updateEntityInGrid(tree, state);
    }
  }
  for (const pos of berryPositions) {
    const bush = createResourceNode('berry', pos.x, pos.z, 200, pos.seed);
    if (bush) {
      const y = getTerrainHeight(pos.x, pos.z, ti.heightData, ti.size, ti.segs);
      bush.position.set(pos.x, y, pos.z);
      bush.userData.x = pos.x; bush.userData.z = pos.z; bush.userData.id = state.nextId++;
      scene.add(bush); state.entities.push(bush); updateEntityInGrid(bush, state);
    }
  }
  for (const pos of goldPositions) {
    const ore = createResourceNode('gold_ore', pos.x, pos.z, 500, pos.seed);
    if (ore) {
      const y = getTerrainHeight(pos.x, pos.z, ti.heightData, ti.size, ti.segs);
      ore.position.set(pos.x, y, pos.z);
      ore.userData.x = pos.x; ore.userData.z = pos.z; ore.userData.id = state.nextId++;
      scene.add(ore); state.entities.push(ore); updateEntityInGrid(ore, state);
    }
  }

  for (let i = 0; i < 500; i++) {
    const x = (rng() - 0.5) * MAP.size * 0.9;
    const z = (rng() - 0.5) * MAP.size * 0.9;
    if (getTerrainHeight(x, z, ti.heightData, ti.size, ti.segs) < 0.8) continue;
    const clump = createGrassClump({ radius: 0.5, seed: rng() * 1e9 | 0 });
    clump.position.set(x, getTerrainHeight(x, z, ti.heightData, ti.size, ti.segs), z);
    scene.add(clump);
  }
}
scatterResources();

hud.setLoadProgress(60);

// =====================================================================
// PLAYER BASE
// =====================================================================
const playerSpawnX = -MAP.size / 2 + 22;
const playerSpawnZ = -MAP.size / 2 + 22;
const playerY = getTerrainHeight(playerSpawnX, playerSpawnZ, ti.heightData, ti.size, ti.segs);

const playerTC = createBuilding('town_center', 'player', 1.0);
playerTC.position.set(playerSpawnX, playerY, playerSpawnZ);
playerTC.userData.x = playerSpawnX; playerTC.userData.z = playerSpawnZ; playerTC.userData.id = state.nextId++;
scene.add(playerTC); state.entities.push(playerTC); updateEntityInGrid(playerTC, state);
state.popCap += playerTC.userData.providesPop;

for (let i = 0; i < START.villagers; i++) {
  const angle = (i / START.villagers) * Math.PI * 2;
  const dist = 5 + Math.random() * 3;
  const vx = playerSpawnX + Math.cos(angle) * dist;
  const vz = playerSpawnZ + Math.sin(angle) * dist;
  const vy = getTerrainHeight(vx, vz, ti.heightData, ti.size, ti.segs);
  const villager = createUnit('villager', 'player');
  villager.position.set(vx, vy, vz);
  villager.userData.x = vx; villager.userData.z = vz; villager.userData.id = state.nextId++;
  scene.add(villager); state.entities.push(villager); updateEntityInGrid(villager, state);
  state.currentPop += 1;
}

const housePos = { x: playerSpawnX + 10, z: playerSpawnZ + 5 };
const houseY = getTerrainHeight(housePos.x, housePos.z, ti.heightData, ti.size, ti.segs);
const house = createBuilding('house', 'player', 1.0);
house.position.set(housePos.x, houseY, housePos.z);
house.userData.x = housePos.x; house.userData.z = housePos.z; house.userData.id = state.nextId++;
scene.add(house); state.entities.push(house); updateEntityInGrid(house, state);
state.popCap += house.userData.providesPop;

hud.setLoadProgress(70);

// =====================================================================
// ENEMY BASE
// =====================================================================
const enemySpawnX = MAP.size / 2 - 22;
const enemySpawnZ = MAP.size / 2 - 22;
const enemyY = getTerrainHeight(enemySpawnX, enemySpawnZ, ti.heightData, ti.size, ti.segs);

const enemyTC = createBuilding('town_center', 'enemy', 1.0);
enemyTC.position.set(enemySpawnX, enemyY, enemySpawnZ);
enemyTC.userData.x = enemySpawnX; enemyTC.userData.z = enemySpawnZ; enemyTC.userData.id = state.nextId++;
scene.add(enemyTC); state.entities.push(enemyTC); updateEntityInGrid(enemyTC, state);

for (let i = 0; i < 4; i++) {
  const angle = (i / 4) * Math.PI * 2;
  const dist = 5 + Math.random() * 3;
  const vx = enemySpawnX + Math.cos(angle) * dist;
  const vz = enemySpawnZ + Math.sin(angle) * dist;
  const vy = getTerrainHeight(vx, vz, ti.heightData, ti.size, ti.segs);
  const villager = createUnit('villager', 'enemy');
  villager.position.set(vx, vy, vz);
  villager.userData.x = vx; villager.userData.z = vz; villager.userData.id = state.nextId++;
  scene.add(villager); state.entities.push(villager); updateEntityInGrid(villager, state);
}

const eHousePos = { x: enemySpawnX - 10, z: enemySpawnZ - 5 };
const eHouseY = getTerrainHeight(eHousePos.x, eHousePos.z, ti.heightData, ti.size, ti.segs);
const eHouse = createBuilding('house', 'enemy', 1.0);
eHouse.position.set(eHousePos.x, eHouseY, eHousePos.z);
eHouse.userData.x = eHousePos.x; eHouse.userData.z = eHousePos.z; eHouse.userData.id = state.nextId++;
scene.add(eHouse); state.entities.push(eHouse); updateEntityInGrid(eHouse, state);

hud.setLoadProgress(85);

// =====================================================================
// INPUT + CAMERA
// =====================================================================
const input = createInput(camera, renderer.domElement, scene, state, ti, hud);

// Patch camCtrl with real input methods.
camCtrl.setPlacementMode = (m) => input.setPlacementMode(m);
camCtrl.getPlacementMode = () => input.getPlacementMode();
camCtrl.getCamTarget = () => input.getCamTarget();
camCtrl.getCamDist = () => input.getCamDist();
camCtrl.updateCamera = () => input.updateCamera();

const minimapCanvas = document.getElementById('minimap');
setupMinimapClick(minimapCanvas, input);

window.addEventListener('keydown', (e) => { if (e.code === 'Escape') hud.cancelPlacement(); });
renderer.domElement.addEventListener('mousedown', (e) => {
  if (input.getPlacementMode() && e.button === 0) hud.confirmPlacement();
});

// =====================================================================
// AI
// =====================================================================
const ai = createAI(state, scene, ti);

// =====================================================================
// RESIZE
// =====================================================================
window.addEventListener('resize', () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
});

hud.setLoadProgress(100);
hud.hideLoading();

// =====================================================================
// GAME LOOP
// =====================================================================
const clock = new THREE.Clock();
let minimapTimer = 0;
let hudTimer = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const time = clock.getElapsedTime();

  if (state.gameOver) { renderer.render(scene, camera); return; }

  tickSimulation(state, dt, ti, scene);
  ai.update(dt);
  input.tickCamera(dt, {});
  updateEnvironment(env, time);
  hud.updateHealthBars();

  hudTimer += dt;
  if (hudTimer > 0.15) { hudTimer = 0; hud.updateResourceBar(); }

  minimapTimer += dt;
  if (minimapTimer > 0.5) { minimapTimer = 0; hud.updateMinimap(); }

  if (state.gameOver && !state._gameOverShown) {
    state._gameOverShown = true;
    hud.showGameOver(state.winner);
  }

  renderer.render(scene, camera);
}

animate();
