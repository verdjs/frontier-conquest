// game/simulation.js — per-frame game logic: movement, pathfinding, gathering,
// construction, training, combat, projectiles, win/loss.

import { UNITS, BUILDINGS, AGE_UP_COST, AGE_UP_TIME, MAP } from '../config.js';
import { dist, dist2, clamp, lerp } from '../util.js';
import { createUnit, createBuilding } from '../entities/factories.js';
import { getTerrainHeight } from '../world/terrain.js';
import { queryNearby, refreshEntityGrid, removeFromGrid, getTownCenter } from './state.js';

// =====================================================================
// MAIN TICK
// =====================================================================
export function tickSimulation(state, dt, terrainInfo, scene) {
  if (state.gameOver) return;

  const alive = state.entities.filter(e => !e.userData.dead);

  for (const entity of alive) {
    const ud = entity.userData;

    // Movement.
    if (ud.moveTarget) {
      moveEntity(entity, dt, terrainInfo);
    }

    // Gathering.
    if (ud.gathering) {
      tickGathering(entity, state, dt, scene);
    }

    // Combat.
    if (ud.attackTarget || ud.type === 'building') {
      tickCombat(entity, state, dt, scene);
    }

    // Farm food generation.
    if (ud.isFarm && ud.constructionProgress >= 1.0) {
      state.resources.food += (ud.foodRate || 0) * dt;
    }

    // Tower attacks.
    if (ud.isTower && ud.constructionProgress >= 1.0) {
      tickTowerAttack(entity, state, dt, scene);
    }

    // Refresh spatial grid position.
    refreshEntityGrid(entity, state);
  }

  // Process training queues.
  tickTrainingQueues(state, dt);

  // Process construction.
  tickConstruction(state, dt, terrainInfo);

  // Process projectiles.
  tickProjectiles(state, dt, scene);

  // Check win/loss.
  checkWinLoss(state);

  // Age-up timer.
  if (state.ageUpProgress > 0) {
    const targetAge = state.ageUpTarget || (state.age + 1);
    const requiredTime = AGE_UP_TIME[targetAge] || 20;
    state.ageUpProgress += dt / requiredTime;
    if (state.ageUpProgress >= 1.0) {
      state.age = targetAge;
      state.ageUpProgress = 0;
      state.ageUpTarget = 0;
    }
  }
}

// =====================================================================
// MOVEMENT
// =====================================================================
function moveEntity(entity, dt, terrainInfo) {
  const ud = entity.userData;
  const tx = ud.moveTarget.x;
  const tz = ud.moveTarget.z;
  const dx = tx - ud.x;
  const dz = tz - ud.z;
  const d = Math.sqrt(dx * dx + dz * dz);

  if (d < 0.15) {
    ud.x = tx;
    ud.z = tz;
    ud.moveTarget = null;
    return;
  }

  const step = ud.speed * dt;
  const ratio = Math.min(step / d, 1);
  ud.x += dx * ratio;
  ud.z += dz * ratio;

  // Clamp to map.
  const half = MAP.size / 2 - 1;
  ud.x = clamp(ud.x, -half, half);
  ud.z = clamp(ud.z, -half, half);

  // Snap to terrain.
  const ty = getTerrainHeight(ud.x, ud.z, terrainInfo.heightData, terrainInfo.size, terrainInfo.segs);
  // Smooth Y for cavalry (they ride on top).
  const targetY = ty + (ud.cavalry ? 0.05 : 0);
  entity.position.y = lerp(entity.position.y, targetY, 0.15);

  entity.position.x = ud.x;
  entity.position.z = ud.z;

  // Face direction.
  if (d > 0.05) {
    const angle = Math.atan2(dx, dz);
    // Smooth rotation.
    let curAngle = entity.rotation.y;
    let diff = angle - curAngle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    entity.rotation.y += diff * Math.min(1, dt * 8);
  }
}

