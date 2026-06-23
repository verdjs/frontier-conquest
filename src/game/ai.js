// ai.js — enemy AI controller.
// Strategic AI loop runs on a timer (not every frame) to decide what to do:
//   1. Manage economy: keep ~60% of villagers gathering food/wood, rest on gold.
//   2. Build order: house → barracks → archery/stable → tower.
//   3. Military: train units, group them, attack player base in waves.
//   4. React: if attacked, rally nearby units to defend.

import { BUILDINGS, UNITS } from '../config.js';
// import { createUnit, createBuilding, createResourceNode } from '../entities/factories.js';
import { getTerrainHeight } from '../world/terrain.js';
import { queryNearby, refreshEntityGrid } from './state.js';
import { startTraining, startAgeUp, startConstruction } from './simulation.js';
import { dist, dist2, clamp } from '../util.js';

export function createAI(state, scene, terrainInfo) {
  let tickAccum = 0;
  let buildPhase = 0;
  let attackWaveTimer = 45; // first attack after 45s
  let attackWaveSize = 3;

  // Track AI's own buildings.
  let townCenter = null;
  let barracks = null;
  let archery = null;
  let stable = null;

  function update(dt) {
    tickAccum += dt;

    // Fast tick: training + building placement.
    if (tickAccum > 0.25) {
      tickAccum = 0;
      manageEconomy();
      manageBuildOrder();
      manageTraining();
    }

    // Slow tick: strategic decisions.
    attackWaveTimer -= dt;
    if (attackWaveTimer <= 0) {
      launchAttackWave();
      attackWaveTimer = 55 + Math.random() * 30;
      attackWaveSize = Math.min(attackWaveSize + 2, 12);
    }

    // Defense: if enemy units near our base, rally.
    defendBase();
  }

  // ---- ECONOMY ----
  function manageEconomy() {
    const villagers = state.entities.filter(e =>
      !e.userData.dead && e.userData.team === 'enemy' && e.userData.unitType === 'villager'
    );
    const tc = getAIBuilding('town_center');
    if (!tc) return;

    const tcUd = tc.userData;

    // Count what each villager is doing.
    const gathering = villagers.filter(v => v.userData.gathering).length;
    const idle = villagers.filter(v => !v.userData.gathering && !v.userData.moveTarget).length;

    // Target: keep gathering if less than 6 villagers.
    if (gathering + idle < 6 && state.resources.food >= 50 && state.currentPop < state.popCap) {
      // Train more villagers.
      startTraining(state, tc, 'villager');
    }

    // Assign idle villagers to resources.
    for (const villager of villagers) {
      if (villager.userData.gathering || villager.userData.moveTarget) continue;

      // Decide what to gather based on current resource levels.
      let resourceType;
      if (state.resources.food < 200) resourceType = 'food';
      else if (state.resources.wood < 300) resourceType = 'wood';
      else if (state.resources.gold < 150) resourceType = 'gold';
      else resourceType = 'wood';

      // Find nearest resource of that type.
      const target = findNearestResource(resourceType, tcUd.x, tcUd.z, state);
      if (target) {
        commandGather(villager, target);
      }
    }
  }

  // ---- BUILD ORDER ----
  function manageBuildOrder() {
    const tc = getAIBuilding('town_center');
    if (!tc) return;
    const tcUd = tc.userData;

    // Build houses when pop is close to cap.
    if (state.currentPop >= state.popCap - 2) {
      const pos = findBuildPosition(tcUd.x, tcUd.z, [3, 3], terrainInfo, state);
      if (pos && state.resources.wood >= 30) {
        const b = startConstruction(state, 'house', pos.x, pos.z, 'enemy', terrainInfo);
        if (b) scene.add(b);
      }
    }

    // Build barracks if we don't have one.
    if (!getAIBuilding('barracks') && state.resources.wood >= 150) {
      const pos = findBuildPosition(tcUd.x, tcUd.z, [5, 5], terrainInfo, state);
      if (pos) {
        const b = startConstruction(state, 'barracks', pos.x, pos.z, 'enemy', terrainInfo);
        if (b) { scene.add(b); barracks = b; }
      }
    }

    // Build archery range.
    if (getAIBuilding('barracks') && !getAIBuilding('archery') && state.age >= 1 && state.resources.wood >= 175) {
      const pos = findBuildPosition(tcUd.x, tcUd.z, [5, 5], terrainInfo, state);
      if (pos) {
        const b = startConstruction(state, 'archery', pos.x, pos.z, 'enemy', terrainInfo);
        if (b) { scene.add(b); archery = b; }
      }
    }

    // Build stable.
    if (getAIBuilding('barracks') && !getAIBuilding('stable') && state.age >= 1 && state.resources.wood >= 175) {
      const pos = findBuildPosition(tcUd.x, tcUd.z, [5, 5], terrainInfo, state);
      if (pos) {
        const b = startConstruction(state, 'stable', pos.x, pos.z, 'enemy', terrainInfo);
        if (b) { scene.add(b); stable = b; }
      }
    }

    // Age up when we have enough resources.
    if (state.age === 0 && state.resources.food >= 300) {
      startAgeUp(state);
    } else if (state.age === 1 && state.resources.food >= 600 && state.resources.gold >= 250) {
      startAgeUp(state);
    }
  }

  // ---- TRAINING ----
  function manageTraining() {
    const barracks = getAIBuilding('barracks');
    const archeryB = getAIBuilding('archery');
    const stableB = getAIBuilding('stable');

    // Train military units.
    if (barracks) {
      const queue = state.trainingQueues.get(barracks.userData.id);
      if (!queue || queue.length < 2) {
        if (state.resources.food >= 60 && state.resources.gold >= 20) {
          startTraining(state, barracks, 'militia');
        } else if (state.resources.food >= 35 && state.resources.wood >= 25) {
          startTraining(state, barracks, 'spearman');
        }
      }
    }

    if (archeryB) {
      const queue = state.trainingQueues.get(archeryB.userData.id);
      if (!queue || queue.length < 2) {
        if (state.resources.wood >= 25 && state.resources.gold >= 45) {
          startTraining(state, archeryB, 'archer');
        }
      }
    }

    if (stableB) {
      const queue = state.trainingQueues.get(stableB.userData.id);
      if (!queue || queue.length < 2) {
        if (state.resources.food >= 80) {
          startTraining(state, stableB, state.age >= 2 ? 'knight' : 'scout');
        }
      }
    }
  }

  // ---- ATTACK WAVES ----
  function launchAttackWave() {
    const military = state.entities.filter(e =>
      !e.userData.dead && e.userData.team === 'enemy' &&
      e.userData.type === 'unit' && e.userData.unitType !== 'villager'
    );

    // Only attack if we have enough units.
    if (military.length < attackWaveSize) return;

    // Find player town center.
    const playerTC = state.entities.find(e =>
      !e.userData.dead && e.userData.team === 'player' &&
      e.userData.type === 'building' && e.userData.buildingType === 'town_center'
    );
    if (!playerTC) return;

    const targetX = playerTC.userData.x;
    const targetZ = playerTC.userData.z;

    // Send all military to attack.
    for (const unit of military) {
      unit.userData.attackTarget = null; // clear old target
      unit.userData.gathering = false;
      unit.userData.gatherTarget = null;
      unit.userData.moveTarget = { x: targetX + (Math.random() - 0.5) * 8, z: targetZ + (Math.random() - 0.5) * 8 };
    }
  }

  // ---- DEFENSE ----
  function defendBase() {
    const enemiesNearBase = queryNearby(0, 0, 40, state, e =>
      !e.userData.dead && e.userData.team === 'player' &&
      e.userData.type === 'unit' && e.userData.unitType !== 'villager'
    );

    if (enemiesNearBase.length === 0) return;

    // Rally idle military to defend.
    const idleMilitary = state.entities.filter(e =>
      !e.userData.dead && e.userData.team === 'enemy' &&
      e.userData.type === 'unit' && e.userData.unitType !== 'villager' &&
      !e.userData.attackTarget
    );

    for (const unit of idleMilitary) {
      const closestEnemy = findClosestEntity(unit, enemiesNearBase);
      if (closestEnemy) {
        unit.userData.attackTarget = closestEnemy;
        unit.userData.gathering = false;
        unit.userData.gatherTarget = null;
      }
    }
  }

  // ---- HELPERS ----
  function getAIBuilding(type) {
    return state.entities.find(e =>
      !e.userData.dead && e.userData.team === 'enemy' &&
      e.userData.type === 'building' && e.userData.buildingType === type
    );
  }

  function findNearestResource(resourceType, x, z, state) {
    let best = null;
    let bestD = Infinity;
    for (const e of state.entities) {
      if (e.userData.dead) continue;
      if (e.userData.resource === resourceType && e.userData.resourceAmount > 0) {
        const d2 = dist2(x, z, e.userData.x, e.userData.z);
        if (d2 < bestD) { bestD = d2; best = e; }
      }
    }
    return best;
  }

  function commandGather(villager, target) {
    villager.userData.gathering = true;
    villager.userData.gatherTarget = {
      entity: target,
      resourceType: target.userData.resource,
    };
    villager.userData.moveTarget = { x: target.userData.x, z: target.userData.z };
  }

  function findBuildPosition(baseX, baseZ, footprint, terrainInfo, state) {
    const [fw, fd] = footprint;
    // Try positions in a spiral around the base.
    for (let ring = 12; ring < 40; ring += 4) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 6) {
        const x = baseX + Math.cos(angle) * ring;
        const z = baseZ + Math.sin(angle) * ring;
        const half = terrainInfo.size / 2 - 3;
        if (x < -half || x > half || z < -half || z > half) continue;

        // Check if area is clear.
        const y = getTerrainHeight(x, z, terrainInfo.heightData, terrainInfo.size, terrainInfo.segs);
        if (y < 0.5) continue; // too close to water.

        // Check for overlaps with existing buildings.
        const nearby = queryNearby(x, z, Math.max(fw, fd) + 2, state, e =>
          e.userData.type === 'building' && !e.userData.dead
        );
        if (nearby.length === 0) {
          return { x, z };
        }
      }
    }
    return null;
  }

  function findClosestEntity(from, candidates) {
    const ud = from.userData;
    let best = null;
    let bestD = Infinity;
    for (const c of candidates) {
      const d2 = dist2(ud.x, ud.z, c.userData.x, c.userData.z);
      if (d2 < bestD) { bestD = d2; best = c; }
    }
    return best;
  }

  return { update };
}
