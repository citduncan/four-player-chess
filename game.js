const SIZE = 14;
const teams = ["red", "blue", "yellow", "green"];
const labels = { red: "Red", blue: "Blue", yellow: "Yellow", green: "Green" };
const colors = { red: "#df4b45", blue: "#4e77c8", yellow: "#e5ad35", green: "#49a66f" };
const glyphs = {
  king: { red: "♚", blue: "♚", yellow: "♚", green: "♚" },
  queen: "♛",
  rook: "♜",
  bishop: "♝",
  knight: "♞",
  pawn: "♟"
};

let board = [];
let currentTeam = 0;
let selected = null;
let validMoves = [];
let history = [];
let eliminated = new Set();
let captured = [];
let lastMove = null;
let botTimer = null;
let gameMode = "bots";
const botDelay = 650;

const boardEl = document.getElementById("board");
const playersEl = document.getElementById("playersLeft");
const turnEl = document.getElementById("turnIndicator");
const statusEl = document.getElementById("gameStatus");
const capturedEl = document.getElementById("captured");
const toastEl = document.getElementById("toast");

function isValidSquare(x, y) {
  if (x < 0 || x >= SIZE || y < 0 || y >= SIZE) return false;
  return !((x < 3 && y < 3) || (x > 10 && y < 3) ||
            (x < 3 && y > 10) || (x > 10 && y > 10));
}

function key(x, y) { return y * SIZE + x; }

function setupGame() {
  clearTimeout(botTimer);
  board = Array(SIZE * SIZE).fill(null);
  currentTeam = 0;
  selected = null;
  validMoves = [];
  history = [];
  eliminated = new Set();
  captured = [];
  lastMove = null;

  const back = ["rook", "knight", "bishop", "queen", "king", "bishop", "knight", "rook"];

  // Red at the bottom
  back.forEach((type, i) => board[key(3 + i, 13)] = { team: "red", type, moved: false });
  for (let i = 0; i < 8; i++) board[key(3 + i, 12)] = { team: "red", type: "pawn", moved: false };

  // Yellow at the top
  back.forEach((type, i) => board[key(3 + i, 0)] = { team: "yellow", type, moved: false });
  for (let i = 0; i < 8; i++) board[key(3 + i, 1)] = { team: "yellow", type: "pawn", moved: false };

  // Blue on the left
  back.forEach((type, i) => board[key(0, 3 + i)] = { team: "blue", type, moved: false });
  for (let i = 0; i < 8; i++) board[key(1, 3 + i)] = { team: "blue", type: "pawn", moved: false };

  // Green on the right
  back.forEach((type, i) => board[key(13, 3 + i)] = { team: "green", type, moved: false });
  for (let i = 0; i < 8; i++) board[key(12, 3 + i)] = { team: "green", type: "pawn", moved: false };

  render();
  scheduleBotTurn();
}

function pieceGlyph(piece) {
  if (piece.type === "king") return glyphs.king[piece.team];
  return glyphs[piece.type];
}

function render() {
  boardEl.innerHTML = "";
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const sq = document.createElement("button");
      sq.type = "button";
      sq.className = "square";
      const k = key(x, y);

      if (!isValidSquare(x, y)) {
        sq.classList.add("invalid");
      } else {
        sq.classList.add((x + y) % 2 ? "dark" : "light");
        if (selected && selected.x === x && selected.y === y) sq.classList.add("selected");
        if (lastMove && lastMove.from === k) sq.classList.add("last-from");
        if (lastMove && lastMove.to === k) sq.classList.add("last-to");

        const move = validMoves.find(m => m.x === x && m.y === y);
        if (move) sq.classList.add(move.capture ? "capture" : "valid");

        sq.dataset.x = x;
        sq.dataset.y = y;
        sq.addEventListener("click", () => clickSquare(x, y));
      }

      const piece = board[k];
      if (piece) {
        const span = document.createElement("span");
        span.className = "piece";
        span.dataset.team = piece.team;
        span.textContent = pieceGlyph(piece);
        sq.appendChild(span);
      }
      boardEl.appendChild(sq);
    }
  }
  renderSidebar();
}

