import { countActiveCells, DIR_VECTORS } from './types.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

/**
 * Measures staircase artifacts across all arrows:
 * A staircase turn occurs when an arrow runs for only 1 step and immediately turns
 * in the OPPOSITE chirality (L -> 1 step -> R, or R -> 1 step -> L).
 */
export function computeStaircaseStats(arrows) {
  let totalTurns = 0;
  let staircaseTurns = 0;

  for (let i = 0; i < arrows.length; i++) {
    const path = arrows[i].path;
    if (path.length < 3) continue;

    let prevDx = path[1].x - path[0].x;
    let prevDy = path[1].y - path[0].y;
    let runLen = 1;
    let lastTurnSign = 0;

    for (let j = 2; j < path.length; j++) {
      const dx = path[j].x - path[j - 1].x;
      const dy = path[j].y - path[j - 1].y;

      if (dx === prevDx && dy === prevDy) {
        runLen++;
      } else {
        totalTurns++;
        const turnSign = prevDx * dy - prevDy * dx;
        if (lastTurnSign !== 0 && runLen === 1 && turnSign === -lastTurnSign) {
          staircaseTurns++;
        }
        lastTurnSign = turnSign;
        runLen = 1;
        prevDx = dx;
        prevDy = dy;
      }
    }
  }

  return {
    totalTurns,
    staircaseTurns,
    staircaseRatio: totalTurns > 0 ? staircaseTurns / totalTurns : 0,
  };
}

/**
 * Simulates a human solving the board step-by-step by always preferring the
 * nearest currently-free arrow to the last removed arrow's head.
 * Measures:
 *   - stallCount: moves where removing an arrow unlocks 0 nearby arrows (branch goes "tịt", forcing re-scan)
 *   - avgJumpDist: average Euclidean jump between consecutive removed arrow heads
 *   - avgAvailableRatio: average fraction of remaining arrows that are safe at each move
 *   - maxUnlockBurst: largest number of arrows unlocked simultaneously by a single move
 *   - interiorUnlockRatio: fraction of unlocked arrows (after move 1) with heads inside the board
 *   - dynamicDecoyScore: mid-game blocked arrows that have >= 2 open cells before hitting a far blocker
 */
