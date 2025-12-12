import * as THREE from 'three';
import { createScene, animateWater } from './core/scene.js';
import { initRenderer } from './core/renderer.js';
import { updateCamera } from './core/camera.js';
import { createRainEffect, updateRain } from './effects/rain.js';
import { startMission, stopMission, toggleRain, fetchState } from './api/client.js';
import { scene, renderer, camera, controls, boat, cameraMode, targetBoatPosition, currentBoatPosition, setCameraMode, setCurrentBoatRotation, currentBoatRotation, setTargetBoatRotation, targetBoatRotation, rainParticles, modelLoaded, selectedModelName, setModelLoaded, setSelectedModelName } from './core/state.js';

createScene();
initRenderer();

function animate() {
  requestAnimationFrame(animate);
  animateWater();
  if (rainParticles) updateRain();
  if (boat) {
    currentBoatPosition.lerp(targetBoatPosition, 0.15);
    boat.position.copy(currentBoatPosition);
    let rotDiff = targetBoatRotation - currentBoatRotation;
    if (rotDiff > Math.PI) rotDiff -= Math.PI * 2;
    if (rotDiff < -Math.PI) rotDiff += Math.PI * 2;
    setCurrentBoatRotation(currentBoatRotation + rotDiff * 0.15);
    const yaw = Math.PI / 2 - currentBoatRotation;
    boat.rotation.y = yaw;
    updateCamera({ x: currentBoatPosition.x, y: currentBoatPosition.y, z: currentBoatPosition.z }, yaw);
    if (cameraMode === 'third-person' && controls.userData && !controls.userData.userMoved) {
      const behindOffset = new THREE.Vector3(-Math.sin(yaw) * 40, 25, -Math.cos(yaw) * 40);
      const desiredPos = new THREE.Vector3(currentBoatPosition.x + behindOffset.x, behindOffset.y, currentBoatPosition.z + behindOffset.z);
      camera.position.lerp(desiredPos, 0.08);
    }
  }
  if (cameraMode === 'third-person') controls.update();
  renderer.render(scene, camera);
}

animate();
setInterval(fetchState, 50);

document.getElementById('startMission').addEventListener('click', () => startMission().catch((e) => alert('Error starting mission: ' + e.message)));
document.getElementById('stopMission').addEventListener('click', () => stopMission().catch(() => {}));
document.getElementById('toggleRain').addEventListener('click', () => toggleRain().catch(() => {}));

document.getElementById('thirdPersonBtn').addEventListener('click', () => {
  setCameraMode('third-person');
  document.getElementById('thirdPersonBtn').classList.add('active');
  document.getElementById('firstPersonBtn').classList.remove('active');
  controls.enabled = true;
  if (controls.userData) controls.userData.userMoved = false;
});

document.getElementById('firstPersonBtn').addEventListener('click', () => {
  setCameraMode('first-person');
  document.getElementById('firstPersonBtn').classList.add('active');
  document.getElementById('thirdPersonBtn').classList.remove('active');
  controls.enabled = false;
});

// right panel removed; controls moved under left panels

const tabStatusContent = document.getElementById('tab-status');
const tabSchedulesContent = document.getElementById('tab-schedules');
const tabStatusBtn = document.getElementById('tabStatus');
const tabSchedulesBtn = document.getElementById('tabSchedules');
const statusShowHide = document.getElementById('statusShowHide');
let statusShown = true;
if (statusShowHide && tabStatusContent) {
  const updateStatusToggle = () => { statusShowHide.textContent = statusShown ? 'Hide' : 'Show'; };
  updateStatusToggle();
  statusShowHide.addEventListener('click', () => {
    statusShown = !statusShown;
    tabStatusContent.style.display = statusShown ? '' : 'none';
    updateStatusToggle();
  });
}
if (tabStatusBtn && tabSchedulesBtn && tabStatusContent && tabSchedulesContent) {
  tabStatusBtn.addEventListener('click', () => {
    tabStatusBtn.classList.add('active');
    tabSchedulesBtn.classList.remove('active');
    tabStatusContent.style.display = statusShown ? '' : 'none';
    tabSchedulesContent.style.display = 'none';
  });
  tabSchedulesBtn.addEventListener('click', async () => {
    tabSchedulesBtn.classList.add('active');
    tabStatusBtn.classList.remove('active');
    tabSchedulesContent.style.display = '';
    tabStatusContent.style.display = 'none';
    await refreshActiveSchedule();
    await loadSchedules();
  });
}

