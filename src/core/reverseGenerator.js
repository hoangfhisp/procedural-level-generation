import { countActiveCells, createArrow, DIR_DX, DIR_DY, vectorToDirection } from './types.js';

function selfBlocksForward(path) {
  if (path.length < 3) return false;
  const head = path[path.length - 1];
  const neck = path[path.length - 2];
  const dx = head.x - neck.x;
  const dy = head.y - neck.y;
  for (let i = 0; i < path.length - 2; i++) {
    const p = path[i];
    if (dx === 1 && p.y === head.y && p.x > head.x) return true;
    if (dx === -1 && p.y === head.y && p.x < head.x) return true;
    if (dy === 1 && p.x === head.x && p.y > head.y) return true;
    if (dy === -1 && p.x === head.x && p.y < head.y) return true;
  }
  return false;
}

/**
 * O(V + E) Kahn's Topological Solver upgrading ArrowPuzzle's CanSolveLevel().
 */
function canSolveLevelFast(width, height, arrows, grid) {
  const n = arrows.length;
  if (n === 0) return true;

  const inDeg = new Int32Array(n);
  const blocks = Array.from({ length: n }, () => []);

  for (let v = 0; v < n; v++) {
    const a = arrows[v];
    const head = a.head;
    const neck = a.path[a.path.length - 2];
    const dx = head.x - neck.x;
    const dy = head.y - neck.y;
    let cx = head.x + dx;
    let cy = head.y + dy;
    const seen = new Set();

    while (cx >= 0 && cx < width && cy >= 0 && cy < height) {
      const occ = grid[cy * width + cx];
      if (occ >= 0) {
        if (occ === v) return false;
        if (!seen.has(occ)) {
          seen.add(occ);
          blocks[occ].push(v);
          inDeg[v]++;
        }
      }
      cx += dx;
      cy += dy;
    }
  }

  const queue = [];
  for (let i = 0; i < n; i++) {
    if (inDeg[i] === 0) queue.push(i);
  }

  let removed = 0;
  let ptr = 0;
  while (ptr < queue.length) {
    const u = queue[ptr++];
    removed++;
    const deps = blocks[u];
    for (let i = 0; i < deps.length; i++) {
      const v = deps[i];
      inDeg[v]--;
      if (inDeg[v] === 0) queue.push(v);
    }
  }

  return removed === n;
}

/**
 * Exact port of ArrowPuzzle's IsExitBlocked().
 */
function isExitBlocked(arrow, width, height, grid) {
  const head = arrow.head;
  const neck = arrow.path[arrow.path.length - 2];
  const dx = head.x - neck.x;
  const dy = head.y - neck.y;
  let cx = head.x + dx;
  let cy = head.y + dy;

  while (cx >= 0 && cx < width && cy >= 0 && cy < height) {
    const occ = grid[cy * width + cx];
    if (occ >= 0 && occ !== arrow.id) return true;
    cx += dx;
    cy += dy;
  }
  return false;
}

/**
 * Exact port of ArrowPuzzle's TryCreateSnakeArrow() + DFS_Snake(),
 * with minStraight (anti-staircase) and maxStraight (anti-parallel-bars) ordering.
 */
function tryCreateSnakeArrow(startIdx, targetLen, width, height, grid, config, rng, arrowId) {
  const currentPath = [];
  const pathVisited = new Set();
  let nodesVisited = 0;
  const maxNodes = 48;

  function dfs(currIdx, prevDx, prevDy, runLen, lastTurnSign, turns = 0) {
    nodesVisited++;
    if (nodesVisited > maxNodes) return false;

    currentPath.push(currIdx);
    pathVisited.add(currIdx);

    if (currentPath.length === targetLen) {
      return true;
    }

    const cx = currIdx % width;
    const cy = (currIdx / width) | 0;
    const dIndices = rng.shuffle([0, 1, 2, 3]);

    // Order valid neighbors: respect minStraight & maxStraight, avoid 1-step staircases
    const scored = [];
    for (let k = 0; k < 4; k++) {
      const d = dIndices[k];
      const dx = DIR_DX[d];
      const dy = DIR_DY[d];
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
      const nextIdx = ny * width + nx;
      if (grid[nextIdx] !== -1 || pathVisited.has(nextIdx)) continue;

      let priority = rng.float(0, 1);
      // Gentle _packedPick adjacency bonus (from gtxPrime) so snakes hug neighbors organically
      let adjOccupied = 0;
      for (let ad = 0; ad < 4; ad++) {
        const ax = nx + DIR_DX[ad];
        const ay = ny + DIR_DY[ad];
        if (ax >= 0 && ax < width && ay >= 0 && ay < height && grid[ay * width + ax] >= 0) {
          adjOccupied++;
        }
      }
      const hugWeight = config.difficulty >= 8 ? 1.8 : config.difficulty >= 5 ? 1.3 : 1.45;
      priority += adjOccupied * hugWeight;

      if (currentPath.length === 1) {
        const makesBorderOut =
          (cx === 0 && dx === 1) ||
          (cx === width - 1 && dx === -1) ||
          (cy === 0 && dy === 1) ||
          (cy === height - 1 && dy === -1);
        if (config.difficulty >= 6 && makesBorderOut) {
          priority -= 100;
        }
        if (config.outwardBias > 0) {
          const distOut =
            dx === 1 ? cx : dx === -1 ? width - 1 - cx : dy === 1 ? cy : height - 1 - cy;
          const distOpp = (dx !== 0 ? width - 1 : height - 1) - distOut;
          if (makesBorderOut) priority += 40 * config.outwardBias;
          else if (distOut < distOpp) priority += 18 * config.outwardBias;
          else priority -= 10 * config.outwardBias;
        }
      }

      if (currentPath.length >= 2) {
        const isStraight = dx === prevDx && dy === prevDy;
        if (!isStraight && turns >= (config.maxTurns ?? 99)) continue;
        if (runLen < config.minStraight && isStraight) {
          priority += 10;
        } else if (runLen >= config.maxStraight && !isStraight) {
          priority += 10;
        } else if (runLen >= config.maxStraight && isStraight) {
          priority -= 10;
        }
        if (!isStraight) {
          const ts = prevDx * dy - prevDy * dx;
          if (lastTurnSign !== 0 && runLen === 1 && ts === -lastTurnSign) {
            priority -= 20; // avoid diagonal staircase
          }
        }
      }
      scored.push({ nextIdx, dx, dy, priority });
    }

    scored.sort((a, b) => b.priority - a.priority);

    for (let k = 0; k < scored.length; k++) {
      const s = scored[k];
      let nextRun = 1;
      let nextTurnSign = lastTurnSign;
      if (currentPath.length >= 2) {
        if (s.dx === prevDx && s.dy === prevDy) {
          nextRun = runLen + 1;
        } else {
          nextTurnSign = prevDx * s.dy - prevDy * s.dx;
          nextRun = 1;
        }
      }
      const nextTurns =
        currentPath.length >= 2 && (s.dx !== prevDx || s.dy !== prevDy) ? turns + 1 : turns;
      if (dfs(s.nextIdx, s.dx, s.dy, nextRun, nextTurnSign, nextTurns)) {
        return true;
      }
    }

    currentPath.pop();
    pathVisited.delete(currIdx);
    return false;
  }

  if (!dfs(startIdx, 0, 0, 0, 0)) return null;

  // Reverse so startIdx becomes the HEAD (path[last])
  currentPath.reverse();
  const path = currentPath.map((idx) => ({
    x: idx % width,
    y: (idx / width) | 0,
  }));

  if (selfBlocksForward(path)) return null;
  const head = path[path.length - 1];
  const neck = path[path.length - 2];
  const dir = vectorToDirection(head.x - neck.x, head.y - neck.y);
  if (!dir) return null;

  return createArrow(arrowId, path, dir);
}

