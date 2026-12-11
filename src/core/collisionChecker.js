import { DIR_VECTORS, vectorToDirection } from './types.js';

/**
 * Builds a 1D Int16Array(width * height) occupancy grid:
 *   -1 = empty active cell
 *   -2 = masked/disabled cell
 *   >=0 = arrow.id occupying the cell
 */
export function buildOccupancyGrid(width, height, arrows, mask = null) {
  const grid = new Int16Array(width * height);
  grid.fill(-1);

  if (mask) {
    for (let i = 0; i < grid.length; i++) {
      if (mask[i] === 0) grid[i] = -2;
    }
  }

  for (let i = 0; i < arrows.length; i++) {
    const arrow = arrows[i];
    for (let j = 0; j < arrow.path.length; j++) {
      const { x, y } = arrow.path[j];
      if (x >= 0 && x < width && y >= 0 && y < height) {
        grid[y * width + x] = arrow.id;
      }
    }
  }

  return grid;
}

/**
 * Traces a straight ray from arrow.head in arrow.direction to the board edge.
 * Any occupied cell (including self-blocking or any part of another arrow) is detected.
 */
export function checkArrowExit(arrow, width, height, grid) {
  const vec = DIR_VECTORS[arrow.direction];
  if (!vec) {
    throw new Error(`Invalid direction "${arrow.direction}" on arrow ${arrow.id}`);
  }

  let cx = arrow.head.x + vec.dx;
  let cy = arrow.head.y + vec.dy;
  let dist = 1;
  let selfBlocked = false;
  let firstBlockerId = null;
  let firstBlockerDist = null;
  let rayCellsCount = 0;
  const blockerIds = new Set();

  while (cx >= 0 && cx < width && cy >= 0 && cy < height) {
    rayCellsCount++;
    const occupant = grid[cy * width + cx];
    if (occupant >= 0) {
      if (occupant === arrow.id) {
        selfBlocked = true;
      } else {
        blockerIds.add(occupant);
        if (firstBlockerId === null) {
          firstBlockerId = occupant;
          firstBlockerDist = dist;
        }
      }
    }
    cx += vec.dx;
    cy += vec.dy;
    dist++;
  }

  return {
    canExit: !selfBlocked && blockerIds.size === 0,
    selfBlocked,
    firstBlockerId,
    firstBlockerDist,
    blockerIds,
    rayCellsCount,
  };
}

/**
 * Validates structural and geometric integrity of a generated or loaded level.
 */
export function validateLevelIntegrity(width, height, arrows, mask = null) {
  const errors = [];
  const seenIds = new Set();
  const occupied = new Map();

  for (let i = 0; i < arrows.length; i++) {
    const arrow = arrows[i];
    if (seenIds.has(arrow.id)) {
      errors.push(`Duplicate arrow id: ${arrow.id}`);
    }
    seenIds.add(arrow.id);

    if (!arrow.path || arrow.path.length < 1) {
      errors.push(`Arrow ${arrow.id} has empty path`);
      continue;
    }

    for (let j = 0; j < arrow.path.length; j++) {
      const cell = arrow.path[j];
      if (
        cell.x < 0 ||
        cell.x >= width ||
        cell.y < 0 ||
        cell.y >= height ||
        !Number.isInteger(cell.x) ||
        !Number.isInteger(cell.y)
      ) {
        errors.push(`Arrow ${arrow.id} cell (${cell.x},${cell.y}) out of bounds`);
        continue;
      }

      const idx = cell.y * width + cell.x;
      if (mask && mask[idx] === 0) {
        errors.push(`Arrow ${arrow.id} cell (${cell.x},${cell.y}) is on a masked cell`);
      }

      if (occupied.has(idx)) {
        errors.push(
          `Cell (${cell.x},${cell.y}) overlap between arrow ${occupied.get(idx)} and ${arrow.id}`
        );
      } else {
        occupied.set(idx, arrow.id);
      }

      if (j > 0) {
        const prev = arrow.path[j - 1];
        const manhattan = Math.abs(cell.x - prev.x) + Math.abs(cell.y - prev.y);
        if (manhattan !== 1) {
          errors.push(`Arrow ${arrow.id} has non-adjacent segment at index ${j}`);
        }
      }
    }

    if (arrow.path.length >= 2) {
      const head = arrow.path[arrow.path.length - 1];
      const neck = arrow.path[arrow.path.length - 2];
      const implied = vectorToDirection(head.x - neck.x, head.y - neck.y);
      if (implied !== arrow.direction) {
        errors.push(
          `Arrow ${arrow.id} direction ${arrow.direction} != head-neck vector ${implied}`
        );
      }
    }
  }

  if (errors.length === 0) {
    const grid = buildOccupancyGrid(width, height, arrows, mask);
    for (let i = 0; i < arrows.length; i++) {
      const res = checkArrowExit(arrows[i], width, height, grid);
      if (res.selfBlocked) {
        errors.push(`Arrow ${arrows[i].id} is self-blocking`);
      }
    }
  }

  return {
    valid: errors.length === 0,
    errors,
  };
}
