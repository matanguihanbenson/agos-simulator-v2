import { Environment } from './environment';
import {
  BoatState,
  CollectionEvent,
  DetectionEvent,
  MissionConfig,
  TrashItem,
  Vector2,
  EnvironmentalSample,
} from './types';
import { ConsoleDataSink, DataSink } from './dataSink';

const SIM_TICK_MS = 50; // simulation tick in real milliseconds (faster updates = smoother map tracking)
const DEFAULT_BOAT_SPEED_MPS = 5; // default boat speed (meters per second) - configurable
const DETECTION_RADIUS_M = 25;
const COLLECTION_RADIUS_M = 2.5;
const CAMERA_FOV_RAD = Math.PI / 3; // 60 degrees
const ENV_SAMPLE_INTERVAL_MS = 2000; // environmental data sending interval (Phase 3)
const COLLECTION_CONTACT_RADIUS_M = 0.75;
const COLLECTION_ALIGNMENT_RAD = Math.PI / 12;
const TARGET_LOSS_MS = 3000;

function distance(a: Vector2, b: Vector2): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.hypot(dx, dy);
}

function normalizeAngle(angle: number): number {
  // normalize to [-PI, PI]
  while (angle > Math.PI) angle -= 2 * Math.PI;
  while (angle < -Math.PI) angle += 2 * Math.PI;
  return angle;
}

export interface StartMissionParams {
  dockPosition: Vector2;
  areaCenter: Vector2;
  areaRadius: number;
  durationMinutes: number;
  maxCapacityKg?: number;
  trashCount?: number;
  envSize?: { width: number; height: number };
  boatSpeedMps?: number;
}

export interface SimulatorStateSnapshot {
  mission: MissionConfig | null;
  boat: BoatState;
  environment: {
    width: number;
    height: number;
    trash: TrashItem[];
    raining: boolean;
    latestSample: EnvironmentalSample | null;
  };
  detections: DetectionEvent[]; // latest detection frame (Phase 2 visual only)
}

export class Simulator {
  private environment: Environment;
  private boat: BoatState;
  private mission: MissionConfig | null = null;
  private dataSink: DataSink;
  private detections: DetectionEvent[] = [];
  private intervalHandle: NodeJS.Timeout;
  private lastEnvSampleMs: number = 0;
  private lastBotStatusMs: number = 0;
  private latestSample: EnvironmentalSample | null = null;
  private cleaningAngleRad: number = 0; // for simple circular cleaning pattern
  private activeBotId: string = 'sim-bot-1';
  private activeScheduleId: string | null = null;
  private currentTargetTrashId: string | null = null;
  private lastTargetSeenMs: number = 0;
  private manualControlEnabled: boolean = false;
  private manualJoystick: { dx: number; dy: number } = { dx: 0, dy: 0 };

  constructor(dataSink: DataSink = new ConsoleDataSink()) {
    this.dataSink = dataSink;
    this.environment = new Environment(500, 500, 100);
    this.boat = {
      missionId: null,
      status: 'IDLE',
      position: { x: 250, y: 250 },
      headingRad: 0,
      speedMps: DEFAULT_BOAT_SPEED_MPS,
      loadKg: 0,
      batteryPct: 100,
      reasonForReturn: 'NONE',
    };

    this.intervalHandle = setInterval(() => this.tick(), SIM_TICK_MS);
  }

  public startMission(params: StartMissionParams): MissionConfig {
    const now = Date.now();
    const width = params.envSize?.width ?? 500;
    const height = params.envSize?.height ?? 500;
    const trashCount = params.trashCount ?? 150;

    this.environment = new Environment(width, height, trashCount);

    // Ensure dock and area center are within water boundaries
    const dockPosition = this.environment.clampToWater(params.dockPosition);
    const areaCenter = this.environment.clampToWater(params.areaCenter);

    const missionId = `bot-${this.activeBotId}-mission-${now}`;
    const mission: MissionConfig = {
      id: missionId,
      dockPosition,
      areaCenter,
      areaRadius: params.areaRadius,
      maxCapacityKg: params.maxCapacityKg ?? 10,
      startTime: now,
      endTime: now + params.durationMinutes * 60_000,
    };

    this.mission = mission;
    this.boat = {
      missionId,
      status: 'DEPLOYING',
      position: { ...mission.dockPosition },
      headingRad: 0,
      speedMps: params.boatSpeedMps ?? DEFAULT_BOAT_SPEED_MPS,
      loadKg: 0, // Reset load for new deployment
      batteryPct: this.boat.batteryPct ?? 100,
      reasonForReturn: 'NONE',
    };
    this.cleaningAngleRad = 0;
    this.lastEnvSampleMs = 0;
    this.lastBotStatusMs = 0;
    this.detections = [];
    this.dataSink.startMission(missionId);

    return mission;
  }

