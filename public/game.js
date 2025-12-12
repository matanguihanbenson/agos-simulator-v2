import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

// API base URL
const API_BASE = '';

// Camera modes
let cameraMode = 'third-person'; // 'third-person' or 'first-person'

// Three.js scene components
let scene, renderer, camera, controls;
let boat, dockMarker, missionAreaCircle;
let trashObjects = [];
let rainParticles = null;
const textureLoader = new THREE.TextureLoader();
const trashTextureCache = new Map();

function getTrashTexture(type) {
  const key = String(type).toLowerCase();
  if (trashTextureCache.has(key)) return trashTextureCache.get(key);
  const tex = textureLoader.load(`images/${key}.png`);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(1, 0.5);
  tex.offset.set(0, 0.5);
  tex.needsUpdate = true;
  trashTextureCache.set(key, tex);
  return tex;
}

// State
let collectedCount = 0;
let targetBoatPosition = new THREE.Vector3();
let targetBoatRotation = 0;
let currentBoatPosition = new THREE.Vector3();
let currentBoatRotation = 0;

// Create river and environment
function createScene() {
  scene = new THREE.Scene();
  scene.background = new THREE.Color(0x87ceeb); // Sky blue
  scene.fog = new THREE.Fog(0x87ceeb, 100, 500);

  // Lighting
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  scene.add(ambientLight);

  const sunLight = new THREE.DirectionalLight(0xffeedd, 0.8);
  sunLight.position.set(100, 200, 50);
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -200;
  sunLight.shadow.camera.right = 200;
  sunLight.shadow.camera.top = 200;
  sunLight.shadow.camera.bottom = -200;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  scene.add(sunLight);

  // Water (river)
  const waterGeometry = new THREE.PlaneGeometry(600, 600, 50, 50);
  const waterMaterial = new THREE.MeshStandardMaterial({
    color: 0x0077be,
    metalness: 0.1,
    roughness: 0.8,
    transparent: true,
    opacity: 0.9,
  });
  const water = new THREE.Mesh(waterGeometry, waterMaterial);
  water.rotation.x = -Math.PI / 2;
  water.position.y = 0;
  water.receiveShadow = true;

  // Animate water vertices for waves
  const positions = water.geometry.attributes.position;
  water.userData.originalPositions = Float32Array.from(positions.array);
  water.userData.time = 0;

  scene.add(water);
  scene.userData.water = water;

  // River banks (green terrain on sides)
  createRiverBanks();

  // Sky
  const skyGeometry = new THREE.SphereGeometry(450, 32, 15);
  const skyMaterial = new THREE.MeshBasicMaterial({
    color: 0x87ceeb,
    side: THREE.BackSide,
  });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  scene.add(sky);
}

function createRiverBanks() {
  const bankMaterial = new THREE.MeshStandardMaterial({ color: 0x228b22 });

  function buildBank(centerX, width, depth, slopeDir) {
    const geom = new THREE.PlaneGeometry(width, depth, 64, 32);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + centerX;
      const z = pos.getZ(i);
      const distFromWaterEdge = slopeDir > 0 ? (x - (centerX - width / 2)) : ((centerX + width / 2) - x);
      const t = Math.max(0, Math.min(1, distFromWaterEdge / depth));
      const height = t * 12 + Math.sin(z * 0.02) * 1.5 + Math.cos((x - centerX) * 0.01) * 0.8;
      pos.setY(i, height);
    }
    pos.needsUpdate = true;
    geom.computeVertexNormals();
    const bank = new THREE.Mesh(geom, bankMaterial);
    bank.position.set(centerX, 0.0, 0);
    bank.receiveShadow = true;
    bank.castShadow = true;
    scene.add(bank);
    return bank;
  }

  buildBank(-400, 300, 220, +1); // left bank rising away from water
  buildBank(400, 300, 220, -1);  // right bank rising away from water

  for (let i = 0; i < 30; i++) {
    const side = Math.random() > 0.5 ? 1 : -1;
    const tree = createTree();
    tree.position.set(side * (360 + Math.random() * 100), 0, Math.random() * 600 - 300);
    scene.add(tree);
  }
}

