const canvas = document.getElementById('gameCanvas');
const ctx = canvas.getContext('2d');
const size = 640;
canvas.width = size;
canvas.height = size;

// Assets
const images = {};
const imageNames = ['background', 'flower', 'pansy', 'sunflower', 'rose', 'gayfeather', 'recess', 'detention', 'sister'];
let assetsLoaded = 0;
imageNames.forEach(name => {
  images[name] = new Image();
  images[name].src = `assets/${name}.jpg`;
  images[name].onload = () => {
    assetsLoaded++;
    if (assetsLoaded === imageNames.length) init();
  };
  images[name].onerror = () => {
    assetsLoaded++;
    if (assetsLoaded === imageNames.length) init();
  };
});

// Game state
let gold = 150;
let lives = 20;
let wave = 1;
let selectedTowerType = null;
let selectedTower = null;
let placing = false;
let gameOver = false;
let victory = false;
let enemies = [];
let towers = [];
let projectiles = [];
let path = [
  {x: 0, y: 320},
  {x: 160, y: 320},
  {x: 160, y: 160},
  {x: 320, y: 160},
  {x: 320, y: 480},
  {x: 480, y: 480},
  {x: 480, y: 320},
  {x: 640, y: 320}
];
let waveActive = false;
let enemiesToSpawn = [];
let spawnTimer = 0;
const spawnInterval = 40;

const towerDefs = {
  pansy: { cost: 50, range: 80, damage: 8, fireRate: 12, type: 'pansy', armorPierce: 0 },
  sunflower: { cost: 100, range: 110, damage: 18, fireRate: 20, type: 'sunflower', armorPierce: 0 },
  rose: { cost: 150, range: 140, damage: 22, fireRate: 28, type: 'rose', armorPierce: 0.6 },
  gayfeather: { cost: 200, range: 100, damage: 12, fireRate: 30, type: 'gayfeather', splash: 50, slow: 0.5 }
};

const enemyDefs = {
  recess: { hp: 40, speed: 1.8, armor: 0, reward: 8, sprite: 'recess' },
  detention: { hp: 120, speed: 0.9, armor: 0.34, reward: 20, sprite: 'detention' },
  sister: { hp: 280, speed: 0.6, armor: 0.46, reward: 50, sprite: 'sister' }
};

function init() {
  updateUI();
  requestAnimationFrame(gameLoop);
}

function updateUI() {
  document.getElementById('gold').textContent = gold;
  document.getElementById('lives').textContent = lives;
  document.getElementById('wave').textContent = wave;
}