// =====================================================================
// GATHERING
// =====================================================================
function tickGathering(entity, state, dt, scene) {
  const ud = entity.userData;
  const target = ud.gatherTarget; // { entity, resourceType }
  if (!target || !target.entity || target.entity.userData.dead) {
    // Target lost, find a new one or go home.
    ud.gathering = false;
    ud.gatherTarget = null;
    return;
  }

  const targetUd = target.entity.userData;
  const d = dist(ud.x, ud.z, targetUd.x, targetUd.z);

  if (d > ud.range + targetUd.radius + 1.5) {
    // Move closer.
    ud.moveTarget = { x: targetUd.x, z: targetUd.z };
    return;
  }

  // In range — stop moving and gather.
  ud.moveTarget = null;

  // Check if carrying capacity reached.
  if (ud.carriedResource && ud.carriedAmount >= ud.carryCap) {
    // Go to nearest dropoff.
    const dropoff = findNearestDropoff(entity, state);
    if (dropoff) {
      const dd = dist(ud.x, ud.z, dropoff.userData.x, dropoff.userData.z);
      if (dd < 4) {
        // Deposit.
        state.resources[ud.carriedResource] += ud.carriedAmount;
        ud.carriedResource = null;
        ud.carriedAmount = 0;
      } else {
        ud.moveTarget = { x: dropoff.userData.x, z: dropoff.userData.z };
      }
    }
    return;
  }

  // Gather from target.
  const rate = (ud.gatherRate || {})[target.resourceType] || 0.3;
  const gathered = rate * dt;

  if (targetUd.resourceAmount !== undefined) {
    targetUd.resourceAmount -= gathered;
    if (targetUd.resourceAmount <= 0) {
      // Resource depleted.
      killEntity(target.entity, state, scene);
      ud.gathering = false;
      ud.gatherTarget = null;
      return;
    }
  }

  ud.carriedResource = target.resourceType;
  ud.carriedAmount = (ud.carriedAmount || 0) + gathered;
}

function findNearestDropoff(entity, state) {
  const ud = entity.userData;
  let best = null;
  let bestD = Infinity;
  for (const e of state.entities) {
    if (e.userData.dead) continue;
    if (e.userData.team === ud.team && e.userData.dropoff) {
      const d = dist2(ud.x, ud.z, e.userData.x, e.userData.z);
      if (d < bestD) { bestD = d; best = e; }
    }
  }
  return best;
}

// =====================================================================
// COMBAT
// =====================================================================
function tickCombat(entity, state, dt, scene) {
  const ud = entity.userData;

  // Buildings don't attack on their own (towers handled separately).
  if (ud.type === 'building' && !ud.isTower) return;

  // Find target.
  let target = ud.attackTarget;
  if (!target || target.userData.dead) {
    // Auto-acquire target in range.
    target = findAttackTarget(entity, state);
    ud.attackTarget = target;
  }

  if (!target) return;

  const tUd = target.userData;
  const d = dist(ud.x, ud.z, tUd.x, tUd.z);
  const attackRange = ud.range || 1.1;

  if (d > attackRange + 1.5) {
    // Move to target.
    ud.moveTarget = { x: tUd.x, z: tUd.z };
    return;
  }

  // In range.
  ud.moveTarget = null;

  // Attack timer.
  ud.attackTimer = (ud.attackTimer || 0) - dt;
  if (ud.attackTimer > 0) return;

  ud.attackTimer = ud.atkSpeed || 1.0;

  // Deal damage.
  let damage = ud.damage || 5;
  // Bonus vs cavalry.
  if (ud.bonusVsCav && tUd.cavalry) damage += ud.bonusVsCav;
  // Armor reduction.
  damage = Math.max(1, damage - (tUd.armor || 0));

  tUd.hp -= damage;

  // Projectile for ranged units.
  if (ud.projectile) {
    fireProjectile(entity, target, damage, state, scene);
  }

  // Check kill.
  if (tUd.hp <= 0) {
    killEntity(target, state, scene);
    ud.attackTarget = null;
  }
}

function tickTowerAttack(tower, state, dt, scene) {
  const ud = tower.userData;
  ud.attackTimer = (ud.attackTimer || 0) - dt;
  if (ud.attackTimer > 0) return;

  // Find nearest enemy in range.
  const enemies = queryNearby(ud.x, ud.z, ud.range, state, e =>
    !e.userData.dead && e.userData.team !== ud.team
  );
  if (enemies.length === 0) return;

  // Attack closest.
  let closest = enemies[0];
  let closestD = dist2(ud.x, ud.z, closest.userData.x, closest.userData.z);
  for (let i = 1; i < enemies.length; i++) {
    const d2 = dist2(ud.x, ud.z, enemies[i].userData.x, enemies[i].userData.z);
    if (d2 < closestD) { closestD = d2; closest = enemies[i]; }
  }

  ud.attackTimer = ud.atkSpeed || 1.2;

  // Tower fires a fast projectile.
  fireProjectile(tower, closest, ud.damage || 12, state, scene);
}

