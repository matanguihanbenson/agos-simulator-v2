import * as THREE from 'three';

export function createBoat() {
  const group = new THREE.Group();
  const hullGeometry = new THREE.BoxGeometry(4, 2, 8);
  const hullMaterial = new THREE.MeshStandardMaterial({ color: 0xff6600 });
  const hull = new THREE.Mesh(hullGeometry, hullMaterial);
  hull.position.y = 1;
  hull.castShadow = true;
  group.add(hull);
  const deckGeometry = new THREE.BoxGeometry(3.5, 0.5, 7);
  const deckMaterial = new THREE.MeshStandardMaterial({ color: 0xcccccc });
  const deck = new THREE.Mesh(deckGeometry, deckMaterial);
  deck.position.y = 2.5;
  deck.castShadow = true;
  group.add(deck);
  const cabinGeometry = new THREE.BoxGeometry(2.5, 2, 3);
  const cabinMaterial = new THREE.MeshStandardMaterial({ color: 0xffffff });
  const cabin = new THREE.Mesh(cabinGeometry, cabinMaterial);
  cabin.position.set(0, 4, -1);
  cabin.castShadow = true;
  group.add(cabin);
  const conveyorGeometry = new THREE.BoxGeometry(3, 0.8, 2);
  const conveyorMaterial = new THREE.MeshStandardMaterial({ color: 0x333333 });
  const conveyor = new THREE.Mesh(conveyorGeometry, conveyorMaterial);
  conveyor.position.set(0, 2, 4);
  conveyor.castShadow = true;
  group.add(conveyor);
  const cameraBox = new THREE.Mesh(new THREE.BoxGeometry(0.5, 0.5, 0.5), new THREE.MeshBasicMaterial({ color: 0x000000 }));
  cameraBox.position.set(0, 3.5, 5.5);
  group.add(cameraBox);
  group.userData.cameraOffset = new THREE.Vector3(0, 3.5, 6);
  return group;
}