function isHeadPointingOut(arrow, width, height) {
  const h = arrow.head;
  return (
    (h.x === 0 && arrow.direction === 'LEFT') ||
    (h.x === width - 1 && arrow.direction === 'RIGHT') ||
    (h.y === 0 && arrow.direction === 'UP') ||
    (h.y === height - 1 && arrow.direction === 'DOWN')
  );
}

function wouldExceedLineDirCap(arrow, arrows) {
  let rowSame = 0;
  let colSame = 0;
  const h = arrow.head;
  const d = arrow.direction;
  for (let i = 0; i < arrows.length; i++) {
    const a = arrows[i];
    if (a.direction === d) {
      if (a.head.y === h.y) rowSame++;
      if (a.head.x === h.x) colSame++;
    }
  }
  return Math.max(rowSame, colSame);
}

/**
 * Exact port of ArrowPuzzle's TryFillEmptyCells()
 * (TryAttachEmptyCellToTail + TryAttachEmptyCellToHead + Split-and-Absorb fallback).
 */
function tryFillEmptyCells(width, height, arrows, grid, rng, allowSplit = true, avoidBorderOut = false) {
  let addedInPass = true;
  while (addedInPass) {
    addedInPass = false;
    const emptyCells = [];
    for (let i = 0; i < grid.length; i++) {
      if (grid[i] === -1) emptyCells.push(i);
    }
    if (emptyCells.length === 0) break;
    rng.shuffle(emptyCells);

    for (let eIdx = 0; eIdx < emptyCells.length; eIdx++) {
      const emptyIndex = emptyCells[eIdx];
      const ex = emptyIndex % width;
      const ey = (emptyIndex / width) | 0;
      let attached = false;

      // 1. TryAttachEmptyCellToTail
      for (let d = 0; d < 4 && !attached; d++) {
        const nx = ex + DIR_DX[d];
        const ny = ey + DIR_DY[d];
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const owner = grid[ny * width + nx];
        if (owner < 0) continue;

        const arrow = arrows[owner];
        if (arrow.tail.x !== nx || arrow.tail.y !== ny) continue;

        arrow.path.unshift({ x: ex, y: ey });
        arrow.tail = { x: ex, y: ey };
        grid[emptyIndex] = owner;

        if (!selfBlocksForward(arrow.path) && canSolveLevelFast(width, height, arrows, grid)) {
          attached = true;
          addedInPass = true;
          break;
        }

        arrow.path.shift();
        arrow.tail = { x: arrow.path[0].x, y: arrow.path[0].y };
        grid[emptyIndex] = -1;
      }
      if (attached) continue;

      // 2. TryAttachEmptyCellToHead
      for (let d = 0; d < 4 && !attached; d++) {
        const nx = ex + DIR_DX[d];
        const ny = ey + DIR_DY[d];
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const owner = grid[ny * width + nx];
        if (owner < 0) continue;

        const arrow = arrows[owner];
        const head = arrow.head;
        if (head.x !== nx || head.y !== ny) continue;
        const neck = arrow.path[arrow.path.length - 2];
        const hdx = head.x - neck.x;
        const hdy = head.y - neck.y;
        if (head.x + hdx !== ex || head.y + hdy !== ey) continue;
        if (
          avoidBorderOut &&
          ((ex === 0 && hdx === -1) ||
            (ex === width - 1 && hdx === 1) ||
            (ey === 0 && hdy === -1) ||
            (ey === height - 1 && hdy === 1))
        ) {
          continue;
        }

        arrow.path.push({ x: ex, y: ey });
        arrow.head = { x: ex, y: ey };
        grid[emptyIndex] = owner;

        if (canSolveLevelFast(width, height, arrows, grid)) {
          attached = true;
          addedInPass = true;
          break;
        }

        arrow.path.pop();
        arrow.head = head;
        grid[emptyIndex] = -1;
      }
      if (attached) continue;

      // 3. Split-and-Absorb fallback for 100% coverage
      if (!allowSplit) continue;
      for (let d = 0; d < 4 && !attached; d++) {
        const nx = ex + DIR_DX[d];
        const ny = ey + DIR_DY[d];
        if (nx < 0 || nx >= width || ny < 0 || ny >= height) continue;
        const owner = grid[ny * width + nx];
        if (owner < 0) continue;

        const orig = arrows[owner];
        if (orig.path.length < 3) continue;
        const k = orig.path.findIndex((p) => p.x === nx && p.y === ny);
        const splits = [];
        if (k >= 1 && orig.path.length - 1 - k >= 2) {
          splits.push([[...orig.path.slice(0, k + 1), { x: ex, y: ey }], orig.path.slice(k + 1)]);
        }
        if (k >= 2 && orig.path.length - k >= 1) {
          splits.push([orig.path.slice(0, k), [{ x: ex, y: ey }, ...orig.path.slice(k)]]);
        }

        for (const [p1, p2] of splits) {
          if (selfBlocksForward(p1) || selfBlocksForward(p2)) continue;
          const dir1 = vectorToDirection(
            p1[p1.length - 1].x - p1[p1.length - 2].x,
            p1[p1.length - 1].y - p1[p1.length - 2].y
          );
          const dir2 = vectorToDirection(
            p2[p2.length - 1].x - p2[p2.length - 2].x,
            p2[p2.length - 1].y - p2[p2.length - 2].y
          );
          if (!dir1 || !dir2) continue;

          const newId = arrows.length;
          arrows[owner] = createArrow(owner, p1, dir1);
          arrows.push(createArrow(newId, p2, dir2));
          grid[emptyIndex] = owner;
          for (const c of p2) grid[c.y * width + c.x] = newId;

          if (canSolveLevelFast(width, height, arrows, grid)) {
            attached = true;
            addedInPass = true;
            break;
          }

          arrows.pop();
          arrows[owner] = orig;
          grid[emptyIndex] = -1;
          for (const c of orig.path) grid[c.y * width + c.x] = owner;
        }
      }
    }
  }
}