  public setActiveBotId(botId: string): void {
    if (botId && typeof botId === 'string') {
      this.activeBotId = botId;
    }
  }

  public getActiveBotId(): string {
    return this.activeBotId;
  }
  public setActiveScheduleId(scheduleId: string | null): void {
    this.activeScheduleId = scheduleId || null;
    this.dataSink.setActiveScheduleId(this.activeScheduleId);
  }
  public getActiveScheduleId(): string | null {
    return this.activeScheduleId;
  }

  public setManualControlMode(enabled: boolean): void {
    this.manualControlEnabled = enabled;
  }

  public setManualJoystick(dx: number, dy: number): void {
    if (!isFinite(dx) || !isFinite(dy)) return;
    this.manualJoystick = { dx, dy };
  }

  public stopMission(): void {
    if (this.mission) {
      this.startReturning('MANUAL_STOP');
    } else {
      this.boat = {
        missionId: null,
        status: 'IDLE',
        position: { x: 0, y: 0 },
        headingRad: 0,
        speedMps: DEFAULT_BOAT_SPEED_MPS,
        loadKg: 0,
        batteryPct: this.boat.batteryPct ?? 100,
        reasonForReturn: 'NONE',
      };
      this.detections = [];
    }
  }

  public setBoatSpeed(speedMps: number): void {
    if (speedMps > 0 && speedMps <= 20) {
      this.boat.speedMps = speedMps;
    }
  }

  public getBoatSpeed(): number {
    return this.boat.speedMps;
  }

  public setBattery(batteryPct: number): void {
    if (batteryPct >= 0 && batteryPct <= 100) {
      this.boat.batteryPct = batteryPct;
    }
  }

  public getBattery(): number {
    return this.boat.batteryPct;
  }

  public setRain(raining: boolean): void {
    this.environment.setRaining(raining);
    // Update weather alert in Firebase
    this.dataSink.updateWeatherAlert(raining, true).catch((e) => {
      console.error('Failed to update weather alert:', e);
    });
  }

  public getStateSnapshot(): SimulatorStateSnapshot {
    return {
      mission: this.mission ? { ...this.mission } : null,
      boat: { ...this.boat, position: { ...this.boat.position } },
      environment: {
        width: this.environment.getWidth(),
        height: this.environment.getHeight(),
        trash: this.environment.getTrashItems().map((t) => ({
          ...t,
          position: { ...t.position },
        })),
        raining: this.environment.isRaining(),
        latestSample: this.latestSample ? { ...this.latestSample, position: { ...this.latestSample.position } } : null,
      },
      detections: this.detections.map((d) => ({ ...d, bbox: { ...d.bbox } })),
    };
  }

  private tick(): void {
    const now = Date.now();
    this.detections = []; // new detection frame

    if (!this.mission) return;

    if (this.boat.status !== 'IDLE') {
      this.boat.batteryPct = Math.max(0, this.boat.batteryPct - 0.0015);
    }

    // Update movement according to phase
    this.updateBoatPosition();

    // Phase 2 (Detect) + Phase 3 (Collect & environment data) during DEPLOYING and CLEANING
    if (this.boat.status === 'CLEANING' || this.boat.status === 'DEPLOYING') {
      this.handleDetectionAndCollection(now);
      this.sampleEnvironmentIfNeeded(now);
      this.publishBotStatusIfNeeded(now);
      this.checkReturnConditions(now);
    } else if (this.boat.status === 'RETURNING') {
      // When close to dock, finish mission
      const distToDock = distance(this.boat.position, this.mission.dockPosition);
      this.publishBotStatusIfNeeded(now);
      if (distToDock < 2) {
        this.boat.status = 'IDLE';
        // Reset battery for next mission to simulate charging at dock
        this.boat.batteryPct = 100;
        // Publish a final IDLE status with latest load/battery so RTDB/Firestore reflect completion
        this.dataSink.recordBotStatus({
          botId: this.activeBotId,
          scheduleId: this.getActiveScheduleId(),
          missionId: this.boat.missionId,
          status: this.boat.status,
          position: { ...this.boat.position },
          speedMps: this.boat.speedMps,
          loadKg: this.boat.loadKg,
          batteryPct: this.boat.batteryPct,
          raining: this.environment.isRaining(),
          updatedAt: now,
          reason: this.boat.reasonForReturn,
        });
        this.mission = null;
        this.dataSink.flushNow();
      }
    }
  }

