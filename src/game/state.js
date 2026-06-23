// game/state.js — world state: entity lookup, spatial grid, selection, resources.

import { START, MAP } from '../config.js';

export function createGameState() {
  return {
    entities: [],          // all game entities (units, buildings, resources)
    selection: [],         // currently selected entity objects
    resources: { ...START.resources },
    popCap: START.popCap,
    currentPop: 0,
    age: 0,                // current age index
    ageUpProgress: 0,      // 0-1 while advancing
    gameOver: false,
    winner: null,

    // Spatial grid for fast neighbor queries.
    gridCellSize: 8,
    spatialGrid: new Map(), // key="cx,cz" -> Set<entity>

    // Training queues: entityId -> [{type, progress, deflectCost}]
    trainingQueues: new Map(),
    // Construction sites: entityId -> progress
    constructionSites: new Map(),

    // Projectiles in flight.
    projectiles: [],

    nextId: 1,
  };
}

// ---- Spatial grid ----
export function gridKey(x, z, cellSize) {
  return `${Math.floor(x / cellSize)},${Math.floor(z / cellSize)}`;
}

export function updateEntityInGrid(entity, state) {
  const ud = entity.userData;
  if (!ud._gridKey) {
    ud._gridKey = gridKey(ud.x, ud.z, state.gridCellSize);
    const set = state.spatialGrid.get(ud._gridKey) || new Set();
    set.add(entity);
    state.spatialGrid.set(ud._gridKey, set);
  }
}

export function refreshEntityGrid(entity, state) {
  const cx = Math.floor(entity.userData.x / state.gridCellSize);
  const cz = Math.floor(entity.userData.z / state.gridCellSize);
  const newKey = `${cx},${cz}`;
  if (newKey !== entity.userData._gridKey) {
    // Remove from old cell.
    const oldSet = state.spatialGrid.get(entity.userData._gridKey);
    if (oldSet) oldSet.delete(entity);
    // Add to new cell.
    entity.userData._gridKey = newKey;
    const newSet = state.spatialGrid.get(newKey) || new Set();
    newSet.add(entity);
    state.spatialGrid.set(newKey, newSet);
  }
}

export function removeFromGrid(entity, state) {
  const set = state.spatialGrid.get(entity.userData._gridKey);
  if (set) set.delete(entity);
}

// Query entities within a radius.
export function queryNearby(x, z, radius, state, filterFn = null) {
  const cellSize = state.gridCellSize;
  const minCx = Math.floor((x - radius) / cellSize);
  const maxCx = Math.floor((x + radius) / cellSize);
  const minCz = Math.floor((z - radius) / cellSize);
  const maxCz = Math.floor((z + radius) / cellSize);
  const results = [];
  const r2 = radius * radius;

  for (let cx = minCx; cx <= maxCx; cx++) {
    for (let cz = minCz; cz <= maxCz; cz++) {
      const set = state.spatialGrid.get(`${cx},${cz}`);
      if (!set) continue;
      for (const entity of set) {
        const ud = entity.userData;
        const dx = ud.x - x;
        const dz = ud.z - z;
        if (dx * dx + dz * dz <= r2) {
          if (!filterFn || filterFn(entity)) {
            results.push(entity);
          }
        }
      }
    }
  }
  return results;
}

// ---- Entity helpers ----
export function getAliveEntities(state) {
  return state.entities.filter(e => !e.userData.dead);
}

export function getPlayerEntities(state) {
  return state.entities.filter(e => !e.userData.dead && e.userData.team === 'player');
}

export function getEnemyEntities(state) {
  return state.entities.filter(e => !e.userData.dead && e.userData.team === 'enemy');
}

export function getPlayerBuildings(state) {
  return state.entities.filter(e => !e.userData.dead && e.userData.team === 'player' && e.userData.type === 'building');
}

export function getTownCenter(state, team) {
  return state.entities.find(e =>
    !e.userData.dead && e.userData.team === team &&
    e.userData.type === 'building' && e.userData.buildingType === 'town_center'
  );
}
