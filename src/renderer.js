(function (root) {
  'use strict';

  const NS = (root.ChimeraLife = root.ChimeraLife || {});

  const STRAIN_COLORS = {
    1: { core: '#67e8f9', fill: '#22d3ee', glow: 'rgba(34, 211, 238, 0.55)', trail: [34, 211, 238] },
    2: { core: '#fde68a', fill: '#fbbf24', glow: 'rgba(251, 191, 36, 0.55)', trail: [251, 191, 36] },
    3: { core: '#f5d0fe', fill: '#e879f9', glow: 'rgba(232, 121, 249, 0.55)', trail: [232, 121, 249] },
    4: { core: '#ffffff', fill: '#fef08a', glow: 'rgba(253, 224, 71, 0.85)', trail: [253, 224, 71] },
  };

  class ChimeraRenderer {
    constructor(canvas, sparkCanvas, engine) {
      this.canvas = canvas;
      this.ctx = canvas.getContext('2d');
      this.sparkCanvas = sparkCanvas;
      this.sparkCtx = sparkCanvas ? sparkCanvas.getContext('2d') : null;
      this.engine = engine;

      this.dpr = window.devicePixelRatio || 1;
      this.width = 0;
      this.height = 0;
      this.cellSize = 12;
      this.offsetX = 0;
      this.offsetY = 0;

      this.waves = [];     // { x, y, r, maxR, alpha, color }
      this.particles = []; // { x, y, vx, vy, life, maxLife, color, size }
      this.history = [];   // { alive, chimera }
      this.maxHistory = 120;

      this.hatchPattern = this._createHatchPattern();
      this.resize();
    }

    _createHatchPattern() {
      const off = document.createElement('canvas');
      off.width = 16;
      off.height = 16;
      const c = off.getContext('2d');
      c.strokeStyle = 'rgba(148, 163, 184, 0.055)';
      c.lineWidth = 1;
      c.beginPath();
      c.moveTo(0, 16);
      c.lineTo(16, 0);
      c.stroke();
      return this.ctx.createPattern(off, 'repeat');
    }

    resize() {
      const rect = this.canvas.getBoundingClientRect();
      this.dpr = Math.min(2, window.devicePixelRatio || 1);
      this.width = Math.max(100, rect.width);
      this.height = Math.max(100, rect.height);
      this.canvas.width = Math.round(this.width * this.dpr);
      this.canvas.height = Math.round(this.height * this.dpr);
      this.ctx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);

      const padX = 20;
      const padY = 20;
      const availW = Math.max(50, this.width - padX * 2);
      const availH = Math.max(50, this.height - padY * 2);
      this.cellSize = Math.floor(Math.min(availW / this.engine.cols, availH / this.engine.rows));
      if (this.cellSize < 4) this.cellSize = Math.min(availW / this.engine.cols, availH / this.engine.rows);

      const boardW = this.cellSize * this.engine.cols;
      const boardH = this.cellSize * this.engine.rows;
      this.offsetX = Math.floor((this.width - boardW) / 2);
      this.offsetY = Math.floor((this.height - boardH) / 2);

      if (this.sparkCanvas) {
        const sRect = this.sparkCanvas.getBoundingClientRect();
        if (sRect.width > 0 && sRect.height > 0) {
          this.sparkCanvas.width = Math.round(sRect.width * this.dpr);
          this.sparkCanvas.height = Math.round(sRect.height * this.dpr);
          this.sparkCtx.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
        }
      }
    }

    screenToGrid(clientX, clientY) {
      const rect = this.canvas.getBoundingClientRect();
      const px = clientX - rect.left - this.offsetX;
      const py = clientY - rect.top - this.offsetY;
      const x = Math.floor(px / this.cellSize);
      const y = Math.floor(py / this.cellSize);
      if (x < 0 || x >= this.engine.cols || y < 0 || y >= this.engine.rows) {
        return null;
      }
      return { x, y };
    }

    resetHistory() {
      this.history = [{ alive: this.engine.aliveCount, chimera: this.engine.strainCounts[4] || 0 }];
      this.renderSparkline();
    }

    pushHistory(alive, chimera) {
      this.history.push({ alive, chimera });
      if (this.history.length > this.maxHistory) {
        this.history.shift();
      }
      this.renderSparkline();
    }

    spawnEvents(events) {
      if (!events) return;
      if (events.chimeraBirths && events.chimeraBirths.length > 0 && this.waves.length < 18) {
        const list = events.chimeraBirths;
        const cap = Math.min(4, list.length);
        // Sample evenly across the full list (not just top rows!)
        const used = new Set();
        for (let i = 0; i < cap; i++) {
          let idx = Math.floor(((i + Math.random()) / cap) * list.length);
          if (idx >= list.length) idx = list.length - 1;
          if (used.has(idx)) continue;
          used.add(idx);
          const b = list[idx];
          const px = this.offsetX + (b.x + 0.5) * this.cellSize;
          const py = this.offsetY + (b.y + 0.5) * this.cellSize;
          this.waves.push({
            x: px,
            y: py,
            r: this.cellSize * 0.4,
            maxR: this.cellSize * 3.4,
            alpha: 0.6,
            color: '#fde047',
          });
          for (let p = 0; p < 2; p++) {
            const ang = Math.random() * Math.PI * 2;
            const spd = 22 + Math.random() * 48;
            this.particles.push({
              x: px,
              y: py,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.42 + Math.random() * 0.25,
              color: p === 0 ? '#ffffff' : '#fde047',
              size: 1.4 + Math.random() * 1.4,
            });
          }
        }
      }
      if (events.newlyLitBeacons && events.newlyLitBeacons.length > 0) {
        for (let i = 0; i < events.newlyLitBeacons.length; i++) {
          const bc = events.newlyLitBeacons[i];
          const px = this.offsetX + (bc.x + 0.5) * this.cellSize;
          const py = this.offsetY + (bc.y + 0.5) * this.cellSize;
          this.waves.push({
            x: px,
            y: py,
            r: this.cellSize * 0.8,
            maxR: this.cellSize * 9.5,
            alpha: 0.95,
            color: bc.requiresChimera ? '#fde047' : '#34d399',
          });
          for (let p = 0; p < 18; p++) {
            const ang = (p / 18) * Math.PI * 2 + Math.random() * 0.2;
            const spd = 45 + Math.random() * 85;
            this.particles.push({
              x: px,
              y: py,
              vx: Math.cos(ang) * spd,
              vy: Math.sin(ang) * spd,
              life: 0,
              maxLife: 0.7 + Math.random() * 0.4,
              color: bc.requiresChimera ? '#fde047' : '#6ee7b7',
              size: 2.2 + Math.random() * 1.8,
            });
          }
        }
      }
    }

    clearVfx() {
      this.waves.length = 0;
      this.particles.length = 0;
    }

    render(timeSec, dt, hoverState, isRunning) {
      const ctx = this.ctx;
      const engine = this.engine;
      const cs = this.cellSize;
      const ox = this.offsetX;
      const oy = this.offsetY;
      const cols = engine.cols;
      const rows = engine.rows;
      const boardW = cols * cs;
      const boardH = rows * cs;

      // Background
      ctx.fillStyle = '#070a10';
      ctx.fillRect(0, 0, this.width, this.height);

      // Subtle radial depth vignette behind board
      const vig = ctx.createRadialGradient(
        ox + boardW * 0.5,
        oy + boardH * 0.5,
        Math.min(boardW, boardH) * 0.12,
        ox + boardW * 0.5,
        oy + boardH * 0.5,
        Math.max(boardW, boardH) * 0.7
      );
      vig.addColorStop(0, 'rgba(18, 28, 48, 0.45)');
      vig.addColorStop(1, 'rgba(7, 10, 16, 0.9)');
      ctx.fillStyle = vig;
      ctx.fillRect(ox, oy, boardW, boardH);

      // Board border
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.18)';
      ctx.lineWidth = 1;
      ctx.strokeRect(ox - 0.5, oy - 0.5, boardW + 1, boardH + 1);

      // Campaign hatch outside launchZone
      if (engine.challenge && engine.challenge.launchZone) {
        const z = engine.challenge.launchZone;
        ctx.save();
        ctx.beginPath();
        ctx.rect(ox, oy, boardW, boardH);
        ctx.rect(ox + z.x * cs, oy + z.y * cs, z.w * cs, z.h * cs);
        ctx.fillStyle = this.hatchPattern || 'rgba(148, 163, 184, 0.05)';
        ctx.fill('evenodd');
        ctx.restore();
      }

      // Crisp grid lines inside board
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      for (let x = 0; x <= cols; x++) {
        const gx = ox + x * cs + 0.5;
        ctx.moveTo(gx, oy);
        ctx.lineTo(gx, oy + boardH);
      }
      for (let y = 0; y <= rows; y++) {
        const gy = oy + y * cs + 0.5;
        ctx.moveTo(ox, gy);
        ctx.lineTo(ox + boardW, gy);
      }
      ctx.stroke();

      // Major 8-cell guide lines
      ctx.strokeStyle = 'rgba(148, 163, 184, 0.095)';
      ctx.beginPath();
      for (let x = 0; x <= cols; x += 8) {
        const gx = ox + x * cs + 0.5;
        ctx.moveTo(gx, oy);
        ctx.lineTo(gx, oy + boardH);
      }
      for (let y = 0; y <= rows; y += 8) {
        const gy = oy + y * cs + 0.5;
        ctx.moveTo(ox, gy);
        ctx.lineTo(ox + boardW, gy);
      }
      ctx.stroke();

      // Launch Zone glowing border + corner brackets
      if (engine.challenge && engine.challenge.launchZone) {
        const z = engine.challenge.launchZone;
        const zx = ox + z.x * cs;
        const zy = oy + z.y * cs;
        const zw = z.w * cs;
        const zh = z.h * cs;
        ctx.fillStyle = 'rgba(34, 211, 238, 0.045)';
        ctx.fillRect(zx, zy, zw, zh);

        ctx.save();
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = -timeSec * 14;
        ctx.strokeStyle = 'rgba(34, 211, 238, 0.65)';
        ctx.lineWidth = 1.5;
        ctx.strokeRect(zx + 0.5, zy + 0.5, zw - 1, zh - 1);
        ctx.restore();

        // Corner brackets
        const br = Math.min(14, cs * 1.4);
        ctx.strokeStyle = '#67e8f9';
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.moveTo(zx, zy + br); ctx.lineTo(zx, zy); ctx.lineTo(zx + br, zy);
        ctx.moveTo(zx + zw - br, zy); ctx.lineTo(zx + zw, zy); ctx.lineTo(zx + zw, zy + br);
        ctx.moveTo(zx, zy + zh - br); ctx.lineTo(zx, zy + zh); ctx.lineTo(zx + br, zy + zh);
        ctx.moveTo(zx + zw - br, zy + zh); ctx.lineTo(zx + zw, zy + zh); ctx.lineTo(zx + zw, zy + zh - br);
        ctx.stroke();

        // Subtle label
        ctx.font = '600 10px ui-sans-serif, system-ui, sans-serif';
        ctx.fillStyle = 'rgba(103, 232, 249, 0.78)';
        ctx.fillText('LAUNCH ZONE', zx + 6, Math.max(oy + 11, zy - 5));
      }

      // Nutrient Wells (emerald-teal pulsing aura)
      const pulse = 0.5 + 0.5 * Math.sin(timeSec * 3.0);
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = y * cols + x;
          if (engine.well[i] === 1) {
            const wx = ox + (x + 0.5) * cs;
            const wy = oy + (y + 0.5) * cs;
            const auraR = cs * 3.35;
            const grad = ctx.createRadialGradient(wx, wy, cs * 0.2, wx, wy, auraR);
            grad.addColorStop(0, `rgba(16, 185, 129, ${0.26 + pulse * 0.08})`);
            grad.addColorStop(0.55, `rgba(20, 184, 166, ${0.11 + pulse * 0.04})`);
            grad.addColorStop(1, 'rgba(16, 185, 129, 0)');
            ctx.fillStyle = grad;
            ctx.beginPath();
            ctx.arc(wx, wy, auraR, 0, Math.PI * 2);
            ctx.fill();

            ctx.strokeStyle = `rgba(52, 211, 153, ${0.25 + pulse * 0.2})`;
            ctx.lineWidth = 1;
            ctx.setLineDash([3, 4]);
            ctx.beginPath();
            ctx.arc(wx, wy, cs * 3.2, timeSec * 0.25, timeSec * 0.25 + Math.PI * 2);
            ctx.stroke();
            ctx.setLineDash([]);

            // Core diamond glyph
            ctx.fillStyle = '#34d399';
            const rCore = Math.max(3, cs * 0.34);
            ctx.beginPath();
            ctx.moveTo(wx, wy - rCore);
            ctx.lineTo(wx + rCore, wy);
            ctx.lineTo(wx, wy + rCore);
            ctx.lineTo(wx - rCore, wy);
            ctx.closePath();
            ctx.fill();
          }
        }
      }

      // Void Walls
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          if (engine.wall[y * cols + x] === 1) {
            const wx = ox + x * cs;
            const wy = oy + y * cs;
            ctx.fillStyle = '#241419';
            ctx.fillRect(wx + 0.5, wy + 0.5, cs - 1, cs - 1);
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.72)';
            ctx.lineWidth = 1;
            ctx.strokeRect(wx + 1, wy + 1, cs - 2, cs - 2);
            // Tiny diagonal shine
            ctx.fillStyle = 'rgba(248, 113, 113, 0.18)';
            ctx.fillRect(wx + 2, wy + 2, Math.max(1, cs - 5), 2);
          }
        }
      }

      // Phosphorescent Trails
      const decay = isRunning ? Math.pow(0.88, Math.max(0.5, dt * 60)) : Math.pow(0.95, Math.max(0.5, dt * 60));
      const trail = engine.trail;
      const trailStrain = engine.trailStrain;
      for (let i = 0; i < engine.size; i++) {
        const t = trail[i];
        if (t > 0.03) {
          const s = trailStrain[i] || 1;
          const rgb = STRAIN_COLORS[s] ? STRAIN_COLORS[s].trail : [34, 211, 238];
          const x = i % cols;
          const y = (i - x) / cols;
          const pad = cs * 0.16;
          ctx.fillStyle = `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${(t * 0.34).toFixed(3)})`;
          ctx.fillRect(ox + x * cs + pad, oy + y * cs + pad, cs - pad * 2, cs - pad * 2);
          trail[i] = t * decay;
        } else if (t > 0) {
          trail[i] = 0;
        }
      }

      // Beacons (under/around cells)
      for (let b = 0; b < engine.beacons.length; b++) {
        const bc = engine.beacons[b];
        const bx = ox + (bc.x + 0.5) * cs;
        const by = oy + (bc.y + 0.5) * cs;
        const boxR = (bc.radius + 0.5) * cs;
        const color = bc.requiresChimera ? (bc.lit ? '#fef08a' : '#f59e0b') : (bc.lit ? '#6ee7b7' : '#22d3ee');
        const fillCol = bc.requiresChimera
          ? bc.lit ? 'rgba(250, 204, 21, 0.24)' : 'rgba(245, 158, 11, 0.12)'
          : bc.lit ? 'rgba(52, 211, 153, 0.24)' : 'rgba(34, 211, 238, 0.10)';

        ctx.fillStyle = fillCol;
        ctx.fillRect(bx - boxR, by - boxR, boxR * 2, boxR * 2);

        ctx.strokeStyle = color;
        ctx.lineWidth = bc.lit ? 2 : 1.4;
        ctx.strokeRect(bx - boxR + 0.5, by - boxR + 0.5, boxR * 2 - 1, boxR * 2 - 1);

        // Animated radar ring when unlit
        if (!bc.lit) {
          const wave = (timeSec * 0.85 + b * 0.33) % 1;
          const rr = cs * 0.6 + wave * boxR * 1.15;
          ctx.save();
          ctx.globalAlpha = (1 - wave) * 0.65;
          ctx.strokeStyle = color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          if (bc.requiresChimera) {
            for (let k = 0; k < 6; k++) {
              const a = (k / 6) * Math.PI * 2 + timeSec * 0.4;
              const px = bx + Math.cos(a) * rr;
              const py = by + Math.sin(a) * rr;
              if (k === 0) ctx.moveTo(px, py);
              else ctx.lineTo(px, py);
            }
            ctx.closePath();
          } else {
            ctx.arc(bx, by, rr, 0, Math.PI * 2);
          }
          ctx.stroke();
          ctx.restore();
        }

        // Center glyph
        ctx.save();
        ctx.translate(bx, by);
        ctx.fillStyle = color;
        if (bc.requiresChimera) {
          ctx.beginPath();
          for (let k = 0; k < 6; k++) {
            const a = (k / 6) * Math.PI * 2 - Math.PI / 2;
            const rHex = cs * 0.55;
            const px = Math.cos(a) * rHex;
            const py = Math.sin(a) * rHex;
            if (k === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
          ctx.fill();
        } else {
          ctx.beginPath();
          ctx.arc(0, 0, Math.max(3, cs * 0.38), 0, Math.PI * 2);
          ctx.fill();
        }
        if (bc.lit) {
          ctx.strokeStyle = '#070a10';
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.moveTo(-cs * 0.25, 0);
          ctx.lineTo(-cs * 0.05, cs * 0.22);
          ctx.lineTo(cs * 0.28, -cs * 0.22);
          ctx.stroke();
        }
        ctx.restore();
      }

      // Living cells — draw glow pass for Chimera first, then crisp cores
      const state = engine.state;
      const age = engine.age;
      const rCorner = Math.max(1.5, cs * 0.24);
      const pad = cs > 6 ? 1 : 0.4;
      const cellDrawSize = cs - pad * 2;

      for (let i = 0; i < engine.size; i++) {
        const s = state[i];
        if (s === 0) continue;
        const x = i % cols;
        const y = (i - x) / cols;
        const px = ox + x * cs + pad;
        const py = oy + y * cs + pad;
        const col = STRAIN_COLORS[s] || STRAIN_COLORS[1];

        if (s === 4) {
          // Prismatic golden-white Chimera glow (balanced so neighbors stay readable)
          const cx = ox + (x + 0.5) * cs;
          const cy = oy + (y + 0.5) * cs;
          const gR = cs * 0.92;
          const g = ctx.createRadialGradient(cx, cy, cs * 0.08, cx, cy, gR);
          g.addColorStop(0, 'rgba(255, 255, 255, 0.85)');
          g.addColorStop(0.45, 'rgba(253, 224, 71, 0.42)');
          g.addColorStop(1, 'rgba(232, 121, 249, 0)');
          ctx.fillStyle = g;
          ctx.fillRect(cx - gR, cy - gR, gR * 2, gR * 2);

          // Diamond-star shape
          const sPulse = 0.9 + 0.1 * Math.sin(timeSec * 10 + i);
          const half = cs * 0.42 * sPulse;
          ctx.fillStyle = '#fef9c3';
          ctx.beginPath();
          ctx.moveTo(cx, cy - half);
          ctx.lineTo(cx + half * 0.85, cy);
          ctx.lineTo(cx, cy + half);
          ctx.lineTo(cx - half * 0.85, cy);
          ctx.closePath();
          ctx.fill();
        } else {
          const isYoung = age[i] <= 2;
          ctx.fillStyle = isYoung ? col.core : col.fill;
          this._roundRect(ctx, px, py, cellDrawSize, cellDrawSize, rCorner);
          ctx.fill();

          if (cs >= 8) {
            ctx.fillStyle = 'rgba(255, 255, 255, 0.28)';
            ctx.fillRect(px + 1.5, py + 1.2, Math.max(1.5, cellDrawSize - 3), Math.max(1, cellDrawSize * 0.22));
          }
        }
      }

      // Hover ghost preview
      if (hoverState && hoverState.cell && hoverState.previewCells && hoverState.previewCells.length > 0) {
        const hx = hoverState.cell.x;
        const hy = hoverState.cell.y;
        const ok = hoverState.canPlace;
        const tool = hoverState.tool;
        for (let k = 0; k < hoverState.previewCells.length; k++) {
          const c = hoverState.previewCells[k];
          const gx = hx + c.dx;
          const gy = hy + c.dy;
          if (gx < 0 || gx >= cols || gy < 0 || gy >= rows) continue;
          const px = ox + gx * cs + pad;
          const py = oy + gy * cs + pad;

          if (!ok) {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.42)';
            ctx.strokeStyle = 'rgba(248, 113, 113, 0.9)';
          } else if (tool === 'eraser') {
            ctx.fillStyle = 'rgba(148, 163, 184, 0.28)';
            ctx.strokeStyle = 'rgba(226, 232, 240, 0.8)';
          } else if (tool === 'wall') {
            ctx.fillStyle = 'rgba(239, 68, 68, 0.35)';
            ctx.strokeStyle = 'rgba(239, 68, 68, 0.9)';
          } else if (tool === 'well') {
            ctx.fillStyle = 'rgba(16, 185, 129, 0.35)';
            ctx.strokeStyle = 'rgba(52, 211, 153, 0.95)';
          } else {
            const s = c.strain && c.strain > 0 ? c.strain : hoverState.activeStrain;
            const col = STRAIN_COLORS[s] || STRAIN_COLORS[1];
            ctx.fillStyle = col.glow;
            ctx.strokeStyle = col.core;
          }
          ctx.lineWidth = 1.2;
          this._roundRect(ctx, px, py, cellDrawSize, cellDrawSize, rCorner);
          ctx.fill();
          ctx.stroke();
        }
      }

      // Shockwave rings (clipped cleanly to board bounds)
      ctx.save();
      ctx.beginPath();
      ctx.rect(ox, oy, boardW, boardH);
      ctx.clip();
      for (let i = this.waves.length - 1; i >= 0; i--) {
        const w = this.waves[i];
        w.r += (w.maxR - w.r) * Math.min(1, dt * 6.5) + dt * 16;
        w.alpha -= dt * 1.45;
        if (w.alpha <= 0.02 || w.r >= w.maxR) {
          this.waves.splice(i, 1);
          continue;
        }
        ctx.globalAlpha = Math.max(0, w.alpha);
        ctx.strokeStyle = w.color;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();

      // Particles
      for (let i = this.particles.length - 1; i >= 0; i--) {
        const p = this.particles[i];
        p.life += dt;
        if (p.life >= p.maxLife) {
          this.particles.splice(i, 1);
          continue;
        }
        p.x += p.vx * dt;
        p.y += p.vy * dt;
        p.vx *= 0.96;
        p.vy *= 0.96;
        const a = 1 - p.life / p.maxLife;
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size * (0.5 + 0.5 * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    }

    _roundRect(ctx, x, y, w, h, r) {
      const rr = Math.min(r, w * 0.5, h * 0.5);
      ctx.beginPath();
      ctx.moveTo(x + rr, y);
      ctx.arcTo(x + w, y, x + w, y + h, rr);
      ctx.arcTo(x + w, y + h, x, y + h, rr);
      ctx.arcTo(x, y + h, x, y, rr);
      ctx.arcTo(x, y, x + w, y, rr);
      ctx.closePath();
    }

    renderSparkline() {
      const sCtx = this.sparkCtx;
      if (!sCtx || !this.sparkCanvas) return;
      const w = this.sparkCanvas.width / this.dpr;
      const h = this.sparkCanvas.height / this.dpr;
      sCtx.clearRect(0, 0, w, h);

      const hist = this.history;
      if (hist.length < 2) return;

      let maxVal = 20;
      for (let i = 0; i < hist.length; i++) {
        if (hist[i].alive > maxVal) maxVal = hist[i].alive;
      }

      // Total alive curve
      sCtx.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const x = (i / (this.maxHistory - 1)) * w;
        const y = h - (hist[i].alive / maxVal) * (h - 6) - 3;
        if (i === 0) sCtx.moveTo(x, y);
        else sCtx.lineTo(x, y);
      }
      sCtx.strokeStyle = '#22d3ee';
      sCtx.lineWidth = 1.6;
      sCtx.stroke();

      // Subtle fill under alive curve
      const lastX = ((hist.length - 1) / (this.maxHistory - 1)) * w;
      sCtx.lineTo(lastX, h);
      sCtx.lineTo(0, h);
      sCtx.closePath();
      sCtx.fillStyle = 'rgba(34, 211, 238, 0.14)';
      sCtx.fill();

      // Chimera curve
      sCtx.beginPath();
      for (let i = 0; i < hist.length; i++) {
        const x = (i / (this.maxHistory - 1)) * w;
        const y = h - (hist[i].chimera / maxVal) * (h - 6) - 3;
        if (i === 0) sCtx.moveTo(x, y);
        else sCtx.lineTo(x, y);
      }
      sCtx.strokeStyle = '#fde047';
      sCtx.lineWidth = 1.5;
      sCtx.stroke();
    }
  }

  const exportsObj = { ChimeraRenderer, STRAIN_COLORS };
  Object.assign(NS, exportsObj);
  if (typeof module !== 'undefined' && module.exports) {
    module.exports = exportsObj;
  }
})(typeof window !== 'undefined' ? window : globalThis);