function createTree() {
  const group = new THREE.Group();

  // Trunk
  const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.8, 8, 8);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = 4;
  trunk.castShadow = true;
  group.add(trunk);

  // Foliage
  const foliageGeometry = new THREE.SphereGeometry(4, 8, 8);
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0x228b22 });
  const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
  foliage.position.y = 10;
  foliage.castShadow = true;
  group.add(foliage);

  return group;
}

// Create boat (3D model)
function createBoat() {
  const group = new THREE.Group();

  // Hull (long axis is Z, so front is +Z)
  const hullGeometry = new THREE.BoxGeometry(4, 2, 8);
  const hullMaterial = new THREE.MeshStandardMaterial({ color: 0xff6600 });
  const hull = new THREE.Mesh(hullGeometry, hullMaterial);
  hull.position.y = 1;
  hull.castShadow = true;
  group.add(hull);

  // Deck
  const deckGeometry = new THREE.BoxGeometry(3.5, 0.5, 7);
  const deckMaterial = new THREE.MeshStandardMaterial({ color: 0xcccccc });
  const deck = new THREE.Mesh(deckGeometry, deckMaterial);
  deck.position.y = 2.5;
  deck.castShadow = true;
  group.add(deck);

  // Cabin (towards back)
  const cabinGeometry = new THREE.BoxGeometry(2.5, 2, 3);
  const cabinMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const cabin = new THREE.Mesh(cabinGeometry, cabinMaterial);
  cabin.position.set(0, 4, -1);
  cabin.castShadow = true;
  group.add(cabin);

  // Conveyor belt (front - at +Z)
  const conveyorGeometry = new THREE.BoxGeometry(3, 0.8, 2);
  const conveyorMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const conveyor = new THREE.Mesh(conveyorGeometry, conveyorMaterial);
  conveyor.position.set(0, 2, 4);
  conveyor.castShadow = true;
  group.add(conveyor);

  // Camera (for FPV) - a small box to represent the camera on the front, just ahead of the bow
  const cameraBox = new THREE.Mesh(
    new THREE.BoxGeometry(0.5, 0.5, 0.5),
    new THREE.MeshBasicMaterial({ color: 0x000000 })
  );
  cameraBox.position.set(0, 3.5, 5.5);
  group.add(cameraBox);
  // Place FPV camera slightly in front of the boat so geometry doesn't block the view
  group.userData.cameraOffset = new THREE.Vector3(0, 3.5, 6);

  return group;
}

// Create trash items (various 3D models)
function createTrashItem(type, position) {
  const group = new THREE.Group();
  const tex = getTrashTexture(type);
  const material = new THREE.SpriteMaterial({ map: tex });
  const sprite = new THREE.Sprite(material);
  const baseScale = 3;
  sprite.scale.set(baseScale, baseScale, 1);
  sprite.center.set(0.5, 0.5);
  group.add(sprite);
  group.position.set(position.x, 0.0, position.y);
  group.userData.type = type;
  group.userData.trashId = null;
  return group;
}

// Create dock marker
function createDockMarker(position) {
  const group = new THREE.Group();

  const platformGeometry = new THREE.CylinderGeometry(5, 5, 0.5, 16);
  const platformMaterial = new THREE.MeshStandardMaterial({ color: 0x00ff00 });
  const platform = new THREE.Mesh(platformGeometry, platformMaterial);
  platform.position.y = 0.25;
  platform.castShadow = true;
  group.add(platform);

  const poleGeometry = new THREE.CylinderGeometry(0.3, 0.3, 8, 8);
  const poleMaterial = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
  const pole = new THREE.Mesh(poleGeometry, poleMaterial);
  pole.position.y = 4.5;
  pole.castShadow = true;
  group.add(pole);

  group.position.set(position.x, 0, position.y);
  return group;
}

// Create mission area circle (visual indicator)
function createMissionAreaCircle(center, radius) {
  const geometry = new THREE.RingGeometry(radius - 2, radius, 64);
  const material = new THREE.MeshBasicMaterial({
    color: 0x4488ff,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.3,
  });
  const circle = new THREE.Mesh(geometry, material);
  circle.rotation.x = -Math.PI / 2;
  circle.position.set(center.x, 0.2, center.y);
  return circle;
}

