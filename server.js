const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const players = {};
const nextbot = { x: 0, y: 2, z: -56, speed: 7.5 };
const TICK_RATE = 20;

const PREP_DURATION = 30;
const ROUND_DURATION = 120;

const round = {
  phase: 'menu', // 'menu' | 'prep' | 'active' | 'ended'
  timer: PREP_DURATION,
  message: 'Press START GAME to begin',
  resetDelay: 0,
};

// Shared 2D obstacle grid for Nextbot BFS shortest pathfinding
const GRID_MIN = -80;
const GRID_MAX = 80;
const CELL = 2; // 2-unit cells for tighter doorways & hallways
const GRID_W = (GRID_MAX - GRID_MIN) / CELL;
const blocked = Array.from({ length: GRID_W }, () => Array(GRID_W).fill(false));

function blockRect(minX, maxX, minZ, maxZ) {
  const gx0 = Math.max(0, Math.floor((minX - GRID_MIN) / CELL));
  const gx1 = Math.min(GRID_W - 1, Math.floor((maxX - GRID_MIN) / CELL));
  const gz0 = Math.max(0, Math.floor((minZ - GRID_MIN) / CELL));
  const gz1 = Math.min(GRID_W - 1, Math.floor((maxZ - GRID_MIN) / CELL));
  for (let x = gx0; x <= gx1; x++) {
    for (let z = gz0; z <= gz1; z++) {
      blocked[x][z] = true;
    }
  }
}

function blockBoxCenter(cx, cz, w, d) {
  blockRect(cx - w / 2, cx + w / 2, cz - d / 2, cz + d / 2);
}

// Wall helper matching client (supports multiple doors per wall)
function blockWallWithDoors(x0, z0, x1, z1, thick, doors = []) {
  const horiz = Math.abs(z1 - z0) < 0.001;
  if (horiz) {
    const minX = Math.min(x0, x1);
    const maxX = Math.max(x0, x1);
    const z = z0;
    const sorted = [...doors].sort((a, b) => a.center - b.center);
    let cursor = minX;
    for (const d of sorted) {
      const gapStart = d.center - d.width / 2;
      const gapEnd = d.center + d.width / 2;
      if (gapStart > cursor) blockRect(cursor, gapStart, z - thick / 2, z + thick / 2);
      cursor = Math.max(cursor, gapEnd);
    }
    if (cursor < maxX) blockRect(cursor, maxX, z - thick / 2, z + thick / 2);
  } else {
    const minZ = Math.min(z0, z1);
    const maxZ = Math.max(z0, z1);
    const x = x0;
    const sorted = [...doors].sort((a, b) => a.center - b.center);
    let cursor = minZ;
    for (const d of sorted) {
      const gapStart = d.center - d.width / 2;
      const gapEnd = d.center + d.width / 2;
      if (gapStart > cursor) blockRect(x - thick / 2, x + thick / 2, cursor, gapStart);
      cursor = Math.max(cursor, gapEnd);
    }
    if (cursor < maxZ) blockRect(x - thick / 2, x + thick / 2, cursor, maxZ);
  }
}

