import * as THREE from 'three';

export function createDockMarker(position) {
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

export function createMissionAreaCircle(center, radius) {
  const geometry = new THREE.RingGeometry(radius - 2, radius, 64);
  const material = new THREE.MeshBasicMaterial({ color: 0x4488ff, side: THREE.DoubleSide, transparent: true, opacity: 0.3 });
  const circle = new THREE.Mesh(geometry, material);
  circle.rotation.x = -Math.PI / 2;
  circle.position.set(center.x, 0.2, center.y);
  return circle;
}