export function simulateHumanSolve(width, height, arrows, solveResult) {
  const n = arrows.length;
  if (n === 0) {
    return {
      stallRate: 0,
      avgJumpNorm: 0,
      avgAvailable: 0,
      maxUnlockBurst: 0,
      interiorUnlockRatio: 0,
      dynamicDecoyScore: 0,
      movesSimulated: 0,
    };
  }

  const idToIdx = new Map();
  const grid = new Int16Array(width * height);
  grid.fill(-1);
  for (let i = 0; i < n; i++) {
    idToIdx.set(arrows[i].id, i);
    for (const p of arrows[i].path) {
      grid[p.y * width + p.x] = i;
    }
  }

  // Build exact dependency graph
  const blocks = Array.from({ length: n }, () => []);
  const inDeg = new Int32Array(n);
  for (let v = 0; v < n; v++) {
    const info = solveResult.blockerInfo[v];
    if (!info || !info.blockerIds) continue;
    for (const bId of info.blockerIds) {
      const u = idToIdx.get(bId);
      if (u !== undefined && u !== v) {
        blocks[u].push(v);
        inDeg[v]++;
      }
    }
  }

  const available = new Set();
  for (let i = 0; i < n; i++) {
    if (inDeg[i] === 0) available.add(i);
  }
  const alive = new Uint8Array(n);
  alive.fill(1);

  const diag = Math.max(1, Math.hypot(width - 1, height - 1));
  const jumpThreshold = Math.max(2.4, Math.min(width, height) * 0.34);
  const localRadius = 2.8;
  const evalMoves = Math.max(1, Math.ceil(n * 0.85));

  let lastHead = null;
  let currentLocalChain = 0;
  const chains = [];
  let stallCount = 0;
  let jumpSum = 0;
  let jumpMoves = 0;
  let availRatioSum = 0;
  let availCountSumEarly = 0;
  let maxUnlockBurst = 0;
  let maxAvailEarly = available.size;
  let laterUnlocked = 0;
  let interiorLaterUnlocked = 0;
  let decoyChecks = 0;
  let deceptiveCorridors = 0;
  let movesDone = 0;
  let unlockDistSum = 0;
  let unlockDistCount = 0;

  while (available.size > 0) {
    // Human picks nearest available arrow to lastHead (or first available on turn 1)
    let chosen = -1;
    let bestDist = Infinity;
    if (lastHead === null) {
      chosen = available.values().next().value;
    } else {
      for (const idx of available) {
        const h = arrows[idx].head;
        const dist = Math.hypot(h.x - lastHead.x, h.y - lastHead.y);
        if (dist < bestDist) {
          bestDist = dist;
          chosen = idx;
        }
      }
    }

    const remainingCount = n - movesDone;
    if (movesDone < evalMoves) {
      availRatioSum += available.size / Math.max(1, remainingCount);
      availCountSumEarly += available.size;
      if (lastHead === null) {
        currentLocalChain = 1;
      } else {
        jumpSum += bestDist / diag;
        jumpMoves++;
        if (bestDist <= localRadius) {
          currentLocalChain++;
        } else {
          chains.push(currentLocalChain);
          currentLocalChain = 1;
        }
        if (bestDist >= jumpThreshold) stallCount++;
      }
    }

    // Remove chosen arrow
    available.delete(chosen);
    alive[chosen] = 0;
    for (const p of arrows[chosen].path) {
      grid[p.y * width + p.x] = -1;
    }

    let newlyUnlocked = 0;
    let unlockedNearby = 0;
    const chHead = arrows[chosen].head;

    for (const v of blocks[chosen]) {
      inDeg[v]--;
      if (inDeg[v] === 0) {
        available.add(v);
        newlyUnlocked++;
        laterUnlocked++;
        const vh = arrows[v].head;
        const onBorder = vh.x === 0 || vh.x === width - 1 || vh.y === 0 || vh.y === height - 1;
        if (!onBorder) interiorLaterUnlocked++;
        const distToUnlocked = Math.hypot(vh.x - chHead.x, vh.y - chHead.y);
        if (distToUnlocked <= 2.6) {
          unlockedNearby++;
        }
        if (movesDone < evalMoves) {
          unlockDistSum += distToUnlocked;
          unlockDistCount++;
        }
      }
    }

    if (movesDone < evalMoves) {
      if (newlyUnlocked > maxUnlockBurst) maxUnlockBurst = newlyUnlocked;
      if (available.size > maxAvailEarly) maxAvailEarly = available.size;
      // Local stall: removing this arrow opened nothing nearby (branch went "tịt"!)
      if (newlyUnlocked === 0 || unlockedNearby === 0) {
        stallCount += 0.5;
      }

      // Sample dynamic mid-game long-range decoys on remaining blocked arrows
      if (movesDone >= 1 && movesDone % 2 === 1) {
        for (let i = 0; i < n; i++) {
          if (!alive[i] || available.has(i)) continue;
          const a = arrows[i];
          const vec = DIR_VECTORS[a.direction];
          let cx = a.head.x + vec.dx;
          let cy = a.head.y + vec.dy;
          let dist = 1;
          while (cx >= 0 && cx < width && cy >= 0 && cy < height) {
            if (grid[cy * width + cx] >= 0) {
              decoyChecks++;
              if (dist >= 2) deceptiveCorridors++;
              break;
            }
            cx += vec.dx;
            cy += vec.dy;
            dist++;
          }
        }
      }
    }

    lastHead = chHead;
    movesDone++;
  }

  if (currentLocalChain > 0) chains.push(currentLocalChain);
  const avgLocalChain =
    chains.length > 0 ? chains.reduce((a, b) => a + b, 0) / chains.length : 1;
  const maxLocalChain = chains.length > 0 ? Math.max(...chains) : 1;

  const earlyDenom = Math.max(1, Math.min(n, evalMoves));
  return {
    stallRate: evalMoves > 0 ? clamp(stallCount / evalMoves, 0, 1.5) : 0,
    avgJumpNorm: jumpMoves > 0 ? jumpSum / jumpMoves : 0,
    avgAvailableRatio: evalMoves > 0 ? availRatioSum / evalMoves : 1,
    avgAvailEarly: availCountSumEarly / earlyDenom,
    maxUnlockBurst,
    maxAvailEarly,
    avgLocalChain,
    maxLocalChain,
    interiorUnlockRatio: laterUnlocked > 0 ? interiorLaterUnlocked / laterUnlocked : 0,
    dynamicDecoyScore:
      decoyChecks > 0 ? clamp((deceptiveCorridors / decoyChecks / 0.42) * 100, 0, 100) : 0,
    avgUnlockDistNorm:
      unlockDistCount > 0 ? unlockDistSum / unlockDistCount / (width + height) : 0,
    movesSimulated: movesDone,
  };
}

