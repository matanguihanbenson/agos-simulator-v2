import * as THREE from 'three';
import { setScene, scene } from './state.js';

export function createScene() {
  const s = new THREE.Scene();
  s.background = new THREE.Color(0x87ceeb);
  s.fog = new THREE.Fog(0x87ceeb, 100, 500);
  const ambientLight = new THREE.AmbientLight(0xffffff, 0.6);
  s.add(ambientLight);
  const sunLight = new THREE.DirectionalLight(0xffeedd, 0.8);
  sunLight.position.set(100, 200, 50);
  sunLight.castShadow = true;
  sunLight.shadow.camera.left = -200;
  sunLight.shadow.camera.right = 200;
  sunLight.shadow.camera.top = 200;
  sunLight.shadow.camera.bottom = -200;
  sunLight.shadow.mapSize.width = 2048;
  sunLight.shadow.mapSize.height = 2048;
  s.add(sunLight);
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
  const positions = water.geometry.attributes.position;
  water.userData.originalPositions = Float32Array.from(positions.array);
  water.userData.time = 0;
  s.add(water);
  s.userData.water = water;
  createRiverBanks(s);
  const skyGeometry = new THREE.SphereGeometry(450, 32, 15);
  const skyMaterial = new THREE.MeshBasicMaterial({ color: 0x87ceeb, side: THREE.BackSide });
  const sky = new THREE.Mesh(skyGeometry, skyMaterial);
  s.add(sky);
  setScene(s);
}

function createTree() {
  const group = new THREE.Group();
  const trunkGeometry = new THREE.CylinderGeometry(0.5, 0.8, 8, 8);
  const trunkMaterial = new THREE.MeshStandardMaterial({ color: 0x8b4513 });
  const trunk = new THREE.Mesh(trunkGeometry, trunkMaterial);
  trunk.position.y = 4;
  trunk.castShadow = true;
  group.add(trunk);
  const foliageGeometry = new THREE.SphereGeometry(4, 8, 8);
  const foliageMaterial = new THREE.MeshStandardMaterial({ color: 0x228b22 });
  const foliage = new THREE.Mesh(foliageGeometry, foliageMaterial);
  foliage.position.y = 10;
  foliage.castShadow = true;
  group.add(foliage);
  return group;
}

export function createRiverBanks(s) {
  const bankMaterial = new THREE.MeshStandardMaterial({ color: 0x228b22 });
  function buildBank(centerX, width, depth, slopeDir) {
    const geom = new THREE.PlaneGeometry(width, depth, 64, 32);
    geom.rotateX(-Math.PI / 2);
    const pos = geom.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const x = pos.getX(i) + centerX;
      const z = pos.getZ(i);
      const distFromWaterEdge = slopeDir > 0 ? x - (centerX - width / 2) : (centerX + width / 2) - x;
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
    s.add(bank);
    return bank;
  }
  buildBank(-400, 300, 220, +1);
  buildBank(400, 300, 220, -1);
  for (let i = 0; i < 30; i++) {
    const side = Math.random() > 0.5 ? 1 : -1;
    const tree = createTree();
    tree.position.set(side * (360 + Math.random() * 100), 0, Math.random() * 600 - 300);
    s.add(tree);
  }
}

export function animateWater() {
  if (!scene) return;
  const water = scene.userData.water;
  if (!water) return;
  water.userData.time += 0.01;
  const positions = water.geometry.attributes.position;
  const original = water.userData.originalPositions;
  for (let i = 0; i < positions.count; i++) {
    const x = original[i * 3];
    const z = original[i * 3 + 2];
    const wave = Math.sin(x * 0.05 + water.userData.time) * 0.3 + Math.cos(z * 0.05 + water.userData.time * 0.7) * 0.3;
    positions.setY(i, wave);
  }
  positions.needsUpdate = true;
  water.geometry.computeVertexNormals();
}
