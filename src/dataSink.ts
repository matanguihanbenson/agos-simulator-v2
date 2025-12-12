import { CollectionEvent, EnvironmentalSample, BotStatusUpdate } from './types';

export interface DataSink {
  recordCollection(event: CollectionEvent): void;
  recordEnvironmentalSample(sample: EnvironmentalSample): void;
  flushNow(): void;
  setActiveScheduleId(scheduleId: string | null): void;
  startMission(missionId: string): void;
  recordBotStatus(update: BotStatusUpdate): void;
  updateWeatherAlert(raining: boolean, recallingBots?: boolean): Promise<void>;
}

// Local stub that just logs to console for now.
// Later you can replace this with a Firebase implementation that writes
// to Realtime Database using the same method signatures.
export class ConsoleDataSink implements DataSink {
  recordCollection(event: CollectionEvent): void {
    console.log('[COLLECTION]', JSON.stringify(event));
  }

  recordEnvironmentalSample(sample: EnvironmentalSample): void {
    console.log('[ENV]', JSON.stringify(sample));
  }
  flushNow(): void {}
  setActiveScheduleId(_scheduleId: string | null): void {}
  startMission(_missionId: string): void {}
  recordBotStatus(update: BotStatusUpdate): void {
    console.log('[BOT]', JSON.stringify(update));
  }
  
  async updateWeatherAlert(_raining: boolean, _recallingBots?: boolean): Promise<void> {
    // Console sink does nothing for weather alerts
  }
}