function drawTierLength(config, rng) {
  const r = rng.next();
  if (r < config.shortProb) {
    return rng.int(config.shortRange[0], config.shortRange[1]);
  }
  if (r < config.shortProb + config.medProb) {
    return rng.int(config.medRange[0], config.medRange[1]);
  }
  return rng.int(config.longRange[0], config.longRange[1]);
}

/**
 * Phase 0: Organic U/C-Enclosure Builder
 * Places 1-3 long U/C-shaped arrows in mid/interior regions (NOT framing the whole outer border)
 * so they physically wrap and trap inner arrows inside a pocket.
 */
function placeOrganicEnclosures(width, height, config, rng, grid, arrows) {
  if (config.enclosureCount <= 0) return [];
  const enclosureBoxes = [];

  for (let e = 0; e < config.enclosureCount; e++) {
    let placed = false;
    for (let attempt = 0; attempt < 50 && !placed; attempt++) {
      // Pick a non-corner starting cell in the mid/interior region
      const sx = rng.int(1, Math.max(1, width - 2));
      const sy = rng.int(1, Math.max(1, height - 2));
      if (grid[sy * width + sx] !== -1) continue;

      const d0 = rng.int(0, 3);
      const turnSign = rng.next() < 0.5 ? 1 : -1;
      const d1 = (d0 + (turnSign === 1 ? 1 : 3)) & 3;
      const d2 = (d1 + (turnSign === 1 ? 1 : 3)) & 3;
      const d3 = (d2 + (turnSign === 1 ? 1 : 3)) & 3;

      const maxLegW = Math.max(3, Math.min(7, Math.floor(width * 0.45)));
      const maxLegH = Math.max(3, Math.min(7, Math.floor(height * 0.45)));
      const leg1 = rng.int(Math.min(3, maxLegW), maxLegW);
      const leg2 = rng.int(
        Math.min(3, maxLegH),
        Math.max(Math.min(3, maxLegH), Math.min(8, Math.floor(Math.min(width, height) * 0.55)))
      );
      const leg3 = rng.int(Math.min(3, maxLegW), maxLegW);
      const leg4 = rng.next() < 0.7 ? rng.int(1, Math.min(2, Math.max(1, leg2 - 2))) : 0;

      const legs = [
        { d: d0, steps: leg1 },
        { d: d1, steps: leg2 },
        { d: d2, steps: leg3 },
      ];
      if (leg4 > 0) legs.push({ d: d3, steps: leg4 });

      const path = [{ x: sx, y: sy }];
      const visited = new Set([sy * width + sx]);
      let cx = sx;
      let cy = sy;
      let ok = true;

      for (const leg of legs) {
        const dx = DIR_DX[leg.d];
        const dy = DIR_DY[leg.d];
        for (let s = 0; s < leg.steps; s++) {
          cx += dx;
          cy += dy;
          if (cx < 0 || cx >= width || cy < 0 || cy >= height) {
            ok = false;
            break;
          }
          const idx = cy * width + cx;
          if (grid[idx] !== -1 || visited.has(idx)) {
            ok = false;
            break;
          }
          path.push({ x: cx, y: cy });
          visited.add(idx);
        }
        if (!ok) break;
      }

      if (!ok || path.length < 8) continue;
      if (selfBlocksForward(path)) continue;

      const head = path[path.length - 1];
      const neck = path[path.length - 2];
      const dir = vectorToDirection(head.x - neck.x, head.y - neck.y);
      if (!dir) continue;

      const arrowId = arrows.length;
      let arrow = createArrow(arrowId, path, dir);
      if (config.difficulty >= 6 && isHeadPointingOut(arrow, width, height)) {
        const rev = [...path].reverse();
        if (selfBlocksForward(rev)) continue;
        const rHead = rev[rev.length - 1];
        const rNeck = rev[rev.length - 2];
        const revDir = vectorToDirection(rHead.x - rNeck.x, rHead.y - rNeck.y);
        if (!revDir) continue;
        const revArrow = createArrow(arrowId, rev, revDir);
        if (isHeadPointingOut(revArrow, width, height)) continue;
        arrow = revArrow;
      }
      arrows.push(arrow);
      for (const p of arrow.path) grid[p.y * width + p.x] = arrowId;

      if (canSolveLevelFast(width, height, arrows, grid)) {
        let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
        for (const p of path) {
          if (p.x < minX) minX = p.x;
          if (p.x > maxX) maxX = p.x;
          if (p.y < minY) minY = p.y;
          if (p.y > maxY) maxY = p.y;
        }
        enclosureBoxes.push({ minX, maxX, minY, maxY });
        placed = true;
      } else {
        for (const p of path) grid[p.y * width + p.x] = -1;
        arrows.pop();
      }
    }
  }

  return enclosureBoxes;
}

