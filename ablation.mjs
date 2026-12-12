// ablation.mjs — headless ablation for THE MAZE REMEMBERS.
//
// Question: does the "maze learns your route and seals your hottest
// corridor" rule actually change play, or is it decoration?
//
// Method: a greedy bot (always BFS-shortest path to nearest shard, then
// the exit) plays all 3 levels across 200 seeds under three conditions:
//   A-off : learning disabled (plain maze)
//   A-on  : learning enabled (the shipped game)
//   B-on  : learning enabled + bot spends its Forget charges whenever the
//           cracking tile lies on its planned route
// If A-on costs measurably more steps than A-off, and B recovers some of
// that cost, the mechanism is load-bearing.
//
// Run: node ablation.mjs

const LEVELS = [
  { w: 15, h: 11, learnEvery: 14 },
  { w: 19, h: 13, learnEvery: 11 },
  { w: 23, h: 15, learnEvery: 9 },
];
const WARN_STEPS = 3;
const FORGETS_PER_LEVEL = 2;
const FORGET_STEP_COST = 5;
const SEEDS = 200;
const DIRS = [[1, 0], [-1, 0], [0, 1], [0, -1]];
const key = (x, y) => x + "," + y;

function mulberry32(a) {
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function generateMaze(w, h, rng) {
  const grid = Array.from({ length: h }, () => new Array(w).fill(1));
  const stack = [[1, 1]];
  grid[1][1] = 0;
  while (stack.length) {
    const [cx, cy] = stack[stack.length - 1];
    const options = [];
    for (const [dx, dy] of DIRS) {
      const nx = cx + dx * 2, ny = cy + dy * 2;
      if (nx > 0 && ny > 0 && nx < w - 1 && ny < h - 1 && grid[ny][nx] === 1) options.push([dx, dy]);
    }
    if (!options.length) { stack.pop(); continue; }
    const [dx, dy] = options[(rng() * options.length) | 0];
    grid[cy + dy][cx + dx] = 0;
    grid[cy + dy * 2][cx + dx * 2] = 0;
    stack.push([cx + dx * 2, cy + dy * 2]);
  }
  let loops = Math.floor(w * h * 0.055);
  let guard = 0;
  while (loops > 0 && guard++ < 400) {
    const x = 1 + ((rng() * (w - 2)) | 0);
    const y = 1 + ((rng() * (h - 2)) | 0);
    if (grid[y][x] !== 1) continue;
    const horiz = grid[y][x - 1] === 0 && grid[y][x + 1] === 0;
    const vert = grid[y - 1][x] === 0 && grid[y + 1][x] === 0;
    if (horiz !== vert) { grid[y][x] = 0; loops--; }
  }
  return grid;
}

function bfs(grid, sealed, sx, sy, extraBlocked) {
  const h = grid.length, w = grid[0].length;
  const dist = new Map([[key(sx, sy), 0]]);
  const prev = new Map();
  const queue = [[sx, sy]];
  for (let i = 0; i < queue.length; i++) {
    const [x, y] = queue[i];
    const d = dist.get(key(x, y));
    for (const [dx, dy] of DIRS) {
      const nx = x + dx, ny = y + dy, k = key(nx, ny);
      if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
      if (grid[ny][nx] === 1 || sealed.has(k) || k === extraBlocked || dist.has(k)) continue;
      dist.set(k, d + 1);
      prev.set(k, key(x, y));
      queue.push([nx, ny]);
    }
  }
  return { dist, prev };
}

function pathTo(prev, sx, sy, tx, ty) {
  const path = [];
  let cur = key(tx, ty);
  if (cur !== key(sx, sy) && !prev.has(cur)) return null;
  while (cur !== key(sx, sy)) {
    const [x, y] = cur.split(",").map(Number);
    path.push([x, y]);
    cur = prev.get(cur);
  }
  return path.reverse();
}

// One full 3-level run for a seed. learning: bool, useForget: bool.
function playRun(seed, learning, useForget) {
  let totalSteps = 0, totalSeals = 0, forgetsUsed = 0;

  for (let level = 1; level <= 3; level++) {
    const cfg = LEVELS[level - 1];
    const rng = mulberry32((seed ^ (level * 1013904223)) >>> 0);
    const grid = generateMaze(cfg.w, cfg.h, rng);
    const start = { x: 1, y: 1 };
    const player = { x: 1, y: 1 };
    const heat = new Map([[key(1, 1), 1]]);
    const sealed = new Set();
    let countdown = cfg.learnEvery;
    let warnTile = null;
    let forgets = FORGETS_PER_LEVEL;

    const { dist: dist0 } = bfs(grid, sealed, 1, 1, null);
    let exit = { x: 1, y: 1 }, farD = -1;
    const floors = [];
    for (let y = 0; y < cfg.h; y++) for (let x = 0; x < cfg.w; x++) {
      if (grid[y][x] !== 0) continue;
      const d = dist0.get(key(x, y));
      if (d === undefined) continue;
      floors.push({ x, y, d });
      if (d > farD) { farD = d; exit = { x, y }; }
    }
    const candidates = floors
      .filter(f => f.d >= Math.floor(farD * 0.38) && !(f.x === exit.x && f.y === exit.y))
      .sort((a, b) => b.d - a.d);
    const shards = [];
    for (const c of candidates) {
      if (shards.length >= 3) break;
      if (shards.every(s => Math.abs(s.x - c.x) + Math.abs(s.y - c.y) >= 5)) {
        shards.push({ x: c.x, y: c.y, taken: false });
      }
    }
    for (const c of candidates) {
      if (shards.length >= 3) break;
      if (!shards.some(s => s.x === c.x && s.y === c.y)) shards.push({ x: c.x, y: c.y, taken: false });
    }

    const stillFair = (extraBlocked) => {
      const { dist } = bfs(grid, sealed, player.x, player.y, extraBlocked);
      for (const s of shards) if (!s.taken && !dist.has(key(s.x, s.y))) return false;
      return dist.has(key(exit.x, exit.y));
    };
    const chooseWarnTile = () => {
      const { dist } = bfs(grid, sealed, player.x, player.y, null);
      const cands = [];
      for (const [k, h] of heat) {
        if (h < 2 || sealed.has(k)) continue;
        const [x, y] = k.split(",").map(Number);
        if (x === player.x && y === player.y) continue;
        if (x === exit.x && y === exit.y) continue;
        if (x === start.x && y === start.y) continue;
        if (shards.some(s => !s.taken && s.x === x && s.y === y)) continue;
        cands.push({ x, y, heat: h, d: dist.get(k) ?? 999 });
      }
      if (!cands.length) return null;
      // Among the hottest tiles, seal the one adding the longest detour
      // to the next objective — the maze counter-plans, not just records.
      const maxHeat = Math.max(...cands.map(c => c.heat));
      const objectiveDist = (distMap) => {
        let best = Infinity;
        for (const s of shards) if (!s.taken) best = Math.min(best, distMap.get(key(s.x, s.y)) ?? Infinity);
        if (best === Infinity) best = distMap.get(key(exit.x, exit.y)) ?? Infinity;
        return best;
      };
      const baseCost = objectiveDist(dist);
      let chosen = null, chosenPain = -Infinity;
      for (const c of cands.filter(c => c.heat === maxHeat).slice(0, 20)) {
        if (!stillFair(key(c.x, c.y))) continue;
        const { dist: after } = bfs(grid, sealed, player.x, player.y, key(c.x, c.y));
        const pain = objectiveDist(after) - baseCost;
        if (pain > chosenPain || (pain === chosenPain && chosen && c.d < chosen.d)) {
          chosen = c; chosenPain = pain;
        }
      }
      return chosen;
    };

    let done = false;
    for (let step = 0; step < 4000 && !done; step++) {
      // Strategy B: if the cracking tile blocks my planned route, forget.
      if (useForget && warnTile && forgets > 0) {
        const { dist, prev } = bfs(grid, sealed, player.x, player.y, null);
        let target = null, bestD = Infinity;
        for (const s of shards) {
          if (s.taken) continue;
          const d = dist.get(key(s.x, s.y));
          if (d !== undefined && d < bestD) { bestD = d; target = s; }
        }
        if (!target) target = exit;
        const planned = pathTo(prev, player.x, player.y, target.x, target.y) || [];
        if (planned.some(([x, y]) => x === warnTile.x && y === warnTile.y)) {
          forgets--; forgetsUsed++;
          heat.clear();
          heat.set(key(player.x, player.y), 1);
          warnTile = null;
          countdown = cfg.learnEvery;
          totalSteps += FORGET_STEP_COST;
        }
      }

      // Greedy move: shortest path to nearest shard, else exit.
      const { dist, prev } = bfs(grid, sealed, player.x, player.y, null);
      let target = null, bestD = Infinity;
      for (const s of shards) {
        if (s.taken) continue;
        const d = dist.get(key(s.x, s.y));
        if (d !== undefined && d < bestD) { bestD = d; target = s; }
      }
      if (!target) target = exit;
      const path = pathTo(prev, player.x, player.y, target.x, target.y);
      if (!path || !path.length) return { won: false, steps: totalSteps, seals: totalSeals, forgetsUsed };
      const [nx, ny] = path[0];
      player.x = nx; player.y = ny;
      totalSteps++;
      heat.set(key(nx, ny), (heat.get(key(nx, ny)) || 0) + 1);
      for (const s of shards) if (!s.taken && s.x === nx && s.y === ny) s.taken = true;
      if (nx === exit.x && ny === exit.y && shards.every(s => s.taken)) { done = true; break; }

      if (!learning) continue;
      countdown--;
      if (countdown === WARN_STEPS && !warnTile) warnTile = chooseWarnTile();
      if (countdown <= 0) {
        if (warnTile) {
          const occupied = warnTile.x === player.x && warnTile.y === player.y;
          if (!occupied && stillFair(key(warnTile.x, warnTile.y))) {
            sealed.add(key(warnTile.x, warnTile.y));
            totalSeals++;
          }
        }
        warnTile = null;
        countdown = cfg.learnEvery;
      }
    }
    if (!done) return { won: false, steps: totalSteps, seals: totalSeals, forgetsUsed };
  }
  return { won: true, steps: totalSteps, seals: totalSeals, forgetsUsed };
}

function summarise(label, learning, useForget) {
  let wins = 0, steps = 0, seals = 0, forgets = 0, stepSq = 0;
  for (let seed = 1; seed <= SEEDS; seed++) {
    const r = playRun(seed, learning, useForget);
    if (r.won) wins++;
    steps += r.steps;
    stepSq += r.steps * r.steps;
    seals += r.seals;
    forgets += r.forgetsUsed;
  }
  const mean = steps / SEEDS;
  const sd = Math.sqrt(Math.max(0, stepSq / SEEDS - mean * mean));
  return {
    label,
    winRate: (wins / SEEDS) * 100,
    meanSteps: mean,
    sdSteps: sd,
    meanSeals: seals / SEEDS,
    meanForgets: forgets / SEEDS,
  };
}

const rows = [
  summarise("A greedy, learning OFF", false, false),
  summarise("A greedy, learning ON ", true, false),
  summarise("B greedy + Forget, ON ", true, true),
];

console.log("THE MAZE REMEMBERS — ablation (" + SEEDS + " seeds x 3 levels, greedy BFS bot)");
console.log("");
console.log("condition                 win%   avg steps   sd     avg seals   avg forgets");
console.log("------------------------  -----  ----------  -----  ----------  ------------");
for (const r of rows) {
  console.log(
    r.label.padEnd(24) + "  " +
    r.winRate.toFixed(1).padStart(5) + "  " +
    r.meanSteps.toFixed(1).padStart(10) + "  " +
    r.sdSteps.toFixed(1).padStart(5) + "  " +
    r.meanSeals.toFixed(2).padStart(10) + "  " +
    r.meanForgets.toFixed(2).padStart(12)
  );
}
const off = rows[0], on = rows[1], b = rows[2];
const delta = on.meanSteps - off.meanSteps;
console.log("");
console.log(
  "Learning effect: +" + delta.toFixed(1) + " steps (" +
  (delta / off.meanSteps * 100).toFixed(1) + "% longer) and " +
  on.meanSeals.toFixed(2) + " corridors sealed per run vs 0 with learning off."
);
console.log(
  "Forget effect:   " + (b.meanSteps - on.meanSteps >= 0 ? "+" : "") +
  (b.meanSteps - on.meanSteps).toFixed(1) + " steps vs learning-on, " +
  b.meanSeals.toFixed(2) + " seals (bot spends " + b.meanForgets.toFixed(2) + " forgets/run)."
);
console.log(
  delta > 3
    ? "Verdict: the learning rule measurably reroutes play — mechanism is load-bearing."
    : "Verdict: WARNING — learning effect is weak; retune learnEvery / maze size."
);