// Rain effect
function createRainEffect() {
  const particleCount = 2000;
  const particles = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);

  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = Math.random() * 600 - 300;
    positions[i * 3 + 1] = Math.random() * 100;
    positions[i * 3 + 2] = Math.random() * 600 - 300;
  }

  particles.setAttribute('position', new THREE.BufferAttribute(positions, 3));

  const particleMaterial = new THREE.PointsMaterial({
    color: 0xaaaaaa,
    size: 0.5,
    transparent: true,
    opacity: 0.6,
  });

  const rain = new THREE.Points(particles, particleMaterial);
  rain.userData.velocities = new Float32Array(particleCount).fill(-2);
  return rain;
}

function updateRain() {
  if (!rainParticles) return;
  const positions = rainParticles.geometry.attributes.position.array;
  const velocities = rainParticles.userData.velocities;

  for (let i = 0; i < positions.length; i += 3) {
    positions[i + 1] += velocities[i / 3];
    if (positions[i + 1] < 0) {
      positions[i + 1] = 100;
    }
  }

  rainParticles.geometry.attributes.position.needsUpdate = true;
}

// Initialize renderer and camera
function initRenderer() {
  const canvas = document.getElementById('gameCanvas');
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
  renderer.setSize(window.innerWidth, window.innerHeight);
  renderer.setPixelRatio(window.devicePixelRatio);
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;

  camera = new THREE.PerspectiveCamera(
    60,
    window.innerWidth / window.innerHeight,
    0.1,
    1000
  );
  camera.position.set(0, 50, 100);
  camera.lookAt(0, 0, 0);

  // Add orbit controls for mouse camera movement
  controls = new OrbitControls(camera, renderer.domElement);
  controls.enableDamping = true;
  controls.dampingFactor = 0.1; // Increased for smoother follow
  controls.minDistance = 10;
  controls.maxDistance = 300;
  controls.maxPolarAngle = Math.PI / 2.1; // Don't let camera go below ground
  controls.minPolarAngle = Math.PI / 6; // Don't let camera go too low

  // Track if user has manually moved camera
  if (!controls.userData) controls.userData = {};
  controls.userData.userMoved = false;
  controls.addEventListener('start', () => {
    if (!controls.userData) controls.userData = {};
    controls.userData.userMoved = true;
  });

  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}

// Update water animation
function animateWater() {
  const water = scene.userData.water;
  if (!water) return;

  water.userData.time += 0.01;
  const positions = water.geometry.attributes.position;
  const original = water.userData.originalPositions;

  for (let i = 0; i < positions.count; i++) {
    const x = original[i * 3];
    const z = original[i * 3 + 2];
    const wave =
      Math.sin(x * 0.05 + water.userData.time) * 0.3 +
      Math.cos(z * 0.05 + water.userData.time * 0.7) * 0.3;
    positions.setY(i, wave);
  }

  positions.needsUpdate = true;
  water.geometry.computeVertexNormals();
}

// Camera control
function updateCamera(boatPos, boatHeading) {
  if (!boat) return;

  if (cameraMode === 'third-person') {
    // Smooth follow with OrbitControls: keep target on boat
    controls.enabled = true;
    const target = new THREE.Vector3(boatPos.x, 2, boatPos.z);
    controls.target.lerp(target, 0.15);
  } else if (cameraMode === 'first-person') {
    // Camera on the boat (FPV) - disable orbit controls
    controls.enabled = false;
    const camLocal = boat.userData.cameraOffset || new THREE.Vector3(0, 3.5, 6);
    const camWorld = camLocal.clone();
    boat.localToWorld(camWorld);
    camera.position.copy(camWorld);
    const y180 = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.PI);
    camera.quaternion.multiplyQuaternions(boat.quaternion, y180);
    camera.up.set(0, 1, 0);
  }
}

