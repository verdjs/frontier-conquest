// game/hud.js — DOM HUD: resource bar, minimatp, build menu, selection panel,
// win/lose screens, toasts, selection box, placement ghost.
//
// All game actions are passed in as callbacks from main.js so we avoid
// dynamic imports which break the Vite production build.

import { UNITS, BUILDINGS, AGES, AGE_UP_COST, MAP } from '../config.js';
import { clamp, formatNum, cssColor, fmtCost } from '../util.js';

export function createHUD({ state, scene, camera, terrainInfo, actions }) {
  const { onTrainUnit, onAgeUp, onStartPlacement, inputRef } = actions;

  // ---- DOM refs ----
  const $ = id => document.getElementById(id);
  const loadBar  = $('loadBar');
  const loading  = $('loading');
  const selTitle = $('selTitle');
  const selDesc  = $('selDesc');
  const selStats = $('selStats');
  const selPortrait = $('selPortrait');
  const cmdGrid  = $('cmdGrid');
  const cmdHint  = $('cmdHint');
  const minimap  = $('minimap');
  const minimapCtx = minimap.getContext('2d');
  const selBox   = $('selBox');
  const placementHint = $('placementHint');
  const gameOver = $('gameOver');
  const goTitle  = $('goTitle');
  const goText   = $('goText');
  const goRestart = $('goRestart');

  // ---- Loading progress ----
  function setLoadProgress(pct) {
    if (loadBar) loadBar.style.width = `${pct}%`;
  }

  function hideLoading() {
    if (loading) loading.classList.add('hidden');
  }

  // ---- Resource bar ----
  function updateResourceBar() {
    const res = state.resources;
    for (const r of ['wood', 'food', 'gold']) {
      const el = $(`res-${r}`);
      if (!el) continue;
      const valEl = el.querySelector('.val');
      if (valEl) valEl.textContent = formatNum(res[r]);
    }
    const popEl = $('res-pop');
    if (popEl) {
      const v = popEl.querySelector('.val');
      if (v) v.textContent = `${state.currentPop}/${state.popCap}`;
    }
    const ageBadge = $('ageBadge');
    if (ageBadge) {
      const v = ageBadge.querySelector('.val');
      if (v) {
        const ageDef = AGES[state.age];
        v.textContent = ageDef ? ageDef.name : 'Dark';
        v.style.color = cssColor(ageDef?.color || 0x6b5436);
      }
    }
  }

  // ---- Selection panel ----
  function updateSelectionPanel(entity) {
    if (!entity) {
      selTitle.textContent = 'No selection';
      selDesc.textContent = 'Click a unit or building. Drag to box-select.';
      selPortrait.textContent = '—';
      selStats.innerHTML = '';
      updateCommandGrid(null);
      return;
    }
    const ud = entity.userData;
    const def = ud.type === 'unit' ? UNITS[ud.unitType] : BUILDINGS[ud.buildingType];
    selTitle.textContent = def?.name || 'Unknown';
    selDesc.textContent = def?.desc || '';
    selPortrait.textContent = def?.icon || '?';

    selStats.innerHTML = '';
    const hpPct = Math.max(0, ud.hp / ud.maxHp);
    selStats.innerHTML += `<div class="stat-row"><span>❤️ HP</span><div class="bar-wrap"><div class="bar hp" style="width:${hpPct*100}%"></div></div><span>${Math.ceil(ud.hp)}/${ud.maxHp}</span></div>`;
    if (ud.constructionProgress !== undefined && ud.constructionProgress < 1.0) {
      selStats.innerHTML += `<div class="stat-row"><span>🔨 Build</span><div class="bar-wrap"><div class="bar progress" style="width:${ud.constructionProgress*100}%"></div></div><span>${Math.floor(ud.constructionProgress*100)}%</span></div>`;
    }
    if (ud.damage) selStats.innerHTML += `<div class="stat-row"><span>⚔️ Dmg</span><span>${ud.damage}</span></div>`;
    if (ud.armor)  selStats.innerHTML += `<div class="stat-row"><span>🛡️ Armor</span><span>${ud.armor}</span></div>`;
    if (ud.speed)  selStats.innerHTML += `<div class="stat-row"><span>🏃 Speed</span><span>${ud.speed.toFixed(1)}</span></div>`;
    updateCommandGrid(entity);
  }

  // ---- Command grid ----
  function updateCommandGrid(entity) {
    cmdGrid.innerHTML = '';
    cmdHint.textContent = '';
    if (!entity) { cmdHint.textContent = 'Select a unit or building to see commands.'; return; }

    const ud = entity.userData;
    if (ud.type === 'building') {
      const trains = ud.trains || [];
      if (trains.length === 0) { cmdHint.textContent = 'This building does not train units.'; return; }
      cmdHint.textContent = 'Train units:';
      for (const unitType of trains) {
        const def = UNITS[unitType];
        if (!def || def.minAge > state.age) continue;
        const btn = document.createElement('div');
        btn.className = 'cmdBtn';
        btn.innerHTML = `<span class="ico">${def.icon}</span><span class="nm">${def.name}</span><span class="cost">${fmtCost(def.cost)}</span>`;
        btn.title = `${def.name}\n${def.desc}`;
        btn.addEventListener('click', () => onTrainUnit(entity, unitType));
        cmdGrid.appendChild(btn);
      }
      if (ud.canAgeUp) {
        const nextAge = state.age + 1;
        if (nextAge < AGES.length) {
          const btn = document.createElement('div');
          btn.className = 'cmdBtn';
          btn.innerHTML = `<span class="ico">⬆️</span><span class="nm">${AGES[nextAge].name} Age</span><span class="cost">${fmtCost(AGE_UP_COST[nextAge])}</span>`;
          btn.title = `Advance to ${AGES[nextAge].name} Age`;
          btn.addEventListener('click', () => onAgeUp());
          cmdGrid.appendChild(btn);
        }
      }
    } else if (ud.type === 'unit' && ud.builder) {
      cmdHint.textContent = 'Build:';
      for (const [bType, def] of Object.entries(BUILDINGS)) {
        if (def.minAge > state.age) continue;
        const btn = document.createElement('div');
        btn.className = 'cmdBtn';
        btn.innerHTML = `<span class="ico">${def.icon}</span><span class="nm">${def.name}</span><span class="cost">${fmtCost(def.cost)}</span>`;
        btn.title = `${def.name}\n${def.desc}`;
        btn.addEventListener('click', () => {
          inputRef.setPlacementMode({ buildingType: bType });
          _showPlacementHint(def.name, def.footprint);
        });
        cmdGrid.appendChild(btn);
      }
    } else {
      cmdHint.textContent = 'Right-click enemies to attack. Right-click resources to gather.';
    }
  }

  // ---- Minimap ----
  function updateMinimap() {
    const w = minimap.width, h = minimap.height;
    const mapSize = terrainInfo.size || MAP.size;
    const scale = w / mapSize;
    minimapCtx.fillStyle = '#1a2a1a';
    minimapCtx.fillRect(0, 0, w, h);

    if (terrainInfo.heightData) {
      const imgData = minimapCtx.createImageData(w, h);
      const segs = terrainInfo.segs;
      const half = mapSize / 2;
      for (let py = 0; py < h; py++) {
        for (let px = 0; px < w; px++) {
          const wx = (px / w) * mapSize - half;
          const wz = (py / h) * mapSize - half;
          const gx = clamp(Math.floor(((wx + half) / mapSize) * segs), 0, segs);
          const gz = clamp(Math.floor(((wz + half) / mapSize) * segs), 0, segs);
          const terrainH = terrainInfo.heightData[gz * (segs + 1) + gx] || 0;
          const i = (py * w + px) * 4;
          if (terrainH < 0.5) {
            imgData.data[i] = 30; imgData.data[i+1] = 60; imgData.data[i+2] = 90; imgData.data[i+3] = 255;
          } else {
            const v = clamp(terrainH / 18, 0, 1);
            imgData.data[i] = 40 + v * 60; imgData.data[i+1] = 60 + v * 40; imgData.data[i+2] = 30 + v * 20; imgData.data[i+3] = 255;
          }
        }
      }
      minimapCtx.putImageData(imgData, 0, 0);
    }

    for (const entity of state.entities) {
      if (entity.userData.dead) continue;
      const ud = entity.userData;
      const ex = (ud.x + mapSize / 2) * scale;
      const ez = (ud.z + mapSize / 2) * scale;
      if (ud.type === 'unit') {
        minimapCtx.fillStyle = ud.team === 'player' ? '#4fa3d8' : '#d9534f';
        minimapCtx.fillRect(ex - 1.5, ez - 1.5, 3, 3);
      } else if (ud.type === 'building') {
        minimapCtx.fillStyle = ud.team === 'player' ? '#6fb8e8' : '#e07a6a';
        const sz = Math.max(3, (ud.footprint?.[0] || 3) * scale * 0.3);
        minimapCtx.fillRect(ex - sz/2, ez - sz/2, sz, sz);
      } else if (ud.resource) {
        minimapCtx.fillStyle = ud.resource === 'wood' ? '#8a5a2b' : ud.resource === 'food' ? '#c8553d' : '#d4a017';
        minimapCtx.fillRect(ex - 1, ez - 1, 2, 2);
      }
    }

    // Camera viewport rect.
    const camTarget = inputRef.getCamTarget();
    const camDist  = inputRef.getCamDist() || 55;
    if (camTarget) {
      const vw = camDist * 0.6 * scale;
      const vh = camDist * 0.4 * scale;
      minimapCtx.strokeStyle = '#ffffff88';
      minimapCtx.lineWidth = 1;
      minimapCtx.strokeRect((camTarget.x + mapSize / 2) * scale - vw / 2, (camTarget.z + mapSize / 2) * scale - vh / 2, vw, vh);
    }
  }

  // ---- Selection box ----
  function showSelectionBox(x, y) { selBox.style.display = 'block'; selBox.style.left = `${x}px`; selBox.style.top = `${y}px`; selBox.style.width = '0px'; selBox.style.height = '0px'; }
  function updateSelectionBox(x1, y1, x2, y2) { selBox.style.left = `${Math.min(x1,x2)}px`; selBox.style.top = `${Math.min(y1,y2)}px`; selBox.style.width = `${Math.abs(x2-x1)}px`; selBox.style.height = `${Math.abs(y2-y1)}px`; }
  function hideSelectionBox() { selBox.style.display = 'none'; }
  function getSelectionBoxCoords() { return { x1: parseFloat(selBox.style.left), y1: parseFloat(selBox.style.top), x2: parseFloat(selBox.style.left) + parseFloat(selBox.style.width), y2: parseFloat(selBox.style.top) + parseFloat(selBox.style.height) }; }

  // ---- Placement ----
  function _showPlacementHint(name, footprint) { placementHint.innerHTML = `<b>Placing: ${name}</b><br>Size: ${footprint[0]}×${footprint[1]}<br>Click to place · ESC to cancel`; placementHint.classList.add('show'); }
  function hidePlacementHint() { placementHint.classList.remove('show'); }

  let placementGhost = null;

  function startBuildingPlacement(buildingType, point) {
    if (placementGhost) scene.remove(placementGhost);
    const def = BUILDINGS[buildingType];
    if (!def) return;
    placementGhost = new THREE.Mesh(
      new THREE.BoxGeometry(def.footprint[0], def.height, def.footprint[1]),
      new THREE.MeshStandardMaterial({ color: 0x4fa3d8, transparent: true, opacity: 0.4, depthWrite: false })
    );
    placementGhost.position.set(point.x, point.y + def.height / 2, point.z);
    placementGhost.userData.buildingType = buildingType;
    scene.add(placementGhost);
    _showPlacementHint(def.name, def.footprint);
  }

  function updatePlacementGhost(point) {
    if (!placementGhost) return;
    const bt = placementGhost.userData.buildingType || 'house';
    const def = BUILDINGS[bt] || { height: 2 };
    placementGhost.position.set(point.x, point.y + (def.height || 2) / 2, point.z);
    placementGhost.material.color.setHex(_checkPlacementValid(point) ? 0x4fa3d8 : 0xd9534f);
    placementGhost.material.opacity = _checkPlacementValid(point) ? 0.45 : 0.3;
  }

  function _checkPlacementValid(point) {
    const half = (terrainInfo.size || MAP.size) / 2 - 3;
    if (point.x < -half || point.x > half || point.z < -half || point.z > half) return false;
    if (terrainInfo.heightData) {
      const segs = terrainInfo.segs;
      const ts = terrainInfo.size || MAP.size;
      const gx = clamp(Math.floor(((point.x + ts/2) / ts) * segs), 0, segs);
      const gz = clamp(Math.floor(((point.z + ts/2) / ts) * segs), 0, segs);
      const h = terrainInfo.heightData[gz * (segs + 1) + gx] || 0;
      if (h < 0.5) return false;
    }
    return true;
  }

  function confirmPlacement() {
    if (!placementGhost) return;
    const pos = placementGhost.position;
    const mode = inputRef.getPlacementMode();
    if (mode) {
      const building = onStartPlacement(mode.buildingType, pos.x, pos.z);
      if (building) {
        scene.add(building);
        showToast(`Building ${BUILDINGS[mode.buildingType].name}...`);
      }
    }
    scene.remove(placementGhost);
    placementGhost = null;
    inputRef.setPlacementMode(null);
    hidePlacementHint();
  }

  function cancelPlacement() {
    if (placementGhost) { scene.remove(placementGhost); placementGhost = null; }
    inputRef.setPlacementMode(null);
    hidePlacementHint();
  }

  // ---- Toasts ----
  function showToast(msg, duration = 3000) {
    const toast = document.createElement('div');
    toast.className = 'toast';
    toast.textContent = msg;
    document.getElementById('hud').appendChild(toast);
    setTimeout(() => toast.remove(), duration);
  }

  // ---- Game over ----
  function showGameOver(winner) {
    gameOver.classList.add('show');
    gameOver.classList.toggle('win', winner === 'player');
    gameOver.classList.toggle('lose', winner === 'enemy');
    goTitle.textContent = winner === 'player' ? 'VICTORY' : 'DEFEAT';
    goText.textContent = winner === 'player' ? 'You have crushed the enemy and claimed the land!' : 'Your town center has fallen. The enemy prevails.';
  }
  goRestart?.addEventListener('click', () => window.location.reload());

  // ---- Health bars ----
  function updateHealthBars() {
    for (const entity of state.entities) {
      if (entity.userData.dead) continue;
      const hpPct = Math.max(0, entity.userData.hp / entity.userData.maxHp);
      entity.traverse(child => {
        if (child.userData.isHpFill) {
          child.scale.x = Math.max(0.01, hpPct);
          child.material.color.setHex(hpPct > 0.6 ? 0x66cc44 : hpPct > 0.3 ? 0xccaa33 : 0xcc3333);
        }
        if (child.userData.isHpBar) child.lookAt(camera.position);
      });
    }
  }

  return {
    setLoadProgress, hideLoading,
    updateResourceBar, updateSelectionPanel, updateCommandGrid,
    updateMinimap,
    showSelectionBox, updateSelectionBox, hideSelectionBox, getSelectionBoxCoords,
    startBuildingPlacement, updatePlacementGhost, confirmPlacement, cancelPlacement,
    showToast, showGameOver, updateHealthBars,
  };
}
