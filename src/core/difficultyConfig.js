/**
 * V8 Difficulty Configuration (Levels 1..10):
 * - Cuts Short% (2-3 dot arrows) to < 20% on Diff 5..10 by setting phase1MinLen = 4 & shortProb = 0
 * - Longer medium (4-7) & long (8-15) snakes + 12-18 dot U/C-enclosures
 * - Strict per-tier Safe@1, MaxSingleUnlock, MaxAvailEarly, and MaxLocalChain caps
 */

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export function getDifficultyTierInfo(difficulty) {
  const d = clamp(Math.round(Number(difficulty) || 5), 1, 10);
  if (d <= 2) return { tier: '1-2', label: 'Beginner', targetScoreRange: [0, 25] };
  if (d <= 4) return { tier: '3-4', label: 'Easy', targetScoreRange: [25, 45] };
  if (d <= 6) return { tier: '5-6', label: 'Medium', targetScoreRange: [45, 65] };
  if (d <= 9) return { tier: '7-9', label: 'Hard', targetScoreRange: [65, 85] };
  return { tier: '10', label: 'Boss', targetScoreRange: [85, 100] };
}

export function getDifficultyConfig(difficulty, width, height, options = {}) {
  const w = Math.max(3, Math.round(Number(width) || 8));
  const h = Math.max(3, Math.round(Number(height) || 8));
  const d = clamp(Math.round(Number(difficulty) || 5), 1, 10);
  const t = (d - 1) / 9;
  const tierInfo = getDifficultyTierInfo(d);

  const area = w * h;
  const sideScale = Math.sqrt(area);
  const scaleFactor = clamp(sideScale / 10, 0.6, 3.0);
  const medScale = clamp(scaleFactor, 0.75, 2.0);

  const lengthScale = d <= 2 ? 1.55 : d <= 4 ? 1.35 : d <= 6 ? 1.18 : d <= 8 ? 1.05 : 1.00;
  const phase1MinLen = area <= 25 ? 3 : area >= 225 ? 5 : 4;

  const maxTurns = 99;
  const shortProb = 0.0;
  const longProb = d <= 2 ? 0.88 : d <= 4 ? 0.78 : d <= 6 ? 0.65 : d <= 8 ? 0.55 : 0.50;
  const medProb = 1.0 - longProb;

  const shortRange = [2, 3];
  const baseMedMin = area <= 150 ? 4 : 5;
  const baseMedMax = area <= 150 ? 7 : Math.max(6, Math.round(8 * medScale));
  const medMin = Math.min(
    area <= 36 ? 4 : area <= 150 ? 5 : 6,
    Math.round(baseMedMin * Math.min(1.25, lengthScale))
  );
  const medMax = Math.max(medMin + 2, Math.round(baseMedMax * lengthScale));
  const medRange = [medMin, medMax];
  const baseLongMax = area <= 150 ? 14 : Math.max(10, Math.round(14 * scaleFactor));
  const longMax = Math.max(medMax + 1, Math.round(baseLongMax * lengthScale));
  const longRange = [Math.min(longMax, medMax + 1), longMax];

  const enclosureCount =
    area < 36 || d <= 4
      ? 0
      : d <= 6
        ? area >= 1200
          ? 3
          : area >= 64
            ? 2
            : 1
        : d <= 8
          ? area >= 1200
            ? 7
            : area >= 400
              ? 5
              : area >= 100
                ? 3
                : 2
          : area >= 1200
            ? 10
            : area >= 400
              ? 7
              : area >= 100
                ? 3
                : 2;
  const enclosureRange = [
    Math.max(9, Math.round(10 * scaleFactor)),
    Math.max(12, Math.round(15 * scaleFactor)),
  ];

  const centerOutwardWeight = d <= 4 ? 0.0 : lerp(0.35, 1.0, (d - 4) / 6);

  const targetAvgChain = lerp(6.0, 1.2, t);
  const targetMaxChain = d <= 2 ? 10 : d <= 4 ? 7 : d <= 6 ? 4 : d <= 8 ? 3 : 2;

  const targetMaxSingleUnlock = d <= 2 ? 6 : d <= 4 ? 4 : d <= 6 ? 3 : d <= 8 ? 2 : 1;
  const targetAvgAvail =
    d <= 2
      ? Math.max(6.0, Math.min(18.0, sideScale * 0.45))
      : d <= 4
        ? Math.max(4.0, Math.min(11.0, sideScale * 0.28))
        : d <= 6
          ? Math.max(2.6, Math.min(5.5, sideScale * 0.14))
          : d <= 8
            ? 2.2
            : 1.7;
  const targetMaxAvailEarly =
    d <= 2
      ? Math.max(8, Math.round(sideScale * 0.8))
      : d <= 4
        ? Math.max(6, Math.round(sideScale * 0.5))
        : d <= 6
          ? 4
          : d <= 8
            ? 3
            : area >= 1200
              ? 3
              : 2;
  const targetBorderOutwardRatio = lerp(0.85, 0.08, t);
  const outwardBias = d <= 2 ? 1.3 : d <= 4 ? 0.95 : d <= 6 ? 0.50 : 0.0;
  const targetOutwardRatio = d <= 2 ? 0.95 : d <= 4 ? 0.85 : d <= 6 ? 0.70 : d <= 8 ? 0.35 : 0.20;

  const attemptsToFindHardArrow =
    d <= 2 ? 2 : d <= 4 ? 3 : d <= 6 ? 4 : d <= 8 ? 6 : 8;
  const preferBlockedProb =
    d <= 2 ? 0.0 : d <= 4 ? 0.25 : d <= 6 ? 0.75 : d <= 8 ? 0.95 : 1.0;

  const minStraight = 2;
  const maxStraight = 3;

  let maxSafeAtStart;
  if (d <= 2) maxSafeAtStart = Math.max(5, Math.round(sideScale * 0.65));
  else if (d <= 4) maxSafeAtStart = Math.max(4, Math.round(sideScale * 0.45));
  else if (d <= 6) maxSafeAtStart = Math.max(2, Math.min(4, Math.round(sideScale * 0.30)));
  else if (d <= 8) maxSafeAtStart = area >= 400 ? 3 : 2;
  else maxSafeAtStart = area >= 400 ? 2 : 1;

  const hillClimbIters =
    area >= 1200
      ? d <= 2
        ? 60
        : d <= 4
          ? 70
          : d <= 7
            ? 90
            : 180
      : area >= 400
        ? d <= 4
          ? 80
          : d <= 7
            ? 120
            : 200
        : d <= 4
          ? 100
          : d <= 7
            ? 120
            : 220;
  const defaultCandidates =
    area <= 100 ? 12 : area <= 225 ? 7 : area >= 1200 ? (d <= 2 ? 2 : 3) : 4;

  const hasExplicitCoverage =
    typeof options.targetCoverage === 'number' && !Number.isNaN(options.targetCoverage);
  const targetCoverage = hasExplicitCoverage ? clamp(options.targetCoverage, 0.5, 1.0) : 1.0;

  return {
    difficulty: d,
    tier: tierInfo.tier,
    label: tierInfo.label,
    targetScoreRange: tierInfo.targetScoreRange,
    targetScore: lerp(15, 92, t),
    targetCoverage,
    hasExplicitCoverage,
    minLength: 2,
    phase1MinLen,
    maxTurns,
    shortProb,
    medProb,
    longProb,
    shortRange,
    medRange,
    longRange,
    enclosureCount,
    enclosureRange,
    centerOutwardWeight,
    targetAvgChain,
    targetMaxChain,
    targetMaxSingleUnlock,
    targetAvgAvail,
    targetMaxAvailEarly,
    targetBorderOutwardRatio,
    lengthScale,
    outwardBias,
    targetOutwardRatio,
    attemptsToFindHardArrow,
    preferBlockedProb,
    minStraight,
    maxStraight,
    maxSafeAtStart,
    hillClimbIters,
    defaultCandidates,
  };
}
