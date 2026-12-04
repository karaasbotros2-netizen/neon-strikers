const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");
const statusText = document.getElementById("matchStatus");
const countdownEl = document.getElementById("countdown");
const resultOverlay = document.getElementById("resultOverlay");
const pauseOverlay = document.getElementById("pauseOverlay");
const pauseButton = document.getElementById("pauseButton");
const pauseMessage = document.getElementById("pauseMessage");
const settingsOverlay = document.getElementById("settingsOverlay");
const settingsButton = document.getElementById("settingsButton");
const settingsMessage = document.getElementById("settingsMessage");
const partyOverlay = document.getElementById("partyOverlay");
const partyButton = document.getElementById("partyButton");
const partyMessage = document.getElementById("partyMessage");
const partySetup = document.getElementById("partySetup");
const partyLobby = document.getElementById("partyLobby");
const partyCodeLabel = document.getElementById("partyCode");
const networkStatus = document.getElementById("networkStatus");
const winnerText = document.getElementById("winnerText");
const finalScoreText = document.getElementById("finalScore");
const trickCallout = document.getElementById("trickCallout");
const trickScoreLabel = document.getElementById("trickScore");
const autoDriveButton = document.getElementById("autoDriveButton");
const autoDriveLabel = document.getElementById("autoDriveLabel");

const W = 1920;
const H = 1080;
const FLOOR = 960;
const FIELD_TOP = 420;
const WALL = 330;
const GOAL_TOP = 550;
const GOAL_BOTTOM = 835;
const BALL_STEP = 1 / 120;
const keys = {
  left: false, right: false, up: false, down: false,
  jump: false, boost: false, trickLeft: false, trickRight: false,
};

let matchTime = 120;
let blueScore = 0;
let orangeScore = 0;
let lastTime = 0;
let goalPause = 0;
let gameOver = false;
let paused = false;
let autoDrive = false;
let guestAutoDrive = false;
let remoteAutoDrive = false;
let botJumpCooldown = 0;
let trickScore = 0;
let audioEnabled = true;
let audioContext = null;
const multiplayer = {
  peer: null,
  connection: null,
  role: "offline",
  roomCode: "",
  remoteControls: {},
  lastInputAt: 0,
  lastSnapshotAt: 0,
};
const createAutoDriveState = () => ({
  jumpCooldown: 0,
  shieldTimer: 0,
  shotCooldown: 0,
  shotCount: 0,
  possessionTimer: 0,
  flickCooldown: 0,
  trickCooldown: 0,
  trickTimer: 0,
});
const autoDriveStates = {
  blue: createAutoDriveState(),
  orange: createAutoDriveState(),
};

const EMPTY_CONTROLS = Object.freeze({
  left: false, right: false, up: false, down: false,
  jump: false, boost: false, trickLeft: false, trickRight: false,
});
const DEFAULT_CONTROL_BINDINGS = Object.freeze({
  left: "KeyA",
  right: "KeyD",
  up: "KeyW",
  down: "KeyS",
  boost: "KeyJ",
  jump: "KeyK",
  trickLeft: "KeyQ",
  trickRight: "KeyE",
});
const CONTROL_NAMES = Object.freeze({
  left: "Drive left",
  right: "Drive right",
  up: "Aim up",
  down: "Aim down",
  boost: "Boost",
  jump: "Jump / flip",
  trickLeft: "Air roll left",
  trickRight: "Air roll right",
});
const CONTROL_STORAGE_KEY = "neon-strikers-controls";
let controlBindings = { ...DEFAULT_CONTROL_BINDINGS };
let pendingBinding = null;
let settingsPausedGame = false;

const player = {
  x: 500, y: FLOOR - 42, vx: 0, vy: 0, r: 42,
  facing: 1, grounded: true, boost: 100, jumpReady: true, doubleReady: true,
  rotation: 0, pitch: 0, flipTime: 0, flipDirection: 1, stuntSpin: 0,
  color: "#168aff", glow: "#39d9ff"
};

const opponent = {
  x: 1420, y: FLOOR - 42, vx: 0, vy: 0, r: 42,
  facing: -1, grounded: true, boost: 100, jumpReady: true, doubleReady: true,
  rotation: 0, pitch: 0, flipTime: 0, flipDirection: -1, stuntSpin: 0,
  color: "#f26a32", glow: "#ffb15c"
};

const ball = {
  x: W / 2, y: FLOOR - 74, vx: 0, vy: 0, r: 46,
  trail: []
};
let carSprite = null;
if (typeof Image !== "undefined") {
  carSprite = new Image();
  carSprite.src = "player-car.png";
}

function resetPositions(kickoff = true) {
  player.x = 500; player.y = FLOOR - player.r;
  player.vx = 0; player.vy = 0; player.boost = 100;
  player.rotation = 0; player.pitch = 0; player.flipTime = 0;
  player.stuntSpin = 0;
  opponent.x = 1420; opponent.y = FLOOR - opponent.r;
  opponent.vx = 0; opponent.vy = 0; opponent.boost = 100;
  opponent.rotation = 0; opponent.pitch = 0; opponent.flipTime = 0;
  opponent.stuntSpin = 0;
  ball.x = W / 2; ball.y = FLOOR - ball.r - 30;
  ball.vx = kickoff ? 0 : 0; ball.vy = 0;
  ball.trail = [];
  autoDriveStates.blue = createAutoDriveState();
  autoDriveStates.orange = createAutoDriveState();
}

function beep(frequency = 440, duration = 0.08) {
  if (!audioEnabled) return;
  try {
    audioContext ||= new AudioContext();
    const osc = audioContext.createOscillator();
    const gain = audioContext.createGain();
    osc.frequency.value = frequency;
    osc.type = "square";
    gain.gain.setValueAtTime(0.035, audioContext.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioContext.currentTime + duration);
    osc.connect(gain).connect(audioContext.destination);
    osc.start();
    osc.stop(audioContext.currentTime + duration);
  } catch (_) {}
}

function animateCountdown(text) {
  countdownEl.textContent = text;
  countdownEl.classList.remove("show");
  void countdownEl.offsetWidth;
  countdownEl.classList.add("show");
}

function setNetworkStatus(message, state = "") {
  networkStatus.textContent = message;
  networkStatus.classList.toggle("connected", state === "connected");
  networkStatus.classList.toggle("connecting", state === "connecting");
}

function sendNetworkMessage(message) {
  const connection = multiplayer.connection;
  if (!connection?.open) return false;
  connection.send(message);
  return true;
}

function setPartyMessage(message) {
  partyMessage.textContent = message;
}

function setPartyLobby(code, message) {
  partySetup.hidden = true;
  partyLobby.hidden = false;
  partyCodeLabel.textContent = code;
  setPartyMessage(message);
}

function updateMultiplayerControls() {
  const isGuest = multiplayer.role === "guest";
  pauseButton.disabled = isGuest;
  document.getElementById("restartButton").disabled = isGuest;
  document.getElementById("resumeButton").disabled = isGuest;
  const label = document.getElementById("autoDriveLabel");
  const enabled = isGuest ? guestAutoDrive : autoDrive;
  autoDriveButton.setAttribute("aria-pressed", String(enabled));
  autoDriveButton.classList.toggle("enabled", enabled);
  label.textContent = `AUTO DRIVE: ${enabled ? "ON" : "OFF"}`;
}

function formatKey(code) {
  const names = {
    ArrowLeft: "←", ArrowRight: "→", ArrowUp: "↑", ArrowDown: "↓",
    Space: "SPACE", ShiftLeft: "LEFT SHIFT", ShiftRight: "RIGHT SHIFT",
  };
  if (names[code]) return names[code];
  if (code.startsWith("Key")) return code.slice(3);
  if (code.startsWith("Digit")) return code.slice(5);
  return code.replace(/([a-z])([A-Z])/g, "$1 $2").toUpperCase();
}

function isReservedBinding(code) {
  return code === "KeyF" || code === "Escape" || code === "Tab" ||
    code.startsWith("Alt") || code.startsWith("Control") ||
    code.startsWith("Meta") || code === "CapsLock";
}

function syncControlDisplays() {
  document.querySelectorAll(".binding-button").forEach((button) => {
    const action = button.dataset.control;
    button.textContent = action === pendingBinding
      ? "PRESS KEY"
      : formatKey(controlBindings[action]);
    button.classList.toggle("listening", action === pendingBinding);
    button.setAttribute("aria-label", `${CONTROL_NAMES[action]}: ${button.textContent}`);
  });
  const labels = {
    driveLeftHint: controlBindings.left,
    driveRightHint: controlBindings.right,
    aimUpHint: controlBindings.up,
    aimDownHint: controlBindings.down,
    boostHint: controlBindings.boost,
    jumpHint: controlBindings.jump,
    rollLeftHint: controlBindings.trickLeft,
    rollRightHint: controlBindings.trickRight,
    aimKeyHint: controlBindings.up,
    boostKeyHint: controlBindings.boost,
    jumpKeyHint: controlBindings.jump,
    trickKeyHint: controlBindings.trickRight,
  };
  for (const [id, code] of Object.entries(labels)) {
    const element = document.getElementById(id);
    if (element) element.textContent = formatKey(code);
  }
}

function loadControlBindings() {
  try {
    const stored = window.localStorage?.getItem(CONTROL_STORAGE_KEY);
    if (!stored) return;
    const saved = JSON.parse(stored);
    const candidate = { ...DEFAULT_CONTROL_BINDINGS, ...saved };
    const values = Object.values(candidate);
    const valid = Object.keys(DEFAULT_CONTROL_BINDINGS).every((action) =>
      typeof candidate[action] === "string" &&
      /^[A-Za-z][A-Za-z0-9]+$/.test(candidate[action]) &&
      !isReservedBinding(candidate[action])
    ) && new Set(values).size === values.length;
    if (valid) {
      controlBindings = candidate;
    } else {
      console.warn("Saved controls were invalid; using the default bindings.");
    }
  } catch (error) {
    console.warn("Could not load saved controls.", error);
    settingsMessage.textContent = "Saved controls could not be loaded.";
    settingsMessage.classList.add("error");
  }
}

function saveControlBindings() {
  try {
    if (!window.localStorage) throw new Error("Local storage is unavailable.");
    window.localStorage.setItem(CONTROL_STORAGE_KEY, JSON.stringify(controlBindings));
    settingsMessage.textContent = "Settings saved on this device.";
    settingsMessage.classList.remove("error");
    return true;
  } catch (error) {
    settingsMessage.textContent = `Couldn't save controls: ${error.message}`;
    settingsMessage.classList.add("error");
    return false;
  }
}