function distance(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function pointOnPath(t) {
  const totalLen = path.length - 1;
  const seg = Math.min(Math.floor(t), totalLen - 1);
  const frac = t - seg;
  const p1 = path[seg];
  const p2 = path[seg + 1];
  return {
    x: p1.x + (p2.x - p1.x) * frac,
    y: p1.y + (p2.y - p1.y) * frac
  };
}

function startWave() {
  if (waveActive || gameOver) return;
  waveActive = true;
  enemiesToSpawn = [];
  const count = 5 + wave * 2;
  for (let i = 0; i < count; i++) {
    let type = 'recess';
    if (wave >= 8 && Math.random() < 0.25) type = 'sister';
    else if (wave >= 4 && Math.random() < 0.4) type = 'detention';
    enemiesToSpawn.push(type);
  }
  spawnTimer = 0;
  document.getElementById('startWave').disabled = true;
}

function spawnEnemy(type) {
  const def = enemyDefs[type];
  enemies.push({
    type,
    hp: def.hp * (1 + (wave - 1) * 0.15),
    maxHp: def.hp * (1 + (wave - 1) * 0.15),
    speed: def.speed,
    armor: def.armor,
    reward: def.reward,
    sprite: def.sprite,
    progress: 0,
    x: path[0].x,
    y: path[0].y,
    slowTimer: 0
  });
}

function placeTower(x, y) {
  if (!selectedTowerType || gold < towerDefs[selectedTowerType].cost) return;
  for (const p of path) {
    if (distance({x, y}, p) < 40) return;
  }
  for (const t of towers) {
    if (distance({x, y}, t) < 40) return;
  }
  const def = towerDefs[selectedTowerType];
  towers.push({
    x, y,
    type: selectedTowerType,
    level: 1,
    range: def.range,
    damage: def.damage,
    fireRate: def.fireRate,
    cooldown: 0,
    armorPierce: def.armorPierce || 0,
    splash: def.splash || 0,
    slow: def.slow || 0
  });
  gold -= def.cost;
  selectedTowerType = null;
  document.querySelectorAll('.tower-btn').forEach(b => b.classList.remove('selected'));
  updateUI();
}

function upgradeTower() {
  if (!selectedTower) return;
  const cost = 50 * selectedTower.level;
  if (gold < cost) return;
  gold -= cost;
  selectedTower.level++;
  selectedTower.damage *= 1.4;
  selectedTower.fireRate *= 0.85;
  selectedTower.range *= 1.1;
  updateUI();
}

function sellTower() {
  if (!selectedTower) return;
  gold += Math.floor(towerDefs[selectedTower.type].cost * 0.6 * selectedTower.level);
  towers = towers.filter(t => t !== selectedTower);
  selectedTower = null;
  updateUI();
}

function findTarget(tower) {
  let best = null;
  let bestProgress = -1;
  for (const e of enemies) {
    if (distance(tower, e) <= tower.range) {
      if (e.progress > bestProgress) {
        bestProgress = e.progress;
        best = e;
      }
    }
  }
  return best;
}

function shoot(tower, target) {
  projectiles.push({
    x: tower.x,
    y: tower.y,
    target,
    damage: tower.damage,
    armorPierce: tower.armorPierce,
    splash: tower.splash,
    slow: tower.slow,
    speed: 6
  });
  tower.cooldown = tower.fireRate;
}

function update() {
  if (gameOver) return;
  if (waveActive && enemiesToSpawn.length > 0) {
    spawnTimer++;
    if (spawnTimer >= spawnInterval) {
      spawnEnemy(enemiesToSpawn.shift());
      spawnTimer = 0;
    }
  }
  for (let i = enemies.length - 1; i >= 0; i--) {
    const e = enemies[i];
    if (e.slowTimer > 0) e.slowTimer--;
    const speed = e.speed * (e.slowTimer > 0 ? 0.5 : 1);
    e.progress += speed * 0.015;
    if (e.progress >= path.length - 1) {
      lives--;
      enemies.splice(i, 1);
      if (lives <= 0) endGame(false);
      updateUI();
      continue;
    }
    const pos = pointOnPath(e.progress);
    e.x = pos.x;
    e.y = pos.y;
  }
  for (const t of towers) {
    if (t.cooldown > 0) t.cooldown--;
    else {
      const target = findTarget(t);
      if (target) shoot(t, target);
    }
  }
  for (let i = projectiles.length - 1; i >= 0; i--) {
    const p = projectiles[i];
    if (!p.target || !enemies.includes(p.target)) {
      projectiles.splice(i, 1);
      continue;
    }
    const dx = p.target.x - p.x;
    const dy = p.target.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist < 10) {
      let dmg = p.damage;
      const armor = Math.max(0, p.target.armor - p.armorPierce);
      dmg *= (1 - armor);
      p.target.hp -= dmg;
      if (p.slow) p.target.slowTimer = 90;
      if (p.splash) {
        for (const e of enemies) {
          if (e !== p.target && distance(e, p.target) < p.splash) {
            e.hp -= dmg * 0.5;
            if (p.slow) e.slowTimer = 60;
          }
        }
      }
      if (p.target.hp <= 0) {
        gold += p.target.reward;
        enemies.splice(enemies.indexOf(p.target), 1);
        updateUI();
      }
      projectiles.splice(i, 1);
    } else {
      p.x += (dx / dist) * p.speed;
      p.y += (dy / dist) * p.speed;
    }
  }
  if (waveActive && enemiesToSpawn.length === 0 && enemies.length === 0) {
    waveActive = false;
    wave++;
    gold += 20 + wave * 5;
    if (wave > 12) endGame(true);
    else document.getElementById('startWave').disabled = false;
    updateUI();
  }
}

