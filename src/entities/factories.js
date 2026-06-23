// entities/factories.js — build readable unit & building meshes.
// Every entity uses MeshStandardMaterial with hand-painted procedural textures
// so they read clearly against the terrain. Silhouettes are exaggerated for RTS readability.

import * as THREE from 'three';
import { UNITS, BUILDINGS, COLORS, RESOURCE_NODES } from '../config.js';
import { createTree, createBush, createGrassClump, createRock } from '../foliage.js';
import { woodTexture } from '../textures.js';
import { clamp, makeRNG, fbm } from '../util.js';

// =====================================================================
// COLOR HELPERS
// =====================================================================
function teamColor(team) {
  return team === 'player' ? COLORS.player : team === 'enemy' ? COLORS.enemy : COLORS.neutral;
}

// =====================================================================
// UNIT FACTORY
//    Builds a compound mesh for each unit type. The mesh is designed to be
//    instantly readable: distinct body shape, team-colored accent, and a
//    floating health bar above.
// =====================================================================
export function createUnit(type, team = 'player') {
  const def = UNITS[type];
  if (!def) throw new Error(`Unknown unit type: ${type}`);

  const group = new THREE.Group();
  const tc = teamColor(team);
  const rng = makeRNG(Math.random() * 1e9 | 0);

  // --- Body ---
  const bodyColor = new THREE.Color(tc.primary);
  const accentColor = new THREE.Color(tc.accent);

  if (type === 'villager') {
    // Simple humanoid: torso + head + legs.
    const bodyMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.85, metalness: 0.0 });
    const clothMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.9, metalness: 0.0 });
    const skinMat  = new THREE.MeshStandardMaterial({ color: 0xd4a574, roughness: 0.8, metalness: 0.0 });

    // Legs.
    const legGeo = new THREE.CylinderGeometry(0.1, 0.12, 0.5, 5);
    const legL = new THREE.Mesh(legGeo, bodyMat); legL.position.set(-0.12, 0.25, 0);
    const legR = new THREE.Mesh(legGeo, bodyMat); legR.position.set(0.12, 0.25, 0);
    group.add(legL, legR);

    // Torso.
    const torsoGeo = new THREE.BoxGeometry(0.45, 0.55, 0.28);
    const torso = new THREE.Mesh(torsoGeo, clothMat);
    torso.position.y = 0.68;
    group.add(torso);

    // Head.
    const headGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const head = new THREE.Mesh(headGeo, skinMat);
    head.position.y = 1.12;
    group.add(head);

    // Tool (axe/hammer) in hand.
    const toolGeo = new THREE.BoxGeometry(0.06, 0.35, 0.06);
    const toolMat = new THREE.MeshStandardMaterial({ color: 0x6a5a3a, roughness: 0.7, metalness: 0.1 });
    const tool = new THREE.Mesh(toolGeo, toolMat);
    tool.position.set(0.32, 0.7, 0);
    tool.rotation.z = -0.3;
    group.add(tool);

    // Team flag on back.
    const flagPole = new THREE.Mesh(
      new THREE.CylinderGeometry(0.015, 0.015, 0.6, 4),
      new THREE.MeshStandardMaterial({ color: 0x5a4a2a })
    );
    flagPole.position.set(-0.15, 1.1, 0);
    group.add(flagPole);
    const flagGeo = new THREE.PlaneGeometry(0.22, 0.14);
    const flagMat = new THREE.MeshStandardMaterial({ color: accentColor, side: THREE.DoubleSide, roughness: 0.9 });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(-0.04, 1.32, 0);
    group.add(flag);

  } else if (type === 'militia' || type === 'spearman') {
    // Armored infantry.
    const armorMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.6, metalness: 0.25 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.4, metalness: 0.6 });
    const skinMat  = new THREE.MeshStandardMaterial({ color: 0xd4a574, roughness: 0.8, metalness: 0.0 });

    // Legs.
    const legGeo = new THREE.CylinderGeometry(0.12, 0.14, 0.55, 5);
    const legL = new THREE.Mesh(legGeo, armorMat); legL.position.set(-0.14, 0.28, 0);
    const legR = new THREE.Mesh(legGeo, armorMat); legR.position.set(0.14, 0.28, 0);
    group.add(legL, legR);

    // Torso (broader).
    const torsoGeo = new THREE.BoxGeometry(0.55, 0.6, 0.32);
    const torso = new THREE.Mesh(torsoGeo, armorMat);
    torso.position.y = 0.75;
    group.add(torso);

    // Head with helmet.
    const headGeo = new THREE.SphereGeometry(0.2, 8, 6);
    const head = new THREE.Mesh(headGeo, metalMat);
    head.position.y = 1.2;
    group.add(head);
    // Helmet crest.
    const crestGeo = new THREE.BoxGeometry(0.04, 0.2, 0.3);
    const crest = new THREE.Mesh(crestGeo, new THREE.MeshStandardMaterial({ color: accentColor, roughness: 0.7 }));
    crest.position.y = 1.35;
    group.add(crest);

    // Weapon.
    if (type === 'militia') {
      // Axe.
      const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.6, 4), new THREE.MeshStandardMaterial({ color: 0x6a5a3a }));
      handle.position.set(0.38, 0.8, 0); handle.rotation.z = -0.4;
      group.add(handle);
      const blade = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.04, 0.18), metalMat);
      blade.position.set(0.5, 1.05, 0);
      group.add(blade);
    } else {
      // Spear.
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 1.0, 4), new THREE.MeshStandardMaterial({ color: 0x6a5a3a }));
      shaft.position.set(0.35, 1.0, 0); shaft.rotation.z = -0.2;
      group.add(shaft);
      const tip = new THREE.Mesh(new THREE.ConeGeometry(0.05, 0.2, 5), metalMat);
      tip.position.set(0.42, 1.5, 0); tip.rotation.z = -0.2;
      group.add(tip);
    }

    // Shield.
    const shieldGeo = new THREE.BoxGeometry(0.06, 0.45, 0.32);
    const shield = new THREE.Mesh(shieldGeo, new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.7, metalness: 0.15 }));
    shield.position.set(-0.35, 0.75, 0.1);
    group.add(shield);

  } else if (type === 'archer') {
    // Lighter build, bow visible.
    const clothMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.88, metalness: 0.0 });
    const leatherMat = new THREE.MeshStandardMaterial({ color: 0x6a5030, roughness: 0.8, metalness: 0.0 });
    const skinMat = new THREE.MeshStandardMaterial({ color: 0xd4a574, roughness: 0.8, metalness: 0.0 });

    // Legs.
    const legGeo = new THREE.CylinderGeometry(0.1, 0.11, 0.5, 5);
    const legL = new THREE.Mesh(legGeo, clothMat); legL.position.set(-0.12, 0.25, 0);
    const legR = new THREE.Mesh(legGeo, clothMat); legR.position.set(0.12, 0.25, 0);
    group.add(legL, legR);

    // Torso (slimmer).
    const torsoGeo = new THREE.BoxGeometry(0.4, 0.5, 0.25);
    const torso = new THREE.Mesh(torsoGeo, leatherMat);
    torso.position.y = 0.68;
    group.add(torso);

    // Head with hood.
    const headGeo = new THREE.SphereGeometry(0.18, 8, 6);
    const head = new THREE.Mesh(headGeo, clothMat);
    head.position.y = 1.08;
    group.add(head);

    // Bow.
    const bowCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0, -0.3, 0),
      new THREE.Vector3(0.15, -0.1, 0),
      new THREE.Vector3(0.2, 0.1, 0),
      new THREE.Vector3(0.15, 0.3, 0),
      new THREE.Vector3(0, 0.35, 0),
    ]);
    const bowGeo = new THREE.TubeGeometry(bowCurve, 12, 0.02, 4, false);
    const bowMat = new THREE.MeshStandardMaterial({ color: 0x7a6a3a, roughness: 0.7 });
    const bow = new THREE.Mesh(bowGeo, bowMat);
    bow.position.set(0.32, 0.75, 0);
    group.add(bow);

    // Arrow on back.
    const quiver = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.4, 5), leatherMat);
    quiver.position.set(-0.2, 0.7, -0.12);
    group.add(quiver);

  } else if (type === 'scout' || type === 'knight') {
    // Cavalry: rider + horse.
    const horseColor = type === 'knight' ? 0x3a3a3a : 0x8a6a3a;
    const horseMat = new THREE.MeshStandardMaterial({ color: horseColor, roughness: 0.75, metalness: 0.05 });
    const riderMat = new THREE.MeshStandardMaterial({ color: bodyColor, roughness: 0.6, metalness: 0.2 });
    const metalMat = new THREE.MeshStandardMaterial({ color: 0x8a8a8a, roughness: 0.35, metalness: 0.65 });

    // Horse body.
    const horseBody = new THREE.Mesh(new THREE.BoxGeometry(0.6, 0.55, 1.2), horseMat);
    horseBody.position.y = 0.7;
    group.add(horseBody);

    // Horse head.
    const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.3, 0.35, 0.5), horseMat);
    horseHead.position.set(0, 0.95, 0.7);
    horseHead.rotation.x = -0.2;
    group.add(horseHead);

    // Horse legs.
    const hLegGeo = new THREE.CylinderGeometry(0.06, 0.07, 0.55, 4);
    [[-0.22, 0.28, 0.4], [0.22, 0.28, 0.4], [-0.22, 0.28, -0.4], [0.22, 0.28, -0.4]].forEach(([x, y, z]) => {
      const leg = new THREE.Mesh(hLegGeo, horseMat);
      leg.position.set(x, y, z);
      group.add(leg);
    });

    // Rider.
    const riderTorso = new THREE.Mesh(new THREE.BoxGeometry(0.45, 0.5, 0.28), riderMat);
    riderTorso.position.y = 1.35;
    group.add(riderTorso);

    const riderHead = new THREE.Mesh(new THREE.SphereGeometry(0.17, 8, 6), metalMat);
    riderHead.position.y = 1.7;
    group.add(riderHead);

    if (type === 'knight') {
      // Full helmet visor.
      const visor = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.08, 0.02), new THREE.MeshStandardMaterial({ color: 0x333333, roughness: 0.2, metalness: 0.8 }));
      visor.position.set(0, 1.72, 0.17);
      group.add(visor);
      // Lance.
      const lance = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.4, 4), new THREE.MeshStandardMaterial({ color: 0x6a5a3a }));
      lance.position.set(0.35, 1.5, 0.4);
      lance.rotation.x = -0.15;
      group.add(lance);
      const lanceTip = new THREE.Mesh(new THREE.ConeGeometry(0.04, 0.2, 5), metalMat);
      lanceTip.position.set(0.35, 1.5, 1.15);
      group.add(lanceTip);
    } else {
      // Scout: sword.
      const sword = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.02), metalMat);
      sword.position.set(0.35, 1.3, 0);
      group.add(sword);
    }

    // Saddle.
    const saddle = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.08, 0.5), new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.85 }));
    saddle.position.y = 1.0;
    group.add(saddle);
  }

  // --- Selection ring (hidden by default) ---
  const ringGeo = new THREE.RingGeometry(def.radius * 0.9, def.radius * 1.15, 24);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: accentColor, side: THREE.DoubleSide, transparent: true, opacity: 0.7, depthTest: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.05;
  ring.visible = false;
  ring.userData = { isSelectionRing: true };
  group.add(ring);

  // --- Health bar ---
  const hpBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(0.8, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide, depthTest: false })
  );
  hpBarBg.position.y = type === 'scout' || type === 'knight' ? 2.2 : 1.6;
  hpBarBg.userData = { isHpBar: true, isHpBg: true };
  group.add(hpBarBg);

  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(0.78, 0.06),
    new THREE.MeshBasicMaterial({ color: 0x66cc44, side: THREE.DoubleSide, depthTest: false })
  );
  hpBarFill.position.y = type === 'scout' || type === 'knight' ? 2.2 : 1.6;
  hpBarFill.position.z = 0.001;
  hpBarFill.userData = { isHpBar: true, isHpFill: true };
  group.add(hpBarFill);

  // Enable shadows on all meshes.
  group.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  // Store metadata.
  group.userData = {
    ...group.userData,
    type: 'unit',
    unitType: type,
    team,
    hp: def.hp,
    maxHp: def.hp,
    speed: def.speed,
    radius: def.radius,
    los: def.los,
    damage: def.damage || 0,
    range: def.range || 1.1,
    atkSpeed: def.atkSpeed || 1.0,
    armor: def.armor || 0,
    melee: def.melee || false,
    ranged: def.ranged || false,
    projectile: def.projectile || false,
    cavalry: def.cavalry || false,
    bonusVsCav: def.bonusVsCav || 0,
    builder: def.builder || false,
    gatherer: def.gatherer || false,
    carryCap: def.carryCap || 0,
    gatherRate: def.gatherRate || {},
    popCost: def.popCost || 1,
    isTower: false,
  };

  return group;
}