// Register Evade-style compound rooms & interior partitions
function buildPathGrid() {
  const T = 1.0;

  // 1. NORTH OFFICE COMPLEX (cx: -28, cz: -28, w: 32, d: 24)
  blockWallWithDoors(-44, -40, -12, -40, T, [{ center: -28, width: 5.5 }]);
  blockWallWithDoors(-44, -16, -12, -16, T, [{ center: -22, width: 5.5 }]);
  blockWallWithDoors(-44, -40, -44, -16, T, [{ center: -28, width: 5.5 }]);
  blockWallWithDoors(-12, -40, -12, -16, T, [{ center: -33, width: 5.5 }]);
  // Interior room dividers
  blockWallWithDoors(-28, -40, -28, -25, T, [{ center: -31, width: 4.5 }]);
  blockWallWithDoors(-44, -28, -32, -28, T, [{ center: -36, width: 4.5 }]);

  // 2. EAST WAREHOUSE HANGAR (cx: 32, cz: -24, w: 30, d: 32)
  blockWallWithDoors(17, -40, 47, -40, T, [{ center: 32, width: 6.5 }]);
  blockWallWithDoors(17, -8, 47, -8, T, [{ center: 25, width: 6.5 }, { center: 40, width: 6.5 }]);
  blockWallWithDoors(17, -40, 17, -8, T, [{ center: -24, width: 6.5 }]);
  blockWallWithDoors(47, -40, 47, -8, T, [{ center: -24, width: 5.5 }]);
  // Cargo racks inside warehouse
  blockBoxCenter(27, -28, 6, 4);
  blockBoxCenter(39, -20, 5, 7);

  // 3. SOUTH APARTMENT / SAFEHOUSE BLOCK (cx: -24, cz: 28, w: 36, d: 24)
  blockWallWithDoors(-42, 16, -6, 16, T, [{ center: -16, width: 5.5 }, { center: -33, width: 5.5 }]);
  blockWallWithDoors(-42, 40, -6, 40, T, [{ center: -24, width: 5.5 }]);
  blockWallWithDoors(-42, 16, -42, 40, T, [{ center: 28, width: 5.5 }]);
  blockWallWithDoors(-6, 16, -6, 40, T, [{ center: 28, width: 5.5 }]);
  // Hallway & rooms
  blockWallWithDoors(-42, 27, -15, 27, T, [{ center: -35, width: 4.5 }, { center: -20, width: 4.5 }]);
  blockWallWithDoors(-24, 27, -24, 40, T, [{ center: 34, width: 4.5 }]);

  // 4. SOUTHEAST LAB / CONTAINMENT WING (cx: 28, cz: 28, w: 28, d: 24)
  blockWallWithDoors(14, 16, 42, 16, T, [{ center: 28, width: 5.5 }]);
  blockWallWithDoors(14, 40, 42, 40, T, [{ center: 28, width: 5.5 }]);
  blockWallWithDoors(14, 16, 14, 40, T, [{ center: 28, width: 5.5 }]);
  blockWallWithDoors(42, 16, 42, 40, T, [{ center: 24, width: 5.5 }]);
  // Center containment pillar
  blockBoxCenter(28, 28, 6, 6);

  // 5. BACKROOMS / NORTH GATEHOUSE (cx: 0, cz: -56, w: 26, d: 16)
  blockWallWithDoors(-13, -64, 13, -64, T, []);
  blockWallWithDoors(-13, -48, 13, -48, T, [{ center: -6, width: 5.5 }, { center: 6, width: 5.5 }]);
  blockWallWithDoors(-13, -64, -13, -48, T, []);
  blockWallWithDoors(13, -64, 13, -48, T, []);

  // Central courtyard plaza deck (solid block on grid so bot routes around stairs/edges)
  blockBoxCenter(0, 0, 12, 12);
}

buildPathGrid();

function toGrid(v) {
  return Math.max(0, Math.min(GRID_W - 1, Math.floor((v - GRID_MIN) / CELL)));
}
function toWorld(g) {
  return GRID_MIN + (g + 0.5) * CELL;
}

function findNextStep(sx, sz, tx, tz) {
  const startX = toGrid(sx), startZ = toGrid(sz);
  const goalX = toGrid(tx), goalZ = toGrid(tz);
  if (startX === goalX && startZ === goalZ) return { x: tx, z: tz };

  const visited = Array.from({ length: GRID_W }, () => Array(GRID_W).fill(false));
  const parent = Array.from({ length: GRID_W }, () => Array(GRID_W).fill(null));
  const queue = [[startX, startZ]];
  visited[startX][startZ] = true;

  const dirs = [[1, 0], [-1, 0], [0, 1], [0, -1]];
  let found = false;

  while (queue.length > 0) {
    const [cx, cz] = queue.shift();
    if (cx === goalX && cz === goalZ) {
      found = true;
      break;
    }
    for (const [dx, dz] of dirs) {
      const nx = cx + dx, nz = cz + dz;
      if (nx < 0 || nz < 0 || nx >= GRID_W || nz >= GRID_W) continue;
      if (visited[nx][nz]) continue;
      if (blocked[nx][nz] && !(nx === goalX && nz === goalZ)) continue;
      visited[nx][nz] = true;
      parent[nx][nz] = [cx, cz];
      queue.push([nx, nz]);
    }
  }

  if (!found) return { x: tx, z: tz };

  let cur = [goalX, goalZ];
  while (
    parent[cur[0]][cur[1]] &&
    !(parent[cur[0]][cur[1]][0] === startX && parent[cur[0]][cur[1]][1] === startZ)
  ) {
    cur = parent[cur[0]][cur[1]];
  }
  return { x: toWorld(cur[0]), z: toWorld(cur[1]) };
}