const schedulesPanel = document.getElementById('schedulesPanel');
const schedulesList = document.getElementById('schedulesList');
const activeScheduleEl = document.getElementById('activeSchedule');
function formatTimestamp(t) {
  try {
    if (!t) return '';
    if (typeof t === 'string') return t;
    if (typeof t === 'number') return new Date(t).toLocaleString();
    if (t && typeof t.toDate === 'function') return t.toDate().toLocaleString();
    if (t && typeof t.seconds === 'number') return new Date(t.seconds * 1000).toLocaleString();
  } catch {}
  return String(t);
}
async function refreshActiveSchedule() {
  try {
    const r = await fetch('/api/schedules/active');
    const d = await r.json();
    if (activeScheduleEl) {
      const sId = d && d.scheduleId ? d.scheduleId : 'none';
      const botId = d && d.botId ? d.botId : '-';
      activeScheduleEl.textContent = `SCHED: ${sId} (bot: ${botId})`;
    }
  } catch {}
}
async function loadSchedules() {
  try {
    schedulesList.textContent = 'Loading...';
    const r = await fetch('/api/schedules');
    const d = await r.json();
    const schedulesRaw = (d && d.schedules) || [];
    const schedules = schedulesRaw.filter((s) => {
      const status = (s.status || s.Status || '').toLowerCase();
      return status === 'scheduled' || status === 'active' || status === '';
    });
    if (!schedules.length) { schedulesList.textContent = 'No upcoming or active schedules'; return; }
    schedulesList.innerHTML = '';
    for (const s of schedules) {
      const item = document.createElement('div');
      item.style.display = 'grid';
      item.style.gridTemplateColumns = '1fr auto';
      item.style.gap = '6px';
      item.style.padding = '6px';
      item.style.borderBottom = '1px solid #999';
      const left = document.createElement('div');
      const topLine = document.createElement('div');
      topLine.textContent = `${s.name || s.schedule_name || s.id} (${s.id})`;
      const statusLine = document.createElement('div');
      const status = (s.status || s.Status || '').toLowerCase();
      statusLine.textContent = status ? `Status: ${status}` : '';
      const riverLine = document.createElement('div');
      const riverName = s.river_name || s.riverName || s.river_id || s.riverId;
      riverLine.textContent = riverName ? `River: ${riverName}` : '';
      const opLine = document.createElement('div');
      const opLat = s.operation_lat || s.operationLat;
      const opLng = s.operation_lng || s.operationLng;
      const opRad = s.operation_radius_m || s.operationRadius;
      opLine.textContent = (opLat != null && opLng != null) ? `Operation: ${Number(opLat).toFixed(5)}, ${Number(opLng).toFixed(5)}${opRad ? ` • r=${opRad}m` : ''}` : '';
      const startLine = document.createElement('div');
      const startTs = s.scheduled_start_time || s.scheduled_date || s.startTime || s.start_time || s.started_at;
      startLine.textContent = startTs ? `Start: ${formatTimestamp(startTs)}` : '';
      const endLine = document.createElement('div');
      const endTs = s.scheduled_end_time || s.scheduled_end_date || s.endTime || s.end_time || s.completed_at;
      endLine.textContent = endTs ? `End: ${formatTimestamp(endTs)}` : '';
      const botLine = document.createElement('div');
      const botId = s.botId || s.bot_id || s.bot;
      botLine.textContent = botId ? `Bot: ${botId}` : '';
      left.appendChild(topLine);
      if (statusLine.textContent) left.appendChild(statusLine);
      if (riverLine.textContent) left.appendChild(riverLine);
      if (opLine.textContent) left.appendChild(opLine);
      if (startLine.textContent) left.appendChild(startLine);
      if (endLine.textContent) left.appendChild(endLine);
      if (botLine.textContent) left.appendChild(botLine);
      const right = document.createElement('div');
      const btn = document.createElement('button');
      btn.textContent = 'Use Schedule';
      btn.addEventListener('click', async () => {
        try {
          const targetBotId = s.botId || s.bot_id || s.bot;
          await fetch('/api/schedules/active', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ scheduleId: s.id, botId: targetBotId }) });
          await refreshActiveSchedule();
        } catch {}
      });
      right.appendChild(btn);
      item.appendChild(left);
      item.appendChild(right);
      schedulesList.appendChild(item);
    }
  } catch {
    schedulesList.textContent = 'Error loading schedules';
  }
}
// Fake AI model loading controls
const modelSelect = document.getElementById('modelSelect');
const loadModelBtn = document.getElementById('loadModelBtn');
const unloadModelBtn = document.getElementById('unloadModelBtn');
const modelStatusEl = document.getElementById('modelStatus');
if (modelSelect && loadModelBtn && unloadModelBtn && modelStatusEl) {
  let loadingModel = false;

  const updateModelStatus = () => {
    if (loadingModel) {
      modelStatusEl.textContent = 'Loading model...';
      modelStatusEl.style.color = '#0066cc';
    } else if (modelLoaded && selectedModelName) {
      modelStatusEl.textContent = `Model loaded: ${selectedModelName}`;
      modelStatusEl.style.color = '#006600';
    } else {
      modelStatusEl.textContent = 'No model loaded.';
      modelStatusEl.style.color = '#303030';
    }
  };

  updateModelStatus();

  loadModelBtn.addEventListener('click', () => {
    const name = modelSelect.value;
    if (!name) {
      modelStatusEl.textContent = 'Please select a .pt model first.';
      modelStatusEl.style.color = '#b00020';
      return;
    }
    if (loadingModel) return;
    loadingModel = true;
    setModelLoaded(false);
    setSelectedModelName(null);
    updateModelStatus();

    // Simulate async model loading without page reload
    setTimeout(() => {
      loadingModel = false;
      setModelLoaded(true);
      setSelectedModelName(name);
      updateModelStatus();
      // Optional: brief success flash
      modelStatusEl.textContent = `Model loaded successfully: ${name}`;
    }, 1500);
  });

  unloadModelBtn.addEventListener('click', () => {
    if (loadingModel) return;
    setModelLoaded(false);
    setSelectedModelName(null);
    updateModelStatus();
  });
}
refreshActiveSchedule();