// Render loop
function animate() {
  requestAnimationFrame(animate);
  animateWater();
  if (rainParticles) updateRain();
  
  // Smooth boat interpolation
  if (boat) {
    // Smooth position
    currentBoatPosition.lerp(targetBoatPosition, 0.15);
    boat.position.copy(currentBoatPosition);
    
    // Smooth rotation towards target heading
    let rotDiff = targetBoatRotation - currentBoatRotation;
    // Handle rotation wrapping
    if (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
    if (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    currentBoatRotation += rotDiff * 0.15;

    // Convert simulator heading (0 = +X) to 3D yaw (0 = +Z)
    const yaw = Math.PI / 2 - currentBoatRotation;
    boat.rotation.y = yaw;

    // Update camera every frame based on smoothed position and yaw
    updateCamera(
      { x: currentBoatPosition.x, y: currentBoatPosition.y, z: currentBoatPosition.z },
      yaw
    );

    // Auto-place camera behind boat in third-person until user moves it
    if (cameraMode === 'third-person' && controls.userData && !controls.userData.userMoved) {
      const behindOffset = new THREE.Vector3(
        -Math.sin(yaw) * 40,
        25,
        -Math.cos(yaw) * 40
      );
      const desiredPos = new THREE.Vector3(
        currentBoatPosition.x + behindOffset.x,
        behindOffset.y,
        currentBoatPosition.z + behindOffset.z
      );
      camera.position.lerp(desiredPos, 0.08);
    }
  }
  
  if (cameraMode === 'third-person') {
    controls.update();
  }
  renderer.render(scene, camera);
}

// API calls
async function startMission() {
  const duration = Number(document.getElementById('duration').value) || 10;
  const radius = Number(document.getElementById('radius').value) || 100;
  const trashCount = Number(document.getElementById('trashCount').value) || 300;
  const capacity = Number(document.getElementById('capacity').value) || 10;
  const boatSpeed = Number(document.getElementById('speedSlider').value) || 5;

  const envWidth = 500;
  const envHeight = 500;

  // Water area is 70% of width (15% margins on each side)
  // Keep dock and mission area within water boundaries
  const waterMargin = envWidth * 0.15;
  
  const body = {
    dockPosition: { x: waterMargin + 30, y: envHeight * 0.9 }, // bottom-left in water
    areaCenter: { x: envWidth * 0.5, y: envHeight * 0.5 },     // center of river
    areaRadius: radius,
    durationMinutes: duration,
    maxCapacityKg: capacity,
    trashCount: trashCount,
    envWidth,
    envHeight,
    boatSpeedMps: boatSpeed,
  };

  try {
    const res = await fetch(`${API_BASE}/api/missions/start`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!res.ok) throw new Error('Failed to start mission');
    collectedCount = 0;
    if (controls.userData) controls.userData.userMoved = false; // Reset camera auto-follow
    
    // Remove old trash
    trashObjects.forEach(obj => scene.remove(obj));
    trashObjects = [];
  } catch (e) {
    alert('Error starting mission: ' + e.message);
  }
}

async function stopMission() {
  try {
    await fetch(`${API_BASE}/api/missions/stop`, { method: 'POST' });
  } catch (e) {
    console.error('Error stopping mission:', e);
  }
}

async function toggleRain() {
  const currentRaining = document.getElementById('raining').textContent === 'YES';
  const newRaining = !currentRaining;

  try {
    await fetch(`${API_BASE}/api/environment/rain`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ raining: newRaining }),
    });

    if (newRaining && !rainParticles) {
      rainParticles = createRainEffect();
      scene.add(rainParticles);
    } else if (!newRaining && rainParticles) {
      scene.remove(rainParticles);
      rainParticles = null;
    }
  } catch (e) {
    console.error('Error toggling rain:', e);
  }
}

async function fetchState() {
  try {
    const res = await fetch(`${API_BASE}/api/state`);
    if (!res.ok) return;
    const state = await res.json();
    updateScene(state);
    updateHUD(state);
    updateDetections(state);
  } catch (e) {
    // ignore transient errors
  }
}