function buildPrecomputedFlipCtx(width, height, arrows, grid) {
  const n = arrows.length;
  const fwd = new Array(n);
  const bwd = new Array(n);

  const trace = (arrowIdx, head, neck) => {
    const dx = head.x - neck.x;
    const dy = head.y - neck.y;
    let cx = head.x + dx;
    let cy = head.y + dy;
    let selfBlocked = false;
    const blockers = [];
    const seen = new Set();
    while (cx >= 0 && cx < width && cy >= 0 && cy < height) {
      const occ = grid[cy * width + cx];
      if (occ >= 0) {
        if (occ === arrowIdx) selfBlocked = true;
        else if (!seen.has(occ)) {
          seen.add(occ);
          blockers.push(occ);
        }
      }
      cx += dx;
      cy += dy;
    }
    const onBorder =
      head.x === 0 || head.x === width - 1 || head.y === 0 || head.y === height - 1;
    const dir = vectorToDirection(dx, dy);
    const pointsDirectlyOut =
      (head.x === 0 && dir === 'LEFT') ||
      (head.x === width - 1 && dir === 'RIGHT') ||
      (head.y === 0 && dir === 'UP') ||
      (head.y === height - 1 && dir === 'DOWN');
    const distEdge =
      dir === 'LEFT' ? head.x : dir === 'RIGHT' ? width - 1 - head.x : dir === 'UP' ? head.y : height - 1 - head.y;
    const distOpp = (dir === 'LEFT' || dir === 'RIGHT' ? width - 1 : height - 1) - distEdge;
    const pointsOutward = pointsDirectlyOut || distEdge < distOpp;
    return { head, dir, selfBlocked, blockers, onBorder, pointsDirectlyOut, pointsOutward };
  };

  for (let i = 0; i < n; i++) {
    const p = arrows[i].path;
    fwd[i] = trace(i, p[p.length - 1], p[p.length - 2]);
    bwd[i] = trace(i, p[0], p[1]);
  }
  return { n, width, height, fwd, bwd };
}

function findCycleNodes(ctx, orientedRev) {
  const n = ctx.n;
  const inDeg = new Int32Array(n);
  const blocks = Array.from({ length: n }, () => []);
  for (let v = 0; v < n; v++) {
    const info = orientedRev[v] ? ctx.bwd[v] : ctx.fwd[v];
    if (info.selfBlocked) continue;
    inDeg[v] = info.blockers.length;
    for (let k = 0; k < info.blockers.length; k++) {
      blocks[info.blockers[k]].push(v);
    }
  }
  const q = [];
  for (let i = 0; i < n; i++) {
    if (inDeg[i] === 0) q.push(i);
  }
  let head = 0;
  while (head < q.length) {
    const u = q[head++];
    const deps = blocks[u];
    for (let j = 0; j < deps.length; j++) {
      const v = deps[j];
      inDeg[v]--;
      if (inDeg[v] === 0) q.push(v);
    }
  }
  const stuck = [];
  for (let i = 0; i < n; i++) {
    if (inDeg[i] > 0) stuck.push(i);
  }
  return stuck;
}

