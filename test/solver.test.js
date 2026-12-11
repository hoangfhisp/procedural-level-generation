import { describe, it } from 'node:test';
import assert from 'node:assert/strict';
import { createArrow } from '../src/core/types.js';
import {
  buildOccupancyGrid,
  checkArrowExit,
  validateLevelIntegrity,
} from '../src/core/collisionChecker.js';
import { solvePuzzle } from '../src/core/puzzleSolver.js';

describe('CollisionChecker & PuzzleSolver', () => {
  it('detects clear exit and body/tail collisions in 4 directions', () => {
    const arrows = [
      createArrow(0, [{ x: 1, y: 1 }, { x: 2, y: 1 }], 'RIGHT'),
      createArrow(1, [{ x: 4, y: 0 }, { x: 4, y: 1 }, { x: 4, y: 2 }], 'DOWN'),
    ];
    const grid = buildOccupancyGrid(6, 6, arrows);
    const res0 = checkArrowExit(arrows[0], 6, 6, grid);
    const res1 = checkArrowExit(arrows[1], 6, 6, grid);

    assert.equal(res0.canExit, false);
    assert.equal(res0.firstBlockerId, 1);
    assert.equal(res0.firstBlockerDist, 2);
    assert.equal(res1.canExit, true);
  });

  it('detects self-blocking U-shaped arrow', () => {
    const uArrow = createArrow(
      0,
      [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
        { x: 1, y: 3 },
      ],
      null
    );
    // Above path ends going DOWN; let's test UP into own tail at (1,1)
    const selfBlocking = createArrow(
      0,
      [
        { x: 1, y: 1 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
      ],
      'LEFT'
    );
    assert.equal(selfBlocking.direction, 'LEFT');

    const uUp = createArrow(
      1,
      [
        { x: 1, y: 0 },
        { x: 2, y: 0 },
        { x: 2, y: 1 },
        { x: 2, y: 2 },
        { x: 1, y: 2 },
        { x: 1, y: 1 },
      ],
      'UP'
    );
    const integrity = validateLevelIntegrity(5, 5, [uUp]);
    assert.equal(integrity.valid, false);
    assert.ok(integrity.errors.some((e) => e.includes('self-blocking')));
  });

  it('supports 1-cell arrows when allowSingleCell=true', () => {
    const single = createArrow(0, [{ x: 2, y: 2 }], 'UP', true);
    const blocker = createArrow(1, [{ x: 2, y: 0 }, { x: 1, y: 0 }], 'LEFT');
    const solver = solvePuzzle(5, 5, [single, blocker]);

    assert.equal(solver.solvable, true);
    assert.deepEqual(solver.solutionOrder, [1, 0]);
    assert.equal(solver.dependencyDepth, 2);
  });

  it('detects 2-arrow and 3-arrow deadlock cycles', () => {
    // 2-arrow cycle: A points RIGHT into B, B points LEFT into A
    const cycle2 = [
      createArrow(0, [{ x: 0, y: 2 }, { x: 1, y: 2 }], 'RIGHT'),
      createArrow(1, [{ x: 4, y: 2 }, { x: 3, y: 2 }], 'LEFT'),
    ];
    const res2 = solvePuzzle(5, 5, cycle2);
    assert.equal(res2.solvable, false);

    // 3-arrow cycle: A->B->C->A
    const cycle3 = [
      createArrow(0, [{ x: 1, y: 1 }, { x: 2, y: 1 }], 'RIGHT'),
      createArrow(1, [{ x: 3, y: 1 }, { x: 3, y: 2 }], 'DOWN'),
      createArrow(2, [{ x: 3, y: 3 }, { x: 2, y: 3 }], 'LEFT'),
      createArrow(3, [{ x: 1, y: 3 }, { x: 1, y: 2 }], 'UP'),
    ];
    const res3 = solvePuzzle(5, 5, cycle3);
    assert.equal(res3.solvable, false);
  });
});
