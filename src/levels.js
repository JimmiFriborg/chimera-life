(function (root) {
  'use strict';

  const NS = (root.ChimeraLife = root.ChimeraLife || {});

  const LEVELS = [
    {
      id: 1,
      title: 'First Flight',
      subtitle: 'Guide a living ship to the emerald beacon.',
      hint: 'Select Glider, place it near the bottom-right corner of the Launch Zone (around 22, 22), and press Play (Space).',
      recommendedTools: ['glider'],
      launchZone: { x: 6, y: 6, w: 22, h: 22 },
      budget: 12,
      maxGenerations: 200,
      walls: [],
      wells: [],
      beacons: [{ x: 46, y: 46, radius: 2, requiresChimera: false }],
      starThresholds: { twoStarInk: 9, threeStarInk: 5, threeStarGen: 130 },
    },
    {
      id: 2,
      title: 'Twin Signals',
      subtitle: 'Split your launch to ignite both beacons at once.',
      hint: 'Place an LWSS Ship in the upper lane aimed East (y≈16) and a SE Glider in the lower lane aimed toward (52, 48).',
      recommendedTools: ['lwss', 'glider'],
      launchZone: { x: 8, y: 12, w: 24, h: 26 },
      budget: 22,
      maxGenerations: 240,
      walls: [],
      wells: [],
      beacons: [
        { x: 70, y: 18, radius: 2, requiresChimera: false },
        { x: 52, y: 48, radius: 2, requiresChimera: false },
      ],
      starThresholds: { twoStarInk: 18, threeStarInk: 14, threeStarGen: 160 },
    },
    {
      id: 3,
      title: 'The Void Barrier',
      subtitle: 'Thread two ships through narrow gates in the Void Wall.',
      hint: 'Line up an LWSS with the top gate (y=14..20) and aim a SE Glider through the bottom gate (y=36..42).',
      recommendedTools: ['lwss', 'glider'],
      launchZone: { x: 6, y: 8, w: 22, h: 44 },
      budget: 24,
      maxGenerations: 250,
      walls: [
        { x: 42, y: 4, w: 2, h: 10 },  // y=4..13 (gap 14..20)
        { x: 42, y: 21, w: 2, h: 15 }, // y=21..35 (gap 36..42)
        { x: 42, y: 43, w: 2, h: 13 }, // y=43..55
      ],
      wells: [],
      beacons: [
        { x: 74, y: 17, radius: 2, requiresChimera: false },
        { x: 56, y: 51, radius: 2, requiresChimera: false },
      ],
      starThresholds: { twoStarInk: 20, threeStarInk: 14, threeStarGen: 180 },
    },
    {
      id: 4,
      title: 'Tri-Strain Alchemy',
      subtitle: 'Mix all three genomes to ignite the golden Chimera Beacon.',
      hint: 'Stamp a Chimera Triad near the right edge of the Launch Zone (around 35, 29) to ignite the golden Chimera Beacon, plus an LWSS aimed East along y≈16.',
      recommendedTools: ['chimera_triad', 'lwss'],
      launchZone: { x: 14, y: 14, w: 24, h: 28 },
      budget: 28,
      maxGenerations: 240,
      walls: [],
      wells: [{ x: 39, y: 30 }],
      beacons: [
        { x: 39, y: 30, radius: 2, requiresChimera: true },
        { x: 70, y: 18, radius: 2, requiresChimera: false },
      ],
      starThresholds: { twoStarInk: 20, threeStarInk: 14, threeStarGen: 170 },
    },
    {
      id: 5,
      title: 'Grand Cascade',
      subtitle: 'Fuse a Chimera core while bypassing the central baffle.',
      hint: 'Fire an LWSS over the baffle (y≈12) and another beneath it (y≈46), then trigger a Chimera Triad near (38, 29) beside the Nutrient Well.',
      recommendedTools: ['lwss', 'chimera_triad', 'glider'],
      launchZone: { x: 6, y: 10, w: 36, h: 40 },
      budget: 48,
      maxGenerations: 320,
      walls: [
        { x: 54, y: 18, w: 2, h: 9 },  // y=18..26 (center gap 27..33)
        { x: 54, y: 34, w: 2, h: 7 },  // y=34..40
      ],
      wells: [{ x: 43, y: 30 }],
      beacons: [
        { x: 42, y: 30, radius: 2, requiresChimera: true },
        { x: 78, y: 14, radius: 2, requiresChimera: false },
        { x: 76, y: 50, radius: 2, requiresChimera: false },
      ],
      starThresholds: { twoStarInk: 32, threeStarInk: 23, threeStarGen: 220 },
    },
  ];

  const exportsObj = { LEVELS };
  Object.assign(NS, exportsObj);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
