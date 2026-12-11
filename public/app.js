const widthInput = document.getElementById('width');
const heightInput = document.getElementById('height');
const difficultyInput = document.getElementById('difficulty');
const generateBtn = document.getElementById('generateBtn');
const autoSolveBtn = document.getElementById('autoSolveBtn');
const copyBtn = document.getElementById('copyBtn');
const jsonOutput = document.getElementById('jsonOutput');
const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');

const PALETTE = [
  '#38bdf8', '#fb7185', '#34d399', '#fbbf24', '#a78bfa',
  '#f472b6', '#2dd4bf', '#fb923c', '#60a5fa', '#c084fc',
];

let boardWidth = 8;
let boardHeight = 8;
let cellSize = 60;
let activeArrows = [];
let rafId = null;
let lastFrameTime = 0;
let autoSolving = false;
let autoSolveTimer = null;

function stopAnimations() {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  if (autoSolveTimer !== null) {
    clearTimeout(autoSolveTimer);
    autoSolveTimer = null;
  }
  autoSolving = false;
  autoSolveBtn.classList.remove('solving');
  autoSolveBtn.textContent = 'Tự giải';
}

function getArrowDir(path) {
  const head = path[path.length - 1];
  const neck = path[path.length - 2];
  return {
    dx: Math.sign(head.x - neck.x),
    dy: Math.sign(head.y - neck.y),
  };
}

function checkExitClient(targetArrow) {
  const occupied = new Map();
  for (const a of activeArrows) {
    if (a.id === targetArrow.id || a.state === 'exiting') continue;
    for (const pt of a.path) {
      occupied.set(`${pt.x},${pt.y}`, a.id);
    }
  }

  const head = targetArrow.path[targetArrow.path.length - 1];
  const { dx, dy } = getArrowDir(targetArrow.path);
  let cx = head.x + dx;
  let cy = head.y + dy;
  let dist = 1;

  while (cx >= 0 && cx < boardWidth && cy >= 0 && cy < boardHeight) {
    if (occupied.has(`${cx},${cy}`)) {
      return { blocked: true, dist };
    }
    cx += dx;
    cy += dy;
    dist++;
  }

  // Clear to edge: dist is steps to just outside board
  return { blocked: false, dist: dist + targetArrow.path.length + 1 };
}

function buildTrack(arrow, maxExtraSteps) {
  const { dx, dy } = getArrowDir(arrow.path);
  const head = arrow.path[arrow.path.length - 1];
  const track = arrow.path.map((p) => ({ x: p.x, y: p.y }));
  const steps = Math.max(2, Math.ceil(maxExtraSteps) + 2);
  for (let s = 1; s <= steps; s++) {
    track.push({ x: head.x + dx * s, y: head.y + dy * s });
  }
  return track;
}

function samplePointAt(track, s) {
  const clamped = Math.max(0, Math.min(track.length - 1, s));
  const idx = Math.floor(clamped);
  const frac = clamped - idx;
  if (idx >= track.length - 1) {
    const p = track[track.length - 1];
    return { x: p.x, y: p.y };
  }
  const p0 = track[idx];
  const p1 = track[idx + 1];
  return {
    x: p0.x + (p1.x - p0.x) * frac,
    y: p0.y + (p1.y - p0.y) * frac,
  };
}

