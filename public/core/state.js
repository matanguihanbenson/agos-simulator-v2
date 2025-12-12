import * as THREE from 'three';

export let scene;
export let renderer;
export let camera;
export let controls;

export let boat = null;
export let dockMarker = null;
export let missionAreaCircle = null;

export let trashObjects = [];
export let rainParticles = null;

export let cameraMode = 'third-person';

export let collectedCount = 0;

export let modelLoaded = false;
export let selectedModelName = null;

export const targetBoatPosition = new THREE.Vector3();
export let targetBoatRotation = 0;
export const currentBoatPosition = new THREE.Vector3();
export let currentBoatRotation = 0;

export function setScene(v) { scene = v; }
export function setRenderer(v) { renderer = v; }
export function setCamera(v) { camera = v; }
export function setControls(v) { controls = v; }
export function setBoat(v) { boat = v; }
export function setDockMarker(v) { dockMarker = v; }
export function setMissionAreaCircle(v) { missionAreaCircle = v; }
export function setTrashObjects(v) { trashObjects = v; }
export function setRainParticles(v) { rainParticles = v; }
export function setCameraMode(v) { cameraMode = v; }
export function setTargetBoatRotation(v) { targetBoatRotation = v; }
export function setCurrentBoatRotation(v) { currentBoatRotation = v; }
export function incrementCollected() { collectedCount += 1; }
export function resetCollected() { collectedCount = 0; }
export function setModelLoaded(v) { modelLoaded = v; }
export function setSelectedModelName(v) { selectedModelName = v; }