function findAttackTarget(entity, state) {
  const ud = entity.userData;
  const range = ud.los || 9;
  const enemies = queryNearby(ud.x, ud.z, range, state, e =>
    !e.userData.dead && e.userData.team !== ud.team
  );
  if (enemies.length === 0) return null;

  // Closest enemy.
  let best = enemies[0];
  let bestD = dist2(ud.x, ud.z, best.userData.x, best.userData.z);
  for (let i = 1; i < enemies.length; i++) {
    const d2 = dist2(ud.x, ud.z, enemies[i].userData.x, enemies[i].userData.z);
    if (d2 < bestD) { bestD = d2; best = enemies[i]; }
  }
  return best;
}

function fireProjectile(from, to, damage, state, scene) {
  const fromUd = from.userData;
  // Simple arrow mesh.
  const geo = new THREE.ConeGeometry(0.04, 0.3, 4);
  const mat = new THREE.MeshStandardMaterial({ color: 0xcccccc, roughness: 0.3, metalness: 0.6 });
  const arrow = new THREE.Mesh(geo, mat);
  arrow.position.set(fromUd.x, 1.2, fromUd.z);
  scene.add(arrow);

  state.projectiles.push({
    mesh: arrow,
    target: to,
    damage,
    speed: 30,
    fromTeam: fromUd.team,
    from: from,
  });
}

function tickProjectiles(state, dt, scene) {
  for (let i = state.projectiles.length - 1; i >= 0; i--) {
    const p = state.projectiles[i];
    if (!p.target || p.target.userData.dead) {
      scene.remove(p.mesh);
      state.projectiles.splice(i, 1);
      continue;
    }

    const tUd = p.target.userData;
    const dx = tUd.x - p.mesh.position.x;
    const dz = tUd.z - p.mesh.position.z;
    const dy = 1.2 - p.mesh.position.y;
    const d = Math.sqrt(dx * dx + dz * dz + dy * dy);

    if (d < 1.0) {
      // Hit.
      tUd.hp -= p.damage;
      if (tUd.hp <= 0) {
        killEntity(p.target, state, scene);
      }
      scene.remove(p.mesh);
      state.projectiles.splice(i, 1);
      continue;
    }

    const step = p.speed * dt;
    const ratio = Math.min(step / d, 1);
    p.mesh.position.x += dx * ratio;
    p.mesh.position.y += dy * ratio;
    p.mesh.position.z += dz * ratio;
    p.mesh.lookAt(tUd.x, 1.2, tUd.z);
  }
}

// =====================================================================
// CONSTRUCTION
// =====================================================================
export function startConstruction(state, buildingType, x, z, team, terrainInfo) {
  const def = BUILDINGS[buildingType];
  if (!def) return null;

  // Check cost.
  const cost = def.cost;
  if (cost.wood && state.resources.wood < cost.wood) return null;
  if (cost.food && state.resources.food < cost.food) return null;
  if (cost.gold && state.resources.gold < cost.gold) return null;

  // Deduct cost.
  if (cost.wood) state.resources.wood -= cost.wood;
  if (cost.food) state.resources.food -= cost.food;
  if (cost.gold) state.resources.gold -= cost.gold;

  // Create building at 0 progress.
  const building = createBuilding(buildingType, team, 0);
  const y = getTerrainHeight(x, z, terrainInfo.heightData, terrainInfo.size, terrainInfo.segs);
  building.position.set(x, y, z);
  building.userData.x = x;
  building.userData.z = z;
  building.userData.id = state.nextId++;
  building.userData.constructionProgress = 0;
  building.userData.buildTime = def.buildTime;

  state.entities.push(building);
  state.constructionSites.set(building.userData.id, { progress: 0, buildTime: def.buildTime });

  return building;
}

function tickConstruction(state, dt, terrainInfo) {
  for (const [id, site] of state.constructionSites) {
    site.progress += dt / site.buildTime;
    if (site.progress >= 1.0) {
      site.progress = 1.0;
      state.constructionSites.delete(id);
    }

    // Update building visual.
    const entity = state.entities.find(e => e.userData.id === id);
    if (entity) {
      entity.userData.constructionProgress = site.progress;
      // Update scaffolding visibility.
      entity.traverse(child => {
        if (child.userData.isScaffolding) {
          child.visible = site.progress < 1.0;
          if (site.progress < 1.0) {
            child.scale.y = site.progress;
            child.position.y = (entity.userData.height * site.progress) / 2;
          }
        }
      });

      // When complete, update pop cap.
      if (site.progress >= 1.0) {
        state.popCap += entity.userData.providesPop || 0;
      }
    }
  }
}

