(function () {
  'use strict';

  const {
    ChimeraEngine,
    RULES,
    PATTERNS,
    PATTERN_MAP,
    rotatePattern,
    getPatternBounds,
    LEVELS,
    ChimeraAudio,
    ChimeraRenderer,
  } = window.ChimeraLife;

  const STORAGE_KEY = 'chimera_life_progress_v1';

  // DOM helpers
  const $ = (id) => document.getElementById(id);

  const canvas = $('grid-canvas');
  const sparkCanvas = $('sparkline-canvas');

  const engine = new ChimeraEngine(96, 60);
  const audio = new ChimeraAudio();
  const renderer = new ChimeraRenderer(canvas, sparkCanvas, engine);

  // App state
  let mode = 'sandbox'; // 'sandbox' | 'campaign'
  let levelIndex = 0;
  let running = true;
  let simLocked = false; // Campaign design vs run phase
  let speed = 12; // gen/s
  let blueprintSnap = null;
  let toastTimer = null;

  let activeTool = 'brush'; // 'brush' | patternId | 'well' | 'wall' | 'eraser'
  let selectedStrain = 1; // 1=Cyan, 2=Amber, 3=Violet, 0=Cycle
  let cycleCounter = 1;
  let rotSteps = 0;

  let isPointerDown = false;
  let pointerButton = 0;
  let lastPaintedKey = '';
  let hoverCell = null;

  // Progress persistence
  function loadProgress() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) return JSON.parse(raw);
    } catch (_) {}
    return { completed: {} };
  }

  function saveProgress(prog) {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(prog));
    } catch (_) {}
  }

  const progress = loadProgress();

  function getActiveStrain() {
    if (selectedStrain === 0) return cycleCounter;
    return selectedStrain;
  }

  function advanceCycleStrain() {
    if (selectedStrain === 0) {
      cycleCounter = (cycleCounter % 3) + 1;
    }
  }

  function getRotatedCells(toolId) {
    const pat = PATTERN_MAP[toolId];
    if (!pat) return [{ dx: 0, dy: 0, strain: 0 }];
    return rotatePattern(pat.cells, rotSteps);
  }

  function showToast(msg, autoHideMs = 7000) {
    const toast = $('toast');
    $('toast-text').textContent = msg;
    toast.classList.remove('hidden');
    if (toastTimer) clearTimeout(toastTimer);
    if (autoHideMs > 0) {
      toastTimer = setTimeout(() => toast.classList.add('hidden'), autoHideMs);
    }
  }

  function buildPatternPreviewSvg(pat) {
    const bounds = getPatternBounds(pat.cells);
    const maxDim = Math.max(bounds.width, bounds.height, 1);
    const pad = 2;
    const drawSize = 24 - pad * 2;
    const step = drawSize / maxDim;
    const ox = pad + (drawSize - bounds.width * step) / 2;
    const oy = pad + (drawSize - bounds.height * step) / 2;

    const colors = { 0: '#67e8f9', 1: '#22d3ee', 2: '#fbbf24', 3: '#e879f9', 4: '#fde047' };
    const rects = pat.cells
      .map((c) => {
        const cx = ox + c.dx * step;
        const cy = oy + c.dy * step;
        const sz = Math.max(1.2, step - (maxDim > 8 ? 0.25 : 0.7));
        const fill = colors[c.strain || 0] || '#22d3ee';
        return `<rect x="${cx.toFixed(2)}" y="${cy.toFixed(2)}" width="${sz.toFixed(2)}" height="${sz.toFixed(2)}" rx="0.6" fill="${fill}" />`;
      })
      .join('');
    return `<svg viewBox="0 0 24 24" class="pattern-preview" aria-hidden="true">${rects}</svg>`;
  }

  function renderPatternList() {
    const listEl = $('pattern-list');
    const rec = mode === 'campaign' ? new Set(LEVELS[levelIndex].recommendedTools || []) : new Set();
    listEl.innerHTML = '';

    for (let i = 0; i < PATTERNS.length; i++) {
      const pat = PATTERNS[i];
      const btn = document.createElement('button');
      btn.className = 'pattern-item';
      if (activeTool === pat.id) btn.classList.add('active');
      if (rec.has(pat.id)) btn.classList.add('recommended');
      btn.dataset.pattern = pat.id;
      btn.title = pat.description;

      const costText = pat.id === 'brush' ? '1' : `${pat.cells.length}`;
      btn.innerHTML = `
        ${buildPatternPreviewSvg(pat)}
        <div class="pattern-info">
          <div class="pattern-name">
            <span>${pat.name}</span>
            <span class="pattern-cost">${costText}</span>
          </div>
          <div class="pattern-desc">${pat.description}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        audio.unlock();
        setActiveTool(pat.id);
      });
      listEl.appendChild(btn);
    }
  }

  function renderLevelSelector() {
    const listEl = $('level-list');
    listEl.innerHTML = '';
    let doneCount = 0;

    LEVELS.forEach((lvl, idx) => {
      const btn = document.createElement('button');
      btn.className = 'level-pill';
      if (idx === levelIndex) btn.classList.add('active');
      if (progress.completed[lvl.id]) {
        btn.classList.add('done');
        doneCount++;
      }
      btn.textContent = String(lvl.id);
      btn.title = `${lvl.title}: ${lvl.subtitle}`;
      btn.addEventListener('click', () => {
        audio.unlock();
        loadCampaignLevel(idx);
      });
      listEl.appendChild(btn);
    });

    $('campaign-progress').textContent = `${doneCount}/${LEVELS.length}`;
  }

  function setActiveTool(toolId) {
    activeTool = toolId;
    document.querySelectorAll('.pattern-item').forEach((el) => {
      el.classList.toggle('active', el.dataset.pattern === toolId);
    });
    document.querySelectorAll('.lab-btn').forEach((el) => {
      el.classList.toggle('active', el.dataset.tool === toolId);
    });
    const labelMap = { well: 'Nutrient Well', wall: 'Void Wall', eraser: 'Eraser' };
    $('tool-status').textContent = PATTERN_MAP[toolId] ? PATTERN_MAP[toolId].name : labelMap[toolId] || toolId;
  }

  function setStrain(s) {
    selectedStrain = s;
    document.querySelectorAll('.strain-btn').forEach((el) => {
      el.classList.toggle('active', Number(el.dataset.strain) === s);
    });
  }

  function updateHUD() {
    $('stat-gen').textContent = String(engine.gen);
    $('stat-alive').textContent = String(engine.aliveCount);
    $('stat-chimera').textContent = String(engine.strainCounts[4] || 0);

    if (mode === 'campaign' && engine.challenge) {
      const inkEl = $('stat-ink');
      inkEl.textContent = `${engine.aliveCount}/${engine.challenge.budget}`;
      inkEl.classList.toggle('warn', engine.aliveCount > engine.challenge.budget);

      const litCount = engine.beacons.filter((b) => b.lit).length;
      $('stat-beacons').textContent = `${litCount}/${engine.beacons.length}`;
      $('edit-lock-note').classList.toggle('hidden', !simLocked);
    }

    $('play-icon').textContent = running ? '❚❚' : '▶';
    $('play-label').textContent = running ? 'Pause' : 'Play';
    $('reset-label').textContent = mode === 'campaign' ? (simLocked ? '✎ Edit' : '↺') : '↺';
  }

  function switchMode(nextMode) {
    mode = nextMode;
    hideResultModal();
    const isCampaign = mode === 'campaign';

    $('mode-sandbox').classList.toggle('active', !isCampaign);
    $('mode-sandbox').setAttribute('aria-selected', String(!isCampaign));
    $('mode-campaign').classList.toggle('active', isCampaign);
    $('mode-campaign').setAttribute('aria-selected', String(isCampaign));

    $('campaign-section').classList.toggle('hidden', !isCampaign);
    $('sandbox-section').classList.toggle('hidden', isCampaign);
    $('pill-ink').classList.toggle('hidden', !isCampaign);
    $('pill-beacons').classList.toggle('hidden', !isCampaign);

    if (isCampaign) {
      loadCampaignLevel(levelIndex);
    } else {
      simLocked = false;
      blueprintSnap = null;
      engine.seedDemoShowcase();
      renderer.clearVfx();
      renderer.resetHistory();
      $('toggle-wrap').checked = engine.wrap;
      $('rule-select').value = engine.ruleId;
      running = true;
      renderPatternList();
      updateHUD();
      showToast('Sandbox Mode: paint freely, drop Nutrient Wells & Void Walls, or collide all 3 strains!', 6000);
    }
  }

  function loadCampaignLevel(idx) {
    levelIndex = Math.max(0, Math.min(LEVELS.length - 1, idx));
    const lvl = LEVELS[levelIndex];
    hideResultModal();
    simLocked = false;
    running = false;
    rotSteps = 0;
    $('rotate-deg').textContent = '0°';

    engine.loadLevel(lvl);
    blueprintSnap = engine.snapshotBlueprint();
    renderer.clearVfx();
    renderer.resetHistory();

    $('brief-title').textContent = `Level ${lvl.id}: ${lvl.title}`;
    $('brief-sub').textContent = lvl.subtitle;
    $('brief-limit').textContent = `Max ${lvl.maxGenerations} gen`;
    $('brief-hint').textContent = lvl.hint;
    $('brief-hint').classList.add('hidden');
    $('btn-hint').textContent = 'Show Hint';

    // Select first recommended tool automatically
    const defaultTool = (lvl.recommendedTools && lvl.recommendedTools[0]) || 'glider';
    renderLevelSelector();
    renderPatternList();
    setActiveTool(defaultTool);
    updateHUD();
    showToast(`Level ${lvl.id}: ${lvl.subtitle}`, 5500);
  }

  function togglePlay() {
    audio.unlock();
    if (mode === 'campaign') {
      if (!running) {
        if (!simLocked) {
          // Entering simulation run phase from design phase
          if (engine.aliveCount === 0) {
            showToast('Place at least one cell or pattern inside the Launch Zone first!', 3500);
            return;
          }
          blueprintSnap = engine.snapshotBlueprint();
          simLocked = true;
        }
        running = true;
      } else {
        running = false;
      }
    } else {
      running = !running;
    }
    updateHUD();
  }

  function performStep() {
    audio.unlock();
    if (mode === 'campaign' && !simLocked) {
      blueprintSnap = engine.snapshotBlueprint();
      simLocked = true;
    }
    const events = engine.step();
    renderer.spawnEvents(events);
    renderer.pushHistory(events.aliveCount, events.strainCounts[4] || 0);
    audio.playStepEvents(events, engine.rows);
    updateHUD();

    if (mode === 'campaign' && events.status !== 'running') {
      running = false;
      handleCampaignOutcome(events.status);
    }
  }

  function resetOrEdit() {
    audio.unlock();
    hideResultModal();
    if (mode === 'campaign') {
      running = false;
      simLocked = false;
      if (blueprintSnap) {
        engine.restoreBlueprint(blueprintSnap);
      } else {
        engine.clearCells();
      }
      renderer.clearVfx();
      renderer.resetHistory();
      updateHUD();
    } else {
      if (blueprintSnap) {
        engine.restoreBlueprint(blueprintSnap);
      } else {
        engine.seedDemoShowcase();
      }
      renderer.clearVfx();
      renderer.resetHistory();
      updateHUD();
    }
  }

  function clearGrid() {
    audio.unlock();
    hideResultModal();
    if (mode === 'campaign') {
      running = false;
      simLocked = false;
      engine.clearCells();
      blueprintSnap = engine.snapshotBlueprint();
    } else {
      engine.clearCells();
      blueprintSnap = null;
    }
    renderer.clearVfx();
    renderer.resetHistory();
    updateHUD();
  }

  function computeStars(lvl, gen, usedInk) {
    const th = lvl.starThresholds || {};
    let stars = 1;
    if (th.twoStarInk && usedInk <= th.twoStarInk) stars = 2;
    if (th.threeStarInk && usedInk <= th.threeStarInk && (!th.threeStarGen || gen <= th.threeStarGen)) {
      stars = 3;
    }
    return stars;
  }

  function handleCampaignOutcome(status) {
    const lvl = LEVELS[levelIndex];
    const usedInk = blueprintSnap ? countNonZero(blueprintSnap.state) : engine.aliveCount;
    const modal = $('result-modal');
    const starsEl = $('result-stars');
    const nextBtn = $('btn-result-next');

    $('rs-gen').textContent = String(engine.gen);
    $('rs-ink').textContent = `${usedInk}/${lvl.budget}`;
    $('rs-chimera').textContent = String(engine.totalChimeraBirths);

    if (status === 'won') {
      const stars = computeStars(lvl, engine.gen, usedInk);
      const prev = progress.completed[lvl.id] || 0;
      if (stars > prev) {
        progress.completed[lvl.id] = stars;
        saveProgress(progress);
      }
      renderLevelSelector();
      starsEl.className = 'result-stars';
      starsEl.textContent = '★'.repeat(stars) + '☆'.repeat(3 - stars);
      $('result-title').textContent = `Level ${lvl.id} Cleared!`;
      $('result-sub').textContent = `All ${lvl.beacons.length} beacon${lvl.beacons.length > 1 ? 's' : ''} ignited in ${engine.gen} generations.`;
      nextBtn.classList.remove('hidden');
      nextBtn.textContent = levelIndex < LEVELS.length - 1 ? 'Next Level →' : 'Back to Sandbox';
      audio.playVictory();
    } else {
      starsEl.className = 'result-stars fail';
      starsEl.textContent = status === 'timeout' ? '⏱ TIMEOUT' : '✕ EXTINCT';
      $('result-title').textContent = status === 'timeout' ? 'Generation Limit Reached' : 'Colony Went Extinct';
      $('result-sub').textContent = status === 'timeout'
        ? 'Your pattern didn’t reach all beacons in time. Tweak your aim or check the hint!'
        : 'All living cells died out before igniting every beacon.';
      nextBtn.classList.add('hidden');
      audio.playFail();
    }

    modal.classList.remove('hidden');
  }

  function countNonZero(arr) {
    let n = 0;
    for (let i = 0; i < arr.length; i++) if (arr[i] > 0) n++;
    return n;
  }

  function hideResultModal() {
    $('result-modal').classList.add('hidden');
  }

  function applyPointerAt(cell, isRightClick, isInitialClick) {
    if (!cell) return;
    if (mode === 'campaign' && simLocked) {
      if (isInitialClick) showToast('Simulation running — press Edit Blueprint (Backspace) to edit.', 2600);
      return;
    }

    const key = `${cell.x},${cell.y},${isRightClick ? 'R' : 'L'}`;
    if (!isInitialClick && key === lastPaintedKey) return;
    lastPaintedKey = key;

    if (isRightClick || activeTool === 'eraser') {
      const removed = engine.setCell(cell.x, cell.y, 0);
      if (mode === 'sandbox') {
        engine.toggleWall(cell.x, cell.y, false);
        engine.toggleWell(cell.x, cell.y, false);
      }
      if (removed) audio.playPaintTick(0);
      updateHUD();
      return;
    }

    if (mode === 'sandbox' && activeTool === 'wall') {
      engine.toggleWall(cell.x, cell.y, true);
      audio.playPaintTick(0);
      return;
    }

    if (mode === 'sandbox' && activeTool === 'well') {
      if (isInitialClick) {
        engine.toggleWell(cell.x, cell.y);
        audio.playPaintTick(4);
      }
      return;
    }

    if (activeTool === 'brush') {
      const strain = getActiveStrain();
      const placed = engine.setCell(cell.x, cell.y, strain);
      if (placed) audio.playPaintTick(strain);
      updateHUD();
    } else if (isInitialClick && PATTERN_MAP[activeTool]) {
      const cells = getRotatedCells(activeTool);
      const strain = getActiveStrain();
      const res = engine.stampPattern(cells, cell.x, cell.y, strain);
      if (!res.ok) {
        const msg =
          res.reason === 'zone' ? 'Keep stamps inside the cyan Launch Zone!' :
          res.reason === 'budget' ? 'Not enough Bio-Ink left for that pattern!' :
          res.reason === 'wall' ? 'Cannot stamp onto a Void Wall.' : 'Out of bounds.';
        showToast(msg, 2400);
      } else {
        audio.playPaintTick(PATTERN_MAP[activeTool].fixedColor ? 4 : strain);
        advanceCycleStrain();
        updateHUD();
      }
    }
  }

  function buildHoverState() {
    if (!hoverCell) return null;
    if (mode === 'campaign' && simLocked) return null;

    if (activeTool === 'well' || activeTool === 'wall' || activeTool === 'eraser') {
      return {
        cell: hoverCell,
        previewCells: [{ dx: 0, dy: 0, strain: 0 }],
        canPlace: true,
        tool: activeTool,
        activeStrain: getActiveStrain(),
      };
    }

    const cells = activeTool === 'brush' ? [{ dx: 0, dy: 0, strain: 0 }] : getRotatedCells(activeTool);
    const check = activeTool === 'brush'
      ? engine.canPlaceCell(hoverCell.x, hoverCell.y, getActiveStrain())
      : engine.checkStamp(cells, hoverCell.x, hoverCell.y, getActiveStrain());

    return {
      cell: hoverCell,
      previewCells: cells,
      canPlace: check.ok,
      tool: activeTool,
      activeStrain: getActiveStrain(),
    };
  }

  // Event listeners
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    audio.unlock();
    isPointerDown = true;
    pointerButton = e.button;
    lastPaintedKey = '';
    canvas.setPointerCapture(e.pointerId);
    const cell = renderer.screenToGrid(e.clientX, e.clientY);
    hoverCell = cell;
    applyPointerAt(cell, e.button === 2, true);
  });

  canvas.addEventListener('pointermove', (e) => {
    const cell = renderer.screenToGrid(e.clientX, e.clientY);
    hoverCell = cell;
    $('coord-text').textContent = cell ? `${cell.x}, ${cell.y}` : '--, --';
    if (isPointerDown) {
      applyPointerAt(cell, pointerButton === 2, false);
    }
  });

  canvas.addEventListener('pointerup', (e) => {
    isPointerDown = false;
    lastPaintedKey = '';
    if (pointerButton !== 2 && activeTool === 'brush') {
      advanceCycleStrain();
    }
    try { canvas.releasePointerCapture(e.pointerId); } catch (_) {}
  });

  canvas.addEventListener('pointerleave', () => {
    hoverCell = null;
    $('coord-text').textContent = '--, --';
  });

  // Top bar buttons
  $('mode-sandbox').addEventListener('click', () => { audio.unlock(); switchMode('sandbox'); });
  $('mode-campaign').addEventListener('click', () => { audio.unlock(); switchMode('campaign'); });
  $('btn-play').addEventListener('click', togglePlay);
  $('btn-step').addEventListener('click', () => { running = false; performStep(); });
  $('btn-reset').addEventListener('click', resetOrEdit);
  $('btn-clear').addEventListener('click', clearGrid);

  $('speed-slider').addEventListener('input', (e) => {
    speed = Number(e.target.value);
    $('speed-val').textContent = String(speed);
  });

  $('btn-audio').addEventListener('click', () => {
    audio.unlock();
    const muted = audio.toggleMute();
    $('btn-audio').textContent = muted ? '🔇' : '🔊';
  });

  $('btn-help').addEventListener('click', () => $('help-modal').classList.remove('hidden'));
  $('btn-help-close').addEventListener('click', () => $('help-modal').classList.add('hidden'));
  $('help-modal').addEventListener('click', (e) => {
    if (e.target === $('help-modal')) $('help-modal').classList.add('hidden');
  });

  $('toast-close').addEventListener('click', () => $('toast').classList.add('hidden'));

  // Left rail buttons
  document.querySelectorAll('.strain-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      setStrain(Number(btn.dataset.strain));
    });
  });

  document.querySelectorAll('.lab-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      audio.unlock();
      setActiveTool(btn.dataset.tool);
    });
  });

  $('btn-rotate').addEventListener('click', () => {
    rotSteps = (rotSteps + 1) % 4;
    $('rotate-deg').textContent = `${rotSteps * 90}°`;
  });

  $('btn-soup').addEventListener('click', () => {
    audio.unlock();
    engine.randomizeSoup(0.22);
    blueprintSnap = engine.snapshotBlueprint();
    renderer.clearVfx();
    renderer.resetHistory();
    updateHUD();
  });

  $('btn-showcase').addEventListener('click', () => {
    audio.unlock();
    engine.seedDemoShowcase();
    blueprintSnap = null;
    renderer.clearVfx();
    renderer.resetHistory();
    running = true;
    updateHUD();
  });

  $('rule-select').addEventListener('change', (e) => {
    const ruleId = e.target.value;
    engine.setRule(ruleId);
    showToast(`Rule set: ${RULES[ruleId].name}`, 2500);
  });

  $('toggle-wrap').addEventListener('change', (e) => {
    engine.wrap = e.target.checked;
    engine.recomputeWellAura();
  });

  $('btn-hint').addEventListener('click', () => {
    const el = $('brief-hint');
    const hidden = el.classList.toggle('hidden');
    $('btn-hint').textContent = hidden ? 'Show Hint' : 'Hide Hint';
  });

  // Result modal actions
  $('btn-result-edit').addEventListener('click', resetOrEdit);
  $('btn-result-next').addEventListener('click', () => {
    hideResultModal();
    if (levelIndex < LEVELS.length - 1) {
      loadCampaignLevel(levelIndex + 1);
    } else {
      switchMode('sandbox');
    }
  });

  // Keyboard shortcuts
  window.addEventListener('keydown', (e) => {
    if (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT') return;
    if (e.key === 'Escape') {
      $('help-modal').classList.add('hidden');
      hideResultModal();
      return;
    }
    if (e.key === ' ') {
      e.preventDefault();
      togglePlay();
    } else if (e.key === '.' || e.key === 'ArrowRight') {
      e.preventDefault();
      running = false;
      performStep();
    } else if (e.key === 'r' || e.key === 'R') {
      rotSteps = (rotSteps + 1) % 4;
      $('rotate-deg').textContent = `${rotSteps * 90}°`;
    } else if (e.key === '1') {
      setStrain(1);
    } else if (e.key === '2') {
      setStrain(2);
    } else if (e.key === '3') {
      setStrain(3);
    } else if (e.key === '4') {
      setStrain(0);
    } else if (e.key === 'm' || e.key === 'M') {
      const muted = audio.toggleMute();
      $('btn-audio').textContent = muted ? '🔇' : '🔊';
    } else if (e.key === 'Backspace') {
      e.preventDefault();
      resetOrEdit();
    } else if (e.key === '?') {
      $('help-modal').classList.toggle('hidden');
    }
  });

  // Resize observer
  const ro = new ResizeObserver(() => renderer.resize());
  ro.observe(document.querySelector('.viewport'));
  window.addEventListener('resize', () => renderer.resize());

  // Initialize Sandbox Demo immediately on load
  engine.seedDemoShowcase();
  renderPatternList();
  renderLevelSelector();
  setActiveTool('chimera_triad');
  renderer.resetHistory();
  updateHUD();

  // Main animation loop
  let lastTs = performance.now();
  let accumulator = 0;

  function frame(ts) {
    const dt = Math.min(0.05, Math.max(0.001, (ts - lastTs) / 1000));
    lastTs = ts;

    if (running) {
      accumulator += dt;
      const interval = 1 / Math.max(1, speed);
      let stepsThisFrame = 0;
      while (accumulator >= interval && stepsThisFrame < 5) {
        accumulator -= interval;
        stepsThisFrame++;
        const events = engine.step();
        renderer.spawnEvents(events);
        renderer.pushHistory(events.aliveCount, events.strainCounts[4] || 0);
        audio.playStepEvents(events, engine.rows);

        if (mode === 'campaign' && events.status !== 'running') {
          running = false;
          accumulator = 0;
          updateHUD();
          handleCampaignOutcome(events.status);
          break;
        }
      }
      if (stepsThisFrame > 0) updateHUD();
    }

    renderer.render(ts / 1000, dt, buildHoverState(), running);
    requestAnimationFrame(frame);
  }

  requestAnimationFrame(frame);
})();
