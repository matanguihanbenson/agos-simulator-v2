import * as THREE from 'three';
import { boat, controls, camera, cameraMode } from './state.js';

export function updateCamera(boatPos, boatHeading) {
  if (!boat) return;
  if (cameraMode === 'third-person') {
    controls.enabled = true;
    const target = new THREE.Vector3(boatPos.x, 2, boatPos.z);
    controls.target.lerp(target, 0.15);
  } else if (cameraMode === 'first-person') {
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