function renderSidebar() {
  playersEl.innerHTML = "";
  teams.forEach((team, i) => {
    const count = board.filter(p => p && p.team === team).length;
    const card = document.createElement("div");
    card.className = "player-card";
    card.style.setProperty("--player", colors[team]);
    if (i === currentTeam) card.classList.add("active");
    if (eliminated.has(team)) card.classList.add("eliminated");
    card.innerHTML = `
      <div class="player-token">${i + 1}</div>
      <div>
        <div class="player-name">${labels[team]}</div>
        <div class="player-score">${eliminated.has(team) ? "Eliminated" : count + " pieces"}</div>
      </div>`;
    playersEl.appendChild(card);
  });

  const team = teams[currentTeam];
  turnEl.style.setProperty("--turn", colors[team]);
  turnEl.innerHTML = `<span class="turn-dot"></span><span>${eliminated.has(team) ? "Next player" : labels[team] + " to move"}</span>`;
  statusEl.textContent = eliminated.size === 3 ? labels[team] + " wins!" : labels[team] + " to move";
  capturedEl.innerHTML = captured.map(p => `<span style="color:${colors[p.team]}">${pieceGlyph(p)}</span>`).join("");
  const undoBtn = document.getElementById("undoBtn");
  undoBtn.disabled = history.length === 0;
  undoBtn.title = gameMode === "bots" ? "Undo your last turn" : "Undo last move";
}

function clickSquare(x, y) {
  if (eliminated.size === 3) return;
  const k = key(x, y);
  const piece = board[k];
  const team = teams[currentTeam];
  if (gameMode === "bots" && team !== "red") return;

  if (selected) {
    const move = validMoves.find(m => m.x === x && m.y === y);
    if (move) {
      makeMove(selected.x, selected.y, x, y);
      return;
    }
  }

  if (piece && piece.team === team) {
    selected = { x, y };
    validMoves = getMoves(x, y, piece);
  } else {
    selected = null;
    validMoves = [];
  }
  render();
}

function cloneBoard() {
  return board.map(p => p ? { ...p } : null);
}

function makeMove(fromX, fromY, toX, toY) {
  const fromK = key(fromX, fromY);
  const toK = key(toX, toY);
  const piece = board[fromK];
  const target = board[toK];

  history.push({
    board: cloneBoard(),
    currentTeam,
    eliminated: new Set(eliminated),
    captured: [...captured],
    lastMove
  });

  if (target) {
    captured.push(target);
    if (target.type === "king") eliminateTeam(target.team);
  }

  board[toK] = { ...piece, moved: true };
  board[fromK] = null;
  lastMove = { from: fromK, to: toK };

  // Automatic queen promotion
  const promotes =
    (piece.team === "red" && toY === 0) ||
    (piece.team === "yellow" && toY === 13) ||
    (piece.team === "blue" && toX === 13) ||
    (piece.team === "green" && toX === 0);
  if (piece.type === "pawn" && promotes) board[toK].type = "queen";

  selected = null;
  validMoves = [];
  advanceTurn();
  render();
  scheduleBotTurn();

  if (target) showToast(`${labels[piece.team]} captured ${labels[target.team]} ${target.type}`);
}

function eliminateTeam(team) {
  eliminated.add(team);
  for (let i = 0; i < board.length; i++) {
    if (board[i] && board[i].team === team) board[i] = null;
  }
}

function advanceTurn() {
  do {
    currentTeam = (currentTeam + 1) % teams.length;
  } while (eliminated.has(teams[currentTeam]));
}

