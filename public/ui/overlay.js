import * as THREE from 'three';
import { camera, trashObjects, cameraMode, modelLoaded } from '../core/state.js';

export function updateDetections(state) {
  const overlay = document.getElementById('detection-overlay');
  overlay.innerHTML = '';
  // Only show detection boxes when an AI model is "loaded"
  if (!modelLoaded) return;
  if (cameraMode !== 'first-person') return;
  function clamp01(v) { return Math.min(Math.max(v, 0), 1); }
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
      if (p.x >= -1 && p.x <= 1 && p.y >= -1 && p.y <= 1 && p.z >= -1 && p.z <= 1) inside.push(p);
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
  const seen = new Set();
  const candidates = [];
  for (const item of items) {
    if (seen.has(item.trashId)) continue;
    seen.add(item.trashId);
    const obj = byId.get(item.trashId) || trashObjects.find((o) => o.userData.trashId === item.trashId);
    if (!obj) continue;
    const bbox = computeScreenBBoxForObject(obj);
    if (!bbox) continue;
    const center = new THREE.Vector3();
    new THREE.Box3().setFromObject(obj).getCenter(center);
    const dist = center.distanceTo(camera.position);
    const label = obj.userData.originalTrash ? obj.userData.originalTrash.type : item.trashType;
    candidates.push({ bbox, label, dist });
  }
  candidates.sort((a, b) => a.dist - b.dist);
  for (const c of candidates.slice(0, 6)) {
    const div = document.createElement('div');
    div.className = 'bbox';
    div.style.left = `${c.bbox.x * 100}%`;
    div.style.top = `${c.bbox.y * 100}%`;
    div.style.width = `${c.bbox.width * 100}%`;
    div.style.height = `${c.bbox.height * 100}%`;
    div.textContent = String(c.label).toUpperCase();
    overlay.appendChild(div);
  }
}
