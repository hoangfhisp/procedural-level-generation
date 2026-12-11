import { validateLevelIntegrity } from './collisionChecker.js';
import { getDifficultyConfig } from './difficultyConfig.js';
import { evaluateDifficulty } from './difficultyEvaluator.js';
import { solvePuzzle } from './puzzleSolver.js';
import { generateReverseArrows } from './reverseGenerator.js';
import { deriveSeed, SeededRandom } from './rng.js';
import { createGridMask } from './types.js';

/**
 * V3 Search-Based Procedural Level Generator:
 * Generates K candidate partitions (each with 100% coverage, orientation-flip repair,
 * and difficulty hill-climbing), validates integrity & solvability, penalizes staircases,
 * and returns the best match for the requested Human Difficulty (1..10).
 */
export function generateLevel(options = {}) {
  const startMs = performance.now();

  const width = Math.max(3, Math.min(60, Math.round(Number(options.width) || 8)));
  const height = Math.max(3, Math.min(60, Math.round(Number(options.height) || 8)));
  const difficulty = Math.max(1, Math.min(10, Math.round(Number(options.difficulty) || 5)));
  const energy = Math.max(1, Math.round(Number(options.energy) || 5));
  const seed = options.seed !== undefined && options.seed !== '' ? String(options.seed) : 'default-seed';
  const maskType = options.mask || 'NONE';
  const targetCoverage =
    options.targetCoverage !== undefined && options.targetCoverage !== null
      ? Number(options.targetCoverage)
      : null;

  const config = getDifficultyConfig(difficulty, width, height, { targetCoverage });
  const area = width * height;
  const autoCandidates =
    area >= 1200
      ? Math.min(3, config.defaultCandidates)
      : area >= 625
        ? Math.min(4, config.defaultCandidates)
        : area >= 350
          ? Math.min(7, config.defaultCandidates)
          : config.defaultCandidates;
  const candidatesCount = Math.max(
    1,
    Math.min(100, Math.round(Number(options.candidates) || autoCandidates))
  );
  const mask = createGridMask(width, height, maskType);

  let bestCandidate = null;
  let bestLoss = Infinity;
  let validCount = 0;

  // Try up to candidatesCount attempts (with extra safety retries if rare partitions fail repair)
  const maxAttempts = candidatesCount * 2;
  for (let i = 0; i < maxAttempts && validCount < candidatesCount; i++) {
    const attemptSeed = deriveSeed(seed, i);
    const rng = new SeededRandom(attemptSeed);

    const generated = generateReverseArrows(width, height, config, rng, mask);
    if (!generated) continue;

    const integrity = validateLevelIntegrity(width, height, generated.arrows, mask);
    if (!integrity.valid) continue;

    const solver = solvePuzzle(width, height, generated.arrows, mask);
    if (!solver.solvable) continue;

    validCount++;
    const evaluation = evaluateDifficulty(width, height, generated.arrows, solver, mask);

    const coveragePenalty = (1.0 - evaluation.coverage) * 10000;
    const diffError = Math.abs(evaluation.total - config.targetScore);
    const chainError = Math.abs(evaluation.avgLocalChain - config.targetAvgChain) * 6;
    const maxChainPenalty =
      difficulty >= 8 ? Math.max(0, evaluation.maxLocalChain - config.targetMaxChain) * 10 : 0;
    // Strongly penalize staircase patterns AND boring parallel straight sticks
    const staircasePenalty = Math.max(0, evaluation.staircaseRatio - 0.08) * 60;
    const straightPenalty =
      difficulty >= 6 ? Math.max(0, evaluation.straightArrowRatio - 0.20) * 45 : 0;
    const lineScale = Math.min(1, 20 / Math.max(1, generated.arrows.length));
    const safePenalty =
      difficulty >= 7 ? Math.max(0, solver.initialSafeChoices - config.maxSafeAtStart) * 60 : 0;
    const burstPenalty =
      difficulty >= 6
        ? Math.max(0, evaluation.maxUnlockBurst - config.targetMaxSingleUnlock) * 22 +
          (difficulty >= 9 ? Math.max(0, evaluation.maxUnlockBurst - 2) * 40 : 0)
        : 0;
    const availPenalty =
      difficulty >= 6 ? Math.max(0, evaluation.maxAvailEarly - config.targetMaxAvailEarly) * 18 : 0;
    const avgAvailPenalty =
      difficulty >= 6
        ? Math.max(0, evaluation.avgAvailEarly - config.targetAvgAvail) *
          (difficulty >= 9 ? 100 : 35)
        : 0;
    const shortCap =
      difficulty <= 2 ? 0.08 : difficulty <= 4 ? 0.10 : difficulty <= 6 ? 0.12 : difficulty <= 8 ? 0.14 : 0.08;
    const shortPenalty = Math.max(0, evaluation.shortArrowRatio - shortCap) * 80;
    const avgLen = generated.arrows.length > 0 ? evaluation.occupiedCells / generated.arrows.length : 0;
    const easyLenBonus = difficulty <= 4 ? -Math.min(16, avgLen) * (difficulty <= 2 ? 4 : 2) : 0;
    const borderOutCap = difficulty >= 8 ? 0 : Math.max(1, config.maxSafeAtStart);
    const borderOutPenalty =
      difficulty >= 6
        ? Math.max(0, evaluation.borderOutwardCount - borderOutCap) * 120
        : 0;
    const lineConflictPenalty =
      difficulty >= 6 ? evaluation.sameDirLineConflicts * 4 * lineScale : 0;
    const lineOver2Penalty =
      difficulty >= 5 ? evaluation.lineOver2Count * 40 * lineScale : 0;
    const sameDirExitPenalty =
      difficulty >= 6 ? evaluation.sameDirAsExitRatio * 15 * ((difficulty - 5) / 5) : 0;
    const multiBlockerBonus = difficulty >= 7 ? -evaluation.multiBlockerRatio * 20 : 0;
    const farUnlockBonus =
      difficulty >= 7 ? -Math.min(0.6, evaluation.avgUnlockDistNorm) * 40 : 0;
    const interiorExitPen =
      difficulty >= 9 && evaluation.interiorWave0Count === 0 ? 15 : 0;
    const easySafePen =
      difficulty <= 4 ? Math.max(0, config.maxSafeAtStart - solver.initialSafeChoices) * 20 : 0;
    const easyAvgAvailPen =
      difficulty <= 4 ? Math.max(0, config.targetAvgAvail - evaluation.avgAvailEarly) * 30 : 0;
    const easyBurstBonus =
      difficulty <= 4 ? -Math.min(config.targetMaxSingleUnlock, evaluation.maxUnlockBurst) * 10 : 0;
    const easyOutwardPen =
      difficulty <= 4 ? Math.max(0, config.targetOutwardRatio - evaluation.outwardRatio) * 35 : 0;

    const loss =
      coveragePenalty +
      diffError +
      chainError +
      maxChainPenalty +
      staircasePenalty +
      straightPenalty +
      safePenalty +
      burstPenalty +
      availPenalty +
      avgAvailPenalty +
      shortPenalty +
      borderOutPenalty +
      lineConflictPenalty +
      lineOver2Penalty +
      sameDirExitPenalty +
      multiBlockerBonus +
      farUnlockBonus +
      interiorExitPen +
      easySafePen +
      easyAvgAvailPen +
      easyBurstBonus +
      easyOutwardPen +
      easyLenBonus;

    if (loss < bestLoss) {
      bestLoss = loss;
      bestCandidate = {
        arrows: generated.arrows,
        solver,
        evaluation,
        attemptIndex: i,
        attemptSeed,
      };
    }
  }

  if (!bestCandidate) {
    throw new Error(
      `Failed to generate a valid solvable level for ${width}x${height} difficulty ${difficulty}`
    );
  }

  const generationMs = Number((performance.now() - startMs).toFixed(2));

  return {
    width,
    height,
    difficulty,
    tier: config.tier,
    label: config.label,
    energy,
    seed,
    mask: maskType,
    targetCoverage: config.targetCoverage,
    coverage: bestCandidate.evaluation.coverage,
    difficultyScore: bestCandidate.evaluation.total,
    metrics: bestCandidate.evaluation.metrics,
    singleCellRatio: bestCandidate.evaluation.singleCellRatio,
    shortArrowRatio: bestCandidate.evaluation.shortArrowRatio,
    straightArrowRatio: bestCandidate.evaluation.straightArrowRatio,
    staircaseRatio: bestCandidate.evaluation.staircaseRatio,
    maxBlockedByOne: bestCandidate.evaluation.maxBlockedByOne,
    enclosedCount: bestCandidate.evaluation.enclosedCount,
    borderOutwardCount: bestCandidate.evaluation.borderOutwardCount,
    borderOutwardRatio: bestCandidate.evaluation.borderOutwardRatio,
    outwardRatio: bestCandidate.evaluation.outwardRatio,
    sameDirLineConflicts: bestCandidate.evaluation.sameDirLineConflicts,
    lineOver2Count: bestCandidate.evaluation.lineOver2Count,
    sameDirAsExitRatio: bestCandidate.evaluation.sameDirAsExitRatio,
    multiBlockerRatio: bestCandidate.evaluation.multiBlockerRatio,
    avgUnlockDistNorm: bestCandidate.evaluation.avgUnlockDistNorm,
    interiorWave0Count: bestCandidate.evaluation.interiorWave0Count,
    earlyWaveWidth: bestCandidate.evaluation.earlyWaveWidth,
    stallRate: bestCandidate.evaluation.stallRate,
    avgLocalChain: bestCandidate.evaluation.avgLocalChain,
    maxLocalChain: bestCandidate.evaluation.maxLocalChain,
    avgJumpNorm: bestCandidate.evaluation.avgJumpNorm,
    maxUnlockBurst: bestCandidate.evaluation.maxUnlockBurst,
    avgAvailEarly: bestCandidate.evaluation.avgAvailEarly,
    maxAvailEarly: bestCandidate.evaluation.maxAvailEarly,
    arrowCount: bestCandidate.arrows.length,
    dependencyDepth: bestCandidate.solver.dependencyDepth,
    initialSafeChoices: bestCandidate.solver.initialSafeChoices,
    minWaveWidth: bestCandidate.solver.minWaveWidth,
    bottleneckWaves: bestCandidate.solver.bottleneckWaves,
    solutionOrder: bestCandidate.solver.solutionOrder,
    arrows: bestCandidate.arrows,
    meta: {
      generationMs,
      candidatesRequested: candidatesCount,
      candidatesValid: validCount,
      bestAttempt: bestCandidate.attemptIndex,
      attemptSeed: bestCandidate.attemptSeed,
    },
  };
}