function assignControlBinding(action, code) {
  if (!Object.prototype.hasOwnProperty.call(controlBindings, action)) return;
  if (isReservedBinding(code)) {
    settingsMessage.textContent = "That key is reserved. Choose another key.";
    settingsMessage.classList.add("error");
    return;
  }
  const previous = controlBindings[action];
  const conflict = Object.keys(controlBindings).find((candidate) =>
    candidate !== action && controlBindings[candidate] === code
  );
  if (conflict) controlBindings[conflict] = previous;
  controlBindings[action] = code;
  pendingBinding = null;
  syncControlDisplays();
  saveControlBindings();
}

function actionForKey(code) {
  return Object.keys(controlBindings).find((action) => controlBindings[action] === code);
}

function roomCode() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from({ length: 6 }, () => alphabet[Math.floor(Math.random() * alphabet.length)]).join("");
}

function clearPartyState() {
  const connection = multiplayer.connection;
  const peer = multiplayer.peer;
  multiplayer.connection = null;
  multiplayer.peer = null;
  multiplayer.role = "offline";
  multiplayer.roomCode = "";
  multiplayer.remoteControls = { ...EMPTY_CONTROLS };
  guestAutoDrive = false;
  remoteAutoDrive = false;
  autoDriveStates.orange = createAutoDriveState();
  multiplayer.lastInputAt = 0;
  multiplayer.lastSnapshotAt = 0;
  if (connection) connection.close();
  if (peer && !peer.destroyed) peer.destroy();
  updateMultiplayerControls();
  setNetworkStatus("OFFLINE");
  partyLobby.hidden = true;
  partySetup.hidden = false;
  partyCodeLabel.textContent = "------";
}

function leaveParty(message = "Party closed. Create a room or join a friend.", showMenu = true) {
  const wasGuest = multiplayer.role === "guest";
  clearPartyState();
  setPartyMessage(message);
  partyOverlay.hidden = !showMenu;
  if (wasGuest) startMatch();
}

function saveCarState(car) {
  return {
    x: car.x, y: car.y, vx: car.vx, vy: car.vy,
    facing: car.facing, grounded: car.grounded, boost: car.boost,
    jumpReady: car.jumpReady, doubleReady: car.doubleReady,
    rotation: car.rotation, pitch: car.pitch, flipTime: car.flipTime,
    flipDirection: car.flipDirection, stuntSpin: car.stuntSpin,
  };
}

function readCarState(car, state) {
  if (!state || typeof state !== "object") return;
  const ranges = {
    x: [0, W], y: [0, H], vx: [-2000, 2000], vy: [-2000, 2000],
    boost: [0, 100], rotation: [-100, 100], pitch: [-2, 2],
    flipTime: [0, 1], stuntSpin: [-100, 100],
  };
  for (const [field, [min, max]] of Object.entries(ranges)) {
    if (Number.isFinite(state[field])) car[field] = clamp(state[field], min, max);
  }
  if (state.facing === 1 || state.facing === -1) car.facing = state.facing;
  if (state.flipDirection === 1 || state.flipDirection === -1) car.flipDirection = state.flipDirection;
  for (const field of ["grounded", "jumpReady", "doubleReady"]) {
    if (typeof state[field] === "boolean") car[field] = state[field];
  }
}

function createMatchState() {
  return {
    player: saveCarState(player),
    opponent: saveCarState(opponent),
    ball: { x: ball.x, y: ball.y, vx: ball.vx, vy: ball.vy },
    matchTime, blueScore, orangeScore, goalPause, gameOver, paused,
    trickScore,
    blueShieldTimer: autoDriveStates.blue.shieldTimer,
    orangeShieldTimer: autoDriveStates.orange.shieldTimer,
    autoDrive, remoteAutoDrive, status: statusText.textContent,
  };
}

function applyMatchState(state) {
  if (!state || typeof state !== "object") return;
  readCarState(player, state.player);
  readCarState(opponent, state.opponent);
  if (state.ball && typeof state.ball === "object") {
    for (const field of ["x", "y", "vx", "vy"]) {
      if (Number.isFinite(state.ball[field])) {
        const [min, max] = field === "x" ? [0, W] : field === "y" ? [0, H] : [-2000, 2000];
        ball[field] = clamp(state.ball[field], min, max);
      }
    }
  }
  if (Number.isFinite(state.matchTime)) matchTime = clamp(state.matchTime, 0, 120);
  if (Number.isFinite(state.blueScore)) blueScore = clamp(Math.floor(state.blueScore), 0, 999);
  if (Number.isFinite(state.orangeScore)) orangeScore = clamp(Math.floor(state.orangeScore), 0, 999);
  if (Number.isFinite(state.goalPause)) goalPause = clamp(state.goalPause, 0, 5);
  if (Number.isFinite(state.trickScore)) trickScore = clamp(Math.floor(state.trickScore), 0, 1_000_000);
  if (Number.isFinite(state.blueShieldTimer)) {
    autoDriveStates.blue.shieldTimer = clamp(state.blueShieldTimer, 0, 10);
  }
  if (Number.isFinite(state.orangeShieldTimer)) {
    autoDriveStates.orange.shieldTimer = clamp(state.orangeShieldTimer, 0, 10);
  }
  if (multiplayer.role === "guest" && typeof state.remoteAutoDrive === "boolean") {
    guestAutoDrive = state.remoteAutoDrive;
    remoteAutoDrive = state.remoteAutoDrive;
    updateMultiplayerControls();
  }
  if (typeof state.autoDrive === "boolean") autoDrive = state.autoDrive;
  if (typeof state.status === "string") statusText.textContent = state.status.slice(0, 80);

  if (typeof state.paused === "boolean") {
    paused = state.paused;
    pauseOverlay.hidden = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.firstChild.textContent = paused ? "RESUME " : "PAUSE ";
    pauseMessage.textContent = multiplayer.role === "guest"
      ? "The party owner paused the match."
      : "Press ESC to resume when you're ready.";
  }
  if (typeof state.gameOver === "boolean") {
    gameOver = state.gameOver;
    resultOverlay.hidden = !gameOver;
    if (gameOver) {
      winnerText.textContent = blueScore === orangeScore
        ? "IT'S A DRAW"
        : blueScore > orangeScore ? "BLUE WINS" : "ORANGE WINS";
      finalScoreText.textContent = `${blueScore} — ${orangeScore}`;
    }
  }
  trickScoreLabel.textContent = String(trickScore);
}

function safeRemoteControls(controls) {
  const safe = { ...EMPTY_CONTROLS, brake: false };
  if (!controls || typeof controls !== "object") return safe;
  for (const field of Object.keys(safe)) safe[field] = controls[field] === true;
  return safe;
}

function bindPartyConnection(connection, role) {
  multiplayer.connection = connection;
  connection.on("open", () => {
    if (multiplayer.connection !== connection) return;
    if (role === "host") {
      setNetworkStatus("PARTY · 1 PLAYER", "connected");
      setPartyMessage("Friend connected. You're Blue; your guest is Orange.");
      startMatch();
    } else {
      setNetworkStatus("PARTY · ORANGE", "connected");
      setPartyMessage("Connected. You're Orange; the party owner is Blue.");
    }
    partyOverlay.hidden = true;
  });
  connection.on("data", (message) => {
    if (!message || typeof message !== "object") return;
    if (role === "host") {
      if (message.type === "input") {
        multiplayer.remoteControls = safeRemoteControls(message.controls);
        remoteAutoDrive = message.autoDrive === true;
      } else if (message.type === "jump" && !paused && !gameOver) {
        const direction = message.direction === -1 ? -1 : message.direction === 1 ? 1 : 0;
        jumpCar(opponent, direction);
      } else if (message.type === "restart-request") {
        startMatch();
      }
    } else if (message.type === "state") {
      applyMatchState(message.state);
    }
  });
  connection.on("close", () => {
    if (multiplayer.connection !== connection) return;
    multiplayer.connection = null;
    if (multiplayer.role === "host") {
      multiplayer.remoteControls = { ...EMPTY_CONTROLS };
      remoteAutoDrive = false;
      autoDriveStates.orange = createAutoDriveState();
      setNetworkStatus("PARTY · WAITING", "connecting");
      setPartyMessage("Your friend left. The room is still open for another player.");
    } else if (multiplayer.role === "guest") {
      leaveParty("Connection lost. You can rejoin with a party code.", true);
    }
  });
  connection.on("error", (error) => {
    setPartyMessage(`Connection error: ${error.message || error.type || "Unable to connect."}`);
    setNetworkStatus("CONNECTION ERROR");
  });
}

function createParty() {
  if (typeof window.Peer !== "function") {
    setPartyMessage("Multiplayer library did not load. Check your connection and refresh.");
    return;
  }
  if (multiplayer.peer) clearPartyState();
  partyOverlay.hidden = false;
  const code = roomCode();
  const peer = new window.Peer(code.toLowerCase());
  multiplayer.peer = peer;
  multiplayer.role = "host";
  multiplayer.roomCode = code;
  updateMultiplayerControls();
  setPartyLobby(code, "Creating your room...");
  setNetworkStatus("CREATING PARTY", "connecting");
  peer.on("open", (id) => {
    if (multiplayer.peer !== peer) return;
    multiplayer.roomCode = id.toUpperCase();
    partyCodeLabel.textContent = multiplayer.roomCode;
    setPartyMessage("Waiting for a friend to join. Share the code above.");
    setNetworkStatus("PARTY · WAITING", "connecting");
  });
  peer.on("connection", (connection) => {
    if (multiplayer.peer !== peer) {
      connection.close();
      return;
    }
    if (multiplayer.connection) {
      connection.close();
      setPartyMessage("This party already has a guest.");
      return;
    }
    bindPartyConnection(connection, "host");
  });
  peer.on("error", (error) => {
    if (multiplayer.peer !== peer) return;
    const message = error.message || error.type || "Unable to create the party.";
    leaveParty(`Party error: ${message}. Try creating a new room.`, true);
  });
  peer.on("disconnected", () => {
    if (multiplayer.peer === peer) {
      setNetworkStatus("SIGNALING LOST");
      setPartyMessage("Lost connection to the party service. Recreate the party to continue.");
    }
  });
}

