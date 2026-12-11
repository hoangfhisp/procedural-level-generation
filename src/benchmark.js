import { generateLevel } from './core/levelGenerator.js';

const scenarios = [
  { label: '6x6   Diff 2 ', width: 6, height: 6, difficulty: 2, count: 10 },
  { label: '10x10 Diff 1 ', width: 10, height: 10, difficulty: 1, count: 10 },
  { label: '10x10 Diff 3 ', width: 10, height: 10, difficulty: 3, count: 10 },
  { label: '10x10 Diff 5 ', width: 10, height: 10, difficulty: 5, count: 10 },
  { label: '10x10 Diff 7 ', width: 10, height: 10, difficulty: 7, count: 10 },
  { label: '10x10 Diff 9 ', width: 10, height: 10, difficulty: 9, count: 10 },
  { label: '10x10 Diff 10', width: 10, height: 10, difficulty: 10, count: 10 },
  { label: '30x30 Diff 1 ', width: 30, height: 30, difficulty: 1, count: 3 },
  { label: '30x30 Diff 5 ', width: 30, height: 30, difficulty: 5, count: 3 },
  { label: '30x30 Diff 10', width: 30, height: 30, difficulty: 10, count: 3 },
  { label: '30x60 Diff 1 ', width: 30, height: 60, difficulty: 1, count: 2 },
  { label: '30x60 Diff 5 ', width: 30, height: 60, difficulty: 5, count: 2 },
  { label: '30x60 Diff 10', width: 30, height: 60, difficulty: 10, count: 2 },
];

console.log('=== Arrow Puzzle V17 Benchmark (Longer + Fewer Short + Stronger Outward Trend from Diff 9 -> 1) ===\n');
console.log(
  'Scenario      | Cov%   | Arrows | AvgLen | Short% | Out%  | BrdOut | Over2 | Safe@1 | MaxBrst | AvgAvl | MaxAvl | AvgChn | MaxChn | MBlk% | ms'
);
console.log(
  '--------------+--------+--------+--------+--------+-------+--------+-------+--------+---------+--------+--------+--------+--------+-------+------'
);

for (const s of scenarios) {
  let covSum = 0;
  let arrowSum = 0;
  let shortSum = 0;
  let outSum = 0;
  let brdOutSum = 0;
  let over2Sum = 0;
  let safeSum = 0;
  let burstSum = 0;
  let avgAvailSum = 0;
  let availSum = 0;
  let avgChnSum = 0;
  let maxChnSum = 0;
  let mblkSum = 0;
  let msSum = 0;

  for (let i = 0; i < s.count; i++) {
    const lvl = generateLevel({
      width: s.width,
      height: s.height,
      difficulty: s.difficulty,
      seed: `v13-bench-${s.label}-${i}`,
    });
    covSum += lvl.coverage * 100;
    arrowSum += lvl.arrowCount;
    shortSum += lvl.shortArrowRatio * 100;
    outSum += lvl.outwardRatio * 100;
    brdOutSum += lvl.borderOutwardCount;
    over2Sum += lvl.lineOver2Count;
    safeSum += lvl.initialSafeChoices;
    burstSum += lvl.maxUnlockBurst;
    avgAvailSum += lvl.avgAvailEarly;
    availSum += lvl.maxAvailEarly;
    avgChnSum += lvl.avgLocalChain;
    maxChnSum += lvl.maxLocalChain;
    mblkSum += lvl.multiBlockerRatio * 100;
    msSum += lvl.meta.generationMs;
  }

  const c = s.count;
  const avgLen = ((covSum / c) * s.width * s.height / 100) / (arrowSum / c);
  console.log(
    `${s.label.padEnd(13)} | ` +
      `${(covSum / c).toFixed(1).padStart(5)}% | ` +
      `${(arrowSum / c).toFixed(1).padStart(6)} | ` +
      `${avgLen.toFixed(1).padStart(6)} | ` +
      `${(shortSum / c).toFixed(1).padStart(5)}% | ` +
      `${(outSum / c).toFixed(1).padStart(4)}% | ` +
      `${(brdOutSum / c).toFixed(1).padStart(6)} | ` +
      `${(over2Sum / c).toFixed(1).padStart(5)} | ` +
      `${(safeSum / c).toFixed(1).padStart(6)} | ` +
      `${(burstSum / c).toFixed(1).padStart(7)} | ` +
      `${(avgAvailSum / c).toFixed(2).padStart(6)} | ` +
      `${(availSum / c).toFixed(1).padStart(6)} | ` +
      `${(avgChnSum / c).toFixed(2).padStart(6)} | ` +
      `${(maxChnSum / c).toFixed(1).padStart(6)} | ` +
      `${(mblkSum / c).toFixed(1).padStart(4)}% | ` +
      `${(msSum / c).toFixed(1).padStart(5)}`
  );
}