function peelAndMeasureV7(ctx, orientedRev, collectHotMode = null) {
  const n = ctx.n;
  const inDeg = new Int32Array(n);
  const blocks = Array.from({ length: n }, () => []);
  let borderHeads = 0;
  let borderOutwardCount = 0;
  let outwardCount = 0;

  for (let v = 0; v < n; v++) {
    const info = orientedRev[v] ? ctx.bwd[v] : ctx.fwd[v];
    if (info.selfBlocked) return { solved: false };
    if (info.onBorder) {
      borderHeads++;
      if (info.pointsDirectlyOut) borderOutwardCount++;
    }
    if (info.pointsOutward) outwardCount++;
    inDeg[v] = info.blockers.length;
    for (let k = 0; k < info.blockers.length; k++) {
      blocks[info.blockers[k]].push(v);
    }
  }

  const available = [];
  let multiBlockerCount = 0;
  let interiorWave0Count = 0;
  const collectHard = collectHotMode === 'hard';
  const collectEasy = collectHotMode === 'easy';
  const hotSet = collectHotMode ? new Set() : null;
  for (let i = 0; i < n; i++) {
    if (inDeg[i] >= 2) multiBlockerCount++;
    if (inDeg[i] === 0) {
      available.push(i);
      const info = orientedRev[i] ? ctx.bwd[i] : ctx.fwd[i];
      if (!info.onBorder) interiorWave0Count++;
      if (collectHard) {
        hotSet.add(i);
      }
    } else if (collectHard) {
      const info = orientedRev[i] ? ctx.bwd[i] : ctx.fwd[i];
      if (info.onBorder && info.pointsDirectlyOut) {
        hotSet.add(i);
        if (info.blockers.length > 0) hotSet.add(info.blockers[0]);
      }
    }
    if (collectEasy) {
      const info = orientedRev[i] ? ctx.bwd[i] : ctx.fwd[i];
      if (inDeg[i] >= 1 || blocks[i].length >= 2 || !info.pointsOutward) {
        hotSet.add(i);
      }
    }
  }
  const wave0Count = available.length;
  if (wave0Count === 0) return { solved: false };
  const multiBlockerRatio = n > 0 ? multiBlockerCount / n : 0;

  const localRadius = 2.8;
  const evalMoves = Math.max(1, Math.ceil(n * 0.85));
  let lastHead = null;
  let currentChain = 0;
  const chains = [];
  let maxSingleUnlock = 0;
  let maxAvailEarly = wave0Count;
  let availSumEarly = 0;
  let nearEdgeExitMoves = 0;
  let movesDone = 0;
  let unlockDistSum = 0;
  let unlockDistCount = 0;

  while (available.length > 0) {
    if (movesDone < evalMoves) {
      availSumEarly += available.length;
      if (collectHard && available.length > 3) {
        for (let k = 0; k < available.length; k++) hotSet.add(available[k]);
      }
    }
    let pickPos = 0;
    let bestDist = Infinity;
    if (lastHead !== null) {
      for (let k = 0; k < available.length; k++) {
        const idx = available[k];
        const h = (orientedRev[idx] ? ctx.bwd[idx] : ctx.fwd[idx]).head;
        const d = Math.hypot(h.x - lastHead.x, h.y - lastHead.y);
        if (d < bestDist) {
          bestDist = d;
          pickPos = k;
        }
      }
    }

    const chosen = available[pickPos];
    available[pickPos] = available[available.length - 1];
    available.pop();

    const chosenInfo = orientedRev[chosen] ? ctx.bwd[chosen] : ctx.fwd[chosen];
    if (movesDone < evalMoves) {
      if (lastHead === null) {
        currentChain = 1;
      } else if (bestDist <= localRadius) {
        currentChain++;
      } else {
        chains.push(currentChain);
        currentChain = 1;
      }
      const ch = chosenInfo.head;
      const distEdge =
        chosenInfo.dir === 'UP'
          ? ch.y
          : chosenInfo.dir === 'DOWN'
            ? ctx.height - 1 - ch.y
            : chosenInfo.dir === 'LEFT'
              ? ch.x
              : ctx.width - 1 - ch.x;
      if (distEdge <= 2) {
        nearEdgeExitMoves++;
        if (collectHard) hotSet.add(chosen);
      }
    }

    lastHead = chosenInfo.head;
    const deps = blocks[chosen];
    let unlockedNow = 0;
    for (let j = 0; j < deps.length; j++) {
      const v = deps[j];
      inDeg[v]--;
      if (inDeg[v] === 0) {
        available.push(v);
        unlockedNow++;
        if (movesDone < evalMoves) {
          const vh = (orientedRev[v] ? ctx.bwd[v] : ctx.fwd[v]).head;
          unlockDistSum += Math.hypot(vh.x - lastHead.x, vh.y - lastHead.y);
          unlockDistCount++;
        }
      }
    }

    if (movesDone < evalMoves) {
      if (unlockedNow > maxSingleUnlock) maxSingleUnlock = unlockedNow;
      if (unlockedNow > 2 && collectHard) hotSet.add(chosen);
      if (available.length > maxAvailEarly) maxAvailEarly = available.length;
    }
    movesDone++;
  }

  if (movesDone !== n) return { solved: false };
  if (currentChain > 0) chains.push(currentChain);

  const avgLocalChain = chains.reduce((a, b) => a + b, 0) / chains.length;
  const maxLocalChain = Math.max(...chains);
  const borderOutwardRatio = borderHeads > 0 ? borderOutwardCount / borderHeads : 0;
  const outwardRatio = n > 0 ? outwardCount / n : 0;

  // V9: Directional distribution metrics
  const rowCounts = new Map();
  const colCounts = new Map();
  const exitDirs = new Set();
  for (let v = 0; v < n; v++) {
    const info = orientedRev[v] ? ctx.bwd[v] : ctx.fwd[v];
    if (info.blockers.length === 0) exitDirs.add(info.dir);
    const rk = `${info.head.y}:${info.dir}`;
    rowCounts.set(rk, (rowCounts.get(rk) || 0) + 1);
    const ck = `${info.head.x}:${info.dir}`;
    colCounts.set(ck, (colCounts.get(ck) || 0) + 1);
  }
  let sameDirLineConflicts = 0;
  let lineOver2Count = 0;
  for (const c of rowCounts.values()) {
    if (c > 1) sameDirLineConflicts += (c * (c - 1)) >> 1;
    if (c > 2) lineOver2Count += c - 2;
  }
  for (const c of colCounts.values()) {
    if (c > 1) sameDirLineConflicts += (c * (c - 1)) >> 1;
    if (c > 2) lineOver2Count += c - 2;
  }

  let nonExitCount = 0;
  let sameDirAsExitCount = 0;
  for (let v = 0; v < n; v++) {
    const info = orientedRev[v] ? ctx.bwd[v] : ctx.fwd[v];
    if (info.blockers.length > 0) {
      nonExitCount++;
      if (exitDirs.has(info.dir)) sameDirAsExitCount++;
    }
  }
  const sameDirAsExitRatio = nonExitCount > 0 ? sameDirAsExitCount / nonExitCount : 0;

  const avgUnlockDistNorm =
    unlockDistCount > 0 ? unlockDistSum / unlockDistCount / (ctx.width + ctx.height) : 0;
  const earlyDenom = Math.max(1, Math.min(n, evalMoves));
  const avgAvailEarly = availSumEarly / earlyDenom;
  const nearEdgeExitRatio = nearEdgeExitMoves / earlyDenom;

  return {
    solved: true,
    wave0Count,
    interiorWave0Count,
    borderOutwardCount,
    borderOutwardRatio,
    outwardRatio,
    sameDirLineConflicts,
    lineOver2Count,
    sameDirAsExitRatio,
    multiBlockerRatio,
    avgUnlockDistNorm,
    avgAvailEarly,
    nearEdgeExitRatio,
    maxSingleUnlock,
    maxAvailEarly,
    avgLocalChain,
    maxLocalChain,
    hotIndices: collectHotMode ? Array.from(hotSet) : null,
  };
}

