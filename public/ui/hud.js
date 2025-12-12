import { collectedCount } from '../core/state.js';

export function updateHUD(state) {
  const { mission, boat, environment } = state;
  const displayStatus = boat.status === 'DEPLOYING' || boat.status === 'CLEANING' ? 'DEPLOYED' : boat.status;
  document.getElementById('status').textContent = displayStatus;
  document.getElementById('load').textContent = `${boat.loadKg.toFixed(2)} kg`;
  document.getElementById('collected').textContent = collectedCount;
  document.getElementById('battery').textContent = `${boat.batteryPct.toFixed(0)}%`;
  document.getElementById('position').textContent = `${boat.position.x.toFixed(0)}, ${boat.position.y.toFixed(0)}`;
  document.getElementById('speed').textContent = `${boat.speedMps.toFixed(1)} m/s`;
  if (mission) {
    const remaining = Math.max(0, (mission.endTime - Date.now()) / 60000);
    document.getElementById('missionTime').textContent = `${remaining.toFixed(1)} min`;
  } else {
    document.getElementById('missionTime').textContent = '-';
  }
  document.getElementById('returnReason').textContent = boat.reasonForReturn === 'NONE' ? '-' : boat.reasonForReturn;
  document.getElementById('raining').textContent = environment.raining ? 'YES' : 'NO';
  document.getElementById('detections').textContent = state.detections.length;
  const s = environment.latestSample;
  const tempEl = document.getElementById('temp');
  const turEl = document.getElementById('turbidity');
  const phEl = document.getElementById('ph');
  const doEl = document.getElementById('do');
  if (tempEl) tempEl.textContent = s ? `${s.temperatureC.toFixed(1)} °C` : '-';
  if (turEl) turEl.textContent = s ? `${s.turbidity.toFixed(1)} NTU` : '-';
  if (phEl) phEl.textContent = s ? `${s.ph.toFixed(2)}` : '-';
  if (doEl) doEl.textContent = s ? `${s.doMgL.toFixed(2)} mg/L` : '-';
}