  private updateBoatPosition(): void {
    if (!this.mission) return;
    const dt = SIM_TICK_MS / 1000;

    // When manual control is enabled, override autonomous navigation and
    // move the boat according to the joystick vector.
    if (this.manualControlEnabled &&
      (this.boat.status === 'DEPLOYING' ||
        this.boat.status === 'CLEANING' ||
        this.boat.status === 'RETURNING')) {
      const { dx, dy } = this.manualJoystick;
      const adjX = -dx; // invert X so joystick left moves boat left on map
      const adjY = -dy; // invert Y so joystick up moves forward
      const mag = Math.hypot(adjX, adjY);
      if (mag < 0.05) {
        // Joystick near center - hold position
        return;
      }
      const dirX = adjX / mag;
      const dirY = adjY / mag;
      const step = this.boat.speedMps * dt;
      const newPos = {
        x: this.boat.position.x + dirX * step,
        y: this.boat.position.y + dirY * step,
      };
      this.boat.headingRad = Math.atan2(dirY, dirX);
      this.boat.position = this.environment.clampToWater(newPos);
      return;
    }

    if (this.boat.status === 'DEPLOYING') {
      // Move from dock to cleaning area center
      const target = this.mission.areaCenter;
      const toTarget = {
        x: target.x - this.boat.position.x,
        y: target.y - this.boat.position.y,
      };
      const dist = Math.hypot(toTarget.x, toTarget.y);
      if (dist < 2) {
        // Arrived at area center, start cleaning
        this.boat.status = 'CLEANING';
        this.cleaningAngleRad = 0;
        return;
      }
      const dirX = toTarget.x / dist;
      const dirY = toTarget.y / dist;
      this.boat.headingRad = Math.atan2(dirY, dirX);
      const step = this.boat.speedMps * dt;
      const newPos = {
        x: this.boat.position.x + dirX * step,
        y: this.boat.position.y + dirY * step
      };
      // Constrain to water boundaries
      this.boat.position = this.environment.clampToWater(newPos);
    } else if (this.boat.status === 'CLEANING') {
      const target = this.getPursuitTarget();
      if (target) {
        const toTargetX = target.position.x - this.boat.position.x;
        const toTargetY = target.position.y - this.boat.position.y;
        const dist = Math.hypot(toTargetX, toTargetY) || 1;
        const dirX = toTargetX / dist;
        const dirY = toTargetY / dist;
        this.boat.headingRad = Math.atan2(dirY, dirX);
        const stepBase = this.boat.speedMps * dt;
        const step = dist < 1.5 ? Math.min(stepBase, dist * 0.5) : stepBase;
        const newPos = {
          x: this.boat.position.x + dirX * step,
          y: this.boat.position.y + dirY * step
        };
        this.boat.position = this.environment.clampToWater(newPos);
      } else {
        let radius = this.mission.areaRadius * 0.7;
        const cx = this.mission.areaCenter.x;
        const cy = this.mission.areaCenter.y;
        const inWater = (x: number, y: number) => this.environment.isInWater({ x, y });
        while (
          radius > 1 && (
            !inWater(cx + radius, cy) ||
            !inWater(cx - radius, cy) ||
            !inWater(cx, cy + radius) ||
            !inWater(cx, cy - radius)
          )
        ) {
          radius *= 0.95;
        }
        this.cleaningAngleRad += (this.boat.speedMps * dt) / Math.max(radius, 1);
        const newX = cx + radius * Math.cos(this.cleaningAngleRad);
        const newY = cy + radius * Math.sin(this.cleaningAngleRad);
        const dirX = newX - this.boat.position.x;
        const dirY = newY - this.boat.position.y;
        const dist = Math.hypot(dirX, dirY) || 1;
        this.boat.headingRad = Math.atan2(dirY, dirX);
        const newPos = {
          x: this.boat.position.x + (dirX / dist) * this.boat.speedMps * dt,
          y: this.boat.position.y + (dirY / dist) * this.boat.speedMps * dt
        };
        this.boat.position = this.environment.clampToWater(newPos);
      }
    } else if (this.boat.status === 'RETURNING') {
      const target = this.mission.dockPosition;
      const toDock = {
        x: target.x - this.boat.position.x,
        y: target.y - this.boat.position.y,
      };
      const dist = Math.hypot(toDock.x, toDock.y);
      if (dist < 0.1) return;
      const dirX = toDock.x / dist;
      const dirY = toDock.y / dist;
      this.boat.headingRad = Math.atan2(dirY, dirX);
      const step = this.boat.speedMps * dt;
      const newPos = {
        x: this.boat.position.x + dirX * step,
        y: this.boat.position.y + dirY * step
      };
      // Constrain to water boundaries
      this.boat.position = this.environment.clampToWater(newPos);
    }
  }