// =====================================================================
// BUILDING FACTORY
//    Each building is a compound mesh with team-colored banners,
//    proper proportions, and a construction-state visual.
// =====================================================================
export function createBuilding(type, team = 'player', constructionProgress = 1.0) {
  const def = BUILDINGS[type];
  if (!def) throw new Error(`Unknown building type: ${type}`);

  const group = new THREE.Group();
  const tc = teamColor(team);
  const [fw, fd] = def.footprint;
  const h = def.height;

  // Wood texture for planks.
  const woodTex = woodTexture(128, [110, 75, 42]);
  const woodMat = new THREE.MeshStandardMaterial({ map: woodTex, roughness: 0.85, metalness: 0.0, color: 0xb09060 });
  const stoneMat = new THREE.MeshStandardMaterial({ color: 0x9a9080, roughness: 0.92, metalness: 0.02 });
  const teamMat = new THREE.MeshStandardMaterial({ color: tc.primary, roughness: 0.7, metalness: 0.1 });
  const accentMat = new THREE.MeshStandardMaterial({ color: tc.accent, roughness: 0.6, metalness: 0.15 });
  const roofMat = new THREE.MeshStandardMaterial({ color: 0x6a3a2a, roughness: 0.8, metalness: 0.0 });

  if (type === 'town_center') {
    // Large stone base + wooden upper structure.
    const baseGeo = new THREE.BoxGeometry(fw, h * 0.4, fd);
    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = h * 0.2;
    group.add(base);

    // Upper wooden structure.
    const upperGeo = new THREE.BoxGeometry(fw * 0.7, h * 0.35, fd * 0.7);
    const upper = new THREE.Mesh(upperGeo, woodMat);
    upper.position.y = h * 0.58;
    group.add(upper);

    // Roof (pyramid).
    const roofGeo = new THREE.ConeGeometry(fw * 0.55, h * 0.3, 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = h * 0.9;
    roof.rotation.y = Math.PI / 4;
    group.add(roof);

    // Pillars at corners.
    const pillarGeo = new THREE.CylinderGeometry(0.15, 0.18, h * 0.4, 6);
    const corners = [
      [-fw / 2 + 0.3, fd / 2 - 0.3],
      [fw / 2 - 0.3, fd / 2 - 0.3],
      [-fw / 2 + 0.3, -fd / 2 + 0.3],
      [fw / 2 - 0.3, -fd / 2 + 0.3],
    ];
    corners.forEach(([x, z]) => {
      const pillar = new THREE.Mesh(pillarGeo, stoneMat);
      pillar.position.set(x, h * 0.2, z);
      group.add(pillar);
    });

    // Team banner.
    const bannerGeo = new THREE.PlaneGeometry(0.8, 1.2);
    const bannerMat = new THREE.MeshStandardMaterial({ color: tc.accent, side: THREE.DoubleSide, roughness: 0.8 });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(0, h * 0.7, fd / 2 + 0.05);
    group.add(banner);

  } else if (type === 'house') {
    // Simple wooden house.
    const wallGeo = new THREE.BoxGeometry(fw, h * 0.7, fd);
    const wall = new THREE.Mesh(wallGeo, woodMat);
    wall.position.y = h * 0.35;
    group.add(wall);

    // Roof.
    const roofGeo = new THREE.ConeGeometry(fw * 0.65, h * 0.45, 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = h * 0.92;
    roof.rotation.y = Math.PI / 4;
    group.add(roof);

    // Door.
    const doorGeo = new THREE.BoxGeometry(0.5, 0.7, 0.08);
    const door = new THREE.Mesh(doorGeo, new THREE.MeshStandardMaterial({ color: 0x4a3020, roughness: 0.9 }));
    door.position.set(0, 0.35, fd / 2 + 0.04);
    group.add(door);

  } else if (type === 'barracks' || type === 'archery' || type === 'stable') {
    // Military building: stone base + wooden upper + weapon decorations.
    const baseGeo = new THREE.BoxGeometry(fw, h * 0.35, fd);
    const base = new THREE.Mesh(baseGeo, stoneMat);
    base.position.y = h * 0.18;
    group.add(base);

    const upperGeo = new THREE.BoxGeometry(fw * 0.85, h * 0.4, fd * 0.85);
    const upper = new THREE.Mesh(upperGeo, woodMat);
    upper.position.y = h * 0.55;
    group.add(upper);

    // Roof.
    const roofGeo = new THREE.ConeGeometry(fw * 0.55, h * 0.3, 4);
    const roof = new THREE.Mesh(roofGeo, roofMat);
    roof.position.y = h * 0.9;
    roof.rotation.y = Math.PI / 4;
    group.add(roof);

    // Weapon rack on front.
    if (type === 'barracks') {
      for (let i = 0; i < 3; i++) {
        const sword = new THREE.Mesh(new THREE.BoxGeometry(0.04, 0.5, 0.02), accentMat);
        sword.position.set(-0.4 + i * 0.4, 0.6, fd / 2 + 0.15);
        group.add(sword);
      }
    } else if (type === 'archery') {
      const target = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.05, 12), new THREE.MeshStandardMaterial({ color: 0xc8a060 }));
      target.rotation.x = Math.PI / 2;
      target.position.set(0, 0.5, fd / 2 + 0.3);
      group.add(target);
    } else {
      // Stable: horse head decoration.
      const horseHead = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.2), new THREE.MeshStandardMaterial({ color: 0x6a5a3a }));
      horseHead.position.set(0, 0.7, fd / 2 + 0.1);
      group.add(horseHead);
    }

    // Banner.
    const bannerGeo = new THREE.PlaneGeometry(0.5, 0.8);
    const bannerMat = new THREE.MeshStandardMaterial({ color: tc.accent, side: THREE.DoubleSide, roughness: 0.8 });
    const banner = new THREE.Mesh(bannerGeo, bannerMat);
    banner.position.set(fw / 2 - 0.2, h * 0.7, 0);
    banner.rotation.y = -Math.PI / 2;
    group.add(banner);

  } else if (type === 'farm') {
    // Low wooden fence + crop rows.
    const fenceMat = new THREE.MeshStandardMaterial({ color: 0x8a6a3a, roughness: 0.9 });
    // Fence posts.
    for (let ix = -fw / 2; ix <= fw / 2; ix += 1.2) {
      for (let iz = -fd / 2; iz <= fd / 2; iz += 1.2) {
        if (Math.abs(ix) < fw / 2 - 0.2 && Math.abs(iz) < fd / 2 - 0.2) continue;
        const post = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 0.5, 4), fenceMat);
        post.position.set(ix, 0.25, iz);
        group.add(post);
      }
    }
    // Crop rows (small green cylinders).
    for (let ix = -fw / 2 + 0.6; ix < fw / 2 - 0.4; ix += 0.8) {
      for (let iz = -fd / 2 + 0.4; iz < fd / 2 - 0.2; iz += 0.6) {
        const crop = new THREE.Mesh(
          new THREE.CylinderGeometry(0.08, 0.06, 0.25, 5),
          new THREE.MeshStandardMaterial({ color: 0x6aaa3a, roughness: 0.85 })
        );
        crop.position.set(ix, 0.12, iz);
        group.add(crop);
      }
    }

  } else if (type === 'tower') {
    // Tall stone tower.
    const towerGeo = new THREE.CylinderGeometry(fw * 0.35, fw * 0.45, h, 8);
    const tower = new THREE.Mesh(towerGeo, stoneMat);
    tower.position.y = h / 2;
    group.add(tower);

    // Crenellations.
    for (let i = 0; i < 8; i++) {
      const angle = (i / 8) * Math.PI * 2;
      const cren = new THREE.Mesh(new THREE.BoxGeometry(0.25, 0.3, 0.15), stoneMat);
      cren.position.set(Math.cos(angle) * fw * 0.38, h + 0.05, Math.sin(angle) * fw * 0.38);
      group.add(cren);
    }

    // Team flag on top.
    const flagPole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.5, 4), new THREE.MeshStandardMaterial({ color: 0x5a4a2a }));
    flagPole.position.y = h + 0.4;
    group.add(flagPole);
    const flagGeo = new THREE.PlaneGeometry(0.3, 0.2);
    const flagMat = new THREE.MeshStandardMaterial({ color: tc.accent, side: THREE.DoubleSide });
    const flag = new THREE.Mesh(flagGeo, flagMat);
    flag.position.set(0.15, h + 0.55, 0);
    group.add(flag);
  }

  // --- Construction scaffolding (visible when progress < 1) ---
  if (constructionProgress < 1.0) {
    const scaffoldMat = new THREE.MeshStandardMaterial({ color: 0x8a7a5a, roughness: 0.9, transparent: true, opacity: 0.6 });
    const scaffoldGeo = new THREE.BoxGeometry(fw + 0.4, h * constructionProgress, fd + 0.4);
    const scaffold = new THREE.Mesh(scaffoldGeo, scaffoldMat);
    scaffold.position.y = (h * constructionProgress) / 2;
    scaffold.userData = { isScaffolding: true };
    group.add(scaffold);

    // Scaffolding posts.
    const postGeo = new THREE.CylinderGeometry(0.04, 0.04, h * constructionProgress, 4);
    [[-fw/2-0.15, -fd/2-0.15], [fw/2+0.15, -fd/2-0.15], [-fw/2-0.15, fd/2+0.15], [fw/2+0.15, fd/2+0.15]].forEach(([x, z]) => {
      const post = new THREE.Mesh(postGeo, scaffoldMat);
      post.position.set(x, (h * constructionProgress) / 2, z);
      post.userData = { isScaffolding: true };
      group.add(post);
    });
  }

  // --- Selection ring ---
  const maxDim = Math.max(fw, fd);
  const ringGeo = new THREE.RingGeometry(maxDim * 0.55, maxDim * 0.65, 32);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMat = new THREE.MeshBasicMaterial({ color: tc.accent, side: THREE.DoubleSide, transparent: true, opacity: 0.6, depthTest: false });
  const ring = new THREE.Mesh(ringGeo, ringMat);
  ring.position.y = 0.05;
  ring.visible = false;
  ring.userData = { isSelectionRing: true };
  group.add(ring);

  // --- Health bar ---
  const hpBarBg = new THREE.Mesh(
    new THREE.PlaneGeometry(maxDim * 0.8, 0.1),
    new THREE.MeshBasicMaterial({ color: 0x222222, side: THREE.DoubleSide, depthTest: false })
  );
  hpBarBg.position.y = h + 0.6;
  hpBarBg.userData = { isHpBar: true, isHpBg: true };
  group.add(hpBarBg);

  const hpBarFill = new THREE.Mesh(
    new THREE.PlaneGeometry(maxDim * 0.78, 0.08),
    new THREE.MeshBasicMaterial({ color: 0x66cc44, side: THREE.DoubleSide, depthTest: false })
  );
  hpBarFill.position.y = h + 0.6;
  hpBarFill.position.z = 0.001;
  hpBarFill.userData = { isHpBar: true, isHpFill: true };
  group.add(hpBarFill);

  // Enable shadows.
  group.traverse(child => {
    if (child.isMesh) {
      child.castShadow = true;
      child.receiveShadow = true;
    }
  });

  group.userData = {
    ...group.userData,
    type: 'building',
    buildingType: type,
    team,
    hp: def.hp,
    maxHp: def.hp,
    footprint: def.footprint,
    height: def.height,
    providesPop: def.providesPop || 0,
    dropoff: def.dropoff || false,
    trains: def.trains || [],
    canAgeUp: def.canAgeUp || false,
    isFarm: def.isFarm || false,
    isTower: def.isTower || false,
    food: def.food || 0,
    foodRate: def.foodRate || 0,
    damage: def.damage || 0,
    range: def.range || 0,
    atkSpeed: def.atkSpeed || 0,
    projectile: def.projectile || false,
    constructionProgress,
    los: def.los || 10,
  };

  return group;
}

