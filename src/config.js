// config.js — single source of truth for game balance.
// Tweak numbers here; everything else reads from these tables.

export const MAP = {
  size: 220,            // world units (square)
  terrainSegments: 192, // geometry resolution
  waterLevel: 0.0,
};

export const AGES = [
  { id: 0, name: 'Dark',    color: 0x6b5436 },
  { id: 1, name: 'Feudal',  color: 0x9c7a3c },
  { id: 2, name: 'Castle',  color: 0xc8a35a },
  { id: 3, name: 'Imperial',color: 0xe8c878 },
];

// Cost to advance TO the given age (from the previous). Index = target age.
export const AGE_UP_COST = {
  1: { food: 300 },                 // Dark -> Feudal
  2: { food: 600, gold: 250 },      // Feudal -> Castle
  3: { food: 1000, gold: 500 },     // Castle -> Imperial
};
export const AGE_UP_TIME = { 1: 18, 2: 28, 3: 40 }; // seconds

export const RES = { WOOD: 'wood', FOOD: 'food', GOLD: 'gold' };

export const START = {
  resources: { wood: 250, food: 300, gold: 100 },
  villagers: 4,
  popCap: 20,
  housePop: 6,
};

// ---- Buildings ----
// footprint: [width, depth] in world units. All keyed by id.
export const BUILDINGS = {
  town_center: {
    name: 'Town Center', icon: '🏰', hp: 2400, footprint: [7, 7], height: 5.2,
    cost: { wood: 350 }, buildTime: 40, providesPop: 10, dropoff: true,
    trains: ['villager'], canAgeUp: true, los: 16,
    minAge: 0, desc: 'Trains villagers, drops off resources, advances the age.',
  },
  house: {
    name: 'House', icon: '🏠', hp: 480, footprint: [3, 3], height: 2.2,
    cost: { wood: 30 }, buildTime: 10, providesPop: 6, los: 7,
    minAge: 0, desc: 'Raises your population cap by 6.',
  },
  barracks: {
    name: 'Barracks', icon: '⚔️', hp: 1200, footprint: [5, 5], height: 3.2,
    cost: { wood: 150 }, buildTime: 22, trains: ['militia', 'spearman'], los: 12,
    minAge: 0, desc: 'Trains melee infantry.',
  },
  archery: {
    name: 'Archery Range', icon: '🏹', hp: 1100, footprint: [5, 5], height: 3.0,
    cost: { wood: 175 }, buildTime: 25, trains: ['archer'], los: 12,
    minAge: 1, desc: 'Trains ranged archers.',
  },
  stable: {
    name: 'Stable', icon: '🐎', hp: 1200, footprint: [5, 5], height: 3.0,
    cost: { wood: 175 }, buildTime: 25, trains: ['scout', 'knight'], los: 12,
    minAge: 1, desc: 'Trains fast cavalry units.',
  },
  farm: {
    name: 'Farm', icon: '🌾', hp: 240, footprint: [4.5, 4.5], height: 0.2,
    cost: { wood: 60 }, buildTime: 8, food: 320, foodRate: 0.45, los: 5,
    minAge: 0, isFarm: true, desc: 'Renewable food source villagers can gather.',
  },
  tower: {
    name: 'Watch Tower', icon: '🗼', hp: 1024, footprint: [2.6, 2.6], height: 6.5,
    cost: { wood: 50, gold: 25 }, buildTime: 18, los: 14, isTower: true,
    damage: 12, range: 12, atkSpeed: 1.2, projectile: true,
    minAge: 1, desc: 'Defensive structure that fires arrows at nearby enemies.',
  },
};

// ---- Units ----
export const UNITS = {
  villager: {
    name: 'Villager', icon: '🧑‍🌾', hp: 40, speed: 7.0, radius: 0.55, los: 7,
    cost: { food: 50 }, trainTime: 9, builder: true, gatherer: true,
    carryCap: 10, gatherRate: { wood: 0.55, food: 0.45, gold: 0.5 },
    minAge: 0, popCost: 1, desc: 'Gathers resources and constructs buildings.',
  },
  militia: {
    name: 'Militia', icon: '🪓', hp: 65, speed: 7.0, radius: 0.6, los: 9,
    cost: { food: 60, gold: 20 }, trainTime: 16, melee: true,
    damage: 8, range: 1.1, atkSpeed: 1.1, armor: 0,
    minAge: 0, popCost: 1, desc: 'Basic melee infantry. Cheap and sturdy.',
  },
  spearman: {
    name: 'Spearman', icon: '🔱', hp: 80, speed: 6.6, radius: 0.6, los: 9,
    cost: { food: 35, wood: 25 }, trainTime: 17, melee: true,
    damage: 9, range: 1.3, atkSpeed: 1.05, armor: 0, bonusVsCav: 3,
    minAge: 1, popCost: 1, desc: 'Anti-cavalry melee infantry.',
  },
  archer: {
    name: 'Archer', icon: '🏹', hp: 45, speed: 7.0, radius: 0.55, los: 11,
    cost: { wood: 25, gold: 45 }, trainTime: 19, ranged: true,
    damage: 7, range: 8.0, atkSpeed: 1.3, armor: 0, projectile: true,
    minAge: 1, popCost: 1, desc: 'Ranged attacker. Fragile but deadly from afar.',
  },
  scout: {
    name: 'Scout', icon: '🐎', hp: 70, speed: 10.5, radius: 0.8, los: 13,
    cost: { food: 80 }, trainTime: 20, melee: true,
    damage: 6, range: 1.1, atkSpeed: 1.0, armor: 0, cavalry: true,
    minAge: 1, popCost: 1, desc: 'Fast cavalry for scouting and raiding.',
  },
  knight: {
    name: 'Knight', icon: '🛡️', hp: 140, speed: 9.0, radius: 0.9, los: 11,
    cost: { food: 80, gold: 70 }, trainTime: 26, melee: true,
    damage: 14, range: 1.2, atkSpeed: 1.1, armor: 2, cavalry: true,
    minAge: 2, popCost: 1, desc: 'Heavily armored elite cavalry.',
  },
};

// Resource nodes scattered on the map
export const RESOURCE_NODES = {
  tree:      { resource: 'wood', amount: 120, radius: 0.7 },
  berry:     { resource: 'food', amount: 200, radius: 1.2 },
  gold_ore:  { resource: 'gold', amount: 500, radius: 1.4 },
};

export const COLORS = {
  player:   { primary: 0x2f6fb0, accent: 0x6fb8e8, flag: 0x4fa3d8 },
  enemy:    { primary: 0xb03a2e, accent: 0xe07a6a, flag: 0xd9534f },
  neutral:  { primary: 0x9a9a9a, accent: 0xcfcfcf, flag: 0xbdc3c7 },
};
