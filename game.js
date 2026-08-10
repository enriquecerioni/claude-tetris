'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
  '#90a4ae', // Tuerca - gris acero
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // Tuerca (nut)
];

const LINE_SCORES = [0, 100, 300, 500, 800];

const SKIN_PALETTES = {
  retro: COLORS,
  neon: [null, '#00fff2', '#faff00', '#ff00e6', '#00ff66', '#ff2d55', '#4d6bff', '#ff9500', '#ffffff'],
  pastel: [null, '#a8dadc', '#ffe8a3', '#d8bfd8', '#b5ead7', '#ffb7b2', '#c7ceea', '#ffdac1', '#e2d6f3'],
  pixelart: COLORS,
};

let currentSkin = 'retro';
let skinColors = SKIN_PALETTES.retro;

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const themeToggle = document.getElementById('theme-toggle');
const gameoverBox = document.getElementById('gameover-box');
const pauseBox = document.getElementById('pause-box');
const pauseMenuView = document.getElementById('pause-menu-view');
const pauseControlsView = document.getElementById('pause-controls-view');
const resumeBtn = document.getElementById('resume-btn');
const pauseRestartBtn = document.getElementById('pause-restart-btn');
const showControlsBtn = document.getElementById('show-controls-btn');
const backToMenuBtn = document.getElementById('back-to-menu-btn');
const startLevelSelect = document.getElementById('start-level');
const nameEntry = document.getElementById('name-entry');
const playerNameInput = document.getElementById('player-name');
const saveRecordBtn = document.getElementById('save-record-btn');
const recordsList = document.getElementById('records-list');
const recordsBox = document.querySelector('.records-box');
const bestComboEl = document.getElementById('best-combo');
const bestLinesEl = document.getElementById('best-lines');
const resetRecordsBtn = document.getElementById('reset-records-btn');
const skinSelect = document.getElementById('skin-select');

const RECORDS_KEY = 'tetris-records';
const STATS_KEY = 'tetris-stats';

let board, current, next, score, lines, level, paused, gameOver, started, lastTime, dropAccum, dropInterval, animId;
let comboCount = 0;
let pendingRecordScore = null;
let records = [];
let stats = { bestCombo: 0, bestLines: 0 };