function draw() {
  if (images.background.complete) {
    ctx.drawImage(images.background, 0, 0, size, size);
  } else {
    ctx.fillStyle = '#2d5a2d';
    ctx.fillRect(0, 0, size, size);
  }
  ctx.strokeStyle = '#8a7a6a';
  ctx.lineWidth = 36;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(path[0].x, path[0].y);
  for (let i = 1; i < path.length; i++) ctx.lineTo(path[i].x, path[i].y);
  ctx.stroke();
  if (images.flower.complete) {
    ctx.drawImage(images.flower, path[path.length-1].x - 30, path[path.length-1].y - 40, 60, 70);
  }
  for (const t of towers) {
    const img = images[t.type];
    if (img && img.complete) {
      ctx.drawImage(img, t.x - 20, t.y - 28, 40, 50);
    } else {
      ctx.fillStyle = '#4a8';
      ctx.beginPath();
      ctx.arc(t.x, t.y, 16, 0, Math.PI * 2);
      ctx.fill();
    }
    if (t === selectedTower) {
      ctx.strokeStyle = '#ffd700';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.range, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.fillStyle = '#fff';
    ctx.font = '12px sans-serif';
    ctx.fillText(t.level, t.x - 4, t.y + 30);
  }
  for (const e of enemies) {
    const img = images[e.sprite];
    if (img && img.complete) {
      ctx.drawImage(img, e.x - 18, e.y - 24, 36, 40);
    } else {
      ctx.fillStyle = e.type === 'sister' ? '#333' : '#c44';
      ctx.fillRect(e.x - 12, e.y - 16, 24, 28);
    }
    ctx.fillStyle = '#400';
    ctx.fillRect(e.x - 15, e.y - 30, 30, 4);
    ctx.fillStyle = '#0f0';
    ctx.fillRect(e.x - 15, e.y - 30, 30 * (e.hp / e.maxHp), 4);
  }
  ctx.fillStyle = '#ff0';
  for (const p of projectiles) {
    ctx.beginPath();
    ctx.arc(p.x, p.y, 4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function gameLoop() {
  update();
  draw();
  requestAnimationFrame(gameLoop);
}

function endGame(won) {
  gameOver = true;
  victory = won;
  const overlay = document.getElementById('overlay');
  overlay.classList.remove('hidden');
  document.getElementById('overlay-title').textContent = won ? 'Victory!' : 'Game Over';
  document.getElementById('overlay-msg').textContent = won
    ? 'The little flower is safe. The courtyard is clear.'
    : 'The flower was overrun. Try again?';
}

canvas.addEventListener('click', (e) => {
  if (gameOver) return;
  const rect = canvas.getBoundingClientRect();
  const scale = size / rect.width;
  const x = (e.clientX - rect.left) * scale;
  const y = (e.clientY - rect.top) * scale;
  selectedTower = null;
  for (const t of towers) {
    if (distance({x, y}, t) < 25) {
      selectedTower = t;
      return;
    }
  }
  if (selectedTowerType) placeTower(x, y);
});

document.querySelectorAll('.tower-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    selectedTowerType = btn.dataset.type;
    selectedTower = null;
    document.querySelectorAll('.tower-btn').forEach(b => b.classList.remove('selected'));
    btn.classList.add('selected');
  });
});

document.getElementById('startWave').addEventListener('click', startWave);
document.getElementById('upgrade').addEventListener('click', upgradeTower);
document.getElementById('sell').addEventListener('click', sellTower);
document.getElementById('restart').addEventListener('click', () => location.reload());
document.getElementById('overlay-restart').addEventListener('click', () => location.reload());

document.addEventListener('keydown', (e) => {
  if (e.key === '1') document.querySelector('[data-type="pansy"]').click();
  if (e.key === '2') document.querySelector('[data-type="sunflower"]').click();
  if (e.key === '3') document.querySelector('[data-type="rose"]').click();
  if (e.key === '4') document.querySelector('[data-type="gayfeather"]').click();
  if (e.key === ' ') { e.preventDefault(); startWave(); }
});

canvas.addEventListener('touchstart', (e) => {
  e.preventDefault();
  const touch = e.touches[0];
  const rect = canvas.getBoundingClientRect();
  const scale = size / rect.width;
  const x = (touch.clientX - rect.left) * scale;
  const y = (touch.clientY - rect.top) * scale;
  selectedTower = null;
  for (const t of towers) {
    if (distance({x, y}, t) < 30) {
      selectedTower = t;
      return;
    }
  }
  if (selectedTowerType) placeTower(x, y);
}, { passive: false });

updateUI();
document.getElementById('startWave').disabled = false;