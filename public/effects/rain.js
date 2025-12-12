import * as THREE from 'three';
import { rainParticles } from '../core/state.js';

export function createRainEffect() {
  const particleCount = 2000;
  const particles = new THREE.BufferGeometry();
  const positions = new Float32Array(particleCount * 3);
  for (let i = 0; i < particleCount; i++) {
    positions[i * 3] = Math.random() * 600 - 300;
    positions[i * 3 + 1] = Math.random() * 100;
    positions[i * 3 + 2] = Math.random() * 600 - 300;
  }
  particles.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const particleMaterial = new THREE.PointsMaterial({ color: 0xaaaaaa, size: 0.5, transparent: true, opacity: 0.6 });
  const rain = new THREE.Points(particles, particleMaterial);
  rain.userData.velocities = new Float32Array(particleCount).fill(-2);
  return rain;
}

export function updateRain() {
  if (!rainParticles) return;
  const positions = rainParticles.geometry.attributes.position.array;
  const velocities = rainParticles.userData.velocities;
  for (let i = 0; i < positions.length; i += 3) {
    positions[i + 1] += velocities[i / 3];
    if (positions[i + 1] < 0) positions[i + 1] = 100;
  }
  rainParticles.geometry.attributes.position.needsUpdate = true;
}