function getMoves(x, y, piece) {
  const moves = [];
  const add = (nx, ny, captureOnly = false, emptyOnly = false) => {
    if (!isValidSquare(nx, ny)) return false;
    const target = board[key(nx, ny)];
    if (target) {
      if (!emptyOnly && target.team !== piece.team) moves.push({ x: nx, y: ny, capture: true });
      return false;
    }
    if (!captureOnly) moves.push({ x: nx, y: ny, capture: false });
    return true;
  };

  if (piece.type === "pawn") {
    let dx = 0, dy = 0;
    let startY = 12, startX = 0;
    if (piece.team === "yellow") { dy = 1; startY = 1; }
    if (piece.team === "red") { dy = -1; }
    if (piece.team === "blue") { dx = 1; startX = 1; startY = -1; }
    if (piece.team === "green") { dx = -1; startX = 12; startY = -1; }

    const forwardX = x + dx, forwardY = y + dy;
    if (isValidSquare(forwardX, forwardY) && !board[key(forwardX, forwardY)]) {
      moves.push({ x: forwardX, y: forwardY, capture: false });
      const start = piece.team === "blue" ? x === startX : piece.team === "green" ? x === startX : y === startY;
      if (start) {
        const twoX = x + dx * 2, twoY = y + dy * 2;
        if (isValidSquare(twoX, twoY) && !board[key(twoX, twoY)]) {
          moves.push({ x: twoX, y: twoY, capture: false });
        }
      }
    }

    for (const side of [-1, 1]) {
      const cx = dx === 0 ? x + side : x + dx;
      const cy = dy === 0 ? y + side : y + dy;
      if (isValidSquare(cx, cy)) {
        const target = board[key(cx, cy)];
        if (target && target.team !== piece.team) moves.push({ x: cx, y: cy, capture: true });
      }
    }
  }

  if (piece.type === "knight") {
    for (const [dx, dy] of [[1,2],[2,1],[2,-1],[1,-2],[-1,-2],[-2,-1],[-2,1],[-1,2]]) add(x + dx, y + dy);
  }

  if (piece.type === "king" || piece.type === "queen") {
    for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
      if (dx || dy) add(x + dx, y + dy);
    }
  }

  if (piece.type === "rook" || piece.type === "queen") {
    for (const [dx, dy] of [[1,0],[-1,0],[0,1],[0,-1]]) {
      let nx = x + dx, ny = y + dy;
      while (isValidSquare(nx, ny)) {
        if (!add(nx, ny)) break;
        nx += dx; ny += dy;
      }
    }
  }

  if (piece.type === "bishop" || piece.type === "queen") {
    for (const [dx, dy] of [[1,1],[1,-1],[-1,1],[-1,-1]]) {
      let nx = x + dx, ny = y + dy;
      while (isValidSquare(nx, ny)) {
        if (!add(nx, ny)) break;
        nx += dx; ny += dy;
      }
    }
  }

  return moves;
}

function scheduleBotTurn() {
  clearTimeout(botTimer);
  const team = teams[currentTeam];
  if (gameMode === "local" || team === "red" || eliminated.has(team) || eliminated.size === 3) return;

  botTimer = setTimeout(playBotMove, botDelay);
}

function playBotMove() {
  const team = teams[currentTeam];
  if (gameMode === "local" || team === "red" || eliminated.has(team) || eliminated.size === 3) return;

  const choices = [];
  const values = { pawn: 1, knight: 3, bishop: 3, rook: 5, queen: 9, king: 100 };

  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const piece = board[key(x, y)];
      if (!piece || piece.team !== team) continue;
      const moves = getMoves(x, y, piece);
      for (const move of moves) {
        const target = board[key(move.x, move.y)];
        let score = Math.random() * 2;
        if (target) score += values[target.type] * 10 + (target.type === "king" ? 100 : 0);
        if (piece.type === "pawn") score += (team === "red" ? SIZE - 1 - y : team === "yellow" ? y : team === "blue" ? x : SIZE - 1 - x);
        choices.push({ fromX: x, fromY: y, toX: move.x, toY: move.y, score });
      }
    }
  }

  if (!choices.length) {
    advanceTurn();
    render();
    scheduleBotTurn();
    return;
  }

  choices.sort((a, b) => b.score - a.score);
  const topPool = choices.slice(0, Math.min(5, choices.length));
  const move = topPool[Math.floor(Math.random() * topPool.length)];
  makeMove(move.fromX, move.fromY, move.toX, move.toY);
}

function showToast(message) {
  toastEl.textContent = message;
  toastEl.classList.add("show");
  clearTimeout(showToast.timer);
  showToast.timer = setTimeout(() => toastEl.classList.remove("show"), 1800);
}

document.getElementById("resetBtn").addEventListener("click", setupGame);
document.getElementById("botsModeBtn").addEventListener("click", () => setGameMode("bots"));
document.getElementById("localModeBtn").addEventListener("click", () => setGameMode("local"));

function setGameMode(mode) {
  clearTimeout(botTimer);
  gameMode = mode;
  document.getElementById("botsModeBtn").classList.toggle("active", mode === "bots");
  document.getElementById("localModeBtn").classList.toggle("active", mode === "local");
  document.getElementById("modeHint").textContent =
    mode === "bots"
      ? "You play Red; other players are bots"
      : "All four players take turns on this device";
  setupGame();
  showToast(mode === "bots" ? "Bot mode" : "Local 4-player mode");
}

document.getElementById("undoBtn").addEventListener("click", () => {
  clearTimeout(botTimer);
  let state = history.pop();
  if (gameMode === "bots") {
    while (state && state.currentTeam !== teams.indexOf("red")) state = history.pop();
  }
  if (!state) return;
  board = state.board;
  currentTeam = state.currentTeam;
  eliminated = state.eliminated;
  captured = state.captured;
  lastMove = state.lastMove;
  selected = null;
  validMoves = [];
  render();
  scheduleBotTurn();
});

setupGame();
