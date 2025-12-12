import { TrashItem, Vector2, EnvironmentalSample, TrashType } from './types';

function randomTrashType(): TrashType {
  const types: TrashType[] = ['plastic', 'metal', 'paper', 'glass', 'organic'];
  return types[Math.floor(Math.random() * types.length)];
}

export class Environment {
  private width: number;
  private height: number;
  private trashItems: TrashItem[] = [];
  private raining: boolean = false;
  
  // Water boundaries (river channel) - 70% of width is water, 15% banks on each side
  private readonly waterMarginX: number;

  constructor(width: number, height: number, trashCount: number) {
    this.width = width;
    this.height = height;
    this.waterMarginX = width * 0.15; // 15% margin on each side = 70% water area
    this.generateTrash(trashCount);
  }

  private generateTrash(count: number) {
    for (let i = 0; i < count; i++) {
      // Generate trash only in water area (not on banks)
      const position: Vector2 = {
        x: this.waterMarginX + Math.random() * (this.width - 2 * this.waterMarginX),
        y: Math.random() * this.height,
      };
      const type = randomTrashType();
      const weightKg = 0.1 + Math.random() * 0.9; // 0.1 - 1.0 kg
      this.trashItems.push({
        id: `trash-${i}`,
        type,
        weightKg,
        position,
      });
    }
  }

  public isInWater(position: Vector2): boolean {
    // Check if position is within water boundaries
    return position.x >= this.waterMarginX && 
           position.x <= (this.width - this.waterMarginX) &&
           position.y >= 0 && 
           position.y <= this.height;
  }

  public clampToWater(position: Vector2): Vector2 {
    // Clamp position to water boundaries
    return {
      x: Math.max(this.waterMarginX, Math.min(this.width - this.waterMarginX, position.x)),
      y: Math.max(0, Math.min(this.height, position.y))
    };
  }

  public getWidth(): number {
    return this.width;
  }

  public getHeight(): number {
    return this.height;
  }

  public getTrashItems(): TrashItem[] {
    return this.trashItems;
  }

  public removeTrashById(id: string): TrashItem | undefined {
    const idx = this.trashItems.findIndex((t) => t.id === id);
    if (idx === -1) return undefined;
    const [item] = this.trashItems.splice(idx, 1);
    return item;
  }

  public setRaining(value: boolean) {
    this.raining = value;
  }

  public isRaining(): boolean {
    return this.raining;
  }

  public sampleEnvironment(timeMs: number, position: Vector2): EnvironmentalSample {
    const nx = position.x / this.width;
    const ny = position.y / this.height;
    const t = timeMs / 600000;
    const band = this.width - 2 * this.waterMarginX;
    const localX = Math.max(0, Math.min(1, (position.x - this.waterMarginX) / Math.max(1, band)));
    const bankEffect = Math.max(0, 1 - Math.abs(localX - 0.5) * 2);

    const posNoise = Math.sin(nx * 3.7 + ny * 2.1) * 0.5 + Math.sin(nx * 11.3 + ny * 7.9) * 0.25;
    const timeNoise = Math.sin(t * 1.1) * 0.4 + Math.sin(t * 0.27) * 0.2;

    const temperatureCRaw = 22 + 2.8 * Math.sin(t * 0.5) + (ny - 0.5) * 1.0 + timeNoise * 0.8;
    const temperatureC = Math.max(10, Math.min(35, temperatureCRaw));

    let turbidityRaw = 12 + bankEffect * 40 + (posNoise + timeNoise) * 30;
    if (this.raining) turbidityRaw *= 1.35;
    const turbidity = Math.max(1, Math.min(200, turbidityRaw));

    const phRaw = 7.2 + posNoise * 0.3 + timeNoise * 0.2 - (this.raining ? 0.2 : 0);
    const ph = Math.max(6.5, Math.min(8.6, phRaw));

    const doBase = 10 - (temperatureC - 20) * 0.25 - turbidity * 0.01 + timeNoise * 0.3;
    const doMgL = Math.max(3, Math.min(12, doBase));

    return {
      timeMs,
      position: { ...position },
      turbidity,
      ph,
      temperatureC,
      doMgL,
    };
  }
}
