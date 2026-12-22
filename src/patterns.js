(function (root) {
  'use strict';

  const NS = (root.ChimeraLife = root.ChimeraLife || {});

  function normalizeCells(cells) {
    if (!cells || cells.length === 0) return [];
    let minX = Infinity;
    let minY = Infinity;
    for (let i = 0; i < cells.length; i++) {
      if (cells[i].dx < minX) minX = cells[i].dx;
      if (cells[i].dy < minY) minY = cells[i].dy;
    }
    return cells.map((c) => ({
      dx: c.dx - minX,
      dy: c.dy - minY,
      strain: c.strain || 0,
    }));
  }

  function rotatePattern(cells, rotSteps) {
    const steps = ((rotSteps % 4) + 4) % 4;
    if (steps === 0) return normalizeCells(cells);
    let current = cells.map((c) => ({ dx: c.dx, dy: c.dy, strain: c.strain || 0 }));
    for (let s = 0; s < steps; s++) {
      current = current.map((c) => ({
        dx: -c.dy,
        dy: c.dx,
        strain: c.strain,
      }));
    }
    return normalizeCells(current);
  }

  function getPatternBounds(cells) {
    if (!cells || cells.length === 0) return { width: 0, height: 0, minX: 0, minY: 0 };
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < cells.length; i++) {
      const c = cells[i];
      if (c.dx < minX) minX = c.dx;
      if (c.dy < minY) minY = c.dy;
      if (c.dx > maxX) maxX = c.dx;
      if (c.dy > maxY) maxY = c.dy;
    }
    return { width: maxX - minX + 1, height: maxY - minY + 1, minX, minY };
  }

  function pts(list, defaultStrain = 0) {
    return list.map((p) => ({ dx: p[0], dy: p[1], strain: p[2] !== undefined ? p[2] : defaultStrain }));
  }

  // Gosper Glider Gun (36 cells, emits SE gliders)
  const GOSPER_GUN_CELLS = pts([
    [24, 0],
    [22, 1], [24, 1],
    [12, 2], [13, 2], [20, 2], [21, 2], [34, 2], [35, 2],
    [11, 3], [15, 3], [20, 3], [21, 3], [34, 3], [35, 3],
    [0, 4], [1, 4], [10, 4], [16, 4], [20, 4], [21, 4],
    [0, 5], [1, 5], [10, 5], [14, 5], [16, 5], [17, 5], [22, 5], [24, 5],
    [10, 6], [16, 6], [24, 6],
    [11, 7], [15, 7],
    [12, 8], [13, 8],
  ]);

  // Pulsar (48 cells, period-3 symmetric oscillator)
  const PULSAR_OFFSETS = [
    [2, 0], [3, 0], [4, 0], [8, 0], [9, 0], [10, 0],
    [0, 2], [5, 2], [7, 2], [12, 2],
    [0, 3], [5, 3], [7, 3], [12, 3],
    [0, 4], [5, 4], [7, 4], [12, 4],
    [2, 5], [3, 5], [4, 5], [8, 5], [9, 5], [10, 5],
    [2, 7], [3, 7], [4, 7], [8, 7], [9, 7], [10, 7],
    [0, 8], [5, 8], [7, 8], [12, 8],
    [0, 9], [5, 9], [7, 9], [12, 9],
    [0, 10], [5, 10], [7, 10], [12, 10],
    [2, 12], [3, 12], [4, 12], [8, 12], [9, 12], [10, 12],
  ];

  const PATTERNS = [
    {
      id: 'brush',
      name: 'Single Cell',
      category: 'tool',
      description: 'Paint individual bio-cells',
      cells: [{ dx: 0, dy: 0, strain: 0 }],
      fixedColor: false,
    },
    {
      id: 'glider',
      name: 'Glider',
      category: 'spaceship',
      description: 'Diagonal SE ship (R rotates)',
      cells: pts([
        [1, 0],
        [2, 1],
        [0, 2], [1, 2], [2, 2],
      ]),
      fixedColor: false,
    },
    {
      id: 'lwss',
      name: 'LWSS Ship',
      category: 'spaceship',
      description: 'Fast East cruiser (R rotates)',
      cells: pts([
        [0, 0], [3, 0],
        [4, 1],
        [0, 2], [4, 2],
        [1, 3], [2, 3], [3, 3], [4, 3],
      ]),
      fixedColor: false,
    },
    {
      id: 'chimera_triad',
      name: 'Chimera Triad',
      category: 'chimera',
      description: 'Sparks golden Chimera blooms',
      cells: pts([
        [1, 0, 1], [2, 0, 2],
        [0, 1, 3], [1, 1, 2],
        [1, 2, 1],
      ]),
      fixedColor: true,
    },
    {
      id: 'tri_glider',
      name: 'Tri-Glider',
      category: 'chimera',
      description: '3-strain glider seed',
      cells: pts([
        [1, 0, 1],
        [2, 1, 2],
        [0, 2, 3], [1, 2, 1], [2, 2, 2],
      ]),
      fixedColor: true,
    },
    {
      id: 'r_pentomino',
      name: 'R-Pentomino',
      category: 'methuselah',
      description: 'Explosive chaotic seed',
      cells: pts([
        [1, 0], [2, 0],
        [0, 1], [1, 1],
        [1, 2],
      ]),
      fixedColor: false,
    },
    {
      id: 'pulsar',
      name: 'Pulsar',
      category: 'oscillator',
      description: 'Period-3 starburst oscillator',
      cells: pts(PULSAR_OFFSETS),
      fixedColor: false,
    },
    {
      id: 'gosper_gun',
      name: 'Gosper Gun',
      category: 'emitter',
      description: 'Infinite glider factory',
      cells: GOSPER_GUN_CELLS,
      fixedColor: false,
    },
  ];

  const PATTERN_MAP = {};
  for (let i = 0; i < PATTERNS.length; i++) {
    PATTERN_MAP[PATTERNS[i].id] = PATTERNS[i];
  }

  const exportsObj = {
    PATTERNS,
    PATTERN_MAP,
    normalizeCells,
    rotatePattern,
    getPatternBounds,
  };

  Object.assign(NS, exportsObj);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