  private handleDetectionAndCollection(nowMs: number): void {
    if (!this.mission) return;

    const trashItems = this.environment.getTrashItems();
    const boatPos = this.boat.position;
    const heading = this.boat.headingRad;

    for (const item of trashItems.slice()) {
      const relX = item.position.x - boatPos.x;
      const relY = item.position.y - boatPos.y;
      const dist = Math.hypot(relX, relY);
      const angleToItem = Math.atan2(relY, relX);
      const angleDelta = normalizeAngle(angleToItem - heading);

      if (dist <= DETECTION_RADIUS_M && Math.abs(angleDelta) <= CAMERA_FOV_RAD / 2) {
        const bbox = this.computeBoundingBox(dist, angleDelta);
        this.detections.push({
          timeMs: nowMs,
          missionId: this.mission.id,
          trashId: item.id,
          trashType: item.type,
          bbox,
        });
        const curId = this.currentTargetTrashId;
        const curItem = curId ? this.environment.getTrashItems().find(t => t.id === curId) : undefined;
        const curDist = curItem ? Math.hypot((curItem.position.x - boatPos.x), (curItem.position.y - boatPos.y)) : Number.POSITIVE_INFINITY;
        if (!curId || dist < curDist) {
          this.currentTargetTrashId = item.id;
        }
        this.lastTargetSeenMs = nowMs;
      }

      if (this.currentTargetTrashId === item.id && dist <= COLLECTION_CONTACT_RADIUS_M && Math.abs(angleDelta) <= COLLECTION_ALIGNMENT_RAD) {
        const removed = this.environment.removeTrashById(item.id);
        if (removed) {
          this.boat.loadKg += removed.weightKg;
          const event: CollectionEvent = {
            timeMs: nowMs,
            missionId: this.mission.id,
            trashId: removed.id,
            trashType: removed.type,
            position: { ...removed.position },
            weightKg: removed.weightKg,
          };
          this.dataSink.recordCollection(event);
          this.currentTargetTrashId = null;
        }
      }
    }
  }

