"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
require("dotenv/config");
const admin = __importStar(require("firebase-admin"));
const express_1 = __importDefault(require("express"));
const cors_1 = __importDefault(require("cors"));
const path_1 = __importDefault(require("path"));
const simulator_1 = require("./simulator");
const firebaseDataSink_1 = require("./firebaseDataSink");
const app = (0, express_1.default)();
app.use((0, cors_1.default)());
app.use(express_1.default.json());
const simulator = new simulator_1.Simulator(new firebaseDataSink_1.FirebaseDataSink());
const botWatchers = new Map();
const controlWatchers = new Map();
const startedSchedules = new Set();
function toGrid(originLat, originLng, targetLat, targetLng) {
    const latPerM = 1 / 111320;
    const cosLat = Math.cos((originLat || 0) * Math.PI / 180);
    const lonPerM = cosLat !== 0 ? 1 / (111320 * cosLat) : 0;
    const cx = 250;
    const cy = 250;
    const dy = (targetLat - originLat) / latPerM;
    const dx = (targetLng - originLng) / lonPerM;
    return { x: cx + dx, y: cy + dy };
}
function attachBotWatcher(botId) {
    try {
        const existing = botWatchers.get(botId);
        if (existing) {
            try {
                existing();
            }
            catch { }
            botWatchers.delete(botId);
        }
        const db = (0, firebaseDataSink_1.getDatabase)();
        const ref = db.ref(`bots/${botId}`);
        const listener = async (snap) => {
            try {
                const data = (snap && snap.val()) || {};
                const statusRaw = data['status'];
                const status = typeof statusRaw === 'string' ? statusRaw.toLowerCase() : '';
                const scheduleId = data['current_schedule_id'];
                const startMsRaw = data['scheduled_start_time'];
                const endMsRaw = data['scheduled_end_time'];
                const radiusRaw = data['operation_radius_m'];
                const maxLoadRaw = data['max_load'];
                const batteryRaw = data['battery_level'] || data['battery'];
                const originLat = Number(data['operation_lat']) || 0;
                const originLng = Number(data['operation_lng']) || 0;
                const startMs = typeof startMsRaw === 'number' ? startMsRaw : Number(startMsRaw) || Date.now();
                const endMs = typeof endMsRaw === 'number' ? endMsRaw : Number(endMsRaw) || (startMs + 120 * 60000);
                const durationMinutes = Math.max(1, Math.round((endMs - startMs) / 60000));
                const areaRadius = typeof radiusRaw === 'number' ? radiusRaw : Number(radiusRaw) || 100;
                const maxCapacityKg = typeof maxLoadRaw === 'number' ? maxLoadRaw : Number(maxLoadRaw) || 10;
                const batteryPct = typeof batteryRaw === 'number' ? Math.max(0, Math.min(100, batteryRaw)) : 100;
                // Sync battery level from RTDB
                if (typeof batteryRaw === 'number') {
                    simulator.setBattery(batteryPct);
                }
                if (status === 'active' && scheduleId) {
                    simulator.setActiveScheduleId(scheduleId);
                    const current = simulator.getStateSnapshot().mission;
                    if (!current && !startedSchedules.has(scheduleId)) {
                        let dockPos = { x: 250, y: 250 };
                        try {
                            const fs = admin.firestore();
                            const doc = await fs.collection('schedules').doc(scheduleId).get();
                            const d = (doc.data() || {});
                            const dp = d['docking_point'] || {};
                            const dLat = Number(dp['latitude']);
                            const dLng = Number(dp['longitude']);
                            if (!isNaN(dLat) && !isNaN(dLng)) {
                                dockPos = toGrid(originLat, originLng, dLat, dLng);
                            }
                        }
                        catch { }
                        const areaCenter = toGrid(originLat, originLng, originLat, originLng);
                        simulator.startMission({
                            dockPosition: dockPos,
                            areaCenter,
                            areaRadius,
                            durationMinutes,
                            maxCapacityKg,
                        });
                        startedSchedules.add(scheduleId);
                    }
                }
                if (status === 'idle' && scheduleId) {
                    startedSchedules.delete(scheduleId);
                }
            }
            catch { }
        };
        ref.on('value', listener);
        botWatchers.set(botId, () => { try {
            ref.off('value', listener);
        }
        catch { } });
    }
    catch { }
}
function attachControlWatcher(botId) {
    try {
        const existing = controlWatchers.get(botId);
        if (existing) {
            try {
                existing();
            }
            catch { }
            controlWatchers.delete(botId);
        }
        const db = (0, firebaseDataSink_1.getDatabase)();
        const ref = db.ref(`bot_controls/${botId}`);
        const listener = (snap) => {
            try {
                const data = (snap && snap.val()) || {};
                const modeRaw = data['mode'];
                const mode = typeof modeRaw === 'string' ? modeRaw.toLowerCase() : '';
                const dxRaw = data['dx'];
                const dyRaw = data['dy'];
                simulator.setManualControlMode(mode === 'manual');
                if (typeof dxRaw === 'number' && typeof dyRaw === 'number') {
                    simulator.setManualJoystick(dxRaw, dyRaw);
                }
            }
            catch { }
        };
        ref.on('value', listener);
        controlWatchers.set(botId, () => {
            try {
                ref.off('value', listener);
            }
            catch { }
        });
    }
    catch { }
}
function attachBotsRootWatcher() {
    try {
        const db = (0, firebaseDataSink_1.getDatabase)();
        const ref = db.ref('bots');
        const rootListener = (snap) => {
            try {
                const val = (snap && snap.val()) || {};
                for (const id of Object.keys(val)) {
                    attachBotWatcher(id);
                    attachControlWatcher(id);
                }
            }
            catch { }
        };
        ref.on('value', rootListener);
    }
    catch { }
}
attachBotWatcher(simulator.getActiveBotId());
attachControlWatcher(simulator.getActiveBotId());
attachBotsRootWatcher();
function attachSchedulesWatcher() {
    try {
        const fs = admin.firestore();
        fs.collection('schedules').onSnapshot(async (q) => {
            try {
                const db = (0, firebaseDataSink_1.getDatabase)();
                for (const doc of q.docs) {
                    const d = doc.data() || {};
                    const status = String(d['status'] || '').toLowerCase();
                    if (status === 'active') {
                        const botField = d['bot_id'] || d['botId'];
                        const botId = typeof botField === 'string' ? botField : String(botField || '');
                        const scheduleId = doc.id;
                        if (botId) {
                            try {
                                const snap = await db.ref(`bots/${botId}`).once('value');
                                const val = snap.val() || {};
                                const currentStatus = String(val['status'] || '').toLowerCase();
                                const currentSched = val['current_schedule_id'];
                                if (currentStatus !== 'active' || currentSched !== scheduleId) {
                                    await db.ref(`bots/${botId}`).update({
                                        status: 'active',
                                        active: true,
                                        current_schedule_id: scheduleId,
                                        current_deployment_id: botId,
                                        last_updated: admin.database.ServerValue.TIMESTAMP,
                                    }).catch(() => { });
                                }
                            }
                            catch { }
                        }
                    }
                }
            }
            catch { }
        });
    }
    catch { }
}
attachSchedulesWatcher();
app.post('/api/missions/start', (req, res) => {
    const body = req.body;
    if (!body.dockPosition || !body.areaCenter || !body.areaRadius || !body.durationMinutes) {
        return res.status(400).json({
            error: 'dockPosition, areaCenter, areaRadius, and durationMinutes are required',
        });
    }
    const mission = simulator.startMission({
        dockPosition: body.dockPosition,
        areaCenter: body.areaCenter,
        areaRadius: body.areaRadius,
        durationMinutes: body.durationMinutes,
        maxCapacityKg: body.maxCapacityKg,
        trashCount: body.trashCount,
        envSize: body.envWidth && body.envHeight ? { width: body.envWidth, height: body.envHeight } : undefined,
        boatSpeedMps: body.boatSpeedMps,
    });
    res.json(mission);
});
app.post('/api/missions/stop', (_req, res) => {
    simulator.stopMission();
    res.json({ ok: true });
});
app.post('/api/environment/rain', (req, res) => {
    const { raining } = req.body;
    simulator.setRain(Boolean(raining));
    res.json({ raining: Boolean(raining) });
});
app.get('/api/state', (_req, res) => {
    res.json(simulator.getStateSnapshot());
});
app.post('/api/boat/speed', (req, res) => {
    const { speedMps } = req.body;
    if (typeof speedMps !== 'number' || speedMps <= 0 || speedMps > 20) {
        return res.status(400).json({ error: 'speedMps must be a number between 0 and 20' });
    }
    simulator.setBoatSpeed(speedMps);
    res.json({ speedMps: simulator.getBoatSpeed() });
});
app.get('/api/boat/speed', (_req, res) => {
    res.json({ speedMps: simulator.getBoatSpeed() });
});
app.post('/api/boat/battery', (req, res) => {
    const { batteryPct } = req.body;
    if (typeof batteryPct !== 'number' || batteryPct < 0 || batteryPct > 100) {
        return res.status(400).json({ error: 'batteryPct must be a number between 0 and 100' });
    }
    simulator.setBattery(batteryPct);
    res.json({ batteryPct: simulator.getBattery() });
});
app.get('/api/boat/battery', async (_req, res) => {
    try {
        const botId = simulator.getActiveBotId();
        const db = (0, firebaseDataSink_1.getDatabase)();
        const snap = await db.ref(`bots/${botId}`).once('value');
        const data = snap.val() || {};
        const batteryRaw = data['battery_level'] || data['battery'];
        if (typeof batteryRaw === 'number') {
            const batteryPct = Math.max(0, Math.min(100, batteryRaw));
            // Sync simulator state with RTDB value
            simulator.setBattery(batteryPct);
            res.json({ batteryPct });
        }
        else {
            // Fallback to simulator's current battery
            res.json({ batteryPct: simulator.getBattery() });
        }
    }
    catch (e) {
        res.json({ batteryPct: simulator.getBattery() });
    }
});
app.get('/api/bots', async (_req, res) => {
    try {
        const merged = new Map();
        try {
            const fs = admin.firestore();
            const snapFs = await fs.collection('bots').get();
            for (const doc of snapFs.docs) {
                merged.set(doc.id, { id: doc.id, ...doc.data() });
            }
        }
        catch { }
        try {
            const db = (0, firebaseDataSink_1.getDatabase)();
            const snap = await db.ref('bots').once('value');
            const val = snap.val() || {};
            for (const id of Object.keys(val)) {
                const data = { id, ...val[id] };
                const existing = merged.get(id);
                merged.set(id, existing ? { ...existing, ...data } : data);
            }
        }
        catch { }
        const bots = Array.from(merged.values());
        res.json({ bots });
    }
    catch {
        res.status(500).json({ error: 'Failed to list bots' });
    }
});
app.post('/api/bots/active', (req, res) => {
    const { botId } = req.body;
    if (!botId || typeof botId !== 'string')
        return res.status(400).json({ error: 'botId required' });
    simulator.setActiveBotId(botId);
    attachBotWatcher(botId);
    attachControlWatcher(botId);
    res.json({ botId });
});
app.get('/api/bots/active', (_req, res) => {
    res.json({ botId: simulator.getActiveBotId() });
});
app.get('/api/schedules', async (_req, res) => {
    try {
        const merged = new Map();
        try {
            const fs = admin.firestore();
            const snapFs = await fs.collection('schedules').get();
            for (const doc of snapFs.docs) {
                merged.set(doc.id, { id: doc.id, ...doc.data() });
            }
        }
        catch { }
        try {
            const db = (0, firebaseDataSink_1.getDatabase)();
            const snap = await db.ref('schedules').once('value');
            const val = snap.val() || {};
            for (const id of Object.keys(val)) {
                const data = { id, ...val[id] };
                const existing = merged.get(id);
                merged.set(id, existing ? { ...existing, ...data } : data);
            }
        }
        catch { }
        const schedules = Array.from(merged.values());
        res.json({ schedules });
    }
    catch {
        res.status(500).json({ error: 'Failed to list schedules' });
    }
});
app.post('/api/schedules/active', (req, res) => {
    const { scheduleId, botId } = req.body;
    if (!scheduleId || typeof scheduleId !== 'string')
        return res.status(400).json({ error: 'scheduleId required' });
    simulator.setActiveScheduleId(scheduleId);
    if (botId && typeof botId === 'string')
        simulator.setActiveBotId(botId);
    res.json({ scheduleId: simulator.getActiveScheduleId(), botId: simulator.getActiveBotId() });
});
app.get('/api/schedules/active', (_req, res) => {
    res.json({ scheduleId: simulator.getActiveScheduleId(), botId: simulator.getActiveBotId() });
});
// Serve frontend
app.use(express_1.default.static(path_1.default.join(__dirname, '..', 'public')));
const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
    console.log(`AGOS simulator running at http://localhost:${PORT}`);
});