function joinParty() {
  if (typeof window.Peer !== "function") {
    setPartyMessage("Multiplayer library did not load. Check your connection and refresh.");
    return;
  }
  const input = document.getElementById("partyCodeInput");
  const code = input.value.trim().replace(/[\s-]/g, "").toUpperCase();
  if (!/^[A-Z0-9]{6}$/.test(code)) {
    setPartyMessage("Enter the 6-character code from the party owner.");
    input.focus();
    return;
  }
  if (multiplayer.peer) clearPartyState();
  partyOverlay.hidden = false;
  multiplayer.role = "guest";
  multiplayer.roomCode = code;
  updateMultiplayerControls();
  setPartyLobby(code, "Connecting to the party...");
  setNetworkStatus("CONNECTING", "connecting");
  const peer = new window.Peer();
  multiplayer.peer = peer;
  peer.on("open", () => {
    if (multiplayer.peer !== peer) return;
    const connection = peer.connect(code.toLowerCase(), { reliable: true });
    bindPartyConnection(connection, "guest");
  });
  peer.on("error", (error) => {
    if (multiplayer.peer !== peer) return;
    const message = error.message || error.type || "Unable to join the party.";
    leaveParty(`Party error: ${message}. Check the code and try again.`, true);
  });
  peer.on("disconnected", () => {
    if (multiplayer.peer === peer) {
      setNetworkStatus("SIGNALING LOST");
      setPartyMessage("Lost connection to the party service. Try joining again.");
    }
  });
}

function updateNetworkFrame(timestamp) {
  const connection = multiplayer.connection;
  if (!connection?.open) return;
  if (multiplayer.role === "host" && timestamp - multiplayer.lastSnapshotAt >= 1000 / 30) {
    multiplayer.lastSnapshotAt = timestamp;
    connection.send({ type: "state", state: createMatchState() });
  } else if (multiplayer.role === "guest" && !paused && !gameOver &&
    timestamp - multiplayer.lastInputAt >= 1000 / 30) {
    multiplayer.lastInputAt = timestamp;
    connection.send({
      type: "input",
      controls: {
        left: keys.left, right: keys.right, up: keys.up, down: keys.down,
        boost: keys.boost, trickLeft: keys.trickLeft, trickRight: keys.trickRight,
      },
      autoDrive: guestAutoDrive,
    });
  }
}

function startMatch() {
  if (multiplayer.role === "guest") {
    sendNetworkMessage({ type: "restart-request" });
    return;
  }
  matchTime = 120;
  blueScore = 0;
  orangeScore = 0;
  goalPause = 0;
  gameOver = false;
  paused = false;
  pauseOverlay.hidden = true;
  pauseButton.setAttribute("aria-pressed", "false");
  pauseButton.setAttribute("aria-label", "Pause match");
  pauseButton.firstChild.textContent = "PAUSE ";
  clearControls();
  botJumpCooldown = 0;
  autoDriveStates.blue = createAutoDriveState();
  autoDriveStates.orange = createAutoDriveState();
  multiplayer.remoteControls = { ...EMPTY_CONTROLS };
  remoteAutoDrive = false;
  trickScore = 0;
  if (trickScoreLabel) trickScoreLabel.textContent = "0";
  if (trickCallout) trickCallout.classList.remove("show");
  resultOverlay.hidden = true;
  resetPositions();
  statusText.textContent = "Kickoff";
  animateCountdown("KICKOFF");
}

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function circleHit(a, b, restitution = 0.82) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const distance = Math.hypot(dx, dy);
  const minDistance = a.r + b.r;
  if (distance <= 0 || distance >= minDistance) return false;
  const nx = dx / distance;
  const ny = dy / distance;
  const overlap = minDistance - distance;
  a.x -= nx * overlap * 0.5;
  a.y -= ny * overlap * 0.5;
  b.x += nx * overlap * 0.5;
  b.y += ny * overlap * 0.5;
  const relative = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
  if (relative < 0) {
    const impulse = -(1 + restitution) * relative * 0.5;
    a.vx -= impulse * nx * 0.35;
    a.vy -= impulse * ny * 0.35;
    b.vx += impulse * nx * 0.65;
    b.vy += impulse * ny * 0.65;
  }
  return true;
}

function updateCar(car, controls, dt) {
  const acceleration = car.grounded ? 2100 : 1250;
  const steering = Number(controls.right) - Number(controls.left);
  if (steering) car.vx += steering * acceleration * dt;
  if (controls.brake) car.vx *= Math.pow(0.84, dt * 60);
  if (steering) car.facing = steering;
  const targetPitch = controls.up ? 0.95 : controls.down ? -0.48 : 0;
  car.pitch += (targetPitch - car.pitch) * Math.min(1, dt * 14);

  if (controls.boost && car.boost > 0) {
    const thrust = 3800;
    car.vx += car.facing * Math.cos(car.pitch) * thrust * dt;
    car.vy -= Math.sin(car.pitch) * thrust * dt;
    car.boost -= 36 * dt;
  } else {
    car.boost = Math.min(100, car.boost + 13 * dt);
  }

  car.vx *= car.grounded ? 0.985 : 0.993;
  car.vx = clamp(car.vx, -1350, 1350);
  car.vy += 1450 * dt;
  car.vy = clamp(car.vy, -1150, 1150);
  if (car.flipTime > 0) {
    car.flipTime = Math.max(0, car.flipTime - dt);
    car.rotation += car.flipDirection * 12 * dt;
  } else {
    car.rotation *= Math.pow(0.82, dt * 60);
  }

  car.x += car.vx * dt;
  car.y += car.vy * dt;

  const wasAirborne = !car.grounded;
  if (car.y + car.r >= FLOOR) {
    car.y = FLOOR - car.r;
    car.vy = 0;
    car.grounded = true;
    car.doubleReady = true;
    if (wasAirborne && car === player) {
      if (Math.abs(car.stuntSpin) > Math.PI * 0.65) awardTrick("CLEAN LANDING", 250);
      car.stuntSpin = 0;
    }
  } else {
    car.grounded = false;
  }

  const trickDirection = controls.trickRight ? 1 : controls.trickLeft ? -1 : 0;
  if (!car.grounded && trickDirection) {
    const spin = trickDirection * 7.5 * dt;
    car.rotation += spin;
    car.stuntSpin += spin;
    if (Math.abs(car.stuntSpin) >= Math.PI * 2) {
      car.stuntSpin -= Math.sign(car.stuntSpin) * Math.PI * 2;
      if (car === player) awardTrick(trickDirection > 0 ? "AIR ROLL RIGHT" : "AIR ROLL LEFT", 500);
    }
  }

  if (car.x - car.r < WALL) {
    car.x = WALL + car.r;
    car.vx = Math.abs(car.vx) * 0.25;
  }
  if (car.x + car.r > W - WALL) {
    car.x = W - WALL - car.r;
    car.vx = -Math.abs(car.vx) * 0.25;
  }
  if (car.y - car.r < 20) {
    car.y = 20 + car.r;
    car.vy = Math.abs(car.vy) * 0.2;
  }
}

function awardTrick(name, points) {
  trickScore += points;
  trickScoreLabel.textContent = String(trickScore);
  trickCallout.textContent = `${name}  +${points}`;
  trickCallout.classList.remove("show");
  void trickCallout.offsetWidth;
  trickCallout.classList.add("show");
}

function jumpCar(car, direction = 0) {
  if (car.grounded) {
    car.vy = -790;
    car.grounded = false;
    car.doubleReady = true;
  } else if (car.doubleReady) {
    if (direction) {
      car.flipDirection = direction;
      car.flipTime = 0.36;
      car.facing = direction;
      car.vx += direction * 680;
      car.vy = Math.min(car.vy, -310);
      car.stuntSpin += direction * Math.PI * 0.8;
      if (car === player) awardTrick("FLIP SHOT", 350);
    } else {
      car.vy = -590;
    }
    car.doubleReady = false;
  }
}

function updateAI(dt) {
  if (multiplayer.role === "host" && multiplayer.connection?.open) {
    const controls = remoteAutoDrive
      ? getAutoDriveControls(opponent, -1, autoDriveStates.orange)
      : multiplayer.remoteControls;
    updateCar(opponent, controls, dt);
    return;
  }
  const { controls, targetY, distance } = getPilotPlan(opponent, -1);
  botJumpCooldown = Math.max(0, botJumpCooldown - dt);
  if (opponent.grounded) opponent.jumpReady = true;
  if (botJumpCooldown <= 0 && distance < 190 && targetY < opponent.y - 60) {
    jumpCar(opponent, -1);
    botJumpCooldown = 0.8;
  }
  updateCar(opponent, controls, dt);
}

function getPilotPlan(car, attackDirection, defendGoal = false) {
  const minX = WALL + car.r + 18;
  const maxX = W - WALL - car.r - 18;
  const horizontalGap = ball.x - car.x;
  const leadTime = clamp((Math.abs(horizontalGap) - 100) / Math.max(Math.abs(car.vx), 500), 0, 0.55);
  let targetBallX = clamp(ball.x + ball.vx * leadTime, ball.r + 12, W - ball.r - 12);
  let targetBallY = clamp(
    ball.y + ball.vy * leadTime + 525 * leadTime * leadTime,
    ball.r + 24,
    FLOOR - ball.r,
  );
  const ballThreatensGoal = ball.vx * attackDirection < -260 &&
    (attackDirection > 0 ? ball.x < W * 0.65 : ball.x > W * 0.35);
  const ownGoalDanger = attackDirection > 0
    ? ball.x < WALL + 260 && ball.vx < 100
    : ball.x > W - WALL - 260 && ball.vx > -100;
  const keeperMode = defendGoal && (ownGoalDanger || ballThreatensGoal);
  let targetX;
  let targetY;
  if (keeperMode) {
    targetX = attackDirection > 0
      ? WALL + car.r + 40
      : W - WALL - car.r - 40;
    if (ballThreatensGoal) {
      const interceptTime = clamp((targetX - ball.x) / ball.vx, 0, 1.35);
      targetBallX = clamp(ball.x + ball.vx * interceptTime, ball.r + 12, W - ball.r - 12);
      targetBallY = clamp(
        ball.y + ball.vy * interceptTime + 525 * interceptTime * interceptTime,
        ball.r + 24,
        FLOOR - ball.r,
      );
    }
    targetY = clamp(targetBallY + car.r * 0.12, car.r + 30, FLOOR - car.r);
  } else {
    targetX = clamp(targetBallX - attackDirection * (ball.r + car.r - 8), minX, maxX);
    targetY = targetBallY + car.r * 0.22;
  }
  const targetDelta = targetX - car.x;
  const distance = Math.hypot(targetBallX - car.x, targetBallY - car.y);
  const desiredVelocity = clamp(targetDelta * 3.4, -820, 820);
  const overshooting = Math.sign(car.vx) === Math.sign(targetDelta) &&
    Math.abs(car.vx) > Math.abs(desiredVelocity) + 120;
  const closingSpeed = car.vx * Math.sign(targetDelta);
  const needsGroundBoost = Math.abs(targetDelta) > 220 && closingSpeed < 560 && !overshooting;
  const needsAerialBoost = !car.grounded && distance > 160 &&
    targetBallY < car.y - 55 && car.vy > -600;
  const nearTarget = Math.abs(targetDelta) < 42;
  const controls = {
    left: car.vx > desiredVelocity + 70,
    right: car.vx < desiredVelocity - 70,
    brake: overshooting,
    up: targetY < car.y - 52 && Math.abs(targetBallX - car.x) < 300,
    down: !car.grounded && targetY > car.y + 90,
    boost: car.boost > 8 && (needsGroundBoost || needsAerialBoost),
    trickRight: !car.grounded && distance < 260,
    trickLeft: false,
  };

  if (keeperMode) {
    controls.trickRight = !car.grounded && distance < 190 && targetBallY < car.y - 35;
    controls.up = targetBallY < car.y - 48 && Math.abs(targetBallX - car.x) < 220;
    controls.down = !car.grounded && targetBallY > car.y + 75;
    controls.boost = car.boost > 8 && (
      (!car.grounded && distance > 100 && targetBallY < car.y - 45 && car.vy > -600) ||
      (Math.abs(targetDelta) > 160 && closingSpeed < 480)
    );
  }

  if (nearTarget && targetBallX * attackDirection > car.x * attackDirection - 20) {
    controls[attackDirection > 0 ? "right" : "left"] = true;
    controls[attackDirection > 0 ? "left" : "right"] = false;
  }
  if (car.x < minX + 30) {
    controls.right = true;
    controls.left = false;
    controls.brake = car.vx < 0;
    controls.boost = false;
  } else if (car.x > maxX - 30) {
    controls.left = true;
    controls.right = false;
    controls.brake = car.vx > 0;
    controls.boost = false;
  }

  return { controls, targetX, targetY, distance, targetBallX, targetBallY, keeperMode };
}