/**
 * V4 Human Search-Time Difficulty Evaluator (0..100):
 * Measures how carefully a human must scan the board and how often local branches
 * stall ("mở 1-2 cái rồi tịt, phải tìm chỗ khác"):
 *   1. searchPool    (0.22): Low Safe@1 + high interwoven arrow density (not giant 2-arrow frames)
 *   2. stalls        (0.26): Local stalls ("tịt"), low available choices over time, no domino floods
 *   3. jumpDist      (0.16): Cross-board eye jump distance between consecutive moves
 *   4. singleBlocker (0.14): Single-blocker decoys (inDegree === 1) + border arrowhead camouflage
 *   5. corridorDecoy (0.12): Mid-game open corridors to far blockers + interior unlocks
 *   6. depth         (0.10): Kahn critical path depth
 */
export function evaluateDifficulty(width, height, arrows, solveResult, mask = null) {
  const n = arrows.length;
  const activeCells = mask ? countActiveCells(mask) : width * height;

  if (n === 0 || activeCells === 0) {
    return {
      total: 0,
      coverage: 0,
      singleCellRatio: 0,
      staircaseRatio: 0,
      maxBlockedByOne: 0,
      enclosedCount: 0,
      earlyWaveWidth: 0,
      stallRate: 0,
      avgJumpNorm: 0,
      maxUnlockBurst: 0,
      metrics: {
        searchPool: 0,
        stalls: 0,
        jumpDist: 0,
        singleBlocker: 0,
        corridorDecoy: 0,
        depth: 0,
      },
    };
  }

  let occupiedCells = 0;
  let singleCellCount = 0;
  let shortArrowCount = 0;
  let longArrowsCount = 0;
  let straightLongCount = 0;
  let borderHeads = 0;
  let blockedBorderHeads = 0;
  let borderOutwardCount = 0;
  let outwardCount = 0;
  let singleBlockerArrows = 0;
  let blockedTotal = 0;
  const idToIdx = new Map();
  const bboxes = new Array(n);

  for (let i = 0; i < n; i++) {
    const a = arrows[i];
    idToIdx.set(a.id, i);
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (let k = 0; k < a.path.length; k++) {
      const p = a.path[k];
      if (p.x < minX) minX = p.x;
      if (p.x > maxX) maxX = p.x;
      if (p.y < minY) minY = p.y;
      if (p.y > maxY) maxY = p.y;
    }
    bboxes[i] = { minX, maxX, minY, maxY, w: maxX - minX + 1, h: maxY - minY + 1 };
    occupiedCells += a.path.length;
    if (a.path.length === 1) singleCellCount++;
    if (a.path.length <= 3) shortArrowCount++;
    if (a.path.length >= 4) {
      longArrowsCount++;
      let hasBend = false;
      const d0x = a.path[1].x - a.path[0].x;
      const d0y = a.path[1].y - a.path[0].y;
      for (let k = 2; k < a.path.length; k++) {
        if (a.path[k].x - a.path[k - 1].x !== d0x || a.path[k].y - a.path[k - 1].y !== d0y) {
          hasBend = true;
          break;
        }
      }
      if (!hasBend) straightLongCount++;
    }

    const onBorder =
      a.head.x === 0 || a.head.x === width - 1 || a.head.y === 0 || a.head.y === height - 1;
    const pointsDirectlyOut =
      (a.head.x === 0 && a.direction === 'LEFT') ||
      (a.head.x === width - 1 && a.direction === 'RIGHT') ||
      (a.head.y === 0 && a.direction === 'UP') ||
      (a.head.y === height - 1 && a.direction === 'DOWN');
    const distEdge =
      a.direction === 'LEFT'
        ? a.head.x
        : a.direction === 'RIGHT'
          ? width - 1 - a.head.x
          : a.direction === 'UP'
            ? a.head.y
            : height - 1 - a.head.y;
    const distOpp =
      (a.direction === 'LEFT' || a.direction === 'RIGHT' ? width - 1 : height - 1) - distEdge;
    if (pointsDirectlyOut || distEdge < distOpp) outwardCount++;
    const info = solveResult.blockerInfo[i];
    const bCount = info && info.blockerIds ? info.blockerIds.size : 0;

    if (onBorder) {
      borderHeads++;
      if (pointsDirectlyOut) borderOutwardCount++;
      if (bCount > 0) blockedBorderHeads++;
    }
    if (bCount > 0) {
      blockedTotal++;
      if (bCount === 1) singleBlockerArrows++;
    }
  }

  // Max arrows blocked by one + physical BBox enclosure count
  const blocksCount = new Int32Array(n);
  const enclosedSet = new Set();
  for (let v = 0; v < n; v++) {
    const info = solveResult.blockerInfo[v];
    if (!info || !info.blockerIds) continue;
    const vHead = arrows[v].head;
    for (const bId of info.blockerIds) {
      const u = idToIdx.get(bId);
      if (u !== undefined && u !== v) {
        blocksCount[u]++;
        const ub = bboxes[u];
        if (ub.w >= 3 && ub.h >= 3) {
          if (vHead.x >= ub.minX && vHead.x <= ub.maxX && vHead.y >= ub.minY && vHead.y <= ub.maxY) {
            enclosedSet.add(v);
          }
        }
      }
    }
  }
  const enclosedCount = enclosedSet.size;
  const borderOutwardRatio = borderHeads > 0 ? borderOutwardCount / borderHeads : 0;
  let maxBlockedByOne = 0;
  for (let i = 0; i < n; i++) {
    if (blocksCount[i] > maxBlockedByOne) maxBlockedByOne = blocksCount[i];
  }

  const coverage = occupiedCells / activeCells;
  const singleCellRatio = singleCellCount / n;
  const shortArrowRatio = shortArrowCount / n;
  const straightArrowRatio = longArrowsCount > 0 ? straightLongCount / longArrowsCount : 0;
  const stair = computeStaircaseStats(arrows);
  const sim = simulateHumanSolve(width, height, arrows, solveResult);
  const waves = solveResult.waves || [];

  // Early wave width diagnostic
  const earlyCount = Math.max(1, Math.ceil(waves.length * 0.65));
  let earlySum = 0;
  for (let i = 0; i < earlyCount && i < waves.length; i++) earlySum += waves[i].length;
  const earlyWaveWidth = waves.length > 0 ? earlySum / earlyCount : n;

  // 1. searchPool (0..100): scarcity of initial safe moves + rich interwoven arrow count
  const initialSafe = solveResult.initialSafeChoices;
  const scarcityScore = clamp(
    0.55 * clamp((1 - initialSafe / n / 0.42) * 100, 0, 100) +
      0.45 * clamp((1 - (initialSafe - 1) / Math.max(2, n * 0.22)) * 100, 0, 100),
    0,
    100
  );
  // Target healthy interwoven density: ~activeCells / 5.5 arrows (e.g. 18+ arrows on 10x10)
  const idealArrows = Math.max(4, activeCells / 5.5);
  const densityComplexity = clamp((n / idealArrows) * 100, 35, 100);
  const searchPool = clamp(0.90 * scarcityScore + 0.10 * densityComplexity, 0, 100);

  // 2. stalls (0..100): shorter local chains + frequent local stalls + low unlock burst
  const availScarcity = clamp((1 - (sim.avgAvailableRatio - 0.06) / 0.30) * 100, 0, 100);
  const chainScarcity = clamp((1 - (sim.avgLocalChain - 1.3) / 4.2) * 100, 0, 100);
  const stallScore = clamp((sim.stallRate / 0.95) * 100, 0, 100);
  const antiFlood = clamp((1 - Math.max(0, sim.maxUnlockBurst - 2) / 5) * 100, 0, 100);
  const stalls = clamp(
    0.40 * availScarcity + 0.30 * chainScarcity + 0.15 * stallScore + 0.15 * antiFlood,
    0,
    100
  );

  // 3. jumpDist (0..100): cross-board eye jumps
  const jumpDist = clamp(((sim.avgJumpNorm - 0.14) / 0.34) * 100, 0, 100);

  // 4. singleBlocker (0..100): single-blocker decoys + border camouflage
  const singleBlockerRatio = blockedTotal > 0 ? singleBlockerArrows / blockedTotal : 0;
  const borderCamo = borderHeads > 0 ? blockedBorderHeads / borderHeads : 0;
  const singleBlocker = clamp(
    0.50 * clamp((singleBlockerRatio / 0.65) * 100, 0, 100) +
      0.50 * clamp((borderCamo / 0.88) * 100, 0, 100),
    0,
    100
  );

  // 5. corridorDecoy (0..100): dynamic mid-game long-range decoys + interior unlocks
  const corridorDecoy = clamp(
    0.55 * sim.dynamicDecoyScore +
      0.45 * clamp((sim.interiorUnlockRatio / 0.65) * 100, 0, 100),
    0,
    100
  );

  // 6. depth (0..100): critical path depth
  const depth = clamp(((solveResult.dependencyDepth - 1) / Math.max(3, n * 0.55)) * 100, 0, 100);

  const total = clamp(
    0.30 * searchPool +
      0.34 * stalls +
      0.12 * jumpDist +
      0.10 * singleBlocker +
      0.08 * corridorDecoy +
      0.06 * depth,
    0,
    100
  );

  // V9: Directional distribution metrics
  const rowCounts = new Map();
  const colCounts = new Map();
  const wave0Set = new Set(solveResult.waves[0] || []);
  const exitDirs = new Set();
  for (let i = 0; i < arrows.length; i++) {
    const a = arrows[i];
    if (wave0Set.has(i)) exitDirs.add(a.direction);
    const rk = `${a.head.y}:${a.direction}`;
    rowCounts.set(rk, (rowCounts.get(rk) || 0) + 1);
    const ck = `${a.head.x}:${a.direction}`;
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
  let multiBlockerCount = 0;
  let interiorWave0Count = 0;
  for (let i = 0; i < arrows.length; i++) {
    if (wave0Set.has(i)) {
      const h = arrows[i].head;
      const onB = h.x === 0 || h.x === width - 1 || h.y === 0 || h.y === height - 1;
      if (!onB) interiorWave0Count++;
    } else {
      nonExitCount++;
      if (exitDirs.has(arrows[i].direction)) sameDirAsExitCount++;
    }
  }
  for (let i = 0; i < arrows.length; i++) {
    const info = solveResult.blockerInfo && solveResult.blockerInfo[i];
    if (info && info.blockerIds && info.blockerIds.size >= 2) {
      multiBlockerCount++;
    }
  }
  const sameDirAsExitRatio = nonExitCount > 0 ? sameDirAsExitCount / nonExitCount : 0;
  const multiBlockerRatio = arrows.length > 0 ? multiBlockerCount / arrows.length : 0;
  const outwardRatio = arrows.length > 0 ? outwardCount / arrows.length : 0;

  return {
    total: Number(total.toFixed(2)),
    coverage: Number(coverage.toFixed(4)),
    singleCellRatio: Number(singleCellRatio.toFixed(4)),
    shortArrowRatio: Number(shortArrowRatio.toFixed(4)),
    straightArrowRatio: Number(straightArrowRatio.toFixed(4)),
    staircaseRatio: Number(stair.staircaseRatio.toFixed(4)),
    maxBlockedByOne,
    enclosedCount,
    borderOutwardCount,
    borderOutwardRatio: Number(borderOutwardRatio.toFixed(4)),
    outwardRatio: Number(outwardRatio.toFixed(4)),
    sameDirLineConflicts,
    lineOver2Count,
    sameDirAsExitRatio: Number(sameDirAsExitRatio.toFixed(4)),
    multiBlockerRatio: Number(multiBlockerRatio.toFixed(4)),
    avgUnlockDistNorm: Number(sim.avgUnlockDistNorm.toFixed(4)),
    interiorWave0Count,
    earlyWaveWidth: Number(earlyWaveWidth.toFixed(2)),
    stallRate: Number(sim.stallRate.toFixed(2)),
    avgLocalChain: Number(sim.avgLocalChain.toFixed(2)),
    maxLocalChain: sim.maxLocalChain,
    avgJumpNorm: Number(sim.avgJumpNorm.toFixed(2)),
    maxUnlockBurst: sim.maxUnlockBurst,
    avgAvailEarly: Number(sim.avgAvailEarly.toFixed(2)),
    maxAvailEarly: sim.maxAvailEarly,
    occupiedCells,
    activeCells,
    metrics: {
      searchPool: Number(searchPool.toFixed(2)),
      stalls: Number(stalls.toFixed(2)),
      jumpDist: Number(jumpDist.toFixed(2)),
      singleBlocker: Number(singleBlocker.toFixed(2)),
      corridorDecoy: Number(corridorDecoy.toFixed(2)),
      depth: Number(depth.toFixed(2)),
    },
  };
}