function drawSlitherArrow(arrow) {
  const path = arrow.path;
  if (!path || path.length < 2) return;

  const shift = arrow.shift || 0;
  const bodyLen = path.length - 1;
  const track = buildTrack(arrow, shift + 2);

  const startS = shift;
  const endS = shift + bodyLen;

  const pts = [];
  pts.push(samplePointAt(track, startS));
  const firstInt = Math.floor(startS) + 1;
  const lastInt = Math.ceil(endS) - 1;
  for (let k = firstInt; k <= lastInt; k++) {
    if (k >= 0 && k < track.length) {
      pts.push({ x: track[k].x, y: track[k].y });
    }
  }
  const headPt = samplePointAt(track, endS);
  pts.push(headPt);

  const color = arrow.hitFlash > 0 ? '#ef4444' : arrow.color;
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(3, cellSize * 0.24);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  ctx.beginPath();
  ctx.moveTo((pts[0].x + 0.5) * cellSize, (pts[0].y + 0.5) * cellSize);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo((pts[i].x + 0.5) * cellSize, (pts[i].y + 0.5) * cellSize);
  }
  ctx.stroke();

  // Arrowhead tangent from previous point to headPt
  const prevPt = pts[pts.length - 2];
  const angle = Math.atan2(headPt.y - prevPt.y, headPt.x - prevPt.x);
  const hx = (headPt.x + 0.5) * cellSize;
  const hy = (headPt.y + 0.5) * cellSize;
  const headLen = Math.max(8, cellSize * 0.34);

  ctx.save();
  ctx.translate(hx, hy);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(headLen * 0.65, 0);
  ctx.lineTo(-headLen * 0.45, -headLen * 0.52);
  ctx.lineTo(-headLen * 0.45, headLen * 0.52);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // Dot-Grid
  const dotRadius = Math.max(2, cellSize * 0.075);
  ctx.fillStyle = '#334155';
  for (let y = 0; y < boardHeight; y++) {
    for (let x = 0; x < boardWidth; x++) {
      ctx.beginPath();
      ctx.arc((x + 0.5) * cellSize, (y + 0.5) * cellSize, dotRadius, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  for (const arrow of activeArrows) {
    drawSlitherArrow(arrow);
  }
}

function stepAnimation(now) {
  if (!lastFrameTime) lastFrameTime = now;
  const dt = Math.min(0.05, (now - lastFrameTime) / 1000);
  lastFrameTime = now;

  let anyAnimating = false;
  const remaining = [];

  for (const arrow of activeArrows) {
    if (arrow.hitFlash > 0) {
      arrow.hitFlash = Math.max(0, arrow.hitFlash - dt * 3.5);
    }

    if (arrow.state === 'exiting') {
      arrow.shift += dt * 20;
      if (arrow.shift < arrow.targetShift) {
        anyAnimating = true;
        remaining.push(arrow);
      }
    } else if (arrow.state === 'bouncing') {
      anyAnimating = true;
      if (arrow.bouncePhase === 'forward') {
        arrow.shift += dt * 14;
        if (arrow.shift >= arrow.targetShift) {
          arrow.shift = arrow.targetShift;
          arrow.bouncePhase = 'back';
          arrow.hitFlash = 1;
        }
      } else {
        arrow.shift -= dt * 14;
        if (arrow.shift <= 0) {
          arrow.shift = 0;
          arrow.state = 'idle';
        }
      }
      remaining.push(arrow);
    } else {
      remaining.push(arrow);
    }
  }

  activeArrows = remaining;
  render();

  if (anyAnimating) {
    rafId = requestAnimationFrame(stepAnimation);
  } else {
    rafId = null;
    lastFrameTime = 0;
  }
}

function ensureAnimating() {
  if (rafId === null) {
    lastFrameTime = 0;
    rafId = requestAnimationFrame(stepAnimation);
  }
}

function triggerArrow(arrow) {
  if (arrow.state !== 'idle') return;
  const check = checkExitClient(arrow);
  if (!check.blocked) {
    arrow.state = 'exiting';
    arrow.shift = 0;
    arrow.targetShift = check.dist;
  } else {
    arrow.state = 'bouncing';
    arrow.bouncePhase = 'forward';
    arrow.shift = 0;
    arrow.targetShift = Math.max(0.25, check.dist - 0.55);
  }
  ensureAnimating();
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  if (lenSq === 0) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * dx + (py - y1) * dy) / lenSq));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}