function getAutoDriveControls(car = player, attackDirection = 1, state = autoDriveStates.blue) {
  const plan = getPilotPlan(car, attackDirection, true);
  const trickOpportunity = !car.grounded &&
    plan.distance < 220 &&
    plan.targetBallY < FLOOR - ball.r - 110;
  if (trickOpportunity && state.trickCooldown <= 0) {
    state.trickCooldown = 2;
    state.trickTimer = 0.9;
  }
  plan.controls.trickRight = trickOpportunity && state.trickTimer > 0;
  if (
    state.jumpCooldown <= 0 &&
    car.doubleReady &&
    plan.distance < 190 &&
    plan.targetY < car.y - 48
  ) {
    jumpCar(car, attackDirection);
    state.jumpCooldown = car.grounded ? 0.65 : 0.8;
  }
  return plan.controls;
}

function takeAutoShot(car, attackDirection, opponentCar, state) {
  state.shotCooldown = 2.1;
  state.shotCount++;
  state.possessionTimer = 0;
  const scorePlane = attackDirection > 0 ? W - WALL + ball.r : WALL - ball.r;
  const distanceToGoal = Math.max(80, (scorePlane - ball.x) * attackDirection);
  const opponentBlocksLane = attackDirection > 0
    ? opponentCar.x > W * 0.78 && Math.abs(opponentCar.y - ball.y) < opponentCar.r + ball.r + 28
    : opponentCar.x < W * 0.22 && Math.abs(opponentCar.y - ball.y) < opponentCar.r + ball.r + 28;
  const goalTop = GOAL_TOP + ball.r + 12;
  const goalBottom = GOAL_BOTTOM - ball.r - 12;
  const targetAwayFromKeeper = opponentCar.y < (goalTop + goalBottom) / 2
    ? goalBottom
    : goalTop;
  const bankShot = distanceToGoal > 300 &&
    !opponentBlocksLane &&
    state.shotCount % 2 === 1;
  const targetY = opponentBlocksLane
    ? targetAwayFromKeeper
    : bankShot
      ? goalTop
      : clamp(ball.y, goalTop + 12, goalBottom);
  const desiredTravelTime = clamp(distanceToGoal / (bankShot ? 1170 : 910), 0.18, 1.2);
  let shotSpeed = clamp(distanceToGoal / desiredTravelTime, 620, 1500);
  let travelTime = distanceToGoal / shotSpeed;
  let shotVy = (targetY - ball.y - 525 * travelTime * travelTime) / travelTime;

  if (Math.abs(shotVy) > 1050) {
    const safeTargetY = clamp(ball.y, GOAL_TOP + ball.r + 28, GOAL_BOTTOM - ball.r - 16);
    const safeDesiredTime = clamp(distanceToGoal / 1250, 0.18, 1.2);
    shotSpeed = clamp(distanceToGoal / safeDesiredTime, 620, 1500);
    travelTime = distanceToGoal / shotSpeed;
    shotVy = (safeTargetY - ball.y - 525 * travelTime * travelTime) / travelTime;
  }

  ball.vx = attackDirection * clamp(shotSpeed, 620, 1500);
  ball.vy = clamp(shotVy, -1050, 900);
  if (ball.y < FLOOR - ball.r - 55) ball.vy = Math.min(ball.vy, -155);
  const aerialShot = car.y < FLOOR - car.r - 80 || Math.abs(car.stuntSpin) > Math.PI;
  if (car === player) {
    awardTrick(
      bankShot ? aerialShot ? "AERIAL CROSSBAR BANK" : "CROSSBAR BANK" : aerialShot ? "AERIAL STRIKE" : "POWER SHOT",
      bankShot ? aerialShot ? 1200 : 900 : aerialShot ? 800 : 500,
    );
  }
}

function guideAutoBall(car, attackDirection, opponentCar, state, dt) {
  const scorePlane = attackDirection > 0 ? W - WALL + ball.r : WALL - ball.r;
  const distanceToGoal = (scorePlane - ball.x) * attackDirection;
  const opponentBlocksLane = attackDirection > 0
    ? opponentCar.x > W * 0.78 && Math.abs(opponentCar.y - ball.y) < opponentCar.r + ball.r + 28
    : opponentCar.x < W * 0.22 && Math.abs(opponentCar.y - ball.y) < opponentCar.r + ball.r + 28;
  const inAerialSetupLane = attackDirection > 0
    ? ball.x > W * 0.48 && ball.x < W * 0.78
    : ball.x < W * 0.52 && ball.x > W * 0.22;
  const setUpAerial = state.flickCooldown <= 0 &&
    state.possessionTimer >= 0.5 &&
    car.grounded &&
    inAerialSetupLane &&
    ball.y > FLOOR - ball.r - 50;

  if (setUpAerial) {
    jumpCar(car, attackDirection);
    ball.vx = attackDirection * clamp(Math.max(Math.abs(ball.vx), Math.abs(car.vx) * 0.48) + 90, 150, 680);
    ball.vy = Math.min(ball.vy, -540);
    state.possessionTimer = 0.2;
    state.jumpCooldown = 0.9;
    state.flickCooldown = 3.5;
    state.shotCooldown = Math.max(state.shotCooldown, 0.45);
    state.shieldTimer = 1.1;
    if (car === player) awardTrick("CONTROLLED FLICK", 450);
    return;
  }

  const inShootingThird = attackDirection > 0 ? ball.x > W * 0.59 : ball.x < W * 0.41;
  const shotOpportunity = inShootingThird &&
    state.possessionTimer >= 1.2 &&
    state.shotCooldown <= 0 &&
    (!opponentBlocksLane || distanceToGoal < 300 || ball.y < FLOOR - ball.r - 180);

  if (shotOpportunity) {
    state.shieldTimer = 1.5;
    takeAutoShot(car, attackDirection, opponentCar, state);
    return;
  }

  const carrySpeed = (ball.x < W * 0.66 ? 270 : 210) +
    Math.sin(state.possessionTimer * 4.5) * 55;
  const directedCarrySpeed = attackDirection * carrySpeed;
  const carryResponse = 1 - Math.exp(-5 * dt);
  ball.vx = clamp(ball.vx + (directedCarrySpeed - ball.vx) * carryResponse, -440, 440);
  if (!car.grounded) {
    const carryHeight = clamp(
      car.y - car.r - ball.r * 0.45,
      GOAL_TOP + ball.r + 12,
      GOAL_BOTTOM - ball.r - 8,
    );
    const verticalCorrection = clamp((carryHeight - ball.y) * 1.6 - ball.vy * 0.5, -360, 360);
    ball.vy = clamp(ball.vy + verticalCorrection * dt, -900, 900);
  }
}

function updateBall(dt) {
  const steps = Math.max(1, Math.ceil(dt / BALL_STEP));
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    const previousX = ball.x;
    const onGround = ball.y + ball.r >= FLOOR - 0.1 && ball.vy >= 0;
    ball.vy += 1050 * step;
    ball.vx *= Math.exp(-(onGround ? 0.5 : 0.06) * step);
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;

    if (ball.y + ball.r > FLOOR) {
      ball.y = FLOOR - ball.r;
      ball.vy = Math.abs(ball.vy) < 90 ? 0 : -ball.vy * 0.84;
    }
    if (ball.y - ball.r < 20) {
      ball.y = 20 + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.82;
    }

    const fitsGoalOpening = ball.y - ball.r >= GOAL_TOP && ball.y + ball.r <= GOAL_BOTTOM;
    if (previousX >= WALL + ball.r && ball.x < WALL + ball.r && !fitsGoalOpening) {
      ball.x = WALL + ball.r;
      ball.vx = Math.abs(ball.vx) * 0.78;
    } else if (previousX <= W - WALL - ball.r && ball.x > W - WALL - ball.r && !fitsGoalOpening) {
      ball.x = W - WALL - ball.r;
      ball.vx = -Math.abs(ball.vx) * 0.78;
    }

    if (ball.x < WALL && ball.y - ball.r < GOAL_TOP) {
      ball.y = GOAL_TOP + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.78;
    } else if (ball.x < WALL && ball.y + ball.r > GOAL_BOTTOM) {
      ball.y = GOAL_BOTTOM - ball.r;
      ball.vy = -Math.abs(ball.vy) * 0.78;
    }
    if (ball.x > W - WALL && ball.y - ball.r < GOAL_TOP) {
      ball.y = GOAL_TOP + ball.r;
      ball.vy = Math.abs(ball.vy) * 0.78;
    } else if (ball.x > W - WALL && ball.y + ball.r > GOAL_BOTTOM) {
      ball.y = GOAL_BOTTOM - ball.r;
      ball.vy = -Math.abs(ball.vy) * 0.78;
    }

    if (ball.x < WALL && ball.x + ball.r < WALL) {
      scoreGoal("orange");
      return;
    }
    if (ball.x > W - WALL && ball.x - ball.r > W - WALL) {
      scoreGoal("blue");
      return;
    }
  }

  ball.trail.unshift({ x: ball.x, y: ball.y });
  if (ball.trail.length > 12) ball.trail.pop();

  let blueShielded = false;
  if (autoDrive && !remoteAutoDrive && autoDriveStates.blue.shieldTimer > 0) {
    blueShielded = pushCarAwayFromBall(opponent);
  }
  let orangeShielded = false;
  if (remoteAutoDrive && !autoDrive && multiplayer.role === "host" && autoDriveStates.orange.shieldTimer > 0) {
    orangeShielded = pushCarAwayFromBall(player);
  }

  circleHit(player, ball, 1.5);
  const opponentHitBall = !blueShielded && !orangeShielded && circleHit(opponent, ball, 1.42);
  if (opponentHitBall && !remoteAutoDrive) {
    ball.vx = Math.min(ball.vx, -600 - Math.max(0, -opponent.vx) * 0.16);
    if (ball.y < FLOOR - ball.r - 55) ball.vy = Math.min(ball.vy, -125);
  }

  const activeAutoDrivers = [];
  if (autoDrive) activeAutoDrivers.push({ car: player, opposingCar: opponent, direction: 1, state: autoDriveStates.blue });
  if (remoteAutoDrive && multiplayer.role === "host") {
    activeAutoDrivers.push({ car: opponent, opposingCar: player, direction: -1, state: autoDriveStates.orange });
  }
  activeAutoDrivers.sort((a, b) =>
    Math.hypot(a.car.x - ball.x, a.car.y - ball.y) -
    Math.hypot(b.car.x - ball.x, b.car.y - ball.y)
  );
  const activeDriver = activeAutoDrivers[0];
  for (const driver of activeAutoDrivers) {
    const distance = Math.hypot(driver.car.x - ball.x, driver.car.y - ball.y);
    if (driver === activeDriver && distance < driver.car.r + ball.r + 16) {
      driver.state.possessionTimer = Math.min(3, driver.state.possessionTimer + dt);
      driver.state.shieldTimer = Math.max(driver.state.shieldTimer, 0.3);
      guideAutoBall(driver.car, driver.direction, driver.opposingCar, driver.state, dt);
    } else {
      driver.state.possessionTimer = Math.max(0, driver.state.possessionTimer - dt * 1.5);
    }
  }
  if (!autoDrive) autoDriveStates.blue.possessionTimer = 0;
  if (!remoteAutoDrive || multiplayer.role !== "host") {
    autoDriveStates.orange.possessionTimer = 0;
  }

  ball.vx = clamp(ball.vx, -1500, 1500);
  ball.vy = clamp(ball.vy, -1300, 1300);
}