// =====================================================================
// TRAINING
// =====================================================================
export function startTraining(state, building, unitType) {
  const def = UNITS[unitType];
  if (!def) return false;

  // Check cost.
  const cost = def.cost;
  if (cost.food && state.resources.food < cost.food) return false;
  if (cost.gold && state.resources.gold < cost.gold) return false;
  if (cost.wood && state.resources.wood < cost.wood) return false;

  // Check pop cap.
  if (state.currentPop + def.popCost > state.popCap) return false;

  // Deduct cost.
  if (cost.food) state.resources.food -= cost.food;
  if (cost.gold) state.resources.gold -= cost.gold;
  if (cost.wood) state.resources.wood -= cost.wood;

  // Add to queue.
  const queue = state.trainingQueues.get(building.userData.id) || [];
  queue.push({ type: unitType, progress: 0, trainTime: def.trainTime });
  state.trainingQueues.set(building.userData.id, queue);

  return true;
}

function tickTrainingQueues(state, dt) {
  for (const [buildingId, queue] of state.trainingQueues) {
    if (queue.length === 0) {
      state.trainingQueues.delete(buildingId);
      continue;
    }

    const building = state.entities.find(e => e.userData.id === buildingId);
    if (!building || building.userData.dead) {
      state.trainingQueues.delete(buildingId);
      continue;
    }

    // Train the first item in queue.
    const item = queue[0];
    item.progress += dt / item.trainTime;

    if (item.progress >= 1.0) {
      // Spawn unit.
      const bUd = building.userData;
      const unit = createUnit(item.type, bUd.team);
      // Spawn near the building.
      const angle = Math.random() * Math.PI * 2;
      const dist = 4 + Math.random() * 2;
      const ux = bUd.x + Math.cos(angle) * dist;
      const uz = bUd.z + Math.sin(angle) * dist;
      unit.position.set(ux, 0, uz);
      unit.userData.x = ux;
      unit.userData.z = uz;
      unit.userData.id = state.nextId++;
      state.entities.push(unit);
      state.currentPop += UNITS[item.type].popCost || 1;

      queue.shift();
      if (queue.length === 0) {
        state.trainingQueues.delete(buildingId);
      }
    }
  }
}

// =====================================================================
// AGE UP
// =====================================================================
export function startAgeUp(state) {
  const nextAge = state.age + 1;
  if (nextAge >= 4) return false;
  const cost = AGE_UP_COST[nextAge];
  if (!cost) return false;

  if (cost.food && state.resources.food < cost.food) return false;
  if (cost.gold && state.resources.gold < cost.gold) return false;

  if (cost.food) state.resources.food -= cost.food;
  if (cost.gold) state.resources.gold -= cost.gold;

  state.ageUpProgress = 0.01;
  state.ageUpTarget = nextAge;
  return true;
}

// =====================================================================
// ENTITY LIFECYCLE
// =====================================================================
export function killEntity(entity, state, scene) {
  const ud = entity.userData;
  if (ud.dead) return;
  ud.dead = true;

  // Remove from selection.
  const selIdx = state.selection.indexOf(entity);
  if (selIdx !== -1) state.selection.splice(selIdx, 1);

  // Update pop count.
  if (ud.type === 'unit') {
    state.currentPop -= ud.popCost || 1;
  }

  // Remove from grid.
  removeFromGrid(entity, state);

  // Remove from scene.
  scene.remove(entity);

  // Clean up any references.
  for (const e of state.entities) {
    if (e.userData.attackTarget === entity) e.userData.attackTarget = null;
    if (e.userData.gatherTarget?.entity === entity) {
      e.userData.gatherTarget = null;
      e.userData.gathering = false;
    }
  }
}

// =====================================================================
// WIN / LOSS
// =====================================================================
function checkWinLoss(state) {
  if (state.gameOver) return;

  const playerTC = getTownCenter(state, 'player');
  const enemyTC = getTownCenter(state, 'enemy');

  if (!playerTC) {
    state.gameOver = true;
    state.winner = 'enemy';
  } else if (!enemyTC) {
    state.gameOver = true;
    state.winner = 'player';
  }
}
