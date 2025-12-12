import { scene, controls, cameraMode, boat, dockMarker, missionAreaCircle, trashObjects, rainParticles, targetBoatPosition, currentBoatPosition, setBoat, setDockMarker, setMissionAreaCircle, setTrashObjects, setRainParticles, setTargetBoatRotation, setCameraMode, incrementCollected, resetCollected } from '../core/state.js';
import { createBoat } from '../entities/boat.js';
import { createDockMarker, createMissionAreaCircle } from '../entities/markers.js';
import { createTrashItem } from '../entities/trash.js';
import { createRainEffect } from '../effects/rain.js';
import { updateHUD } from '../ui/hud.js';
import { updateDetections } from '../ui/overlay.js';

const API_BASE = '';

export async function startMission() {
  const duration = Number(document.getElementById('duration').value) || 10;
  const radius = Number(document.getElementById('radius').value) || 100;
  const trashCount = Number(document.getElementById('trashCount').value) || 300;
  const capacity = Number(document.getElementById('capacity').value) || 10;
  const boatSpeed = Number(document.getElementById('speedSlider').value) || 5;
  const envWidth = 500;
  const envHeight = 500;
  const waterMargin = envWidth * 0.15;
  const body = {
    dockPosition: { x: waterMargin + 30, y: envHeight * 0.9 },
    areaCenter: { x: envWidth * 0.5, y: envHeight * 0.5 },
    areaRadius: radius,
    durationMinutes: duration,
    maxCapacityKg: capacity,
    trashCount: trashCount,
    envWidth,
    envHeight,
    boatSpeedMps: boatSpeed,
  };
  const res = await fetch(`${API_BASE}/api/missions/start`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  if (!res.ok) throw new Error('Failed to start mission');
  
  // Reset trash collected count for new mission
  resetCollected();
  
  const overlay = document.getElementById('detection-overlay');
  overlay.innerHTML = '';
  const arr = trashObjects.slice();
  arr.forEach((obj) => scene.remove(obj));
  setTrashObjects([]);
  if (controls.userData) controls.userData.userMoved = false;
}

export async function stopMission() {
  await fetch(`${API_BASE}/api/missions/stop`, { method: 'POST' });
}

export async function toggleRain() {
  const currentRaining = document.getElementById('raining').textContent === 'YES';
  const newRaining = !currentRaining;
  await fetch(`${API_BASE}/api/environment/rain`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ raining: newRaining }) });
  if (newRaining && !rainParticles) {
    const rp = createRainEffect();
    scene.add(rp);
    setRainParticles(rp);
  } else if (!newRaining && rainParticles) {
    scene.remove(rainParticles);
    setRainParticles(null);
  }
}

export async function fetchState() {
  const res = await fetch(`${API_BASE}/api/state`);
  if (!res.ok) return;
  const state = await res.json();
  updateScene(state);
  updateHUD(state);
  updateDetections(state);
}

export function updateScene(state) {
  const { mission, boat: boatState, environment } = state;
  if (boatState.status !== 'IDLE' && !boat) {
    const b = createBoat();
    scene.add(b);
    setBoat(b);
    targetBoatPosition.set(boatState.position.x - 250, 1, boatState.position.y - 250);
    currentBoatPosition.copy(targetBoatPosition);
    setTargetBoatRotation(boatState.headingRad);
  }
  if (boat && boatState.status !== 'IDLE') {
    targetBoatPosition.set(boatState.position.x - 250, 1, boatState.position.y - 250);
    setTargetBoatRotation(boatState.headingRad);
  }
  if (mission && !dockMarker) {
    const d = createDockMarker({ x: mission.dockPosition.x - 250, y: mission.dockPosition.y - 250 });
    scene.add(d);
    setDockMarker(d);
  }
  if (mission && !missionAreaCircle) {
    const c = createMissionAreaCircle({ x: mission.areaCenter.x - 250, y: mission.areaCenter.y - 250 }, mission.areaRadius);
    scene.add(c);
    setMissionAreaCircle(c);
  }
  const currentTrashIds = new Set(environment.trash.map((t) => t.id));
  const existingTrashIds = new Set(trashObjects.map((obj) => obj.userData.trashId));
  const kept = [];
  for (const obj of trashObjects) {
    if (currentTrashIds.has(obj.userData.trashId)) {
      kept.push(obj);
    } else {
      scene.remove(obj);
      incrementCollected();
    }
  }
  setTrashObjects(kept);
  for (const trash of environment.trash) {
    if (!existingTrashIds.has(trash.id)) {
      const trashObj = createTrashItem(trash.type, { x: trash.position.x - 250, y: trash.position.y - 250 });
      trashObj.userData.trashId = trash.id;
      trashObj.userData.originalTrash = trash;
      trashObjects.push(trashObj);
      scene.add(trashObj);
    }
  }
  if (boatState.status === 'IDLE' && boat) {
    scene.remove(boat);
    setBoat(null);
    if (dockMarker) { scene.remove(dockMarker); setDockMarker(null); }
    if (missionAreaCircle) { scene.remove(missionAreaCircle); setMissionAreaCircle(null); }
  }
}