function pushCarAwayFromBall(car) {
  const dx = car.x - ball.x;
  const dy = car.y - ball.y;
  const distance = Math.hypot(dx, dy) || 1;
  const safeDistance = car.r + ball.r + 35;
  if (distance >= safeDistance) return false;
  const nx = dx / distance;
  const ny = dy / distance;
  car.x = clamp(ball.x + nx * safeDistance, WALL + car.r, W - WALL - car.r);
  car.y = clamp(ball.y + ny * safeDistance, car.r + 20, FLOOR - car.r);
  car.vx = nx * Math.max(Math.abs(car.vx) * 0.5, 360);
  car.vy = ny * Math.max(Math.abs(car.vy) * 0.35, 160);
  return true;
}

function scoreGoal(side) {
  if (goalPause > 0) return;
  if (side === "blue") blueScore++;
  else orangeScore++;
  beep(side === "blue" ? 660 : 220, 0.22);
  statusText.textContent = side === "blue" ? "Blue scores!" : "Orange scores!";
  animateCountdown(side === "blue" ? "GOAL!" : "GOAL!");
  goalPause = 2.2;
  resetPositions(false);
}

function handleJump(direction = keys.right ? 1 : keys.left ? -1 : 0) {
  if (multiplayer.role === "guest") {
    sendNetworkMessage({ type: "jump", direction });
    beep(400, 0.05);
    return;
  }
  jumpCar(player, direction);
  beep(400, 0.05);
}

function update(dt) {
  if (multiplayer.role === "guest") return;
  if (gameOver || paused) return;

  if (goalPause > 0) {
    goalPause -= dt;
    if (goalPause <= 0) {
      statusText.textContent = "Kickoff";
      animateCountdown("3");
    }
    return;
  }

  matchTime -= dt;
  if (matchTime <= 0) {
    matchTime = 0;
    gameOver = true;
    winnerText.textContent = blueScore === orangeScore
      ? "IT'S A DRAW"
      : blueScore > orangeScore ? "BLUE WINS" : "ORANGE WINS";
    finalScoreText.textContent = `${blueScore} — ${orangeScore}`;
    statusText.textContent = winnerText.textContent;
    resultOverlay.hidden = false;
    animateCountdown(blueScore === orangeScore ? "DRAW!" : "FULL TIME");
    return;
  }

  for (const state of Object.values(autoDriveStates)) {
    state.jumpCooldown = Math.max(0, state.jumpCooldown - dt);
    state.shieldTimer = Math.max(0, state.shieldTimer - dt);
    state.shotCooldown = Math.max(0, state.shotCooldown - dt);
    state.flickCooldown = Math.max(0, state.flickCooldown - dt);
    state.trickCooldown = Math.max(0, state.trickCooldown - dt);
    state.trickTimer = Math.max(0, state.trickTimer - dt);
  }
  const playerControls = autoDrive ? getAutoDriveControls() : keys;
  updateCar(player, playerControls, dt);
  updateAI(dt);
  circleHit(player, opponent, 1.25);
  updateBall(dt);
}