/**
 * V6 Hybrid Generator:
 *   1. Center-Outward (fazal305) + 4-Tier Length Quota (gtxPrime) + DFS_Snake & IsExitBlocked (ArrowPuzzle)
 *   2. TryFillEmptyCells (Tail + Head + Split-and-Absorb) for ~100% coverage
 *   3. Orientation-Flip Hill-Climbing (AliN900) optimizing LocalChain & Safe@1 per difficulty tier
 */
export function generateReverseArrows(width, height, config, rng, mask = null) {
  const total = width * height;
  const grid = new Int16Array(total).fill(-1);
  if (mask) {
    for (let i = 0; i < total; i++) {
      if (mask[i] === 0) grid[i] = -2;
    }
  }

  const activeCells = mask ? countActiveCells(mask) : total;
  const arrows = [];
  const isLarge = total >= 400;
  const midX = (width - 1) / 2;
  const midY = (height - 1) / 2;
  const attemptsPerLen = isLarge
    ? Math.min(2, config.attemptsToFindHardArrow)
    : config.attemptsToFindHardArrow;

  // Phase 0: Place organic U/C-enclosure arrows (Diff >= 5)
  const enclosureBoxes = placeOrganicEnclosures(width, height, config, rng, grid, arrows);

  const isInsideEnclosure = (x, y) => {
    for (let b = 0; b < enclosureBoxes.length; b++) {
      const box = enclosureBoxes[b];
      if (x >= box.minX && x <= box.maxX && y >= box.minY && y <= box.maxY) return true;
    }
    return false;
  };

  let addedInPass = true;
  while (addedInPass) {
    addedInPass = false;
    const freeCells = [];
    for (let i = 0; i < total; i++) {
      if (grid[i] === -1) freeCells.push(i);
    }
    if (freeCells.length < config.minLength) break;

    if (enclosureBoxes.length > 0 || rng.next() < config.centerOutwardWeight) {
      const jitter = Math.max(2, Math.min(width, height) * 0.25);
      freeCells.sort((a, b) => {
        const ax = a % width;
        const ay = (a / width) | 0;
        const bx = b % width;
        const by = (b / width) | 0;
        const aIn = isInsideEnclosure(ax, ay) ? -6 : 0;
        const bIn = isInsideEnclosure(bx, by) ? -6 : 0;
        const da = aIn + Math.hypot(ax - midX, ay - midY) + rng.float(0, jitter);
        const db = bIn + Math.hypot(bx - midX, by - midY) + rng.float(0, jitter);
        return da - db;
      });
    } else {
      rng.shuffle(freeCells);
    }

    for (let f = 0; f < freeCells.length; f++) {
      const startCell = freeCells[f];
      if (grid[startCell] !== -1) continue;

      const drawnLen = drawTierLength(config, rng);
      const minL = config.phase1MinLen || 2;
      const tryLens = [drawnLen];
      if (drawnLen - 3 >= minL) tryLens.push(drawnLen - 3);
      if (tryLens[tryLens.length - 1] !== minL) tryLens.push(minL);
      if (minL > 4) tryLens.push(4);

      let placedHere = false;
      for (let li = 0; li < tryLens.length && !placedHere; li++) {
        const targetLen = tryLens[li];
        let bestArrow = null;
        let bestIsBorderOut = true;
        let bestOver2 = true;

        for (let attempt = 0; attempt < attemptsPerLen; attempt++) {
          const arrowId = arrows.length;
          const potential = tryCreateSnakeArrow(
            startCell,
            targetLen,
            width,
            height,
            grid,
            config,
            rng,
            arrowId
          );
          if (!potential) continue;

          arrows.push(potential);
          for (const p of potential.path) grid[p.y * width + p.x] = arrowId;

          const blocked = isExitBlocked(potential, width, height, grid);
          const solvable = !blocked || canSolveLevelFast(width, height, arrows, grid);

          if (solvable) {
            const ptsOut = config.difficulty >= 6 && isHeadPointingOut(potential, width, height);
            const over2 =
              config.difficulty >= 5 && wouldExceedLineDirCap(potential, arrows.slice(0, -1)) >= 2;
            const better =
              !bestArrow ||
              (bestIsBorderOut && !ptsOut) ||
              (bestIsBorderOut === ptsOut && bestOver2 && !over2);
            if (better) {
              bestArrow = potential;
              bestIsBorderOut = ptsOut;
              bestOver2 = over2;
            }
            if (config.difficulty <= 2 && !blocked) {
              for (const p of potential.path) grid[p.y * width + p.x] = -1;
              arrows.pop();
              break;
            }
            if (
              config.difficulty >= 4 &&
              blocked &&
              !ptsOut &&
              !over2 &&
              rng.next() < config.preferBlockedProb
            ) {
              for (const p of potential.path) grid[p.y * width + p.x] = -1;
              arrows.pop();
              break;
            }
          }

          for (const p of potential.path) grid[p.y * width + p.x] = -1;
          arrows.pop();
        }

        if (bestArrow) {
          bestArrow.id = arrows.length;
          arrows.push(bestArrow);
          for (const p of bestArrow.path) grid[p.y * width + p.x] = bestArrow.id;
          addedInPass = true;
          placedHere = true;
        }
      }

      if (addedInPass && !isLarge) break;
    }
  }

  // Phase 2a: Absorb gaps into existing snakes' Tails & Heads FIRST (keeps Short% low!)
  tryFillEmptyCells(width, height, arrows, grid, rng, false, config.difficulty >= 6);

  // Phase 2b: Quick 2..4-dot filler pass only for remaining adjacent empty pairs
  const fillerLens = [5, 4, 3, 2];
  for (let i = 0; i < total; i++) {
    if (grid[i] !== -1) continue;
    for (const len of fillerLens) {
      const id = arrows.length;
      const pot = tryCreateSnakeArrow(i, len, width, height, grid, config, rng, id);
      if (!pot) continue;
      arrows.push(pot);
      for (const p of pot.path) grid[p.y * width + p.x] = id;
      const blocked = isExitBlocked(pot, width, height, grid);
      if (!blocked || canSolveLevelFast(width, height, arrows, grid)) {
        break;
      }
      for (const p of pot.path) grid[p.y * width + p.x] = -1;
      arrows.pop();
    }
  }

  // Phase 2c: Final Tail/Head + Split-and-Absorb for ~100% coverage
  tryFillEmptyCells(width, height, arrows, grid, rng, true, config.difficulty >= 6);
  tryFillEmptyCells(width, height, arrows, grid, rng, true, false);

  // Stage 3a: Deterministic Exhaustive Inward-Lock Sweep (Diff >= 5)
  const ctx = buildPrecomputedFlipCtx(width, height, arrows, grid);
  const orientedRev = new Uint8Array(ctx.n);
  const flippable = [];
  for (let i = 0; i < ctx.n; i++) {
    if (!ctx.fwd[i].selfBlocked && !ctx.bwd[i].selfBlocked) flippable.push(i);
  }

  if (flippable.length > 0) {
    let curEval = peelAndMeasureV7(ctx, orientedRev);

    if (curEval.solved && config.difficulty >= 5) {
      let improved = true;
      let sweep = 0;
      const borderOutTarget = config.difficulty >= 8 ? 0 : Math.max(1, config.maxSafeAtStart);
      while (
        improved &&
        sweep < 5 &&
        (curEval.wave0Count > config.maxSafeAtStart || curEval.borderOutwardCount > borderOutTarget)
      ) {
        improved = false;
        sweep++;
        const order = rng.shuffle([...flippable]);
        for (let k = 0; k < order.length; k++) {
          const idx = order[k];
          const curInfo = orientedRev[idx] ? ctx.bwd[idx] : ctx.fwd[idx];
          const isWave0 = curInfo.blockers.length === 0;
          const isBorderOut = curInfo.onBorder && curInfo.pointsDirectlyOut;
          if (!isWave0 && !isBorderOut) continue;

          orientedRev[idx] ^= 1;
          const nextEval = peelAndMeasureV7(ctx, orientedRev);
          if (
            nextEval.solved &&
            (nextEval.wave0Count < curEval.wave0Count ||
              (nextEval.wave0Count <= curEval.wave0Count &&
                nextEval.borderOutwardCount < curEval.borderOutwardCount))
          ) {
            curEval = nextEval;
            improved = true;
          } else {
            orientedRev[idx] ^= 1;
          }
        }
      }
      // Stage 3a+: Cycle-Aware Paired Flip for remaining borderOut / wave0 (Diff >= 7)
      if (
        config.difficulty >= 7 &&
        (curEval.wave0Count > config.maxSafeAtStart || curEval.borderOutwardCount > borderOutTarget)
      ) {
        const flippableSet = new Set(flippable);
        const maxPairEvals = total >= 1200 ? 140 : 180;
        let pairEvals = 0;
        const order = rng.shuffle([...flippable]);
        for (let k = 0; k < order.length && pairEvals < maxPairEvals; k++) {
          if (
            curEval.wave0Count <= config.maxSafeAtStart &&
            curEval.borderOutwardCount <= borderOutTarget
          ) {
            break;
          }
          const idx = order[k];
          const curInfo = orientedRev[idx] ? ctx.bwd[idx] : ctx.fwd[idx];
          const isWave0 = curInfo.blockers.length === 0;
          const isBorderOut = curInfo.onBorder && curInfo.pointsDirectlyOut;
          if (!isWave0 && !isBorderOut) continue;

          orientedRev[idx] ^= 1;
          pairEvals++;
          const singleEval = peelAndMeasureV7(ctx, orientedRev);
          if (
            singleEval.solved &&
            ((singleEval.borderOutwardCount < curEval.borderOutwardCount &&
              singleEval.wave0Count <= curEval.wave0Count) ||
              (singleEval.wave0Count < curEval.wave0Count &&
                singleEval.borderOutwardCount <= curEval.borderOutwardCount))
          ) {
            curEval = singleEval;
            continue;
          }

          if (!singleEval.solved) {
            const stuck = findCycleNodes(ctx, orientedRev).filter(
              (id) => id !== idx && flippableSet.has(id)
            );
            stuck.sort((a, b) => {
              const aRev = orientedRev[a] ? ctx.fwd[a] : ctx.bwd[a];
              const bRev = orientedRev[b] ? ctx.fwd[b] : ctx.bwd[b];
              return (aRev.pointsDirectlyOut ? 1 : 0) - (bRev.pointsDirectlyOut ? 1 : 0);
            });
            let accepted = false;
            const limit = Math.min(6, stuck.length);
            for (let c = 0; c < limit && pairEvals < maxPairEvals; c++) {
              const partner = stuck[c];
              pairEvals++;
              orientedRev[partner] ^= 1;
              const nextEval = peelAndMeasureV7(ctx, orientedRev);
              const reducesBrd =
                nextEval.solved &&
                nextEval.borderOutwardCount < curEval.borderOutwardCount &&
                nextEval.wave0Count <= curEval.wave0Count;
              const reducesW0 =
                nextEval.solved &&
                nextEval.wave0Count < curEval.wave0Count &&
                nextEval.borderOutwardCount <= curEval.borderOutwardCount;
              if (reducesBrd || reducesW0) {
                curEval = nextEval;
                accepted = true;
                break;
              }
              orientedRev[partner] ^= 1;
            }
            if (accepted) continue;
          }
          orientedRev[idx] ^= 1;
        }
      }
    }

    const lineScale = Math.min(1, 20 / Math.max(1, ctx.n));
    const lossOf = (ev) => {
      if (config.difficulty >= 6) {
        const safePen = Math.max(0, ev.wave0Count - config.maxSafeAtStart) * 120;
        const borderOutCap = config.difficulty >= 9 ? 0 : Math.max(1, config.maxSafeAtStart);
        const borderPen = Math.max(0, ev.borderOutwardCount - borderOutCap) * 160;
        const interiorWave0Pen = config.difficulty >= 9 && ev.interiorWave0Count === 0 ? 25 : 0;
        const avgAvailPen =
          Math.max(0, ev.avgAvailEarly - config.targetAvgAvail) *
          (config.difficulty >= 9 ? 140 : 60);
        const nearEdgePen = config.difficulty >= 8 ? ev.nearEdgeExitRatio * 35 : 0;
        const unlockPen =
          Math.max(0, ev.maxSingleUnlock - config.targetMaxSingleUnlock) * 32 +
          (config.difficulty >= 9 ? Math.max(0, ev.maxSingleUnlock - 2) * 45 : 0);
        const availPen = Math.max(0, ev.maxAvailEarly - config.targetMaxAvailEarly) * 60;
        const maxChainPen =
          Math.max(0, ev.maxLocalChain - config.targetMaxChain) *
          (config.difficulty >= 8 ? 40 : 20);
        const chainErr =
          config.difficulty >= 8
            ? Math.max(0, ev.avgLocalChain - config.targetAvgChain) * 35
            : Math.abs(ev.avgLocalChain - config.targetAvgChain) * 14;
        const lineConflictPen = ev.sameDirLineConflicts * 6 * lineScale;
        const lineOver2Pen = ev.lineOver2Count * 45 * lineScale;
        const sameDirExitPen = ev.sameDirAsExitRatio * 28 * ((config.difficulty - 5) / 5);
        const multiBlockerBonus = config.difficulty >= 7 ? -ev.multiBlockerRatio * 35 : 0;
        const farUnlockBonus =
          config.difficulty >= 7 ? -Math.min(0.6, ev.avgUnlockDistNorm) * 60 : 0;
        return (
          safePen +
          borderPen +
          interiorWave0Pen +
          avgAvailPen +
          nearEdgePen +
          unlockPen +
          availPen +
          maxChainPen +
          chainErr +
          lineConflictPen +
          lineOver2Pen +
          sameDirExitPen +
          multiBlockerBonus +
          farUnlockBonus
        );
      }
      if (config.difficulty <= 4) {
        const safePen = Math.max(0, config.maxSafeAtStart - ev.wave0Count) * 45;
        const avgAvailPen = Math.max(0, config.targetAvgAvail - ev.avgAvailEarly) * 55;
        const availBonus = -Math.min(config.targetMaxAvailEarly, ev.maxAvailEarly) * 14;
        const chainPen = Math.max(0, config.targetAvgChain - ev.avgLocalChain) * 28;
        const burstBonus = -Math.min(config.targetMaxSingleUnlock, ev.maxSingleUnlock) * 18;
        const borderErr = Math.max(0, config.targetBorderOutwardRatio - ev.borderOutwardRatio) * 55;
        const outwardPen = Math.max(0, config.targetOutwardRatio - ev.outwardRatio) * 65;
        return safePen + avgAvailPen + availBonus + chainPen + burstBonus + borderErr + outwardPen;
      }
      const chainErr = Math.abs(ev.avgLocalChain - config.targetAvgChain) * 14;
      const safePen = Math.max(0, config.maxSafeAtStart - ev.wave0Count) * 6;
      const availErr = Math.max(0, config.targetAvgAvail - ev.avgAvailEarly) * 20;
      const borderErr = Math.abs(ev.borderOutwardRatio - config.targetBorderOutwardRatio) * 15;
      const outwardErr = Math.abs(ev.outwardRatio - config.targetOutwardRatio) * 25;
      const lineOver2Pen = ev.lineOver2Count * 25 * lineScale;
      return chainErr + safePen + availErr + borderErr + outwardErr + lineOver2Pen;
    };

    if (curEval.solved) {
      let curLoss = lossOf(curEval);
      const flippableSet = new Set(flippable);
      const hotMode = config.difficulty >= 6 ? 'hard' : config.difficulty <= 4 ? 'easy' : null;
      let hotList = [];
      if (hotMode !== null) {
        const hotEval = peelAndMeasureV7(ctx, orientedRev, hotMode);
        if (hotEval.solved && hotEval.hotIndices) {
          hotList = hotEval.hotIndices.filter((id) => flippableSet.has(id));
        }
      }

      for (let it = 0; it < config.hillClimbIters; it++) {
        const useHot = hotMode !== null && hotList.length > 0 && rng.next() < 0.75;
        const idx = useHot
          ? hotList[rng.int(0, hotList.length - 1)]
          : flippable[rng.int(0, flippable.length - 1)];
        const tryTwo = flippable.length >= 2 && rng.next() < 0.2;
        const idx2 = tryTwo ? flippable[rng.int(0, flippable.length - 1)] : -1;

        orientedRev[idx] ^= 1;
        if (idx2 !== -1 && idx2 !== idx) orientedRev[idx2] ^= 1;

        const nextEval = peelAndMeasureV7(ctx, orientedRev);
        if (nextEval.solved) {
          const nextLoss = lossOf(nextEval);
          if (nextLoss < curLoss) {
            curEval = nextEval;
            curLoss = nextLoss;
            if (hotMode !== null && it % 5 === 0) {
              const hotEval = peelAndMeasureV7(ctx, orientedRev, hotMode);
              if (hotEval.solved && hotEval.hotIndices) {
                hotList = hotEval.hotIndices.filter((id) => flippableSet.has(id));
              }
            }
            continue;
          }
        }
        orientedRev[idx] ^= 1;
        if (idx2 !== -1 && idx2 !== idx) orientedRev[idx2] ^= 1;
      }

      for (let i = 0; i < ctx.n; i++) {
        if (orientedRev[i]) {
          const revPath = [...arrows[i].path].reverse();
          arrows[i] = createArrow(arrows[i].id, revPath);
        }
      }
    }
  }

  let occupiedCount = 0;
  for (let i = 0; i < total; i++) {
    if (grid[i] >= 0) occupiedCount++;
  }

  return {
    arrows,
    grid,
    occupiedCount,
    activeCells,
    coverage: occupiedCount / activeCells,
  };
}