// Boat speed control: reflect slider in UI and update server
const speedSlider = document.getElementById('speedSlider');
const speedValueEl = document.getElementById('speedValue');
if (speedSlider && speedValueEl) {
  const setSpeedValue = (v) => { speedValueEl.textContent = `${Number(v).toFixed(1)} m/s`; };
  setSpeedValue(speedSlider.value);
  speedSlider.addEventListener('input', async (e) => {
    const speed = parseFloat(e.target.value);
    setSpeedValue(speed);
    try {
      await fetch('/api/boat/speed', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ speedMps: speed }),
      });
    } catch {}
  });
  try {
    fetch('/api/boat/speed').then((r) => r.json()).then((data) => {
      if (data && typeof data.speedMps === 'number') {
        speedSlider.value = String(data.speedMps);
        setSpeedValue(data.speedMps);
      }
    }).catch(() => {});
  } catch {}
}

// Battery level control: reflect slider in UI and update server
const batterySlider = document.getElementById('batterySlider');
const batteryValueEl = document.getElementById('batteryValue');
if (batterySlider && batteryValueEl) {
  const setBatteryValue = (v) => { batteryValueEl.textContent = `${Number(v).toFixed(0)}%`; };
  setBatteryValue(batterySlider.value);
  batterySlider.addEventListener('input', async (e) => {
    const battery = parseFloat(e.target.value);
    setBatteryValue(battery);
    try {
      await fetch('/api/boat/battery', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ batteryPct: battery }),
      });
    } catch {}
  });
  // Fetch initial battery from server/bot
  try {
    fetch('/api/boat/battery').then((r) => r.json()).then((data) => {
      if (data && typeof data.batteryPct === 'number') {
        batterySlider.value = String(data.batteryPct);
        setBatteryValue(data.batteryPct);
      }
    }).catch(() => {});
  } catch {}
}