function roundedRect(x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function drawCar(car) {
  const shadowScale = clamp(1 - (FLOOR - car.y - car.r) / 420, 0.28, 1);
  ctx.save();
  ctx.globalAlpha = 0.34 * shadowScale;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.ellipse(car.x, FLOOR - 4, 54 * shadowScale, 13 * shadowScale, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(car.x, car.y);
  ctx.rotate(car.rotation - car.facing * car.pitch);
  ctx.scale(car.facing, 1);

  if (car.boost > 5 && car.vx * car.facing > 220) {
    const flame = 34 + Math.random() * 28;
    const gradient = ctx.createLinearGradient(-33, 0, -33 - flame, 0);
    gradient.addColorStop(0, car.glow);
    gradient.addColorStop(0.35, "#fff4c2");
    gradient.addColorStop(1, "rgba(255,255,255,0)");
    ctx.fillStyle = gradient;
    ctx.beginPath();
    ctx.moveTo(-34, 3);
    ctx.quadraticCurveTo(-43 - flame * 0.55, -1, -33 - flame, 0);
    ctx.quadraticCurveTo(-43 - flame * 0.55, 5, -34, 8);
    ctx.closePath();
    ctx.fill();
  }

  if (carSprite?.complete && carSprite.naturalWidth > 0) {
    ctx.save();
    ctx.scale(-1, 1);
    ctx.shadowColor = car.glow;
    ctx.shadowBlur = 20;
    ctx.drawImage(carSprite, -62, -58, 124, 124);
    ctx.restore();
    ctx.restore();
    return;
  }

  const wheel = (x, y) => {
    ctx.save();
    ctx.translate(x, y);
    ctx.rotate(car.vx * 0.012);
    const tire = ctx.createRadialGradient(-3, -5, 2, 0, 0, 15);
    tire.addColorStop(0, "#526171");
    tire.addColorStop(0.58, "#19232e");
    tire.addColorStop(1, "#05090f");
    ctx.fillStyle = tire;
    ctx.strokeStyle = "rgba(220,240,255,.55)";
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.ellipse(0, 0, 13, 16, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    const rim = ctx.createRadialGradient(-2, -3, 1, 0, 0, 8);
    rim.addColorStop(0, "#e2f5ff");
    rim.addColorStop(0.48, car.glow);
    rim.addColorStop(1, "#26394a");
    ctx.fillStyle = rim;
    ctx.beginPath();
    ctx.arc(0, 0, 8, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,.72)";
    ctx.lineWidth = 1.4;
    for (let spoke = 0; spoke < 5; spoke++) {
      const angle = spoke * Math.PI * 0.4;
      ctx.beginPath();
      ctx.moveTo(Math.cos(angle) * 2, Math.sin(angle) * 2);
      ctx.lineTo(Math.cos(angle) * 6, Math.sin(angle) * 6);
      ctx.stroke();
    }
    ctx.restore();
  };

  ctx.fillStyle = "#101722";
  ctx.beginPath();
  ctx.moveTo(-39, 3);
  ctx.lineTo(-30, 0);
  ctx.lineTo(-27, -8);
  ctx.lineTo(-17, -8);
  ctx.lineTo(-12, 0);
  ctx.lineTo(24, 0);
  ctx.lineTo(30, -8);
  ctx.lineTo(39, -7);
  ctx.lineTo(45, 1);
  ctx.lineTo(43, 10);
  ctx.lineTo(32, 14);
  ctx.lineTo(-34, 14);
  ctx.lineTo(-42, 9);
  ctx.closePath();
  ctx.fill();
  wheel(-25, 10);
  wheel(27, 10);

  ctx.save();
  ctx.shadowColor = car.glow;
  ctx.shadowBlur = 17;
  ctx.fillStyle = car.glow;
  ctx.beginPath();
  ctx.moveTo(-32, -20);
  ctx.lineTo(-31, -30);
  ctx.lineTo(-27, -30);
  ctx.lineTo(-24, -19);
  ctx.closePath();
  ctx.fill();
  ctx.fillRect(-34, -22, 13, 3);
  ctx.restore();

  const body = ctx.createLinearGradient(0, -34, 0, 23);
  body.addColorStop(0, "#ffffff");
  body.addColorStop(0.1, car.glow);
  body.addColorStop(0.34, car.color);
  body.addColorStop(0.62, car.color);
  body.addColorStop(0.88, "#243141");
  body.addColorStop(1, "#0b111b");
  ctx.shadowColor = car.glow;
  ctx.shadowBlur = 20;
  ctx.fillStyle = body;
  ctx.strokeStyle = "rgba(230,247,255,.76)";
  ctx.lineWidth = 1.7;
  ctx.beginPath();
  ctx.moveTo(-47, 5);
  ctx.quadraticCurveTo(-46, -3, -39, -7);
  ctx.lineTo(-23, -10);
  ctx.lineTo(-14, -25);
  ctx.quadraticCurveTo(-10, -32, 0, -33);
  ctx.lineTo(18, -32);
  ctx.quadraticCurveTo(25, -31, 30, -24);
  ctx.lineTo(39, -13);
  ctx.lineTo(48, -9);
  ctx.quadraticCurveTo(53, -6, 53, 1);
  ctx.lineTo(50, 9);
  ctx.quadraticCurveTo(48, 14, 41, 15);
  ctx.lineTo(34, 17);
  ctx.lineTo(29, 12);
  ctx.lineTo(21, 10);
  ctx.lineTo(16, 17);
  ctx.lineTo(-18, 17);
  ctx.lineTo(-24, 11);
  ctx.lineTo(-32, 10);
  ctx.lineTo(-37, 16);
  ctx.lineTo(-44, 13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.shadowBlur = 0;
  const glass = ctx.createLinearGradient(0, -31, 12, -9);
  glass.addColorStop(0, "#effbff");
  glass.addColorStop(0.12, "#90c4dd");
  glass.addColorStop(0.48, "#17354c");
  glass.addColorStop(1, "#071522");
  ctx.fillStyle = glass;
  ctx.strokeStyle = "rgba(220,245,255,.8)";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(-17, -13);
  ctx.lineTo(-9, -27);
  ctx.quadraticCurveTo(-7, -30, -1, -30);
  ctx.lineTo(15, -29);
  ctx.quadraticCurveTo(21, -28, 25, -22);
  ctx.lineTo(32, -13);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  ctx.strokeStyle = "rgba(235,249,255,.58)";
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-6, -28);
  ctx.lineTo(-11, -13);
  ctx.moveTo(15, -28);
  ctx.lineTo(21, -13);
  ctx.moveTo(-20, -11);
  ctx.lineTo(-13, 8);
  ctx.moveTo(31, -11);
  ctx.lineTo(28, 8);
  ctx.stroke();

  const hood = ctx.createLinearGradient(30, -15, 44, 5);
  hood.addColorStop(0, "rgba(255,255,255,.78)");
  hood.addColorStop(0.18, car.glow);
  hood.addColorStop(1, "rgba(5,14,24,.35)");
  ctx.fillStyle = hood;
  ctx.beginPath();
  ctx.moveTo(30, -12);
  ctx.lineTo(42, -8);
  ctx.quadraticCurveTo(49, -5, 50, 1);
  ctx.lineTo(45, 5);
  ctx.lineTo(31, 3);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = "rgba(255,255,255,.74)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-19, -6);
  ctx.quadraticCurveTo(1, -10, 25, -6);
  ctx.stroke();
  ctx.strokeStyle = "rgba(4,12,22,.55)";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-31, 6);
  ctx.lineTo(28, 7);
  ctx.stroke();

  const headlight = ctx.createLinearGradient(43, -8, 52, -2);
  headlight.addColorStop(0, "#eaffff");
  headlight.addColorStop(1, car.glow);
  ctx.fillStyle = headlight;
  ctx.shadowColor = car.glow;
  ctx.shadowBlur = 12;
  ctx.beginPath();
  ctx.moveTo(43, -8);
  ctx.lineTo(51, -5);
  ctx.lineTo(50, -1);
  ctx.lineTo(43, -3);
  ctx.closePath();
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.fillStyle = "#ff4f62";
  ctx.beginPath();
  ctx.moveTo(-45, -5);
  ctx.lineTo(-40, -6);
  ctx.lineTo(-39, -1);
  ctx.lineTo(-45, 0);
  ctx.closePath();
  ctx.fill();

  ctx.fillStyle = "rgba(4,12,21,.78)";
  ctx.beginPath();
  ctx.moveTo(4, -3);
  ctx.lineTo(11, -4);
  ctx.lineTo(13, 5);
  ctx.lineTo(2, 5);
  ctx.closePath();
  ctx.fill();
  ctx.fillStyle = "rgba(255,255,255,.72)";
  ctx.fillRect(6, -2, 2, 5);

  ctx.fillStyle = "rgba(8,15,23,.9)";
  ctx.beginPath();
  ctx.moveTo(47, 9);
  ctx.lineTo(51, 5);
  ctx.lineTo(48, 13);
  ctx.lineTo(37, 16);
  ctx.lineTo(31, 12);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = car.glow;
  ctx.globalAlpha = 0.9;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(-18, 16);
  ctx.lineTo(17, 16);
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.fillStyle = "rgba(255,255,255,.56)";
  ctx.beginPath();
  ctx.moveTo(-40, -5);
  ctx.quadraticCurveTo(-31, -12, -22, -11);
  ctx.lineTo(-20, -8);
  ctx.lineTo(-39, -3);
  ctx.closePath();
  ctx.fill();

  ctx.restore();
}

function drawBall() {
  const ballShadow = clamp(1 - (FLOOR - ball.y - ball.r) / 500, 0.2, 1);
  ctx.save();
  ctx.globalAlpha = 0.32 * ballShadow;
  ctx.fillStyle = "#000";
  ctx.beginPath();
  ctx.ellipse(ball.x, FLOOR - 4, ball.r * 1.2 * ballShadow, 10 * ballShadow, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
  const activeShield = Math.max(
    autoDrive ? autoDriveStates.blue.shieldTimer : 0,
    remoteAutoDrive ? autoDriveStates.orange.shieldTimer : 0,
  );
  if (activeShield > 0) {
    ctx.save();
    ctx.globalAlpha = 0.28 + Math.sin(performance.now() * 0.012) * 0.08;
    ctx.strokeStyle = "#d9ff58";
    ctx.lineWidth = 5;
    ctx.shadowColor = "#d9ff58";
    ctx.shadowBlur = 20;
    ctx.beginPath();
    ctx.arc(ball.x, ball.y, ball.r + 18, 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }
  ball.trail.forEach((point, i) => {
    ctx.globalAlpha = (1 - i / ball.trail.length) * 0.16;
    ctx.fillStyle = "#b9efff";
    ctx.beginPath();
    ctx.arc(point.x, point.y, ball.r * (1 - i / ball.trail.length * 0.5), 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.globalAlpha = 1;
  ctx.save();
  ctx.translate(ball.x, ball.y);
  ctx.rotate(Math.atan2(ball.vy, ball.vx) * 0.12);
  ctx.shadowColor = "#dffaff";
  ctx.shadowBlur = 18;
  const sphere = ctx.createRadialGradient(-15, -19, 3, 0, 0, ball.r);
  sphere.addColorStop(0, "#ffffff");
  sphere.addColorStop(.52, "#d5efff");
  sphere.addColorStop(1, "#63839d");
  ctx.fillStyle = sphere;
  ctx.beginPath();
  ctx.arc(0, 0, ball.r, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "#55748c";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(-30, -8);
  ctx.quadraticCurveTo(-8, -28, 22, -18);
  ctx.moveTo(-24, 18);
  ctx.quadraticCurveTo(0, 32, 29, 10);
  ctx.stroke();
  ctx.fillStyle = "#7998af";
  ctx.beginPath();
  ctx.arc(5, 2, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawArena() {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#192c40");
  sky.addColorStop(.42, "#101c29");
  sky.addColorStop(1, "#080f19");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  drawCrowd();
  drawRoofNet();

  const floor = ctx.createLinearGradient(0, FIELD_TOP, 0, FLOOR);
  floor.addColorStop(0, "#344c4b");
  floor.addColorStop(.46, "#263839");
  floor.addColorStop(1, "#121e25");
  ctx.fillStyle = floor;
  ctx.beginPath();
  ctx.moveTo(0, FIELD_TOP); ctx.lineTo(W, FIELD_TOP); ctx.lineTo(W, FLOOR); ctx.lineTo(0, FLOOR);
  ctx.closePath();
  ctx.fill();

  for (let stripe = 0; stripe < 12; stripe++) {
    const top = FIELD_TOP + 18 + stripe * 34;
    ctx.fillStyle = stripe % 2 ? "rgba(4,11,19,.12)" : "rgba(178,214,220,.035)";
    ctx.fillRect(0, top, W, 34);
  }

  const floorGlow = ctx.createRadialGradient(W / 2, FLOOR - 30, 80, W / 2, FLOOR - 30, 920);
  floorGlow.addColorStop(0, "rgba(120,176,171,.13)");
  floorGlow.addColorStop(1, "rgba(7,13,20,0)");
  ctx.fillStyle = floorGlow;
  ctx.fillRect(0, FIELD_TOP, W, FLOOR - FIELD_TOP);

  ctx.save();
  ctx.strokeStyle = "rgba(182,220,220,.09)";
  ctx.lineWidth = 3;
  for (let x = -700; x <= W + 700; x += 175) {
    ctx.beginPath();
    ctx.moveTo(W / 2, FIELD_TOP + 10);
    ctx.lineTo(x, FLOOR);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(7,14,20,.22)";
  ctx.lineWidth = 10;
  for (let y = FIELD_TOP + 90; y < FLOOR; y += 132) {
    const inset = (y - FIELD_TOP) * 0.58;
    ctx.beginPath();
    ctx.moveTo(inset, y);
    ctx.lineTo(W - inset, y);
    ctx.stroke();
  }
  ctx.strokeStyle = "rgba(155,205,202,.13)";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.ellipse(W / 2, (FIELD_TOP + FLOOR) / 2, 168, 60, 0, 0, Math.PI * 2);
  ctx.stroke();
  ctx.restore();

  drawEndWall("blue");
  drawEndWall("orange");
  drawGoal(WALL, "blue");
  drawGoal(W - WALL, "orange");

  const glassReflection = ctx.createLinearGradient(0, FLOOR - 100, 0, FLOOR);
  glassReflection.addColorStop(0, "rgba(175,213,218,0)");
  glassReflection.addColorStop(1, "rgba(175,213,218,.08)");
  ctx.fillStyle = glassReflection;
  ctx.fillRect(0, FLOOR - 100, W, 100);

  ctx.fillStyle = "#10191f";
  ctx.fillRect(0, FLOOR, W, H - FLOOR);
}

function drawCrowd() {
  const stand = ctx.createLinearGradient(0, 80, 0, FIELD_TOP);
  stand.addColorStop(0, "#283849");
  stand.addColorStop(.55, "#1c2a38");
  stand.addColorStop(1, "#101a25");
  ctx.fillStyle = stand;
  ctx.fillRect(0, 80, W, FIELD_TOP - 80);

  const crowdColors = ["#8ebce0", "#657e9a", "#d67f67", "#d8c797", "#52aab2", "#d9e3eb"];
  for (let row = 0; row < 10; row++) {
    const y = 95 + row * 29;
    ctx.fillStyle = row % 2 ? "rgba(4,10,18,.28)" : "rgba(255,255,255,.045)";
    ctx.fillRect(0, y + 15, W, 3);
    for (let column = 0; column < 120; column++) {
      const seed = (row * 37 + column * 19 + row * column * 7) % 31;
      ctx.fillStyle = crowdColors[seed % crowdColors.length];
      ctx.globalAlpha = 0.45 + (seed % 5) * 0.1;
      ctx.fillRect(8 + column * 16, y + (seed % 3), 6, 9 + seed % 4);
    }
  }
  ctx.globalAlpha = 1;

  for (let board = 0; board < 8; board++) {
    const x = 96 + board * 245;
    const y = 222 + (board % 2) * 24;
    const width = 138 + (board % 3) * 18;
    const accent = board % 2 ? "#ff9858" : "#52caff";
    ctx.fillStyle = "rgba(5,11,19,.84)";
    roundedRect(x, y, width, 54, 7);
    ctx.fill();
    ctx.strokeStyle = accent;
    ctx.globalAlpha = .68;
    ctx.lineWidth = 3;
    roundedRect(x, y, width, 54, 7);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.fillStyle = accent;
    ctx.font = "900 12px Arial";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(board % 2 ? "BOOST GARAGE" : "CIRCUIT // 02", x + width / 2, y + 20);
    ctx.fillStyle = "rgba(225,239,245,.74)";
    ctx.fillRect(x + 18, y + 36, width - 36, 3);
    ctx.fillStyle = accent;
    ctx.fillRect(x + 18, y + 36, (width - 36) * (.35 + (board % 4) * .14), 3);
  }

  const roof = ctx.createLinearGradient(0, 0, 0, 115);
  roof.addColorStop(0, "#0b111b");
  roof.addColorStop(1, "#253345");
  ctx.fillStyle = roof;
  ctx.fillRect(0, 0, W, 82);
  ctx.fillStyle = "rgba(216,236,255,.72)";
  for (let x = 70; x < W; x += 230) {
    ctx.beginPath();
    ctx.ellipse(x, 76, 48, 7, 0, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = "#111c29";
  ctx.fillRect(0, FIELD_TOP - 14, W, 14);
  ctx.fillStyle = "rgba(76,190,255,.3)";
  ctx.fillRect(0, FIELD_TOP - 14, W / 2, 4);
  ctx.fillStyle = "rgba(255,143,84,.3)";
  ctx.fillRect(W / 2, FIELD_TOP - 14, W / 2, 4);
}

function drawRoofNet() {
  ctx.save();
  ctx.beginPath();
  ctx.moveTo(0, 0);
  ctx.lineTo(W, 0);
  ctx.lineTo(W, 350);
  ctx.quadraticCurveTo(W * .72, 210, W / 2, 188);
  ctx.quadraticCurveTo(W * .28, 210, 0, 350);
  ctx.closePath();
  ctx.clip();

  const roofShade = ctx.createLinearGradient(0, 0, 0, 355);
  roofShade.addColorStop(0, "rgba(4,9,17,.85)");
  roofShade.addColorStop(.58, "rgba(8,15,24,.34)");
  roofShade.addColorStop(1, "rgba(8,15,24,0)");
  ctx.fillStyle = roofShade;
  ctx.fillRect(0, 0, W, 360);

  ctx.strokeStyle = "rgba(159,190,214,.2)";
  ctx.lineWidth = 2;
  for (let row = -1; row < 9; row++) {
    const y = row * 48 + 12;
    const offset = row % 2 ? 38 : 0;
    for (let x = -60 + offset; x < W + 70; x += 76) {
      ctx.beginPath();
      ctx.moveTo(x - 19, y);
      ctx.lineTo(x - 10, y - 16);
      ctx.lineTo(x + 10, y - 16);
      ctx.lineTo(x + 19, y);
      ctx.lineTo(x + 10, y + 16);
      ctx.lineTo(x - 10, y + 16);
      ctx.closePath();
      ctx.stroke();
    }
  }

  ctx.lineWidth = 10;
  ctx.strokeStyle = "rgba(6,11,18,.9)";
  ctx.beginPath();
  ctx.moveTo(-20, 346);
  ctx.quadraticCurveTo(120, 55, W / 2, 2);
  ctx.quadraticCurveTo(W - 120, 55, W + 20, 346);
  ctx.stroke();
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(120,174,207,.7)";
  ctx.beginPath();
  ctx.moveTo(-20, 346);
  ctx.quadraticCurveTo(120, 55, W / 2, 2);
  ctx.quadraticCurveTo(W - 120, 55, W + 20, 346);
  ctx.stroke();

  ctx.strokeStyle = "rgba(123,158,188,.18)";
  ctx.lineWidth = 3;
  for (let x = -260; x <= W + 260; x += 240) {
    ctx.beginPath();
    ctx.moveTo(W / 2, 25);
    ctx.lineTo(x, 340);
    ctx.stroke();
  }
  ctx.restore();
}

function drawGoal(x, side) {
  const isBlue = side === "blue";
  const goalX = isBlue ? 0 : W - WALL;
  const goalColor = isBlue ? "#35bfff" : "#ff8747";
  const backX = isBlue ? goalX : goalX + WALL;
  ctx.save();
  ctx.beginPath();
  ctx.rect(goalX, GOAL_TOP, WALL, GOAL_BOTTOM - GOAL_TOP);
  ctx.clip();
  const pocket = ctx.createLinearGradient(goalX, GOAL_TOP, goalX + WALL, GOAL_BOTTOM);
  pocket.addColorStop(0, isBlue ? "rgba(53,191,255,.25)" : "rgba(255,135,71,.25)");
  pocket.addColorStop(1, "rgba(3,8,15,.94)");
  ctx.fillStyle = pocket;
  ctx.fillRect(goalX, GOAL_TOP, WALL, GOAL_BOTTOM - GOAL_TOP);
  ctx.strokeStyle = isBlue ? "rgba(127,225,255,.3)" : "rgba(255,190,151,.3)";
  ctx.lineWidth = 1;
  for (let y = GOAL_TOP + 16; y < GOAL_BOTTOM; y += 23) {
    ctx.beginPath();
    ctx.moveTo(goalX, y);
    ctx.lineTo(goalX + WALL, y);
    ctx.stroke();
  }
  for (let xLine = goalX + 16; xLine < goalX + WALL; xLine += 22) {
    ctx.beginPath();
    ctx.moveTo(xLine, GOAL_TOP);
    ctx.lineTo(xLine, GOAL_BOTTOM);
    ctx.stroke();
  }

  ctx.fillStyle = "rgba(3,8,15,.78)";
  ctx.fillRect(backX - (isBlue ? 0 : 7), GOAL_TOP + 48, isBlue ? 9 : 9, GOAL_BOTTOM - GOAL_TOP - 96);
  ctx.fillStyle = goalColor;
  ctx.globalAlpha = .8;
  ctx.fillRect(backX + (isBlue ? 7 : -2), GOAL_TOP + 58, 4, GOAL_BOTTOM - GOAL_TOP - 116);
  ctx.restore();

  const frontX = isBlue ? WALL : W - WALL;
  const left = isBlue ? 0 : W - WALL;
  const right = left + WALL;
  const radius = 54;
  const tracePortal = () => {
    ctx.beginPath();
    if (isBlue) {
      ctx.moveTo(frontX, GOAL_TOP + radius);
      ctx.quadraticCurveTo(frontX, GOAL_TOP, frontX - radius, GOAL_TOP);
      ctx.lineTo(left + radius, GOAL_TOP);
      ctx.quadraticCurveTo(left, GOAL_TOP, left, GOAL_TOP + radius);
      ctx.lineTo(left, GOAL_BOTTOM - radius);
      ctx.quadraticCurveTo(left, GOAL_BOTTOM, left + radius, GOAL_BOTTOM);
      ctx.lineTo(frontX - radius, GOAL_BOTTOM);
      ctx.quadraticCurveTo(frontX, GOAL_BOTTOM, frontX, GOAL_BOTTOM - radius);
      ctx.lineTo(frontX, GOAL_TOP + radius);
    } else {
      ctx.moveTo(frontX, GOAL_TOP + radius);
      ctx.quadraticCurveTo(frontX, GOAL_TOP, frontX + radius, GOAL_TOP);
      ctx.lineTo(right - radius, GOAL_TOP);
      ctx.quadraticCurveTo(right, GOAL_TOP, right, GOAL_TOP + radius);
      ctx.lineTo(right, GOAL_BOTTOM - radius);
      ctx.quadraticCurveTo(right, GOAL_BOTTOM, right - radius, GOAL_BOTTOM);
      ctx.lineTo(frontX + radius, GOAL_BOTTOM);
      ctx.quadraticCurveTo(frontX, GOAL_BOTTOM, frontX, GOAL_BOTTOM - radius);
      ctx.lineTo(frontX, GOAL_TOP + radius);
    }
    ctx.closePath();
  };

  ctx.save();
  ctx.strokeStyle = goalColor;
  ctx.shadowColor = ctx.strokeStyle;
  ctx.shadowBlur = 30;
  ctx.lineWidth = 34;
  tracePortal();
  ctx.strokeStyle = "rgba(5,11,19,.96)";
  ctx.stroke();
  ctx.lineWidth = 21;
  ctx.strokeStyle = goalColor;
  ctx.stroke();
  ctx.shadowBlur = 0;
  ctx.lineWidth = 5;
  ctx.strokeStyle = "rgba(232,248,255,.88)";
  tracePortal();
  ctx.stroke();
  ctx.restore();
}

function drawEndWall(side) {
  const isBlue = side === "blue";
  const x = isBlue ? 0 : W - WALL;
  const accent = isBlue ? "#35bfff" : "#ff8747";
  const wall = ctx.createLinearGradient(x, 0, x + WALL, 0);
  wall.addColorStop(0, "#0c1724");
  wall.addColorStop(.72, "#1d3043");
  wall.addColorStop(1, "#435466");
  ctx.fillStyle = wall;
  ctx.fillRect(x, 18, WALL, GOAL_TOP - 18);
  ctx.fillStyle = "#101923";
  ctx.fillRect(x, GOAL_BOTTOM, WALL, FLOOR - GOAL_BOTTOM);

  ctx.strokeStyle = "rgba(210,230,245,.14)";
  ctx.lineWidth = 2;
  for (let y = 55; y < GOAL_TOP; y += 54) {
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + WALL, y);
    ctx.stroke();
  }
  ctx.fillStyle = accent;
  ctx.globalAlpha = .78;
  ctx.fillRect(isBlue ? WALL - 8 : x, 20, 8, GOAL_TOP - 20);
  ctx.fillRect(isBlue ? WALL - 8 : x, GOAL_BOTTOM, 8, FLOOR - GOAL_BOTTOM);
  ctx.globalAlpha = 1;
  ctx.fillStyle = "rgba(2,8,14,.72)";
  ctx.fillRect(isBlue ? WALL - 4 : x, GOAL_TOP - 5, 4, GOAL_BOTTOM - GOAL_TOP + 10);

  ctx.save();
  ctx.globalAlpha = .24;
  ctx.strokeStyle = "#b3c9d4";
  ctx.lineWidth = 2;
  for (let y = GOAL_BOTTOM + 18; y < FLOOR; y += 20) {
    ctx.beginPath();
    ctx.moveTo(x + 12, y);
    ctx.lineTo(x + WALL - 12, y);
    ctx.stroke();
  }
  ctx.restore();
}

function drawHUD() {
  ctx.save();
  ctx.shadowColor = "rgba(0,0,0,.4)";
  ctx.shadowBlur = 22;
  ctx.fillStyle = "rgba(10,16,19,.84)";
  roundedRect(W / 2 - 230, 24, 460, 100, 18);
  ctx.fill();
  ctx.shadowBlur = 0;
  ctx.strokeStyle = "rgba(233,245,224,.13)";
  ctx.lineWidth = 2;
  roundedRect(W / 2 - 230, 24, 460, 100, 18);
  ctx.stroke();

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.font = "900 54px Arial";
  ctx.fillStyle = "#52caff";
  ctx.fillText(blueScore, W / 2 - 92, 63);
  ctx.fillStyle = "rgba(235,245,230,.3)";
  ctx.fillRect(W / 2 - 20, 43, 40, 3);
  ctx.fillStyle = "#ff9858";
  ctx.fillText(orangeScore, W / 2 + 92, 63);

  const time = Math.max(0, Math.ceil(matchTime));
  const seconds = String(time % 60).padStart(2, "0");
  ctx.fillStyle = "#f3f5ef";
  ctx.font = "800 22px Arial";
  ctx.fillText(`${Math.floor(time / 60)}:${seconds}`, W / 2, 91);

  ctx.textAlign = "left";
  ctx.font = "800 15px Arial";
  ctx.fillStyle = "#9ca9a2";
  ctx.fillText("STYLE", W / 2 + 214, 57);
  ctx.font = "900 25px Arial";
  ctx.fillStyle = "#d9ff58";
  ctx.fillText(String(trickScore), W / 2 + 214, 88);
  ctx.restore();
}

function drawBoost(car, x, y, color, label, alignRight = false) {
  const width = 220;
  const barY = y + 28;
  const fillWidth = (width - 4) * car.boost / 100;
  ctx.save();
  ctx.textAlign = alignRight ? "right" : "left";
  ctx.textBaseline = "middle";
  ctx.font = "800 14px Arial";
  ctx.fillStyle = color;
  ctx.fillText(label, alignRight ? x + width : x, y + 8);
  ctx.textAlign = alignRight ? "left" : "right";
  ctx.font = "800 13px Arial";
  ctx.fillStyle = "#eef3e8";
  ctx.fillText(`${Math.round(car.boost)}`, alignRight ? x : x + width, y + 8);
  ctx.fillStyle = "rgba(5,10,11,.76)";
  roundedRect(x, barY, width, 15, 7);
  ctx.fill();
  ctx.fillStyle = color;
  roundedRect(x + 2, barY + 2, Math.max(0, fillWidth), 11, 5);
  ctx.fill();
  ctx.restore();
}

function render() {
  ctx.clearRect(0, 0, W, H);
  drawArena();
  drawBoost(player, 38, 34, "#4cbefe", "BLUE / YOU");
  drawBoost(opponent, W - 258, 34, "#ff9858", "ORANGE / RIVAL", true);
  drawBall();
  drawCar(player);
  drawCar(opponent);
  drawHUD();
}

function loop(timestamp) {
  const dt = Math.min((timestamp - lastTime) / 1000 || 0, 0.033);
  lastTime = timestamp;
  update(dt);
  updateNetworkFrame(timestamp);
  render();
  requestAnimationFrame(loop);
}

function bindHoldButton(id, key) {
  const button = document.getElementById(id);
  const press = (event) => {
    event.preventDefault();
    keys[key] = true;
    button.classList.add("active");
  };
  const release = (event) => {
    event.preventDefault();
    keys[key] = false;
    button.classList.remove("active");
  };
  button.addEventListener("pointerdown", press);
  button.addEventListener("pointerup", release);
  button.addEventListener("pointerleave", release);
  button.addEventListener("pointercancel", release);
}

bindHoldButton("leftButton", "left");
bindHoldButton("rightButton", "right");
bindHoldButton("boostButton", "boost");
bindHoldButton("aimButton", "up");
bindHoldButton("trickButton", "trickRight");

function toggleAutoDrive() {
  if (multiplayer.role === "guest") {
    guestAutoDrive = !guestAutoDrive;
    if (!guestAutoDrive) {
      autoDriveStates.orange.possessionTimer = 0;
      autoDriveStates.orange.shieldTimer = 0;
    }
    updateMultiplayerControls();
    sendNetworkMessage({
      type: "input",
      autoDrive: guestAutoDrive,
      controls: safeRemoteControls(keys),
    });
    return;
  }
  autoDrive = !autoDrive;
  if (!autoDrive) {
    autoDriveStates.blue.possessionTimer = 0;
    autoDriveStates.blue.shieldTimer = 0;
  }
  updateMultiplayerControls();
}

document.getElementById("jumpButton").addEventListener("pointerdown", (event) => {
  event.preventDefault();
  keys.jump = true;
  event.currentTarget.classList.add("active");
  handleJump();
});
document.getElementById("jumpButton").addEventListener("pointerup", (event) => {
  event.preventDefault();
  keys.jump = false;
  event.currentTarget.classList.remove("active");
});

function clearControls() {
  for (const key of Object.keys(keys)) keys[key] = false;
  document.querySelectorAll(".control-button.active").forEach((button) => {
    button.classList.remove("active");
  });
  if (multiplayer.role === "guest") {
    sendNetworkMessage({ type: "input", autoDrive: guestAutoDrive, controls: { ...EMPTY_CONTROLS } });
  }
}

function setPaused(nextPaused) {
  if (gameOver || multiplayer.role === "guest") return;
  paused = nextPaused;
  pauseOverlay.hidden = !paused;
  pauseButton.setAttribute("aria-pressed", String(paused));
  pauseButton.setAttribute("aria-label", paused ? "Resume match" : "Pause match");
  pauseButton.firstChild.textContent = paused ? "RESUME " : "PAUSE ";
  pauseMessage.textContent = "Press ESC to resume when you're ready.";
  if (paused) clearControls();
  if (!paused) pauseButton.focus();
}

function openSettings() {
  pendingBinding = null;
  settingsPausedGame = !paused && !gameOver && multiplayer.role !== "guest";
  if (settingsPausedGame) setPaused(true);
  else clearControls();
  syncControlDisplays();
  settingsOverlay.hidden = false;
}

function closeSettings() {
  pendingBinding = null;
  syncControlDisplays();
  settingsOverlay.hidden = true;
  if (settingsPausedGame) {
    settingsPausedGame = false;
    setPaused(false);
  }
  settingsButton.focus();
}

window.addEventListener("keydown", (event) => {
  if (pendingBinding) {
    if (event.repeat) return;
    if (event.code === "Escape") {
      pendingBinding = null;
      syncControlDisplays();
      settingsMessage.textContent = "Control change cancelled.";
      settingsMessage.classList.remove("error");
    } else {
      assignControlBinding(pendingBinding, event.code);
    }
    return;
  }
  if (event.code === "Escape" && !event.repeat && !settingsOverlay.hidden) {
    closeSettings();
    return;
  }
  if (event.target?.closest?.("input, textarea, select") || event.target?.isContentEditable) return;
  if (event.code === "Escape" && !event.repeat) {
    setPaused(!paused);
    return;
  }
  if (paused || !settingsOverlay.hidden) return;
  if (event.code === "KeyF" && !event.repeat) toggleAutoDrive();
  const action = actionForKey(event.code);
  if (!action) return;
  event.preventDefault();
  if (action === "jump") {
    if (!event.repeat) handleJump();
  }
  keys[action] = true;
});

window.addEventListener("keyup", (event) => {
  if (event.target?.closest?.("input, textarea, select") || event.target?.isContentEditable) return;
  const action = actionForKey(event.code);
  if (action) keys[action] = false;
});

window.addEventListener("blur", clearControls);
document.getElementById("restartButton").addEventListener("click", startMatch);
document.getElementById("playAgainButton").addEventListener("click", startMatch);
document.getElementById("resumeButton").addEventListener("click", () => setPaused(false));
document.getElementById("pauseRestartButton").addEventListener("click", startMatch);
pauseButton.addEventListener("click", () => setPaused(!paused));
autoDriveButton.addEventListener("click", toggleAutoDrive);
partyButton.addEventListener("click", () => {
  if (multiplayer.role === "offline") {
    partySetup.hidden = false;
    partyLobby.hidden = true;
    setPartyMessage("Create a room and share its code, or join a friend's room.");
  } else {
    setPartyLobby(
      multiplayer.roomCode,
      multiplayer.connection?.open
        ? "You're connected. Share the code with a friend if they need it."
        : "Waiting for a friend to join. Share the code above.",
    );
  }
  partyOverlay.hidden = false;
});
document.getElementById("closePartyButton").addEventListener("click", () => {
  partyOverlay.hidden = true;
});
document.getElementById("createPartyButton").addEventListener("click", createParty);
document.getElementById("joinPartyButton").addEventListener("click", joinParty);
document.getElementById("partyCodeInput").addEventListener("input", (event) => {
  event.currentTarget.value = event.currentTarget.value
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "")
    .slice(0, 6);
});
document.getElementById("partyCodeInput").addEventListener("keydown", (event) => {
  if (event.key === "Enter") joinParty();
});
document.getElementById("copyPartyCodeButton").addEventListener("click", () => {
  if (!navigator.clipboard?.writeText) {
    setPartyMessage("Clipboard access is unavailable. Select and copy the code above.");
    return;
  }
  navigator.clipboard.writeText(multiplayer.roomCode)
    .then(() => setPartyMessage("Party code copied. Send it to your friend."))
    .catch((error) => setPartyMessage(`Couldn't copy the code: ${error.message}`));
});
document.getElementById("leavePartyButton").addEventListener("click", () => leaveParty());
settingsButton.addEventListener("click", openSettings);
document.getElementById("closeSettingsButton").addEventListener("click", closeSettings);
document.querySelectorAll(".binding-button").forEach((button) => {
  button.addEventListener("click", () => {
    pendingBinding = button.dataset.control;
    settingsMessage.textContent = `Press a key for ${CONTROL_NAMES[pendingBinding]}. Press Escape to cancel.`;
    settingsMessage.classList.remove("error");
    syncControlDisplays();
  });
});
document.getElementById("resetControlsButton").addEventListener("click", () => {
  controlBindings = { ...DEFAULT_CONTROL_BINDINGS };
  pendingBinding = null;
  syncControlDisplays();
  saveControlBindings();
});
document.getElementById("soundButton").addEventListener("click", (event) => {
  audioEnabled = !audioEnabled;
  event.currentTarget.textContent = audioEnabled ? "SFX ON" : "SFX OFF";
});

loadControlBindings();
syncControlDisplays();
resetPositions();
updateMultiplayerControls();
requestAnimationFrame(loop);
