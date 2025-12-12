import * as THREE from 'three';

const textureLoader = new THREE.TextureLoader();
const trashTextureCache = new Map();

export function getTrashTexture(type) {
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

export function createTrashItem(type, position) {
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