// =====================================================================
// RESOURCE NODE FACTORY
//    Trees, berry bushes, gold ore deposits.
// =====================================================================
export function createResourceNode(type, x, z, amount, seed) {
  if (type === 'tree') {
    const tree = createTree({
      trunkHeight: 2.5 + Math.random() * 1.5,
      canopyRadius: 1.8 + Math.random() * 0.8,
      leafColor: { hue: 85 + Math.random() * 35, sat: 0.45 + Math.random() * 0.2, lit: 0.25 + Math.random() * 0.15 },
      seed,
    });
    tree.userData.resource = 'wood';
    tree.userData.resourceAmount = amount || RESOURCE_NODES.tree.amount;
    return tree;
  }

  if (type === 'berry') {
    const group = new THREE.Group();
    // Bush base.
    const bush = createBush({ radius: 1.0 + Math.random() * 0.4, seed });
    group.add(bush);
    // Red berries.
    const berryMat = new THREE.MeshStandardMaterial({ color: 0xc83030, roughness: 0.6, metalness: 0.05 });
    const rng = makeRNG(seed);
    for (let i = 0; i < 12; i++) {
      const berry = new THREE.Mesh(new THREE.SphereGeometry(0.06, 5, 4), berryMat);
      berry.position.set((rng() - 0.5) * 1.2, 0.3 + rng() * 0.4, (rng() - 0.5) * 1.2);
      group.add(berry);
    }
    group.userData = { ...group.userData, type: 'resource', resource: 'food', resourceAmount: amount || RESOURCE_NODES.berry.amount };
    return group;
  }

  if (type === 'gold_ore') {
    const rock = createRock({ radius: 1.0 + Math.random() * 0.5, seed });
    // Gold veins.
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xd4a017, roughness: 0.3, metalness: 0.7 });
    const rng = makeRNG(seed);
    for (let i = 0; i < 5; i++) {
      const vein = new THREE.Mesh(new THREE.BoxGeometry(0.15 + rng() * 0.1, 0.04, 0.1 + rng() * 0.08), goldMat);
      const angle = rng() * Math.PI * 2;
      const r = 0.5 + rng() * 0.3;
      vein.position.set(Math.cos(angle) * r, 0.2 + rng() * 0.4, Math.sin(angle) * r);
      vein.rotation.set(rng() * 0.5, angle, rng() * 0.3);
      rock.add(vein);
    }
    rock.userData = { ...rock.userData, type: 'resource', resource: 'gold', resourceAmount: amount || RESOURCE_NODES.gold_ore.amount };
    return rock;
  }

  return null;
}
