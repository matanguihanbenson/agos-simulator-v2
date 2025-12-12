"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ConsoleDataSink = void 0;
// Local stub that just logs to console for now.
// Later you can replace this with a Firebase implementation that writes
// to Realtime Database using the same method signatures.
class ConsoleDataSink {
    recordCollection(event) {
        console.log('[COLLECTION]', JSON.stringify(event));
    }
    recordEnvironmentalSample(sample) {
        console.log('[ENV]', JSON.stringify(sample));
    }
    flushNow() { }
    setActiveScheduleId(_scheduleId) { }
    startMission(_missionId) { }
    recordBotStatus(update) {
        console.log('[BOT]', JSON.stringify(update));
    }
    async updateWeatherAlert(_raining, _recallingBots) {
        // Console sink does nothing for weather alerts
    }
}
exports.ConsoleDataSink = ConsoleDataSink;
