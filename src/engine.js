(function (root) {
  'use strict';

  const NS = (root.ChimeraLife = root.ChimeraLife || {});

  const DEFAULT_CHIMERA_TTL = 5;
  const WELL_AURA_RADIUS = 3.2;

  const RULES = {
    chimera: {
      id: 'chimera',
      name: 'Chimera (B3/S23+)',
      birth: [3],
      survive: [2, 3],
      chimeraEnabled: true,
    },
    classic: {
      id: 'classic',
      name: 'Classic Life (B3/S23)',
      birth: [3],
      survive: [2, 3],
      chimeraEnabled: false,
    },
    highlife: {
      id: 'highlife',
      name: 'HighLife (B36/S23+)',
      birth: [3, 6],
      survive: [2, 3],
      chimeraEnabled: true,
    },
    daynight: {
      id: 'daynight',
      name: 'Day & Night (B3678/S34678)',
      birth: [3, 6, 7, 8],
      survive: [3, 4, 6, 7, 8],
      chimeraEnabled: true,
    },
  };

  function makeMask(list) {
    const mask = new Uint8Array(9);
    for (let i = 0; i < list.length; i++) {
      const v = list[i];
      if (v >= 0 && v <= 8) mask[v] = 1;
    }
    return mask;
  }

  class ChimeraEngine {
    constructor(cols = 96, rows = 60) {
      this.cols = cols;
      this.rows = rows;
      this.size = cols * rows;

      // 0=dead, 1=Cyan, 2=Amber, 3=Violet, 4=Chimera
      this.state = new Uint8Array(this.size);
      this.nextState = new Uint8Array(this.size);

      this.chimeraTTL = new Uint8Array(this.size);
      this.nextChimeraTTL = new Uint8Array(this.size);

      this.age = new Uint16Array(this.size);
      this.nextAge = new Uint16Array(this.size);

      this.wall = new Uint8Array(this.size);
      this.well = new Uint8Array(this.size);
      this.wellAura = new Uint8Array(this.size);

      this.trail = new Float32Array(this.size);
      this.trailStrain = new Uint8Array(this.size);

      this.gen = 0;
      this.wrap = true;
      this.ruleId = 'chimera';
      this.birthMask = makeMask(RULES.chimera.birth);
      this.surviveMask = makeMask(RULES.chimera.survive);
      this.chimeraEnabled = true;

      this.beacons = [];
      this.challenge = null; // { id, launchZone, budget, maxGenerations, usedInk }
      this.status = 'running'; // 'running' | 'won' | 'timeout' | 'extinct'

      this.aliveCount = 0;
      this.strainCounts = [0, 0, 0, 0, 0];
      this.totalChimeraBirths = 0;
      this.peakAlive = 0;
    }

    idx(x, y) {
      return y * this.cols + x;
    }

    inBounds(x, y) {
      return x >= 0 && x < this.cols && y >= 0 && y < this.rows;
    }

    setRule(ruleId) {
      const rule = RULES[ruleId] || RULES.chimera;
      this.ruleId = rule.id;
      this.birthMask = makeMask(rule.birth);
      this.surviveMask = makeMask(rule.survive);
      this.chimeraEnabled = rule.chimeraEnabled;
    }

    clearCells() {
      this.state.fill(0);
      this.nextState.fill(0);
      this.chimeraTTL.fill(0);
      this.nextChimeraTTL.fill(0);
      this.age.fill(0);
      this.nextAge.fill(0);
      this.trail.fill(0);
      this.trailStrain.fill(0);
      this.gen = 0;
      this.status = 'running';
      this.totalChimeraBirths = 0;
      this.peakAlive = 0;
      for (let i = 0; i < this.beacons.length; i++) {
        this.beacons[i].lit = false;
        this.beacons[i].litAtGen = -1;
      }
      this.recount();
    }

    clearAll() {
      this.wall.fill(0);
      this.well.fill(0);
      this.wellAura.fill(0);
      this.beacons = [];
      this.challenge = null;
      this.wrap = true;
      this.clearCells();
    }

    recomputeWellAura() {
      this.wellAura.fill(0);
      const rCeil = Math.ceil(WELL_AURA_RADIUS);
      const r2 = WELL_AURA_RADIUS * WELL_AURA_RADIUS;
      for (let y = 0; y < this.rows; y++) {
        for (let x = 0; x < this.cols; x++) {
          if (this.well[this.idx(x, y)] === 1) {
            for (let dy = -rCeil; dy <= rCeil; dy++) {
              for (let dx = -rCeil; dx <= rCeil; dx++) {
                if (dx * dx + dy * dy <= r2) {
                  let nx = x + dx;
                  let ny = y + dy;
                  if (this.wrap) {
                    nx = (nx + this.cols) % this.cols;
                    ny = (ny + this.rows) % this.rows;
                  } else if (!this.inBounds(nx, ny)) {
                    continue;
                  }
                  this.wellAura[this.idx(nx, ny)] = 1;
                }
              }
            }
          }
        }
      }
    }

    recount() {
      let alive = 0;
      const counts = [0, 0, 0, 0, 0];
      for (let i = 0; i < this.size; i++) {
        const s = this.state[i];
        if (s > 0) {
          alive++;
          counts[s]++;
        }
      }
      this.aliveCount = alive;
      this.strainCounts = counts;
      if (alive > this.peakAlive) this.peakAlive = alive;
      return alive;
    }

    getUsedInk() {
      return this.aliveCount;
    }

    isInsideLaunchZone(x, y) {
      if (!this.challenge || !this.challenge.launchZone) return true;
      const z = this.challenge.launchZone;
      return x >= z.x && x < z.x + z.w && y >= z.y && y < z.y + z.h;
    }

    canPlaceCell(x, y, strain = 1) {
      if (!this.inBounds(x, y)) return { ok: false, reason: 'bounds' };
      const i = this.idx(x, y);
      if (this.wall[i] === 1) return { ok: false, reason: 'wall' };
      if (strain > 0 && !this.isInsideLaunchZone(x, y)) {
        return { ok: false, reason: 'zone' };
      }
      if (strain > 0 && this.challenge && this.state[i] === 0) {
        if (this.aliveCount + 1 > this.challenge.budget) {
          return { ok: false, reason: 'budget' };
        }
      }
      return { ok: true, reason: '' };
    }

    setCell(x, y, strain) {
      if (!this.inBounds(x, y)) return false;
      const i = this.idx(x, y);
      if (this.wall[i] === 1 && strain > 0) return false;
      if (strain > 0 && !this.isInsideLaunchZone(x, y)) return false;
      const prev = this.state[i];
      if (prev === strain) return false;

      if (strain > 0 && prev === 0 && this.challenge) {
        if (this.aliveCount + 1 > this.challenge.budget) return false;
      }

      this.state[i] = strain;
      this.age[i] = strain > 0 ? 1 : 0;
      this.chimeraTTL[i] = strain === 4 ? DEFAULT_CHIMERA_TTL : 0;
      if (strain === 0 && prev > 0) {
        this.trail[i] = 0.65;
        this.trailStrain[i] = prev;
      }
      if (prev > 0) this.strainCounts[prev]--;
      if (strain > 0) this.strainCounts[strain]++;
      if (prev === 0 && strain > 0) this.aliveCount++;
      if (prev > 0 && strain === 0) this.aliveCount--;
      if (this.aliveCount > this.peakAlive) this.peakAlive = this.aliveCount;
      return true;
    }

    toggleWall(x, y, forceValue) {
      if (!this.inBounds(x, y)) return false;
      const i = this.idx(x, y);
      const next = forceValue !== undefined ? (forceValue ? 1 : 0) : this.wall[i] === 1 ? 0 : 1;
      if (this.wall[i] === next) return false;
      this.wall[i] = next;
      if (next === 1) {
        this.well[i] = 0;
        if (this.state[i] > 0) {
          this.setCell(x, y, 0);
        }
        this.recomputeWellAura();
      }
      return true;
    }

    toggleWell(x, y, forceValue) {
      if (!this.inBounds(x, y)) return false;
      const i = this.idx(x, y);
      const next = forceValue !== undefined ? (forceValue ? 1 : 0) : this.well[i] === 1 ? 0 : 1;
      if (this.well[i] === next) return false;
      this.well[i] = next;
      if (next === 1) this.wall[i] = 0;
      this.recomputeWellAura();
      return true;
    }

    checkStamp(cells, originX, originY, activeStrain = 1) {
      let newCost = 0;
      const seen = new Set();
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k];
        const x = originX + c.dx;
        const y = originY + c.dy;
        if (!this.inBounds(x, y)) {
          return { ok: false, reason: 'bounds', cost: 0 };
        }
        const i = this.idx(x, y);
        if (this.wall[i] === 1) {
          return { ok: false, reason: 'wall', cost: 0 };
        }
        if (!this.isInsideLaunchZone(x, y)) {
          return { ok: false, reason: 'zone', cost: 0 };
        }
        if (!seen.has(i)) {
          seen.add(i);
          if (this.state[i] === 0) newCost++;
        }
      }
      if (this.challenge && this.aliveCount + newCost > this.challenge.budget) {
        return { ok: false, reason: 'budget', cost: newCost };
      }
      return { ok: true, reason: '', cost: newCost };
    }

    stampPattern(cells, originX, originY, activeStrain = 1, options = {}) {
      const check = options.force ? { ok: true } : this.checkStamp(cells, originX, originY, activeStrain);
      if (!check.ok) return { placed: 0, ok: false, reason: check.reason };
      let placed = 0;
      for (let k = 0; k < cells.length; k++) {
        const c = cells[k];
        const x = originX + c.dx;
        const y = originY + c.dy;
        if (!this.inBounds(x, y)) continue;
        const i = this.idx(x, y);
        if (this.wall[i] === 1) continue;
        if (!options.force && !this.isInsideLaunchZone(x, y)) continue;
        const s = c.strain && c.strain > 0 ? c.strain : activeStrain;
        const prev = this.state[i];
        this.state[i] = s;
        this.age[i] = 1;
        this.chimeraTTL[i] = s === 4 ? DEFAULT_CHIMERA_TTL : 0;
        if (prev === 0) placed++;
      }
      this.recount();
      return { placed, ok: true, reason: '' };
    }

    loadLevel(level) {
      this.clearAll();
      this.wrap = false;
      this.setRule('chimera');

      // Expand walls
      if (Array.isArray(level.walls)) {
        for (let w = 0; w < level.walls.length; w++) {
          const r = level.walls[w];
          for (let y = r.y; y < r.y + r.h; y++) {
            for (let x = r.x; x < r.x + r.w; x++) {
              if (this.inBounds(x, y)) {
                this.wall[this.idx(x, y)] = 1;
              }
            }
          }
        }
      }

      // Expand wells
      if (Array.isArray(level.wells)) {
        for (let w = 0; w < level.wells.length; w++) {
          const well = level.wells[w];
          if (this.inBounds(well.x, well.y)) {
            this.well[this.idx(well.x, well.y)] = 1;
          }
        }
      }
      this.recomputeWellAura();

      // Set beacons
      this.beacons = (level.beacons || []).map((b) => ({
        x: b.x,
        y: b.y,
        radius: b.radius !== undefined ? b.radius : 2,
        requiresChimera: Boolean(b.requiresChimera),
        lit: false,
        litAtGen: -1,
      }));

      this.challenge = {
        id: level.id,
        title: level.title,
        launchZone: { ...level.launchZone },
        budget: level.budget,
        maxGenerations: level.maxGenerations,
        starThresholds: level.starThresholds || null,
      };
      this.status = 'running';
    }

    snapshotBlueprint() {
      return {
        state: new Uint8Array(this.state),
        chimeraTTL: new Uint8Array(this.chimeraTTL),
        age: new Uint16Array(this.age),
      };
    }

    restoreBlueprint(snap) {
      if (!snap) return;
      this.state.set(snap.state);
      this.chimeraTTL.set(snap.chimeraTTL);
      this.age.set(snap.age);
      this.nextState.fill(0);
      this.nextChimeraTTL.fill(0);
      this.nextAge.fill(0);
      this.trail.fill(0);
      this.trailStrain.fill(0);
      this.gen = 0;
      this.status = 'running';
      this.totalChimeraBirths = 0;
      for (let i = 0; i < this.beacons.length; i++) {
        this.beacons[i].lit = false;
        this.beacons[i].litAtGen = -1;
      }
      this.recount();
    }

    step() {
      const cols = this.cols;
      const rows = this.rows;
      const state = this.state;
      const nextState = this.nextState;
      const ttl = this.chimeraTTL;
      const nextTTL = this.nextChimeraTTL;
      const age = this.age;
      const nextAge = this.nextAge;
      const wall = this.wall;
      const wellAura = this.wellAura;
      const trail = this.trail;
      const trailStrain = this.trailStrain;
      const birthMask = this.birthMask;
      const surviveMask = this.surviveMask;
      const chimeraEnabled = this.chimeraEnabled;
      const wrap = this.wrap;
      const gen = this.gen;

      const births = [];
      const chimeraBirths = [];
      let aliveCount = 0;
      const strainCounts = [0, 0, 0, 0, 0];

      for (let y = 0; y < rows; y++) {
        const yOff = y * cols;
        const ym1 = y > 0 ? y - 1 : wrap ? rows - 1 : -1;
        const yp1 = y + 1 < rows ? y + 1 : wrap ? 0 : -1;

        for (let x = 0; x < cols; x++) {
          const i = yOff + x;
          if (wall[i] === 1) {
            nextState[i] = 0;
            nextTTL[i] = 0;
            nextAge[i] = 0;
            continue;
          }

          const xm1 = x > 0 ? x - 1 : wrap ? cols - 1 : -1;
          const xp1 = x + 1 < cols ? x + 1 : wrap ? 0 : -1;

          let c1 = 0;
          let c2 = 0;
          let c3 = 0;
          let c4 = 0;

          // Inline 8 Moore neighbors for speed
          if (ym1 !== -1) {
            const ry = ym1 * cols;
            if (xm1 !== -1) {
              const s = state[ry + xm1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
            {
              const s = state[ry + x];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
            if (xp1 !== -1) {
              const s = state[ry + xp1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
          }
          {
            if (xm1 !== -1) {
              const s = state[yOff + xm1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
            if (xp1 !== -1) {
              const s = state[yOff + xp1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
          }
          if (yp1 !== -1) {
            const ry = yp1 * cols;
            if (xm1 !== -1) {
              const s = state[ry + xm1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
            {
              const s = state[ry + x];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
            if (xp1 !== -1) {
              const s = state[ry + xp1];
              if (s === 1) c1++; else if (s === 2) c2++; else if (s === 3) c3++; else if (s === 4) c4++;
            }
          }

          const n = c1 + c2 + c3 + c4;
          const oldState = state[i];

          if (oldState === 0) {
            if (birthMask[n]) {
              const distinct = (c1 > 0 ? 1 : 0) + (c2 > 0 ? 1 : 0) + (c3 > 0 ? 1 : 0);
              let born = 1;
              let bornTTL = 0;

              if (chimeraEnabled && ((c1 >= 1 && c2 >= 1 && c3 >= 1) || (c4 >= 1 && distinct >= 2) || (c4 >= 2 && distinct >= 1))) {
                born = 4;
                bornTTL = DEFAULT_CHIMERA_TTL;
                chimeraBirths.push({ x, y });
              } else {
                const maxC = Math.max(c1, c2, c3);
                if (maxC === 0) {
                  born = ((x + y + gen) % 3) + 1;
                } else {
                  const ties = [];
                  if (c1 === maxC) ties.push(1);
                  if (c2 === maxC) ties.push(2);
                  if (c3 === maxC) ties.push(3);
                  born = ties.length === 1 ? ties[0] : ties[(x + y + gen) % ties.length];
                }
              }

              nextState[i] = born;
              nextTTL[i] = bornTTL;
              nextAge[i] = 1;
              aliveCount++;
              strainCounts[born]++;
              if (births.length < 24) births.push({ x, y, strain: born });
            } else {
              nextState[i] = 0;
              nextTTL[i] = 0;
              nextAge[i] = 0;
            }
          } else {
            let survives = false;
            let newState = oldState;
            let newTTL = 0;

            if (oldState === 4 && chimeraEnabled && ttl[i] > 0) {
              survives = n >= 2 && n <= 3;
              if (survives) {
                newTTL = ttl[i] - 1;
                if (newTTL === 0) {
                  // Decay into the rarest local base strain to preserve tri-strain biodiversity
                  const minC = Math.min(c1, c2, c3);
                  const rarest = [];
                  if (c1 === minC) rarest.push(1);
                  if (c2 === minC) rarest.push(2);
                  if (c3 === minC) rarest.push(3);
                  newState = rarest[(x + y + gen) % rarest.length];
                }
              }
            } else if (wellAura[i] > 0) {
              survives = n >= 1 && n <= 4;
            } else {
              survives = surviveMask[n] === 1;
            }

            if (survives) {
              nextState[i] = newState;
              nextTTL[i] = newTTL;
              nextAge[i] = age[i] < 65535 ? age[i] + 1 : 65535;
              aliveCount++;
              strainCounts[newState]++;
            } else {
              nextState[i] = 0;
              nextTTL[i] = 0;
              nextAge[i] = 0;
              trail[i] = 1.0;
              trailStrain[i] = oldState;
            }
          }
        }
      }

      // Swap buffers
      this.state = nextState;
      this.nextState = state;
      this.chimeraTTL = nextTTL;
      this.nextChimeraTTL = ttl;
      this.age = nextAge;
      this.nextAge = age;

      this.gen = gen + 1;
      this.aliveCount = aliveCount;
      this.strainCounts = strainCounts;
      this.totalChimeraBirths += chimeraBirths.length;
      if (aliveCount > this.peakAlive) this.peakAlive = aliveCount;

      // Check beacons
      const newlyLitBeacons = [];
      let allLit = this.beacons.length > 0;
      for (let b = 0; b < this.beacons.length; b++) {
        const beacon = this.beacons[b];
        if (beacon.lit) continue;
        const r = beacon.radius;
        let hit = false;
        for (let dy = -r; dy <= r && !hit; dy++) {
          for (let dx = -r; dx <= r && !hit; dx++) {
            const bx = beacon.x + dx;
            const by = beacon.y + dy;
            if (!this.inBounds(bx, by)) continue;
            const s = this.state[this.idx(bx, by)];
            if (beacon.requiresChimera ? s === 4 : s > 0) {
              hit = true;
            }
          }
        }
        if (hit) {
          beacon.lit = true;
          beacon.litAtGen = this.gen;
          newlyLitBeacons.push(beacon);
        } else {
          allLit = false;
        }
      }

      // Update challenge status
      if (this.challenge) {
        if (allLit) {
          this.status = 'won';
        } else if (this.gen >= this.challenge.maxGenerations) {
          this.status = 'timeout';
        } else if (aliveCount === 0 && this.gen > 0) {
          this.status = 'extinct';
        } else {
          this.status = 'running';
        }
      } else {
        this.status = 'running';
      }

      return {
        gen: this.gen,
        aliveCount,
        strainCounts,
        births,
        chimeraBirths,
        newlyLitBeacons,
        status: this.status,
      };
    }

    seedDemoShowcase() {
      this.clearAll();
      this.wrap = true;
      this.setRule('chimera');

      // Place two serene emerald Nutrient Wells flanking the center fusion zone
      this.toggleWell(40, 30, true);
      this.toggleWell(56, 30, true);

      const cx = Math.floor(this.cols / 2);
      const cy = Math.floor(this.rows / 2);

      // A tri-strain R-pentomino center seed + flanking colored gliders converging
      const triad = [
        { dx: 1, dy: 0, strain: 1 },
        { dx: 2, dy: 0, strain: 2 },
        { dx: 0, dy: 1, strain: 3 },
        { dx: 1, dy: 1, strain: 2 },
        { dx: 1, dy: 2, strain: 1 },
      ];
      this.stampPattern(triad, cx - 1, cy - 1, 1, { force: true });

      // SE Cyan glider heading toward center
      const gliderSE = [
        { dx: 1, dy: 0, strain: 1 },
        { dx: 2, dy: 1, strain: 1 },
        { dx: 0, dy: 2, strain: 1 },
        { dx: 1, dy: 2, strain: 1 },
        { dx: 2, dy: 2, strain: 1 },
      ];
      this.stampPattern(gliderSE, cx - 18, cy - 15, 1, { force: true });
      this.stampPattern(gliderSE, cx - 28, cy - 6, 3, { force: true });

      // SW Amber glider heading toward center
      const gliderSW = [
        { dx: 1, dy: 0, strain: 2 },
        { dx: 0, dy: 1, strain: 2 },
        { dx: 0, dy: 2, strain: 2 },
        { dx: 1, dy: 2, strain: 2 },
        { dx: 2, dy: 2, strain: 2 },
      ];
      this.stampPattern(gliderSW, cx + 14, cy - 14, 2, { force: true });

      // NE Violet glider heading toward center
      const gliderNE = [
        { dx: 0, dy: 0, strain: 3 },
        { dx: 1, dy: 0, strain: 3 },
        { dx: 2, dy: 0, strain: 3 },
        { dx: 2, dy: 1, strain: 3 },
        { dx: 1, dy: 2, strain: 3 },
      ];
      this.stampPattern(gliderNE, cx - 14, cy + 12, 3, { force: true });

      // NW Amber glider heading toward center
      const gliderNW = [
        { dx: 0, dy: 0, strain: 2 },
        { dx: 1, dy: 0, strain: 2 },
        { dx: 2, dy: 0, strain: 2 },
        { dx: 0, dy: 1, strain: 2 },
        { dx: 1, dy: 2, strain: 2 },
      ];
      this.stampPattern(gliderNW, cx + 13, cy + 11, 2, { force: true });

      // Ambient symmetric corners (subtle pulsar wings)
      const blinker = [
        { dx: 0, dy: 0, strain: 1 },
        { dx: 1, dy: 0, strain: 2 },
        { dx: 2, dy: 0, strain: 3 },
      ];
      this.stampPattern(blinker, 12, 12, 1, { force: true });
      this.stampPattern(blinker, this.cols - 15, 12, 2, { force: true });
      this.stampPattern(blinker, 12, this.rows - 13, 3, { force: true });
      this.stampPattern(blinker, this.cols - 15, this.rows - 13, 1, { force: true });

      this.recount();
    }

    randomizeSoup(density = 0.2) {
      this.clearCells();
      for (let i = 0; i < this.size; i++) {
        if (this.wall[i] === 1) continue;
        if (Math.random() < density) {
          const s = Math.floor(Math.random() * 3) + 1;
          this.state[i] = s;
          this.age[i] = 1;
        }
      }
      this.recount();
    }
  }

  const exportsObj = {
    ChimeraEngine,
    RULES,
    DEFAULT_CHIMERA_TTL,
    WELL_AURA_RADIUS,
  };

  Object.assign(NS, exportsObj);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
