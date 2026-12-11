import { buildOccupancyGrid, checkArrowExit } from './collisionChecker.js';

/**
 * Builds directed dependency graph:
 *   Edge u -> v means arrow u blocks arrow v's exit ray (u must exit before v).
 */
export function buildDependencyGraph(width, height, arrows, mask = null) {
  const grid = buildOccupancyGrid(width, height, arrows, mask);
  const idToIndex = new Map();
  for (let i = 0; i < arrows.length; i++) {
    idToIndex.set(arrows[i].id, i);
  }

  const n = arrows.length;
  const blocks = Array.from({ length: n }, () => []);
  const blockedBy = Array.from({ length: n }, () => []);
  const inDegree = new Int32Array(n);
  const blockerInfo = new Array(n);
  let totalEdges = 0;
  let hasSelfBlock = false;

  for (let v = 0; v < n; v++) {
    const check = checkArrowExit(arrows[v], width, height, grid);
    blockerInfo[v] = check;
    if (check.selfBlocked) {
      hasSelfBlock = true;
    }
    for (const blockerId of check.blockerIds) {
      const u = idToIndex.get(blockerId);
      if (u !== undefined && u !== v) {
        blocks[u].push(v);
        blockedBy[v].push(u);
        inDegree[v]++;
        totalEdges++;
      }
    }
  }

  return {
    idToIndex,
    blocks,
    blockedBy,
    inDegree,
    blockerInfo,
    totalEdges,
    hasSelfBlock,
  };
}

/**
 * Runs Kahn's Topological Sort in waves in O(V + E).
 * Wave peeling accurately computes dependencyDepth (critical path) and initialSafeChoices,
 * while wave widths are reported as minWaveWidth / avgWaveWidth / bottleneckWaves.
 */
export function solvePuzzle(width, height, arrows, mask = null) {
  const n = arrows.length;
  if (n === 0) {
    return {
      solvable: true,
      solutionOrder: [],
      waves: [],
      dependencyDepth: 0,
      initialSafeChoices: 0,
      minWaveWidth: 0,
      avgWaveWidth: 0,
      bottleneckWaves: 0,
      totalEdges: 0,
      blockerInfo: [],
    };
  }

  const graph = buildDependencyGraph(width, height, arrows, mask);
  if (graph.hasSelfBlock) {
    return {
      solvable: false,
      solutionOrder: [],
      waves: [],
      dependencyDepth: 0,
      initialSafeChoices: 0,
      minWaveWidth: 0,
      avgWaveWidth: 0,
      bottleneckWaves: 0,
      totalEdges: graph.totalEdges,
      blockerInfo: graph.blockerInfo,
    };
  }

  const inDeg = new Int32Array(graph.inDegree);
  let currentWave = [];
  for (let i = 0; i < n; i++) {
    if (inDeg[i] === 0) currentWave.push(i);
  }

  const waves = [];
  const solutionOrder = [];
  let minWaveWidth = currentWave.length > 0 ? Infinity : 0;
  let bottleneckWaves = 0;

  while (currentWave.length > 0) {
    const waveIds = currentWave.map((idx) => arrows[idx].id);
    waves.push(waveIds);

    if (currentWave.length < minWaveWidth) minWaveWidth = currentWave.length;
    if (currentWave.length === 1) bottleneckWaves++;

    const nextWave = [];
    for (let i = 0; i < currentWave.length; i++) {
      const u = currentWave[i];
      solutionOrder.push(arrows[u].id);
      const dependents = graph.blocks[u];
      for (let j = 0; j < dependents.length; j++) {
        const v = dependents[j];
        inDeg[v]--;
        if (inDeg[v] === 0) {
          nextWave.push(v);
        }
      }
    }
    currentWave = nextWave;
  }

  const solvable = solutionOrder.length === n;
  const dependencyDepth = waves.length;
  const initialSafeChoices = waves.length > 0 ? waves[0].length : 0;
  const avgWaveWidth = dependencyDepth > 0 ? n / dependencyDepth : 0;

  return {
    solvable,
    solutionOrder,
    waves,
    dependencyDepth,
    initialSafeChoices,
    minWaveWidth: minWaveWidth === Infinity ? 0 : minWaveWidth,
    avgWaveWidth,
    bottleneckWaves,
    totalEdges: graph.totalEdges,
    blockerInfo: graph.blockerInfo,
  };
}
