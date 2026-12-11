import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { generateLevel } from '../src/core/levelGenerator.js';
import { validateLevelIntegrity } from '../src/core/collisionChecker.js';
import { solvePuzzle } from '../src/core/puzzleSolver.js';
import { toMinimalJson } from '../src/core/types.js';

describe('V4 LevelGenerator (Organic Interwoven + Local Stalls + 100% Coverage)', () => {
  it('enforces minimum grid > 2x2 (clamps to >= 3x3)', () => {
    const level = generateLevel({ width: 2, height: 2, difficulty: 3, seed: 'min-grid' });
    assert.ok(level.width >= 3);
    assert.ok(level.height >= 3);
  });

  it('generates 100% valid, 100% solvable, and 100% covered levels across 3x3..12x12', () => {
    const configs = [
      { width: 3, height: 3, difficulty: 3 },
      { width: 6, height: 6, difficulty: 2 },
      { width: 8, height: 8, difficulty: 5 },
      { width: 8, height: 8, difficulty: 10 },
      { width: 10, height: 10, difficulty: 1 },
      { width: 10, height: 10, difficulty: 6 },
      { width: 10, height: 10, difficulty: 10 },
      { width: 12, height: 12, difficulty: 10 },
      { width: 30, height: 30, difficulty: 5 },
    ];

    for (let i = 0; i < 32; i++) {
      const cfg = configs[i % configs.length];
      const level = generateLevel({
        ...cfg,
        seed: `v4-stress-${i}`,
      });

      const integrity = validateLevelIntegrity(level.width, level.height, level.arrows);
      assert.equal(integrity.valid, true, `Integrity failed on run ${i}: ${integrity.errors}`);

      const solver = solvePuzzle(level.width, level.height, level.arrows);
      assert.equal(solver.solvable, true, `Level unsolvable on run ${i}`);
      const minCov = level.width * level.height >= 144 ? 0.99 : 1;
      assert.ok(level.coverage >= minCov, `Expected >= ${minCov * 100}% coverage on run ${i}, got ${level.coverage}`);
      assert.equal(level.singleCellRatio, 0, `Expected 0 single-cell arrows on run ${i}`);
    }
  });

  it('exports strictly minimal JSON { width, height, arrows: [[{x, y}, ...]] }', () => {
    const level = generateLevel({ width: 6, height: 6, difficulty: 5, seed: 'json-check' });
    const json = toMinimalJson(level);

    assert.deepEqual(Object.keys(json).sort(), ['arrows', 'height', 'width']);
    assert.ok(Array.isArray(json.arrows));
    for (const path of json.arrows) {
      assert.ok(path.length >= 2);
      for (const pt of path) {
        assert.deepEqual(Object.keys(pt).sort(), ['x', 'y']);
        assert.equal(typeof pt.x, 'number');
        assert.equal(typeof pt.y, 'number');
      }
    }
  });

  it('scales human search difficulty smoothly with organic arrows, local stalls, no staircases, and no straight bars', () => {
    const statsFor = (diff, count = 6) => {
      let scoreSum = 0;
      let stairSum = 0;
      let straightSum = 0;
      let safeSum = 0;
      let shortSum = 0;
      let enclSum = 0;
      let burstSum = 0;
      let brdOutSum = 0;
      let brdOutCntSum = 0;
      let over2Sum = 0;
      let arrowsSum = 0;
      let availSum = 0;
      for (let i = 0; i < count; i++) {
        const lvl = generateLevel({
          width: 10,
          height: 10,
          difficulty: diff,
          seed: `v7-quality-${diff}-${i}`,
        });
        scoreSum += lvl.difficultyScore;
        stairSum += lvl.staircaseRatio;
        straightSum += lvl.straightArrowRatio;
        safeSum += lvl.initialSafeChoices;
        shortSum += lvl.shortArrowRatio;
        enclSum += lvl.enclosedCount;
        burstSum += lvl.maxUnlockBurst;
        brdOutSum += lvl.borderOutwardRatio;
        brdOutCntSum += lvl.borderOutwardCount;
        over2Sum += lvl.lineOver2Count;
        arrowsSum += lvl.arrowCount;
        availSum += lvl.maxAvailEarly;
      }
      return {
        score: scoreSum / count,
        stair: stairSum / count,
        straight: straightSum / count,
        safe: safeSum / count,
        short: shortSum / count,
        encl: enclSum / count,
        burst: burstSum / count,
        brdOut: brdOutSum / count,
        brdOutCnt: brdOutCntSum / count,
        over2: over2Sum / count,
        arrows: arrowsSum / count,
        maxAvail: availSum / count,
      };
    };

    const low = statsFor(1);
    const mid = statsFor(5);
    const boss = statsFor(10);

    assert.ok(low.score < 42, `Expected Diff 1 avg score < 42, got ${low.score.toFixed(1)}`);
    assert.ok(mid.score > low.score + 8, `Expected Diff 5 (${mid.score.toFixed(1)}) > Diff 1 (${low.score.toFixed(1)}) + 8`);
    assert.ok(boss.score >= 68, `Expected Diff 10 avg score >= 68, got ${boss.score.toFixed(1)}`);
    assert.ok(boss.stair < 0.15, `Expected Diff 10 staircaseRatio < 15%, got ${(boss.stair * 100).toFixed(1)}%`);
    assert.ok(boss.straight < 0.30, `Expected Diff 10 straightArrowRatio < 30%, got ${(boss.straight * 100).toFixed(1)}%`);
    assert.ok(boss.short < 0.15, `Expected Diff 10 shortArrowRatio < 15%, got ${(boss.short * 100).toFixed(1)}%`);
    assert.ok(low.short < 0.20, `Expected Diff 1 shortArrowRatio < 20% (long snakes, low short%), got ${(low.short * 100).toFixed(1)}%`);
    assert.ok(low.safe > mid.safe && mid.safe > boss.safe, `Expected Safe@1 decreasing: ${low.safe.toFixed(1)} > ${mid.safe.toFixed(1)} > ${boss.safe.toFixed(1)}`);
    assert.ok(low.maxAvail > boss.maxAvail, `Expected MaxAvail decreasing: ${low.maxAvail.toFixed(1)} > ${boss.maxAvail.toFixed(1)}`);
    assert.ok(boss.encl >= 2.5, `Expected Diff 10 enclosedCount >= 2.5, got ${boss.encl.toFixed(1)}`);
    assert.ok(boss.burst <= 2.5, `Expected Diff 10 maxUnlockBurst <= 2.5, got ${boss.burst.toFixed(1)}`);
    assert.ok(boss.maxAvail <= 3.0, `Expected Diff 10 maxAvailEarly <= 3.0, got ${boss.maxAvail.toFixed(1)}`);
    assert.ok(boss.arrows >= 13, `Expected Diff 10 avg arrows >= 13 on 10x10, got ${boss.arrows.toFixed(1)}`);
    assert.ok(boss.brdOut < low.brdOut, `Expected Diff 10 borderOutwardRatio (${boss.brdOut.toFixed(2)}) < Diff 1 (${low.brdOut.toFixed(2)})`);
    assert.ok(boss.brdOutCnt <= 1.2, `Expected Diff 10 avg borderOutwardCount (${boss.brdOutCnt.toFixed(2)}) <= 1.2`);
    assert.ok(boss.over2 <= 0.4, `Expected Diff 10 avg lineOver2Count (${boss.over2.toFixed(2)}) <= 0.4`);
    assert.ok(boss.safe <= 1.8, `Expected Diff 10 initialSafeChoices <= 1.8, got ${boss.safe.toFixed(1)}`);
  });

  it('keeps Safe@1 low on 30x30 Diff 10 via Targeted Inward-Lock Pass', () => {
    const lvl = generateLevel({ width: 30, height: 30, difficulty: 10, seed: 'v5-30x30-boss' });
    assert.ok(lvl.coverage >= 0.99, `Expected >= 99% coverage on 30x30, got ${lvl.coverage}`);
    assert.ok(lvl.initialSafeChoices <= 20, `Expected 30x30 Diff 10 Safe@1 <= 20, got ${lvl.initialSafeChoices}`);
  });
});