canvas.addEventListener('click', (e) => {
  if (autoSolving) return;
  const rect = canvas.getBoundingClientRect();
  const mx = (e.clientX - rect.left) * (canvas.width / rect.width);
  const my = (e.clientY - rect.top) * (canvas.height / rect.height);
  const threshold = Math.max(12, cellSize * 0.42);

  let bestArrow = null;
  let bestDist = Infinity;

  for (const arrow of activeArrows) {
    if (arrow.state !== 'idle') continue;
    for (let i = 0; i < arrow.path.length - 1; i++) {
      const p1 = arrow.path[i];
      const p2 = arrow.path[i + 1];
      const d = distToSegment(
        mx,
        my,
        (p1.x + 0.5) * cellSize,
        (p1.y + 0.5) * cellSize,
        (p2.x + 0.5) * cellSize,
        (p2.y + 0.5) * cellSize
      );
      if (d < bestDist) {
        bestDist = d;
        bestArrow = arrow;
      }
    }
  }

  if (bestArrow && bestDist <= threshold) {
    triggerArrow(bestArrow);
  }
});

function stepAutoSolve() {
  if (!autoSolving) return;
  const nextArrow = activeArrows.find(
    (a) => a.state === 'idle' && !checkExitClient(a).blocked
  );
  if (nextArrow) {
    triggerArrow(nextArrow);
    autoSolveTimer = setTimeout(stepAutoSolve, 120);
  } else if (activeArrows.some((a) => a.state !== 'idle')) {
    autoSolveTimer = setTimeout(stepAutoSolve, 80);
  } else {
    autoSolving = false;
    autoSolveBtn.classList.remove('solving');
    autoSolveBtn.textContent = 'Tự giải';
  }
}

autoSolveBtn.addEventListener('click', () => {
  if (autoSolving) {
    autoSolving = false;
    if (autoSolveTimer !== null) {
      clearTimeout(autoSolveTimer);
      autoSolveTimer = null;
    }
    autoSolveBtn.classList.remove('solving');
    autoSolveBtn.textContent = 'Tự giải';
    return;
  }
  if (activeArrows.length === 0) return;
  autoSolving = true;
  autoSolveBtn.classList.add('solving');
  autoSolveBtn.textContent = 'Dừng';
  stepAutoSolve();
});

function loadLevel(level) {
  stopAnimations();
  boardWidth = level.width;
  boardHeight = level.height;
  const maxCanvas = 520;
  const MIN_CELL = 18;
  cellSize = Math.max(MIN_CELL, Math.floor(Math.min(maxCanvas / boardWidth, maxCanvas / boardHeight)));
  canvas.width = boardWidth * cellSize;
  canvas.height = boardHeight * cellSize;

  activeArrows = (level.arrows || []).map((path, idx) => ({
    id: idx,
    path,
    color: PALETTE[idx % PALETTE.length],
    state: 'idle',
    shift: 0,
    targetShift: 0,
    bouncePhase: 'forward',
    hitFlash: 0,
  }));

  render();
}

async function generate() {
  const width = Math.max(3, Math.min(60, Number(widthInput.value) || 8));
  const height = Math.max(3, Math.min(60, Number(heightInput.value) || 8));
  const difficulty = Math.max(1, Math.min(10, Number(difficultyInput.value) || 5));
  widthInput.value = width;
  heightInput.value = height;
  difficultyInput.value = difficulty;

  const seed = `${Date.now()}-${Math.floor(Math.random() * 10000)}`;

  const res = await fetch(
    `/api/generate?width=${encodeURIComponent(width)}&height=${encodeURIComponent(height)}&difficulty=${encodeURIComponent(difficulty)}&seed=${encodeURIComponent(seed)}`
  );
  const data = await res.json();
  jsonOutput.value = JSON.stringify(data, null, 2);
  if (data.arrows) {
    loadLevel(data);
  }
}

generateBtn.addEventListener('click', generate);
copyBtn.addEventListener('click', async () => {
  await navigator.clipboard.writeText(jsonOutput.value);
  copyBtn.textContent = 'Copied!';
  setTimeout(() => {
    copyBtn.textContent = 'Copy JSON';
  }, 1200);
});

generate();