function resetRound(toMenu = false) {
  round.phase = toMenu ? 'menu' : 'prep';
  round.timer = PREP_DURATION;
  round.message = toMenu ? 'Press START GAME to begin' : 'Get ready!';
  round.resetDelay = 0;

  nextbot.x = 0;
  nextbot.y = 2;
  nextbot.z = -56;

  for (const id in players) {
    players[id].downed = false;
  }
}

io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  players[socket.id] = {
    id: socket.id,
    x: (Math.random() - 0.5) * 6,
    y: 1.7,
    z: 10,
    yaw: 0,
    downed: false,
    color: Math.floor(Math.random() * 0xffffff),
  };

  socket.emit('init', { id: socket.id, players, nextbot, round });
  socket.broadcast.emit('playerJoined', players[socket.id]);

  socket.on('startGame', () => {
    if (round.phase === 'menu' || round.phase === 'ended') {
      resetRound(false);
    }
  });

  socket.on('move', (data) => {
    const p = players[socket.id];
    if (!p) return;
    p.x = data.x;
    p.y = data.y;
    p.z = data.z;
    p.yaw = data.yaw;
  });

  socket.on('revive', (targetId) => {
    const healer = players[socket.id];
    const target = players[targetId];
    if (!healer || !target || healer.downed || !target.downed) return;
    const dist = Math.hypot(healer.x - target.x, healer.z - target.z);
    if (dist < 3.5) {
      target.downed = false;
    }
  });

  socket.on('disconnect', () => {
    delete players[socket.id];
    io.emit('playerLeft', socket.id);
  });
});

let pathTimer = 0;
let currentWaypoint = { x: nextbot.x, z: nextbot.z };

setInterval(() => {
  const dt = 1 / TICK_RATE;
  const playerList = Object.values(players);

  if (playerList.length > 0) {
    if (round.phase === 'prep') {
      round.timer -= dt;
      if (round.timer <= 0) {
        round.phase = 'active';
        round.timer = ROUND_DURATION;
        round.message = 'SURVIVE!';
      }
    } else if (round.phase === 'active') {
      round.timer -= dt;

      let target = null;
      let minDist = Infinity;
      let aliveCount = 0;

      for (const p of playerList) {
        if (p.downed) continue;
        aliveCount++;
        const d = Math.hypot(p.x - nextbot.x, p.z - nextbot.z);
        if (d < minDist) {
          minDist = d;
          target = p;
        }
      }

      if (target) {
        pathTimer -= dt;
        if (pathTimer <= 0) {
          pathTimer = 0.25;
          currentWaypoint = findNextStep(nextbot.x, nextbot.z, target.x, target.z);
        }

        const dx = currentWaypoint.x - nextbot.x;
        const dz = currentWaypoint.z - nextbot.z;
        const dy = (target.y + 0.3) - nextbot.y;
        const len = Math.hypot(dx, dz) || 1;

        nextbot.x += (dx / len) * nextbot.speed * dt;
        nextbot.z += (dz / len) * nextbot.speed * dt;
        nextbot.y += dy * Math.min(1, dt * 4);

        const distToPlayer = Math.hypot(target.x - nextbot.x, target.y - nextbot.y, target.z - nextbot.z);
        if (distToPlayer < 2.2) {
          target.downed = true;
        }
      }

      if (round.timer <= 0) {
        round.phase = 'ended';
        round.timer = 0;
        round.message = 'YOU SURVIVED! Press START for next round';
      } else if (aliveCount === 0) {
        round.phase = 'ended';
        round.timer = 0;
        round.message = 'EVERYONE DOWNED! Press START to retry';
      }
    }
  } else {
    resetRound(true);
  }

  io.emit('state', { players, nextbot, round });
}, 1000 / TICK_RATE);

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Evade server running at http://localhost:${PORT}`);
});