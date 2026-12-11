export const DIRECTIONS = ['UP', 'RIGHT', 'DOWN', 'LEFT'];

export const DIR_INDEX = {
  UP: 0,
  RIGHT: 1,
  DOWN: 2,
  LEFT: 3,
};

export const DIR_DX = [0, 1, 0, -1];
export const DIR_DY = [-1, 0, 1, 0];

export const DIR_VECTORS = {
  UP: { dx: 0, dy: -1 },
  RIGHT: { dx: 1, dy: 0 },
  DOWN: { dx: 0, dy: 1 },
  LEFT: { dx: -1, dy: 0 },
};

export const OPPOSITE_DIR = {
  UP: 'DOWN',
  RIGHT: 'LEFT',
  DOWN: 'UP',
  LEFT: 'RIGHT',
};

export const OPPOSITE_DIR_INDEX = [2, 3, 0, 1];

export function vectorToDirection(dx, dy) {
  if (dx === 0 && dy === -1) return 'UP';
  if (dx === 1 && dy === 0) return 'RIGHT';
  if (dx === 0 && dy === 1) return 'DOWN';
  if (dx === -1 && dy === 0) return 'LEFT';
  return null;
}

export function createArrow(id, path, direction = null, allowSingleCell = false) {
  if (!Array.isArray(path) || path.length < (allowSingleCell ? 1 : 2)) {
    throw new Error(`Arrow ${id} must have at least ${allowSingleCell ? 1 : 2} cells`);
  }
  const head = path[path.length - 1];
  const tail = path[0];
  let resolvedDirection = direction;

  if (path.length >= 2) {
    const prev = path[path.length - 2];
    const implied = vectorToDirection(head.x - prev.x, head.y - prev.y);
    if (!implied) {
      throw new Error(`Arrow ${id} has non-orthogonal neck segment`);
    }
    if (resolvedDirection && resolvedDirection !== implied) {
      throw new Error(
        `Arrow ${id} direction (${resolvedDirection}) disagrees with head-neck vector (${implied})`
      );
    }
    resolvedDirection = implied;
  } else if (!DIR_VECTORS[resolvedDirection]) {
    throw new Error(`Arrow ${id} of length 1 requires a valid direction`);
  }

  return {
    id,
    path: path.map((c) => ({ x: c.x, y: c.y })),
    head: { x: head.x, y: head.y },
    tail: { x: tail.x, y: tail.y },
    direction: resolvedDirection,
  };
}

/**
 * Returns Uint8Array(width * height) where 1 = active cell, 0 = masked/blocked cell.
 */
export function createGridMask(width, height, maskType = 'NONE') {
  const mask = new Uint8Array(width * height);
  mask.fill(1);

  if (!maskType || maskType === 'NONE') {
    return mask;
  }

  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  const rx = Math.max(1, width / 2);
  const ry = Math.max(1, height / 2);

  if (maskType === 'DIAMOND') {
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const dist = Math.abs(x - cx) / rx + Math.abs(y - cy) / ry;
        if (dist > 1.05) {
          mask[y * width + x] = 0;
        }
      }
    }
  } else if (maskType === 'CROSS') {
    const cutX = Math.max(1, Math.floor(width * 0.25));
    const cutY = Math.max(1, Math.floor(height * 0.25));
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const inCornerX = x < cutX || x >= width - cutX;
        const inCornerY = y < cutY || y >= height - cutY;
        if (inCornerX && inCornerY) {
          mask[y * width + x] = 0;
        }
      }
    }
  } else if (maskType === 'FRAME') {
    const padX = Math.max(2, Math.floor(width * 0.3));
    const padY = Math.max(2, Math.floor(height * 0.3));
    for (let y = padY; y < height - padY; y++) {
      for (let x = padX; x < width - padX; x++) {
        mask[y * width + x] = 0;
      }
    }
  }

  return mask;
}

export function countActiveCells(mask) {
  let count = 0;
  for (let i = 0; i < mask.length; i++) {
    if (mask[i] === 1) count++;
  }
  return count;
}

/**
 * Exports strictly minimal JSON: { width, height, arrows: [[{x, y}, ...], ...] }
 */
export function toMinimalJson(level) {
  return {
    width: level.width,
    height: level.height,
    arrows: level.arrows.map((a) => a.path.map((p) => ({ x: p.x, y: p.y }))),
  };
}