  private computeBoundingBox(dist: number, angleDelta: number): {
    x: number;
    y: number;
    width: number;
    height: number;
  } {
    // Map angleDelta in [-FOV/2, FOV/2] to [0, 1]
    const xNorm = 0.5 + angleDelta / CAMERA_FOV_RAD; // center=0.5
    const yNorm = 1 - Math.min(dist / DETECTION_RADIUS_M, 1); // nearer = bottom

    const baseSize = 0.15;
    const scale = 1 - Math.min(dist / DETECTION_RADIUS_M, 1);
    const width = baseSize * (0.5 + 0.5 * scale);
    const height = baseSize * (0.5 + 0.5 * scale);

    const x = Math.min(Math.max(xNorm - width / 2, 0), 1 - width);
    const y = Math.min(Math.max(yNorm - height / 2, 0), 1 - height);

    return { x, y, width, height };
  }
  private isInMissionArea(pos: Vector2): boolean {
    if (!this.mission) return false;
    const dx = pos.x - this.mission.areaCenter.x;
    const dy = pos.y - this.mission.areaCenter.y;
    return Math.hypot(dx, dy) <= this.mission.areaRadius;
  }
  private findNearestDetectedTrash(): TrashItem | null {
    if (!this.mission) return null;
    const items = this.environment.getTrashItems();
    const boatPos = this.boat.position;
    const heading = this.boat.headingRad;
    let best: { item: TrashItem; dist: number } | null = null;
    for (const item of items) {
      if (!this.isInMissionArea(item.position)) continue;
      const relX = item.position.x - boatPos.x;
      const relY = item.position.y - boatPos.y;
      const dist = Math.hypot(relX, relY);
      if (dist > DETECTION_RADIUS_M) continue;
      const angleToItem = Math.atan2(relY, relX);
      const angleDelta = normalizeAngle(angleToItem - heading);
      if (Math.abs(angleDelta) > CAMERA_FOV_RAD / 2) continue;
      if (!best || dist < best.dist) best = { item, dist };
    }
    return best ? best.item : null;
  }
  private getPursuitTarget(): TrashItem | null {
    if (!this.mission) return null;
    const now = Date.now();
    if (this.currentTargetTrashId && this.lastTargetSeenMs && now - this.lastTargetSeenMs <= TARGET_LOSS_MS) {
      const item = this.environment.getTrashItems().find(t => t.id === this.currentTargetTrashId) || null;
      if (item && this.isInMissionArea(item.position)) return item;
    }
    const next = this.findNearestDetectedTrash();
    if (next) {
      this.currentTargetTrashId = next.id;
      this.lastTargetSeenMs = now;
      return next;
    }
    this.currentTargetTrashId = null;
    return null;
  }

  private sampleEnvironmentIfNeeded(nowMs: number): void {
    if (!this.mission) return;
    if (this.boat.status !== 'CLEANING' && this.boat.status !== 'DEPLOYING') return;

    if (this.lastEnvSampleMs === 0 || nowMs - this.lastEnvSampleMs >= ENV_SAMPLE_INTERVAL_MS) {
      const base = this.environment.sampleEnvironment(nowMs, this.boat.position);
      const sample = { ...base, missionId: this.mission.id };
      this.dataSink.recordEnvironmentalSample(sample);
      this.latestSample = sample;
      this.lastEnvSampleMs = nowMs;
    }
  }

  private checkReturnConditions(nowMs: number): void {
    if (!this.mission) return;
    if (this.boat.status !== 'DEPLOYING' && this.boat.status !== 'CLEANING') return;

    // Rain has highest priority
    if (this.environment.isRaining()) {
      this.startReturning('RAIN_DETECTED');
      return;
    }

    // Capacity limit
    if (this.boat.loadKg >= this.mission.maxCapacityKg) {
      this.startReturning('CAPACITY_REACHED');
      return;
    }

    // Critical battery
    if (this.boat.batteryPct <= 15) {
      this.startReturning('LOW_BATTERY');
      return;
    }

    // End of schedule
    if (nowMs >= this.mission.endTime) {
      this.startReturning('END_OF_SCHEDULE');
    }
  }

  private startReturning(reason: BoatState['reasonForReturn']): void {
    if (this.boat.status === 'RETURNING' || this.boat.status === 'DOCKED') return;
    this.boat.status = 'RETURNING';
    this.boat.reasonForReturn = reason;
  }
  private publishBotStatusIfNeeded(nowMs: number): void {
    if (!this.mission) return;
    if (this.lastBotStatusMs === 0 || nowMs - this.lastBotStatusMs >= 1000) {
      this.dataSink.recordBotStatus({
        botId: this.activeBotId,
        scheduleId: this.getActiveScheduleId(),
        missionId: this.boat.missionId,
        status: this.boat.status,
        position: { ...this.boat.position },
        speedMps: this.boat.speedMps,
        loadKg: this.boat.loadKg,
        batteryPct: this.boat.batteryPct,
        raining: this.environment.isRaining(),
        updatedAt: nowMs,
        reason: this.boat.reasonForReturn,
      });
      this.lastBotStatusMs = nowMs;
    }
  }
}
