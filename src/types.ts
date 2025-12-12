export type Vector2 = { x: number; y: number };

export type TrashType = 'plastic' | 'metal' | 'paper' | 'glass' | 'organic';

export interface TrashItem {
  id: string;
  type: TrashType;
  weightKg: number;
  position: Vector2;
}

export type BoatStatus =
  | 'IDLE'
  | 'DEPLOYING'
  | 'CLEANING'
  | 'RETURNING'
  | 'DOCKED'
  | 'ABORTED';

export interface MissionConfig {
  id: string;
  dockPosition: Vector2;
  areaCenter: Vector2;
  areaRadius: number; // in meters
  maxCapacityKg: number; // default 10
  startTime: number; // ms since epoch (simulated start)
  endTime: number; // ms since epoch (simulated end)
}

export interface BoatState {
  missionId: string | null;
  status: BoatStatus;
  position: Vector2;
  headingRad: number;
  speedMps: number;
  loadKg: number;
  batteryPct: number;
  reasonForReturn: 'NONE' | 'RAIN_DETECTED' | 'CAPACITY_REACHED' | 'END_OF_SCHEDULE' | 'LOW_BATTERY' | 'MANUAL_STOP';
}

export interface EnvironmentalSample {
  timeMs: number;
  position: Vector2;
  turbidity: number; // NTU
  ph: number;
  temperatureC: number;
  doMgL: number;
  missionId?: string;
}

export interface CollectionEvent {
  timeMs: number;
  missionId: string;
  trashId: string;
  trashType: TrashType;
  position: Vector2;
  weightKg: number;
}

// Detection is NOT persisted to "Firebase"; it is only for live visualization.
export interface DetectionEvent {
  timeMs: number;
  missionId: string;
  trashId: string;
  trashType: TrashType;
  // For first-person camera, we provide simple normalized bounding box coordinates
  // in camera space (0-1 range).
  bbox: { x: number; y: number; width: number; height: number };
}

export interface BotStatusUpdate {
  botId: string;
  scheduleId?: string | null;
  missionId?: string | null;
  status: BoatStatus;
  position: Vector2;
  speedMps: number;
  loadKg: number;
  batteryPct?: number;
  raining: boolean;
  updatedAt: number;
  reason?: BoatState['reasonForReturn'];
}
