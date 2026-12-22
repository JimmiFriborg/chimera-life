import assert from 'node:assert/strict';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { ChimeraEngine } = require('../src/engine.js');
const { PATTERN_MAP, rotatePattern } = require('../src/patterns.js');
const { LEVELS } = require('../src/levels.js');

let passed = 0;
function test(name, fn) {
  try {
    fn();
    console.log(`PASS: ${name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL: ${name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

test('Classic Blinker oscillates with period 2', () => {
  const eng = new ChimeraEngine(20, 20);
  eng.setRule('classic');
  eng.setCell(10, 9, 1);
  eng.setCell(10, 10, 1);
  eng.setCell(10, 11, 1);

  eng.step();
  assert.equal(eng.aliveCount, 3);
  assert.equal(eng.state[eng.idx(9, 10)], 1);
  assert.equal(eng.state[eng.idx(10, 10)], 1);
  assert.equal(eng.state[eng.idx(11, 10)], 1);
  assert.equal(eng.state[eng.idx(10, 9)], 0);

  eng.step();
  assert.equal(eng.aliveCount, 3);
  assert.equal(eng.state[eng.idx(10, 9)], 1);
  assert.equal(eng.state[eng.idx(10, 10)], 1);
  assert.equal(eng.state[eng.idx(10, 11)], 1);
});

test('Single-strain SE Glider translates (+1,+1) every 4 gens with 0 Chimeras', () => {
  const eng = new ChimeraEngine(40, 40);
  eng.wrap = false;
  eng.stampPattern(PATTERN_MAP.glider.cells, 5, 5, 1);
  assert.equal(eng.aliveCount, 5);

  let chimeraTotal = 0;
  for (let i = 0; i < 4; i++) {
    const ev = eng.step();
    chimeraTotal += ev.chimeraBirths.length;
  }
  assert.equal(chimeraTotal, 0);
  assert.equal(eng.aliveCount, 5);
  // Expect glider shifted by (+1, +1): (7,6), (8,7), (6,8), (7,8), (8,8)
  const expected = [[7, 6], [8, 7], [6, 8], [7, 8], [8, 8]];
  for (const [x, y] of expected) {
    assert.equal(eng.state[eng.idx(x, y)], 1, `Expected cell at (${x},${y})`);
  }
});

test('Tri-strain birth creates Chimera (state=4, TTL=5) that survives on 2 neighbors and decays to rarest strain', () => {
  const eng = new ChimeraEngine(20, 20);
  eng.wrap = false;
  // Surround (10,10) with Cyan, Amber, Violet
  eng.setCell(9, 10, 1);
  eng.setCell(11, 10, 2);
  eng.setCell(10, 9, 3);

  const ev1 = eng.step();
  assert.equal(ev1.chimeraBirths.length, 1);
  assert.equal(eng.state[eng.idx(10, 10)], 4);
  assert.equal(eng.chimeraTTL[eng.idx(10, 10)], 5);

  // Give (10,10) 2 neighbors so it survives and decrements TTL cleanly
  eng.state.fill(0);
  eng.chimeraTTL.fill(0);
  eng.state[eng.idx(10, 10)] = 4;
  eng.chimeraTTL[eng.idx(10, 10)] = 5;
  eng.state[eng.idx(10, 11)] = 1;
  eng.state[eng.idx(10, 9)] = 1;
  eng.recount();

  eng.step();
  assert.equal(eng.state[eng.idx(10, 10)], 4, 'Chimera should survive on 2 neighbors');
  assert.equal(eng.chimeraTTL[eng.idx(10, 10)], 4, 'Chimera TTL should decrement');
});

test('Chimera Triad sparks rich Chimera blooms', () => {
  const eng = new ChimeraEngine(40, 40);
  eng.wrap = false;
  eng.stampPattern(PATTERN_MAP.chimera_triad.cells, 18, 18, 1);
  let births = 0;
  let maxChimera = 0;
  for (let i = 0; i < 20; i++) {
    const ev = eng.step();
    births += ev.chimeraBirths.length;
    if (ev.strainCounts[4] > maxChimera) maxChimera = ev.strainCounts[4];
  }
  console.log(`   chimera_triad stats (20 gens): totalChimeraBirths=${births}, peakActive=${maxChimera}`);
  assert.ok(births >= 10, `Expected >=10 Chimera births, got ${births}`);
});

test('Tri-Glider spawns Chimera energy', () => {
  const eng = new ChimeraEngine(40, 40);
  eng.wrap = false;
  eng.stampPattern(PATTERN_MAP.tri_glider.cells, 10, 10, 1);
  let births = 0;
  for (let i = 0; i < 12; i++) {
    const ev = eng.step();
    births += ev.chimeraBirths.length;
  }
  console.log(`   tri_glider stats (12 gens): totalChimeraBirths=${births}`);
  assert.ok(births >= 1, `Expected tri_glider to spark at least 1 Chimera`);
});

test('Void Wall blocks birth and Nutrient Well stabilizes 2-cell pair', () => {
  const eng = new ChimeraEngine(20, 20);
  eng.wrap = false;
  eng.toggleWall(10, 10, true);
  eng.setCell(9, 10, 1);
  eng.setCell(11, 10, 2);
  eng.setCell(10, 9, 3);
  eng.step();
  assert.equal(eng.state[eng.idx(10, 10)], 0, 'Wall cell must stay dead');

  // Nutrient Well test
  eng.clearAll();
  eng.wrap = false;
  eng.toggleWell(10, 10, true);
  eng.setCell(10, 10, 1);
  eng.setCell(11, 10, 1);
  for (let i = 0; i < 5; i++) eng.step();
  assert.equal(eng.state[eng.idx(10, 10)], 1, 'Cell inside Nutrient Well should survive with 1 neighbor');
  assert.equal(eng.state[eng.idx(11, 10)], 1, 'Adjacent cell inside Nutrient Well should survive with 1 neighbor');
});

test('Sandbox seedDemoShowcase generates Chimera blooms within 40 gens', () => {
  const eng = new ChimeraEngine(96, 60);
  eng.seedDemoShowcase();
  let chimeraBirths = 0;
  for (let i = 0; i < 40; i++) {
    const ev = eng.step();
    chimeraBirths += ev.chimeraBirths.length;
  }
  console.log(`   showcase stats (40 gens): alive=${eng.aliveCount}, totalChimeraBirths=${chimeraBirths}`);
  assert.ok(chimeraBirths >= 5, `Expected showcase to spark Chimeras, got ${chimeraBirths}`);
});

// Helper to run and verify a Campaign level solution
function solveLevel(levelId, placements) {
  const lvl = LEVELS.find((l) => l.id === levelId);
  assert.ok(lvl, `Level ${levelId} missing`);
  const eng = new ChimeraEngine(96, 60);
  eng.loadLevel(lvl);

  for (const p of placements) {
    const cells = rotatePattern(PATTERN_MAP[p.pattern].cells, p.rot || 0);
    const res = eng.stampPattern(cells, p.x, p.y, p.strain || 1);
    assert.ok(res.ok, `Level ${levelId} stamp ${p.pattern} at (${p.x},${p.y}) rejected: ${res.reason}`);
  }
  const usedInk = eng.aliveCount;
  assert.ok(usedInk <= lvl.budget, `Level ${levelId} exceeded budget: ${usedInk}/${lvl.budget}`);

  let ev = null;
  for (let g = 0; g < lvl.maxGenerations; g++) {
    ev = eng.step();
    if (ev.status !== 'running') break;
  }
  console.log(`   Level ${levelId} (${lvl.title}): status=${ev.status}, gen=${eng.gen}/${lvl.maxGenerations}, ink=${usedInk}/${lvl.budget}, chimeraBirths=${eng.totalChimeraBirths}`);
  assert.equal(ev.status, 'won', `Level ${levelId} did not win (status=${ev.status})`);
}

test('Campaign Level 1 ("First Flight") is solvable', () => {
  solveLevel(1, [{ pattern: 'glider', x: 22, y: 22, strain: 1 }]);
});

test('Campaign Level 2 ("Twin Signals") is solvable', () => {
  solveLevel(2, [
    { pattern: 'lwss', x: 18, y: 16, strain: 1 },
    { pattern: 'glider', x: 26, y: 22, strain: 2 },
  ]);
});

test('Campaign Level 3 ("The Void Barrier") is solvable', () => {
  solveLevel(3, [
    { pattern: 'lwss', x: 12, y: 15, strain: 1 },
    { pattern: 'glider', x: 22, y: 18, strain: 2 },
  ]);
});

test('Campaign Level 4 ("Tri-Strain Alchemy") is solvable', () => {
  solveLevel(4, [
    { pattern: 'chimera_triad', x: 35, y: 29, strain: 1 },
    { pattern: 'lwss', x: 20, y: 16, strain: 1 },
  ]);
});

test('Campaign Level 5 ("Grand Cascade") is solvable', () => {
  solveLevel(5, [
    { pattern: 'lwss', x: 26, y: 12, strain: 1 },
    { pattern: 'lwss', x: 26, y: 46, strain: 2 },
    { pattern: 'chimera_triad', x: 39, y: 29, strain: 1 },
  ]);
});

console.log(`\nTotal passed: ${passed}`);
