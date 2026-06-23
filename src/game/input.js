// game/input.js — mouse input, camera pan/zoom, selection (click + box-select),
// right-click commands (move, gather, attack).

import * as THREE from 'three';
import { MAP } from '../config.js';
import { dist } from '../util.js';
import { queryNearby } from './state.js';

export function createInput(camera, domElement, scene, state, terrainInfo, hud) {
  const raycaster = new THREE.Raycaster();
  const mouse = new THREE.Vector2();
  const mouseWorld = new THREE.Vector3();

  // Camera state.
  const camTarget = new THREE.Vector3(0, 0, 0);
  let camDist = 55;
  let camAngle = Math.PI / 4;
  const camPitch = 0.55;
  let isDragging = false;
  let dragStart = { x: 0, y: 0 };
  let isBoxSelecting = false;
  let placementMode = null; // { buildingType } or null;

  // Edge-pan state.
  const edgeSize = 24;
  const panSpeed = 40;

  // Update camera position from orbit params.
  function updateCamera() {
    const x = camTarget.x + Math.sin(camAngle) * Math.cos(camPitch) * camDist;
    const y = camTarget.y + Math.sin(camPitch) * camDist;
    const z = camTarget.z + Math.cos(camAngle) * Math.cos(camPitch) * camDist;
    camera.position.set(x, y, z);
    camera.lookAt(camTarget);
  }

  // Convert screen mouse to normalized device coordinates.
  function updateMouse(event) {
    const rect = domElement.getBoundingClientRect();
    mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
    mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;
  }

  // Raycast to terrain.
  function raycastToTerrain() {
    raycaster.setFromCamera(mouse, camera);
    // Intersect with terrain mesh.
    const terrain = scene.children.find(c => c.userData.type === 'terrain');
    if (!terrain) return null;
    const hits = raycaster.intersectObject(terrain, false);
    if (hits.length > 0) {
      return hits[0].point;
    }
    // Fallback: intersect with a ground plane at y=0.
    const plane = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0);
    const target = new THREE.Vector3();
    raycaster.ray.intersectPlane(plane, target);
    return target;
  }

  // Raycast to entities (units + buildings).
  function raycastToEntities() {
    const alive = state.entities.filter(e => !e.userData.dead);
    raycaster.setFromCamera(mouse, camera);
    const hits = [];
    for (const entity of alive) {
      const childMeshes = [];
      entity.traverse(c => { if (c.isMesh) childMeshes.push(c); });
      const intersects = raycaster.intersectObjects(childMeshes, false);
      if (intersects.length > 0) {
        hits.push({ entity, distance: intersects[0].distance });
      }
    }
    hits.sort((a, b) => a.distance - b.distance);
    return hits;
  }

  // ---- MOUSE DOWN ----
  function onMouseDown(event) {
    updateMouse(event);

    if (event.button === 0) { // Left click.
      isDragging = true;
      dragStart = { x: event.clientX, y: event.clientY };

      // If in placement mode, try to place building.
      if (placementMode) {
        const point = raycastToTerrain();
        if (point) {
          hud.startBuildingPlacement(placementMode.buildingType, point);
        }
        return;
      }

    } else if (event.button === 2) { // Right click.
      handleRightClick();
    }
  }

  // ---- MOUSE MOVE ----
  function onMouseMove(event) {
    updateMouse(event);

    if (isDragging && !isBoxSelecting) {
      const dx = event.clientX - dragStart.x;
      const dy = event.clientY - dragStart.y;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) {
        isBoxSelecting = true;
        hud.showSelectionBox(dragStart.x, dragStart.y);
      }
    }

    if (isBoxSelecting) {
      hud.updateSelectionBox(dragStart.x, dragStart.y, event.clientX, event.clientY);
    }

    // Update placement ghost.
    if (placementMode) {
      const point = raycastToTerrain();
      if (point) {
        hud.updatePlacementGhost(point);
      }
    }
  }

  // ---- MOUSE UP ----
  function onMouseUp(event) {
    if (event.button === 0) {
      if (isBoxSelecting) {
        // Finalize box selection.
        const box = hud.getSelectionBoxCoords();
        hud.hideSelectionBox();
        performBoxSelection(box);
      } else if (isDragging) {
        // Single click selection.
        performClickSelection();
      }
      isDragging = false;
      isBoxSelecting = false;
    }
  }

  // ---- CLICK SELECTION ----
  function performClickSelection() {
    const hits = raycastToEntities();
    if (hits.length > 0) {
      // Prefer player units/buildings.
      const playerHits = hits.filter(h => h.entity.userData.team === 'player');
      const target = playerHits.length > 0 ? playerHits[0].entity : hits[0].entity;
      state.selection = [target];
      updateSelectionVisuals();
      hud.updateSelectionPanel(target);
    } else {
      // Clicked on empty ground — deselect.
      state.selection = [];
      updateSelectionVisuals();
      hud.updateSelectionPanel(null);
    }
  }

  // ---- BOX SELECTION ----
  function performBoxSelection(box) {
    // Convert screen box to a frustum-like selection.
    // We'll use a simpler approach: check which player units are within the screen rect.
    const selected = [];
    const alive = state.entities.filter(e =>
      !e.userData.dead && e.userData.team === 'player' &&
      (e.userData.type === 'unit')
    );

    for (const entity of alive) {
      const ud = entity.userData;
      const screenPos = new THREE.Vector3(ud.x, ud.y + 1, ud.z).project(camera);
      const sx = (screenPos.x * 0.5 + 0.5) * window.innerWidth;
      const sy = (-screenPos.y * 0.5 + 0.5) * window.innerHeight;

      const minX = Math.min(box.x1, box.x2);
      const maxX = Math.max(box.x1, box.x2);
      const minY = Math.min(box.y1, box.y2);
      const maxY = Math.max(box.y1, box.y2);

      if (sx >= minX && sx <= maxX && sy >= minY && sy <= maxY) {
        selected.push(entity);
      }
    }

    if (selected.length > 0) {
      state.selection = selected;
      updateSelectionVisuals();
      hud.updateSelectionPanel(selected[0]);
    }
  }

  // ---- RIGHT CLICK ----
  function handleRightClick() {
    const point = raycastToTerrain();
    if (!point) return;

    // Check if we right-clicked on an entity.
    const hits = raycastToEntities();
    const targetEntity = hits.length > 0 ? hits[0].entity : null;

    for (const selected of state.selection) {
      const ud = selected.userData;
      if (ud.dead) continue;

      // Clear previous commands.
      ud.gathering = false;
      ud.gatherTarget = null;
      ud.attackTarget = null;

      if (targetEntity) {
        const tUd = targetEntity.userData;

        // Right-click on enemy → attack.
        if (tUd.team && tUd.team !== ud.team) {
          ud.attackTarget = targetEntity;
          ud.moveTarget = { x: tUd.x, z: tUd.z };
        }
        // Right-click on resource → gather (if gatherer).
        else if (tUd.resource && ud.gatherer) {
          ud.gathering = true;
          ud.gatherTarget = { entity: targetEntity, resourceType: tUd.resource };
          ud.moveTarget = { x: tUd.x, z: tUd.z };
        }
        // Right-click on own building → move there.
        else {
          ud.moveTarget = { x: point.x, z: point.z };
        }
      } else {
        // Right-click on ground → move.
        ud.moveTarget = { x: point.x, z: point.z };
      }
    }

    // Show command feedback.
    hud.showCommandFeedback(targetEntity, point);
  }

  // ---- SELECTION VISUALS ----
  function updateSelectionVisuals() {
    // Hide all selection rings.
    for (const entity of state.entities) {
      if (entity.userData.dead) continue;
      entity.traverse(child => {
        if (child.userData.isSelectionRing) child.visible = false;
      });
    }

    // Show rings for selected.
    for (const entity of state.selection) {
      entity.traverse(child => {
        if (child.userData.isSelectionRing) child.visible = true;
      });
    }
  }

  // ---- CAMERA PAN (edge + keyboard) ----
  function tickCamera(dt, keys) {
    const pan = new THREE.Vector3();

    // Edge pan.
    const mx = mouse.x * window.innerWidth / 2;
    const my = mouse.y * window.innerHeight / 2;

    if (mx < -window.innerWidth / 2 + edgeSize) pan.x -= 1;
    if (mx > window.innerWidth / 2 - edgeSize) pan.x += 1;
    if (my < -window.innerHeight / 2 + edgeSize) pan.z -= 1;
    if (my > window.innerHeight / 2 - edgeSize) pan.z += 1;

    // Keyboard.
    if (keys['KeyW'] || keys['ArrowUp']) pan.z -= 1;
    if (keys['KeyS'] || keys['ArrowDown']) pan.z += 1;
    if (keys['KeyA'] || keys['ArrowLeft']) pan.x -= 1;
    if (keys['KeyD'] || keys['ArrowRight']) pan.x += 1;

    if (pan.lengthSq() > 0) {
      pan.normalize();
      // Rotate pan by camera angle.
      const cos = Math.cos(camAngle);
      const sin = Math.sin(camAngle);
      const rx = pan.x * cos - pan.z * sin;
      const rz = pan.x * sin + pan.z * cos;
      camTarget.x += rx * panSpeed * dt;
      camTarget.z += rz * panSpeed * dt;

      // Clamp to map.
      const half = MAP.size / 2 - 5;
      camTarget.x = Math.max(-half, Math.min(half, camTarget.x));
      camTarget.z = Math.max(-half, Math.min(half, camTarget.z));

      updateCamera();
    }
  }

  // ---- SCROLL ZOOM ----
  function onWheel(event) {
    camDist += event.deltaY * 0.05;
    camDist = Math.max(15, Math.min(120, camDist));
    updateCamera();
  }

  // ---- KEYBOARD ----
  const keys = {};
  function onKeyDown(e) { keys[e.code] = true; }
  function onKeyUp(e) { keys[e.code] = false; }

  // ---- CONTEXT MENU ----
  function onContextMenu(e) { e.preventDefault(); }

  // ---- BIND EVENTS ----
  domElement.addEventListener('mousedown', onMouseDown);
  domElement.addEventListener('mousemove', onMouseMove);
  domElement.addEventListener('mouseup', onMouseUp);
  domElement.addEventListener('wheel', onWheel, { passive: true });
  domElement.addEventListener('contextmenu', onContextMenu);
  window.addEventListener('keydown', onKeyDown);
  window.addEventListener('keyup', onKeyUp);

  // Initial camera position.
  updateCamera();

  return {
    updateCamera,
    tickCamera,
    updateSelectionVisuals,
    getPlacementMode: () => placementMode,
    setPlacementMode: (mode) => { placementMode = mode; },
    getCamTarget: () => camTarget,
    getCamDist: () => camDist,
  };
}