function updateScene(state) {
  const { mission, boat: boatState, environment } = state;

  // Create/update boat
  if (boatState.status !== 'IDLE' && !boat) {
    boat = createBoat();
    scene.add(boat);
    // Initialize positions
    targetBoatPosition.set(boatState.position.x - 250, 1, boatState.position.y - 250);
    currentBoatPosition.copy(targetBoatPosition);
    targetBoatRotation = boatState.headingRad;
    currentBoatRotation = targetBoatRotation;
  }

  if (boat && boatState.status !== 'IDLE') {
    // Update target position and heading (smooth interpolation happens in animate loop)
    targetBoatPosition.set(boatState.position.x - 250, 1, boatState.position.y - 250);
    targetBoatRotation = boatState.headingRad;
  }

  // Create/update dock
  if (mission && !dockMarker) {
    dockMarker = createDockMarker({
      x: mission.dockPosition.x - 250,
      y: mission.dockPosition.y - 250,
    });
    scene.add(dockMarker);
  }

  // Create/update mission area circle
  if (mission && !missionAreaCircle) {
    missionAreaCircle = createMissionAreaCircle(
      { x: mission.areaCenter.x - 250, y: mission.areaCenter.y - 250 },
      mission.areaRadius
    );
    scene.add(missionAreaCircle);
  }

  // Update trash objects
  const currentTrashIds = new Set(environment.trash.map((t) => t.id));
  const existingTrashIds = new Set(trashObjects.map((obj) => obj.userData.trashId));

  // Remove collected trash
  trashObjects = trashObjects.filter((obj) => {
    if (!currentTrashIds.has(obj.userData.trashId)) {
      scene.remove(obj);
      collectedCount++;
      return false;
    }
    return true;
  });

  // Add new trash
  for (const trash of environment.trash) {
    if (!existingTrashIds.has(trash.id)) {
      const trashObj = createTrashItem(trash.type, {
        x: trash.position.x - 250,
        y: trash.position.y - 250,
      });
      trashObj.userData.trashId = trash.id;
      trashObj.userData.originalTrash = trash;
      trashObjects.push(trashObj);
      scene.add(trashObj);
      console.log(`Added trash ${trash.id} at (${trash.position.x}, ${trash.position.y}) -> 3D (${trashObj.position.x}, ${trashObj.position.z})`);
    }
  }
  
  if (trashObjects.length > 0 && Math.random() < 0.01) {
    console.log(`Total trash in scene: ${trashObjects.length}`);
  }

  // Handle mission end
  if (boatState.status === 'IDLE' && boat) {
    scene.remove(boat);
    boat = null;
    if (dockMarker) {
      scene.remove(dockMarker);
      dockMarker = null;
    }
    if (missionAreaCircle) {
      scene.remove(missionAreaCircle);
      missionAreaCircle = null;
    }
  }
}

function updateHUD(state) {
  const { mission, boat, environment } = state;

  document.getElementById('status').textContent = boat.status;
  document.getElementById('load').textContent = `${boat.loadKg.toFixed(2)} kg`;
  document.getElementById('collected').textContent = collectedCount;
  document.getElementById('position').textContent = `${boat.position.x.toFixed(0)}, ${boat.position.y.toFixed(0)}`;
  document.getElementById('speed').textContent = `${boat.speedMps.toFixed(1)} m/s`;

  if (mission) {
    const remaining = Math.max(0, (mission.endTime - Date.now()) / 60000);
    document.getElementById('missionTime').textContent = `${remaining.toFixed(1)} min`;
  } else {
    document.getElementById('missionTime').textContent = '-';
  }

  document.getElementById('returnReason').textContent =
    boat.reasonForReturn === 'NONE' ? '-' : boat.reasonForReturn;
  document.getElementById('raining').textContent = environment.raining ? 'YES' : 'NO';
  document.getElementById('detections').textContent = state.detections.length;
}

