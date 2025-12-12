import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { setRenderer, setCamera, setControls, camera, renderer } from './state.js';

export function initRenderer() {
  const canvas = document.getElementById('gameCanvas');
  const r = new THREE.WebGLRenderer({ canvas, antialias: true });
  r.setSize(window.innerWidth, window.innerHeight);
  r.setPixelRatio(window.devicePixelRatio);
  r.shadowMap.enabled = true;
  r.shadowMap.type = THREE.PCFSoftShadowMap;
  setRenderer(r);
  const c = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
  c.position.set(0, 50, 100);
  c.lookAt(0, 0, 0);
  setCamera(c);
  const ctrl = new OrbitControls(c, r.domElement);
  ctrl.enableDamping = true;
  ctrl.dampingFactor = 0.1;
  ctrl.minDistance = 10;
  ctrl.maxDistance = 300;
  ctrl.maxPolarAngle = Math.PI / 2.1;
  ctrl.minPolarAngle = Math.PI / 6;
  if (!ctrl.userData) ctrl.userData = {};
  ctrl.userData.userMoved = false;
  ctrl.addEventListener('start', () => { if (!ctrl.userData) ctrl.userData = {}; ctrl.userData.userMoved = true; });
  setControls(ctrl);
  window.addEventListener('resize', () => {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
  });
}