function loadRecords() {
  try {
    const parsed = JSON.parse(localStorage.getItem(RECORDS_KEY));
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function saveRecords() {
  localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
}

function loadStats() {
  try {
    const parsed = JSON.parse(localStorage.getItem(STATS_KEY));
    return Object.assign({ bestCombo: 0, bestLines: 0 }, parsed);
  } catch {
    return { bestCombo: 0, bestLines: 0 };
  }
}

function saveStats() {
  localStorage.setItem(STATS_KEY, JSON.stringify(stats));
}

function qualifiesForTop(scoreValue) {
  return records.length < 5 || scoreValue > records[records.length - 1].score;
}

function renderRecords(highlightScore) {
  recordsList.innerHTML = '';
  if (records.length === 0) {
    const li = document.createElement('li');
    li.className = 'empty';
    li.textContent = 'Sin records aún';
    recordsList.appendChild(li);
    return;
  }
  let highlighted = false;
  records.forEach(r => {
    const li = document.createElement('li');
    const nameSpan = document.createElement('span');
    nameSpan.textContent = r.name;
    const scoreSpan = document.createElement('span');
    scoreSpan.textContent = r.score.toLocaleString();
    li.appendChild(nameSpan);
    li.appendChild(scoreSpan);
    if (!highlighted && highlightScore != null && r.score === highlightScore) {
      li.classList.add('highlight');
      highlighted = true;
    }
    recordsList.appendChild(li);
  });
}

function renderStats() {
  bestComboEl.textContent = stats.bestCombo;
  bestLinesEl.textContent = stats.bestLines;
}

function addRecord(name, scoreValue) {
  records.push({ name: name || 'Jugador', score: scoreValue });
  records.sort((a, b) => b.score - a.score);
  records = records.slice(0, 5);
  saveRecords();
  renderRecords(scoreValue);
}

function applyTheme(isLight) {
  document.documentElement.classList.toggle('light', isLight);
  themeToggle.checked = isLight;
}

function applySkin(skin, { redraw = true } = {}) {
  currentSkin = SKIN_PALETTES[skin] ? skin : 'retro';
  skinColors = SKIN_PALETTES[currentSkin];
  document.documentElement.dataset.skin = currentSkin;
  skinSelect.value = currentSkin;
  if (redraw) {
    draw();
    drawNext();
  }
}

function gridLineColor() {
  return getComputedStyle(document.documentElement).getPropertyValue('--grid-line').trim();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.floor(Math.random() * 8) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
  updateComboStats(cleared);
}

function updateComboStats(cleared) {
  let changed = false;
  if (cleared > 0) {
    comboCount++;
    if (comboCount > stats.bestCombo) { stats.bestCombo = comboCount; changed = true; }
    if (cleared > stats.bestLines) { stats.bestLines = cleared; changed = true; }
  } else {
    comboCount = 0;
  }
  if (changed) {
    saveStats();
    renderStats();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  clearLines();
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlockRetro(context, x, y, colorIndex, size, alpha) {
  const color = skinColors[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawBlockNeon(context, x, y, colorIndex, size, alpha) {
  const color = skinColors[colorIndex];
  context.save();
  context.globalAlpha = alpha ?? 1;
  context.shadowBlur = 14;
  context.shadowColor = color;
  context.fillStyle = color;
  context.fillRect(x * size + 3, y * size + 3, size - 6, size - 6);
  context.shadowBlur = 0;
  context.strokeStyle = color;
  context.lineWidth = 1;
  context.strokeRect(x * size + 3.5, y * size + 3.5, size - 7, size - 7);
  context.restore();
}

function drawBlockPastel(context, x, y, colorIndex, size, alpha) {
  const color = skinColors[colorIndex];
  const bx = x * size + 2, by = y * size + 2, bw = size - 4, bh = size - 4, r = 6;
  context.save();
  context.globalAlpha = alpha ?? 1;
  context.beginPath();
  if (context.roundRect) {
    context.roundRect(bx, by, bw, bh, r);
  } else {
    context.moveTo(bx + r, by);
    context.arcTo(bx + bw, by, bx + bw, by + bh, r);
    context.arcTo(bx + bw, by + bh, bx, by + bh, r);
    context.arcTo(bx, by + bh, bx, by, r);
    context.arcTo(bx, by, bx + bw, by, r);
    context.closePath();
  }
  context.fillStyle = color;
  context.fill();
  context.restore();
}

function drawBlockPixel(context, x, y, colorIndex, size, alpha) {
  const color = skinColors[colorIndex];
  const bx = x * size + 1, by = y * size + 1, bw = size - 2, bh = size - 2;
  context.save();
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(bx, by, bw, bh);
  const px = Math.max(2, Math.floor(size / 6));
  for (let ry = 0; ry * px < bh; ry++) {
    for (let rx = 0; rx * px < bw; rx++) {
      context.fillStyle = (rx + ry) % 2 === 0 ? 'rgba(0,0,0,0.14)' : 'rgba(255,255,255,0.10)';
      const w = Math.min(px, bw - rx * px);
      const h = Math.min(px, bh - ry * px);
      context.fillRect(bx + rx * px, by + ry * px, w, h);
    }
  }
  context.strokeStyle = 'rgba(0,0,0,0.35)';
  context.lineWidth = 1;
  context.strokeRect(bx + 0.5, by + 0.5, bw - 1, bh - 1);
  context.restore();
}

const SKIN_DRAWERS = {
  retro: drawBlockRetro,
  neon: drawBlockNeon,
  pastel: drawBlockPastel,
  pixelart: drawBlockPixel,
};

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  SKIN_DRAWERS[currentSkin](context, x, y, colorIndex, size, alpha);
}

function drawGrid() {
  ctx.strokeStyle = gridLineColor();
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  gameoverBox.classList.remove('hidden');
  pauseBox.classList.add('hidden');
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  restartBtn.textContent = 'Reiniciar';
  recordsBox.classList.remove('hidden');
  if (qualifiesForTop(score)) {
    pendingRecordScore = score;
    playerNameInput.value = '';
    nameEntry.classList.remove('hidden');
    renderRecords();
  } else {
    pendingRecordScore = null;
    nameEntry.classList.add('hidden');
    renderRecords();
  }
  overlay.classList.remove('hidden');
}

function showPauseMenu() {
  pauseMenuView.classList.remove('hidden');
  pauseControlsView.classList.add('hidden');
}

function togglePause() {
  if (gameOver || !started) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    gameoverBox.classList.add('hidden');
    pauseBox.classList.remove('hidden');
    showPauseMenu();
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  if (gameOver || paused) return;
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  started = true;
  board = createBoard();
  score = 0;
  lines = 0;
  level = parseInt(startLevelSelect.value, 10) || 1;
  paused = false;
  gameOver = false;
  comboCount = 0;
  pendingRecordScore = null;
  dropInterval = Math.max(100, 1000 - (level - 1) * 90);
  dropAccum = 0;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

function showStartScreen() {
  started = false;
  paused = false;
  gameOver = false;
  overlayTitle.textContent = 'TETRIS';
  overlayScore.textContent = '';
  restartBtn.textContent = 'Jugar';
  nameEntry.classList.add('hidden');
  recordsBox.classList.remove('hidden');
  renderRecords();
  renderStats();
  overlay.classList.remove('hidden');
}

document.addEventListener('keydown', e => {
  if (!started) return;
  if (e.code === 'KeyP' || e.code === 'Escape') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', init);

resumeBtn.addEventListener('click', togglePause);

pauseRestartBtn.addEventListener('click', () => {
  init();
});

showControlsBtn.addEventListener('click', () => {
  pauseMenuView.classList.add('hidden');
  pauseControlsView.classList.remove('hidden');
});

backToMenuBtn.addEventListener('click', showPauseMenu);

startLevelSelect.addEventListener('change', () => {
  localStorage.setItem('startLevel', startLevelSelect.value);
});

saveRecordBtn.addEventListener('click', () => {
  if (pendingRecordScore == null) return;
  addRecord(playerNameInput.value.trim(), pendingRecordScore);
  pendingRecordScore = null;
  nameEntry.classList.add('hidden');
});

playerNameInput.addEventListener('keydown', e => {
  if (e.code === 'Enter') saveRecordBtn.click();
});

resetRecordsBtn.addEventListener('click', () => {
  if (!confirm('¿Resetear todos los records?')) return;
  records = [];
  stats = { bestCombo: 0, bestLines: 0 };
  saveRecords();
  saveStats();
  renderRecords();
  renderStats();
});

themeToggle.addEventListener('change', () => {
  const isLight = themeToggle.checked;
  applyTheme(isLight);
  localStorage.setItem('theme', isLight ? 'light' : 'dark');
  draw();
  drawNext();
});

skinSelect.addEventListener('change', () => {
  applySkin(skinSelect.value);
  localStorage.setItem('skin', currentSkin);
});

applyTheme(localStorage.getItem('theme') === 'light');
applySkin(localStorage.getItem('skin') || 'retro', { redraw: false });
const savedStartLevel = localStorage.getItem('startLevel');
if (savedStartLevel) startLevelSelect.value = savedStartLevel;
records = loadRecords();
stats = loadStats();
showStartScreen();