function updateDetections(state) {
  const overlay = document.getElementById('detection-overlay');
  overlay.innerHTML = '';

  if (cameraMode !== 'first-person') return;
  function clamp01(v) {
    return Math.min(Math.max(v, 0), 1);
  }

  function computeScreenBBoxForObject(obj) {
    if (!camera) return null;
    const box = new THREE.Box3().setFromObject(obj);
    const center = new THREE.Vector3();
    box.getCenter(center);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    const toCenter = center.clone().sub(camera.position);
    if (toCenter.dot(dir) <= 0) return null;
    const projScreenMatrix = new THREE.Matrix4();
    projScreenMatrix.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse);
    const frustum = new THREE.Frustum();
    frustum.setFromProjectionMatrix(projScreenMatrix);
    if (!frustum.intersectsBox(box)) return null;
    const min = box.min.clone();
    const max = box.max.clone();
    const midY = (min.y + max.y) * 0.5;
    const corners = [
      new THREE.Vector3(min.x, midY, min.z),
      new THREE.Vector3(min.x, midY, max.z),
      new THREE.Vector3(min.x, max.y, min.z),
      new THREE.Vector3(min.x, max.y, max.z),
      new THREE.Vector3(max.x, midY, min.z),
      new THREE.Vector3(max.x, midY, max.z),
      new THREE.Vector3(max.x, max.y, min.z),
      new THREE.Vector3(max.x, max.y, max.z),
    ];
    const inside = [];
    for (const c of corners) {
      const p = c.clone().project(camera);
      if (p.x >= -1 && p.x <= 1 && p.y >= -1 && p.y <= 1 && p.z >= -1 && p.z <= 1) {
        inside.push(p);
      }
    }
    if (inside.length === 0) return null;
    const xs = inside.map((p) => (p.x + 1) * 0.5);
    const ys = inside.map((p) => 1 - (p.y + 1) * 0.5);
    const minX = clamp01(Math.min(...xs));
    const maxX = clamp01(Math.max(...xs));
    const minY = clamp01(Math.min(...ys));
    const maxY = clamp01(Math.max(...ys));
    const width = Math.max(0, maxX - minX);
    const height = Math.max(0, maxY - minY);
    if (width <= 0 || height <= 0) return null;
    if (width > 0.95 || height > 0.95) return null;
    return { x: minX, y: minY, width, height };
  }

  const byId = new Map(trashObjects.map((o) => [o.userData.trashId, o]));
  const detections = Array.isArray(state.detections) ? state.detections : [];
  const items = detections.length > 0 ? detections : trashObjects.map((o) => ({ trashId: o.userData.trashId, trashType: o.userData.type }));
  for (const item of items) {
    const obj = byId.get(item.trashId) || trashObjects.find((o) => o.userData.trashId === item.trashId);
    if (!obj) continue;
    const bbox = computeScreenBBoxForObject(obj);
    if (!bbox) continue;
    const div = document.createElement('div');
    div.className = 'bbox';
    div.style.left = `${bbox.x * 100}%`;
    div.style.top = `${bbox.y * 100}%`;
    div.style.width = `${bbox.width * 100}%`;
    div.style.height = `${bbox.height * 100}%`;
    const label = obj.userData.originalTrash ? obj.userData.originalTrash.type : item.trashType;
    div.textContent = String(label).toUpperCase();
    overlay.appendChild(div);
  }
}

// Event listeners
document.getElementById('startMission').addEventListener('click', startMission);
document.getElementById('stopMission').addEventListener('click', stopMission);
document.getElementById('toggleRain').addEventListener('click', toggleRain);

document.getElementById('thirdPersonBtn').addEventListener('click', () => {
  cameraMode = 'third-person';
  document.getElementById('thirdPersonBtn').classList.add('active');
  document.getElementById('firstPersonBtn').classList.remove('active');
  controls.enabled = true;
  if (controls.userData) controls.userData.userMoved = false; // Reset to auto-follow
});

document.getElementById('firstPersonBtn').addEventListener('click', () => {
  cameraMode = 'first-person';
  document.getElementById('firstPersonBtn').classList.add('active');
  document.getElementById('thirdPersonBtn').classList.remove('active');
  controls.enabled = false;
});

// Boat speed control
document.getElementById('speedSlider').addEventListener('input', async (e) => {
  const speed = parseFloat(e.target.value);
  document.getElementById('speedValue').textContent = `${speed.toFixed(1)} m/s`;
  try {
    await fetch(`${API_BASE}/api/boat/speed`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ speedMps: speed }),
    });
  } catch (err) {
    console.error('Error setting boat speed:', err);
  }
});

// Initialize
try {
  console.log('Initializing AGOS simulator...');
  createScene();
  console.log('Scene created');
  initRenderer();
  console.log('Renderer initialized');
  animate();
  console.log('Animation loop started');
  setInterval(fetchState, 50); // Faster updates = smoother map tracking
  console.log('State fetching started');
} catch (error) {
  console.error('Initialization error:', error);
  alert('Failed to initialize 3D simulator: ' + error.message);
}
