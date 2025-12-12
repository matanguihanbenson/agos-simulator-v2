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
Object.defineProperty(exports, "__esModule", { value: true });
exports.FirebaseDataSink = void 0;
exports.getDatabase = getDatabase;
const admin = __importStar(require("firebase-admin"));
const fs = __importStar(require("fs"));
const path = __importStar(require("path"));
function getEnvCert() {
    const projectId = process.env.FIREBASE_PROJECT_ID;
    const clientEmail = process.env.FIREBASE_CLIENT_EMAIL;
    const privateKeyRaw = process.env.FIREBASE_PRIVATE_KEY;
    if (!projectId || !clientEmail || !privateKeyRaw)
        return null;
    const privateKey = privateKeyRaw.replace(/\\n/g, '\n');
    return { projectId, clientEmail, privateKey };
}
function initFirebase() {
    if (admin.apps.length)
        return admin.app();
    const envCert = getEnvCert();
    let key = null;
    try {
        const serviceKeyPath = process.env.GOOGLE_APPLICATION_CREDENTIALS || path.join(__dirname, '..', 'service-key.json');
        if (fs.existsSync(serviceKeyPath)) {
            const raw = fs.readFileSync(serviceKeyPath, 'utf8');
            key = JSON.parse(raw);
        }
    }
    catch { }
    const projectId = envCert?.projectId || key?.project_id;
    const keyUrl = key?.databaseURL || key?.database_url;
    let databaseURL = process.env.FIREBASE_DATABASE_URL || keyUrl || (projectId ? `https://${projectId}-default-rtdb.firebaseio.com` : undefined);
    databaseURL = String(databaseURL).replace(/[`\s]/g, '');
    const credential = envCert ? admin.credential.cert(envCert) : key ? admin.credential.cert(key) : admin.credential.applicationDefault();
    return admin.initializeApp({ credential, databaseURL });
}
function getDatabase() {
    const app = initFirebase();
    return app.database();
}
class FirebaseDataSink {
    constructor() {
        this.collectionBuffer = new Map();
        this.envBuffer = [];
        this.missionTotals = new Map();
        this.envTotals = new Map();
        this.activeScheduleId = null;
        this.missionToSchedule = new Map();
        this.botStatusBuffer = new Map();
        this.latestEnvByMission = new Map();
        this.operationInfoByBot = new Map();
        this.completedSchedules = new Set();
        this.sentNotificationKeys = new Set();
        this.db = getDatabase();
        const fi = Number(process.env.SINK_FLUSH_INTERVAL_MS || 5000);
        const bm = Number(process.env.SINK_BUCKET_MS || 60000);
        this.flushIntervalMs = isNaN(fi) ? 5000 : Math.max(1000, fi);
        this.bucketMs = isNaN(bm) ? 60000 : Math.max(5000, bm);
        this.timer = setInterval(() => { this.flush().catch(() => { }); }, this.flushIntervalMs);
    }
    setActiveScheduleId(scheduleId) {
        this.activeScheduleId = scheduleId || null;
    }
    startMission(missionId) {
        this.missionToSchedule.set(missionId, this.activeScheduleId);
    }
    recordBotStatus(update) {
        const sched = this.activeScheduleId;
        const payload = { ...update, scheduleId: sched };
        this.botStatusBuffer.set(update.botId, payload);
    }
    recordCollection(event) {
        const missionId = event.missionId || 'unknown';
        const arr = this.collectionBuffer.get(missionId) || [];
        arr.push(event);
        this.collectionBuffer.set(missionId, arr);
        const totals = this.missionTotals.get(missionId) || { count: 0, weightKg: 0, typeCounts: {} };
        totals.count += 1;
        totals.weightKg += event.weightKg;
        totals.typeCounts[event.trashType] = (totals.typeCounts[event.trashType] || 0) + 1;
        this.missionTotals.set(missionId, totals);
    }
    recordEnvironmentalSample(sample) {
        this.envBuffer.push(sample);
        if (sample.missionId) {
            this.latestEnvByMission.set(sample.missionId, sample);
        }
        if (sample.missionId) {
            const m = sample.missionId;
            const t = this.envTotals.get(m) || { count: 0, turbiditySum: 0, phSum: 0, temperatureSum: 0, doSum: 0, minTurbidity: Number.POSITIVE_INFINITY, maxTurbidity: Number.NEGATIVE_INFINITY, minPh: Number.POSITIVE_INFINITY, maxPh: Number.NEGATIVE_INFINITY, minTemp: Number.POSITIVE_INFINITY, maxTemp: Number.NEGATIVE_INFINITY, minDo: Number.POSITIVE_INFINITY, maxDo: Number.NEGATIVE_INFINITY, xSum: 0, ySum: 0 };
            t.count += 1;
            t.turbiditySum += sample.turbidity;
            t.phSum += sample.ph;
            t.temperatureSum += sample.temperatureC;
            t.doSum += sample.doMgL;
            t.minTurbidity = Math.min(t.minTurbidity, sample.turbidity);
            t.maxTurbidity = Math.max(t.maxTurbidity, sample.turbidity);
            t.minPh = Math.min(t.minPh, sample.ph);
            t.maxPh = Math.max(t.maxPh, sample.ph);
            t.minTemp = Math.min(t.minTemp, sample.temperatureC);
            t.maxTemp = Math.max(t.maxTemp, sample.temperatureC);
            t.minDo = Math.min(t.minDo, sample.doMgL);
            t.maxDo = Math.max(t.maxDo, sample.doMgL);
            t.xSum += sample.position.x;
            t.ySum += sample.position.y;
            this.envTotals.set(m, t);
        }
    }
    async flush() {
        const updates = {};
        const now = Date.now();
        const chunkId = String(now);
        for (const [missionId, events] of this.collectionBuffer.entries()) {
            if (!events.length)
                continue;
            const byBucket = new Map();
            for (const e of events) {
                const b = Math.floor(e.timeMs / this.bucketMs) * this.bucketMs;
                const arr = byBucket.get(b) || [];
                arr.push(e);
                byBucket.set(b, arr);
            }
            for (const [bucketStartMs, group] of byBucket.entries()) {
                const typeCounts = {};
                let totalWeightKg = 0;
                for (const g of group) {
                    typeCounts[g.trashType] = (typeCounts[g.trashType] || 0) + 1;
                    totalWeightKg += g.weightKg;
                }
                const payload = {
                    bucketStartMs,
                    chunkId,
                    count: group.length,
                    totals: { weightKg: totalWeightKg },
                    typeCounts,
                    events: group,
                };
                const path = `missions/${missionId}/collectionBuckets/${bucketStartMs}/${chunkId}`;
                updates[path] = payload;
            }
        }
        if (this.envBuffer.length) {
            const byBucket = new Map();
            for (const s of this.envBuffer) {
                const b = Math.floor(s.timeMs / this.bucketMs) * this.bucketMs;
                const arr = byBucket.get(b) || [];
                arr.push(s);
                byBucket.set(b, arr);
            }
            for (const [bucketStartMs, group] of byBucket.entries()) {
                let count = 0;
                let turbiditySum = 0;
                let phSum = 0;
                let temperatureSum = 0;
                let doSum = 0;
                let minTurbidity = Number.POSITIVE_INFINITY;
                let maxTurbidity = Number.NEGATIVE_INFINITY;
                let minPh = Number.POSITIVE_INFINITY;
                let maxPh = Number.NEGATIVE_INFINITY;
                let minTemp = Number.POSITIVE_INFINITY;
                let maxTemp = Number.NEGATIVE_INFINITY;
                let minDo = Number.POSITIVE_INFINITY;
                let maxDo = Number.NEGATIVE_INFINITY;
                let xSum = 0;
                let ySum = 0;
                for (const s of group) {
                    count += 1;
                    turbiditySum += s.turbidity;
                    phSum += s.ph;
                    temperatureSum += s.temperatureC;
                    doSum += s.doMgL;
                    minTurbidity = Math.min(minTurbidity, s.turbidity);
                    maxTurbidity = Math.max(maxTurbidity, s.turbidity);
                    minPh = Math.min(minPh, s.ph);
                    maxPh = Math.max(maxPh, s.ph);
                    minTemp = Math.min(minTemp, s.temperatureC);
                    maxTemp = Math.max(maxTemp, s.temperatureC);
                    minDo = Math.min(minDo, s.doMgL);
                    maxDo = Math.max(maxDo, s.doMgL);
                    xSum += s.position.x;
                    ySum += s.position.y;
                }
                const payload = {
                    bucketStartMs,
                    chunkId,
                    count,
                    avg: {
                        turbidity: count ? turbiditySum / count : 0,
                        ph: count ? phSum / count : 0,
                        temperatureC: count ? temperatureSum / count : 0,
                        doMgL: count ? doSum / count : 0,
                    },
                    min: {
                        turbidity: count ? minTurbidity : 0,
                        ph: count ? minPh : 0,
                        temperatureC: count ? minTemp : 0,
                        doMgL: count ? minDo : 0,
                    },
                    max: {
                        turbidity: count ? maxTurbidity : 0,
                        ph: count ? maxPh : 0,
                        temperatureC: count ? maxTemp : 0,
                        doMgL: count ? maxDo : 0,
                    },
                    avgPosition: count ? { x: xSum / count, y: ySum / count } : { x: 0, y: 0 },
                };
                const path = `environmentBuckets/${bucketStartMs}/${chunkId}`;
                updates[path] = payload;
            }
        }
        if (Object.keys(updates).length) {
            await this.db.ref().update(updates).catch(() => { });
        }
        await this.flushBotStatuses();
        this.collectionBuffer.clear();
        this.envBuffer = [];
        this.botStatusBuffer.clear();
    }
    flushNow() {
        this.flush().catch(() => { });
        const updates = {};
        const now = Date.now();
        for (const [missionId, totals] of this.missionTotals.entries()) {
            const env = this.envTotals.get(missionId);
            const envPayload = env && env.count > 0 ? {
                count: env.count,
                avg: {
                    turbidity: env.turbiditySum / env.count,
                    ph: env.phSum / env.count,
                    temperatureC: env.temperatureSum / env.count,
                    doMgL: env.doSum / env.count,
                },
                min: {
                    turbidity: env.minTurbidity,
                    ph: env.minPh,
                    temperatureC: env.minTemp,
                    doMgL: env.minDo,
                },
                max: {
                    turbidity: env.maxTurbidity,
                    ph: env.maxPh,
                    temperatureC: env.maxTemp,
                    doMgL: env.maxDo,
                },
                avgPosition: { x: env.xSum / env.count, y: env.ySum / env.count },
            } : null;
            const summary = {
                updatedAt: now,
                trash: {
                    count: totals.count,
                    weightKg: totals.weightKg,
                    typeCounts: totals.typeCounts,
                },
                environment: envPayload,
            };
            updates[`missions/${missionId}/summary`] = summary;
            const schedId = this.missionToSchedule.get(missionId);
            if (schedId) {
                updates[`schedules/${schedId}/missions/${missionId}/summary`] = summary;
            }
        }
        if (Object.keys(updates).length) {
            this.db.ref().update(updates).catch(() => { });
        }
        this.missionTotals.clear();
        this.envTotals.clear();
    }
    async getOperationInfo(botId) {
        const cached = this.operationInfoByBot.get(botId);
        if (cached)
            return cached;
        try {
            const snap = await this.db.ref(`bots/${botId}`).once('value');
            const val = snap.val() || {};
            const latRaw = val['operation_lat'];
            const lngRaw = val['operation_lng'];
            const radRaw = val['operation_radius_m'];
            const lat = typeof latRaw === 'number' ? latRaw : Number(latRaw) || 0;
            const lng = typeof lngRaw === 'number' ? lngRaw : Number(lngRaw) || 0;
            const radiusM = typeof radRaw === 'number' ? radRaw : Number(radRaw) || 100;
            const info = { lat, lng, radiusM };
            this.operationInfoByBot.set(botId, info);
            return info;
        }
        catch {
            const info = { lat: 0, lng: 0, radiusM: 100 };
            this.operationInfoByBot.set(botId, info);
            return info;
        }
    }
    computeLatLng(origin, pos) {
        const latPerM = 1 / 111320;
        const cosLat = Math.cos((origin.lat || 0) * Math.PI / 180);
        const lonPerM = cosLat !== 0 ? 1 / (111320 * cosLat) : 0;
        const cx = 250;
        const cy = 250;
        const dx = pos.x - cx;
        const dy = pos.y - cy;
        return { lat: origin.lat + dy * latPerM, lng: origin.lng + dx * lonPerM };
    }
    mapStatus(s) {
        if (s === 'DEPLOYING' || s === 'CLEANING')
            return 'active';
        if (s === 'RETURNING')
            return 'recalling';
        return 'idle';
    }
    getReasonEventType(reason) {
        switch (reason) {
            case 'LOW_BATTERY':
                return 'bot_battery_critical';
            case 'RAIN_DETECTED':
                return 'bot_rain_alert';
            case 'CAPACITY_REACHED':
                return 'bot_capacity_full';
            case 'END_OF_SCHEDULE':
                return 'schedule_ended';
            default:
                return null;
        }
    }
    async emitNotificationsForStatus(botId, u) {
        const eventType = this.getReasonEventType(u.reason);
        if (!eventType)
            return;
        if (!u.missionId)
            return;
        // Ensure we only notify once per mission & reason
        const key = `${u.missionId}:${eventType}`;
        if (this.sentNotificationKeys.has(key))
            return;
        this.sentNotificationKeys.add(key);
        try {
            const fs = admin.firestore();
            const botSnap = await fs.collection('bots').doc(botId).get();
            const botData = botSnap.data() || {};
            const botName = botData['name'] || botId;
            const ownerAdminId = botData['owner_admin_id'];
            const assignedTo = botData['assigned_to'];
            let scheduleId = u.scheduleId || null;
            let scheduleName = null;
            let assignedOperatorId = null;
            if (!scheduleId) {
                scheduleId = this.missionToSchedule.get(u.missionId) || null;
            }
            if (scheduleId) {
                try {
                    const schedSnap = await fs.collection('schedules').doc(scheduleId).get();
                    const schedData = schedSnap.data() || {};
                    scheduleName = schedData['name'] || null;
                    assignedOperatorId = schedData['assigned_operator_id'] || null;
                }
                catch { }
            }
            const recipients = new Set();
            if (ownerAdminId)
                recipients.add(ownerAdminId);
            if (assignedTo)
                recipients.add(assignedTo);
            if (assignedOperatorId)
                recipients.add(assignedOperatorId);
            if (!recipients.size)
                return;
            let title;
            let message;
            switch (eventType) {
                case 'bot_battery_critical': {
                    const pct = typeof u.batteryPct === 'number'
                        ? Math.max(0, Math.min(100, u.batteryPct))
                        : undefined;
                    title = `Battery Critical: ${botName}`;
                    message = pct != null
                        ? `Bot ${botName} battery is at ${pct.toFixed(0)}%. Returning to dock.`
                        : `Bot ${botName} battery is critical. Returning to dock.`;
                    break;
                }
                case 'bot_rain_alert': {
                    title = `Rain Detected: ${botName}`;
                    message = `Rain has been detected. Bot ${botName} will automatically return to the docking point.`;
                    break;
                }
                case 'bot_capacity_full': {
                    title = `Capacity Reached: ${botName}`;
                    const load = typeof u.loadKg === 'number' ? u.loadKg : undefined;
                    message = load != null
                        ? `Bot ${botName} has reached its maximum capacity (${load.toFixed(1)} kg) and is returning to dock.`
                        : `Bot ${botName} has reached its maximum capacity and is returning to dock.`;
                    break;
                }
                case 'schedule_ended': {
                    const schedLabel = scheduleName || 'Schedule';
                    title = `Schedule Ended: ${schedLabel}`;
                    message = `The schedule for bot ${botName} has reached its end time. The bot is returning to the docking point.`;
                    break;
                }
                default:
                    return;
            }
            const now = admin.firestore.FieldValue.serverTimestamp();
            const baseMetadata = {
                event_type: eventType,
                bot_id: botId,
                bot_name: botName,
                mission_id: u.missionId,
                schedule_id: scheduleId,
                reason: u.reason,
                battery_pct: u.batteryPct,
                load_kg: u.loadKg,
                raining: u.raining,
            };
            const relatedType = eventType === 'schedule_ended' ? 'schedule' : 'bot';
            const relatedId = eventType === 'schedule_ended' && scheduleId ? scheduleId : botId;
            for (const userId of recipients) {
                const doc = {
                    title,
                    message,
                    type: 'botAlert',
                    user_id: userId,
                    is_read: false,
                    related_entity_id: relatedId,
                    related_entity_type: relatedType,
                    metadata: baseMetadata,
                    created_at: now,
                    updated_at: now,
                };
                await fs.collection('notifications').add(doc).catch(() => { });
            }
        }
        catch (e) {
            console.error('Failed to emit bot alert notifications:', e);
        }
    }
    async flushBotStatuses() {
        if (!this.botStatusBuffer.size)
            return;
        const updates = {};
        for (const [botId, u] of this.botStatusBuffer.entries()) {
            const info = await this.getOperationInfo(botId);
            const geo = this.computeLatLng(info, u.position);
            const statusStr = this.mapStatus(u.status);
            const hasMission = !!u.missionId;
            const isActive = statusStr === 'active';
            updates[`bots/${botId}/status`] = statusStr;
            updates[`bots/${botId}/active`] = isActive;
            updates[`bots/${botId}/lat`] = geo.lat;
            updates[`bots/${botId}/lng`] = geo.lng;
            updates[`bots/${botId}/current_load`] = Number(u.loadKg.toFixed(2));
            if (typeof u.batteryPct === 'number') {
                const b = Math.max(0, Math.min(100, u.batteryPct));
                updates[`bots/${botId}/battery_level`] = b;
                updates[`bots/${botId}/battery`] = b;
            }
            if (u.reason) {
                updates[`bots/${botId}/return_reason`] = u.reason;
            }
            updates[`bots/${botId}/last_updated`] = admin.database.ServerValue.TIMESTAMP;
            if (statusStr === 'idle') {
                updates[`bots/${botId}/active`] = false;
                updates[`bots/${botId}/current_schedule_id`] = null;
                updates[`bots/${botId}/current_deployment_id`] = null;
                // Only mark deployment completed in RTDB if this idle state
                // is associated with a real mission run. This avoids
                // incorrectly completing a freshly activated schedule when
                // no mission was actually simulated for it.
                if (u.scheduleId && hasMission) {
                    updates[`deployments/${botId}/status`] = 'completed';
                    updates[`deployments/${botId}/actual_end_time`] = admin.database.ServerValue.TIMESTAMP;
                    updates[`deployments/${botId}/updated_at`] = admin.database.ServerValue.TIMESTAMP;
                }
            }
            else {
                if (u.scheduleId)
                    updates[`bots/${botId}/current_schedule_id`] = u.scheduleId;
                updates[`bots/${botId}/current_deployment_id`] = botId;
            }
            if (u.missionId) {
                const sample = this.latestEnvByMission.get(u.missionId);
                if (sample) {
                    updates[`bots/${botId}/ph_level`] = sample.ph;
                    updates[`bots/${botId}/turbidity`] = sample.turbidity;
                    updates[`bots/${botId}/temp`] = sample.temperatureC;
                    updates[`bots/${botId}/dissolved_oxygen`] = sample.doMgL;
                }
                const readingPath = `deployments/${botId}/readings/${u.updatedAt}`;
                const readingPayload = {
                    trash_collected: Number(u.loadKg.toFixed(2)),
                };
                if (sample) {
                    readingPayload['ph_level'] = sample.ph;
                    readingPayload['turbidity'] = sample.turbidity;
                    readingPayload['temp'] = sample.temperatureC;
                    readingPayload['dissolved_oxygen'] = sample.doMgL;
                }
                updates[readingPath] = readingPayload;
                updates[`deployments/${botId}/updated_at`] = admin.database.ServerValue.TIMESTAMP;
            }
            // Emit Firestore notifications for key bot events directly from the simulator.
            await this.emitNotificationsForStatus(botId, u);
        }
        await this.db.ref().update(updates).catch((e) => {
            console.error('Failed to flush bot statuses to RTDB:', e);
        });
        try {
            for (const [, u] of this.botStatusBuffer.entries()) {
                const statusStr = this.mapStatus(u.status);
                const hasMission = !!u.missionId;
                let schedId = u.scheduleId || null;
                if (statusStr === 'idle' && !schedId) {
                    try {
                        const fs = admin.firestore();
                        const q = await fs.collection('schedules')
                            .where('bot_id', '==', u.botId)
                            .where('status', '==', 'active')
                            .limit(1)
                            .get();
                        schedId = q.docs.length ? q.docs[0].id : null;
                    }
                    catch { }
                }
                // Only auto-complete schedules from the simulator when it
                // knows a mission was actually running (has missionId). This
                // prevents a new schedule that just became active from being
                // immediately completed due to a stray IDLE state.
                if (statusStr === 'idle' && schedId && hasMission && !this.completedSchedules.has(schedId)) {
                    this.completedSchedules.add(schedId);
                    const fs = admin.firestore();
                    try {
                        const schedRef = fs.collection('schedules').doc(schedId);
                        const schedSnap = await schedRef.get();
                        const schedData = schedSnap.data() || {};
                        const currentStatus = String(schedData['status'] || '').toLowerCase();
                        if (currentStatus && currentStatus !== 'active') {
                            console.log('[Simulator] Skipping auto-complete: schedule not active at idle', {
                                botId: u.botId,
                                scheduleId: schedId,
                                missionId: u.missionId,
                                status: currentStatus,
                            });
                        }
                        else {
                            console.log('[Simulator] Auto-completing schedule from bot idle:', {
                                botId: u.botId,
                                scheduleId: schedId,
                                missionId: u.missionId,
                            });
                            await schedRef.update({
                                status: 'completed',
                                completed_at: admin.firestore.FieldValue.serverTimestamp(),
                            });
                        }
                    }
                    catch { }
                    try {
                        const fs = admin.firestore();
                        const doc = await fs.collection('schedules').doc(schedId).get();
                        const depId = (doc.data() || {}).deployment_id;
                        if (depId) {
                            let waterQuality = undefined;
                            let trashCollection = undefined;
                            let individual = undefined;
                            // Prefer mission summary from RTDB
                            try {
                                if (u.missionId) {
                                    const sumSnap = await this.db.ref(`missions/${u.missionId}/summary`).once('value');
                                    const sVal = sumSnap.val();
                                    if (sVal && typeof sVal === 'object') {
                                        const env = sVal['environment'];
                                        const trash = sVal['trash'];
                                        if (env && env['avg'] && typeof env['count'] === 'number') {
                                            waterQuality = {
                                                avg_ph_level: env['avg']['ph'] || 0,
                                                avg_turbidity: env['avg']['turbidity'] || 0,
                                                avg_temperature: env['avg']['temperatureC'] || 0,
                                                avg_dissolved_oxygen: env['avg']['doMgL'] || 0,
                                                sample_count: env['count'] || 0,
                                            };
                                        }
                                        if (trash && typeof trash === 'object') {
                                            trashCollection = {
                                                trash_by_type: trash['typeCounts'] || {},
                                                total_weight: trash['weightKg'] || 0,
                                                total_items: trash['count'] || 0,
                                            };
                                        }
                                    }
                                }
                            }
                            catch { }
                            // Fallback to in-memory totals
                            if (!waterQuality || !trashCollection) {
                                const totals = u.missionId ? this.missionTotals.get(u.missionId) : undefined;
                                const envTotals = u.missionId ? this.envTotals.get(u.missionId) : undefined;
                                if (!waterQuality && envTotals && envTotals.count > 0) {
                                    waterQuality = {
                                        avg_ph_level: envTotals.phSum / envTotals.count,
                                        avg_turbidity: envTotals.turbiditySum / envTotals.count,
                                        avg_temperature: envTotals.temperatureSum / envTotals.count,
                                        avg_dissolved_oxygen: envTotals.doSum / envTotals.count,
                                        sample_count: envTotals.count,
                                    };
                                }
                                if (!trashCollection && totals) {
                                    trashCollection = {
                                        trash_by_type: totals.typeCounts,
                                        total_weight: totals.weightKg,
                                        total_items: totals.count,
                                    };
                                }
                            }
                            // Fallback to aggregating RTDB deployment readings
                            if (!waterQuality || !trashCollection) {
                                try {
                                    const rSnap = await this.db.ref(`deployments/${u.botId}/readings`).once('value');
                                    const rVal = rSnap.val() || {};
                                    let sumPh = 0, sumTurb = 0, sumTemp = 0, sumDo = 0, count = 0;
                                    let maxTrash = 0;
                                    for (const key of Object.keys(rVal)) {
                                        const e = rVal[key] || {};
                                        const ph = Number(e['ph_level']);
                                        const turb = Number(e['turbidity']);
                                        const temp = Number(e['temp']);
                                        const dO = Number(e['dissolved_oxygen']);
                                        const trash = Number(e['trash_collected']);
                                        if (!isNaN(ph)) {
                                            sumPh += ph;
                                            count++;
                                        }
                                        if (!isNaN(turb))
                                            sumTurb += turb;
                                        if (!isNaN(temp))
                                            sumTemp += temp;
                                        if (!isNaN(dO))
                                            sumDo += dO;
                                        if (!isNaN(trash))
                                            maxTrash = Math.max(maxTrash, trash);
                                    }
                                    if (!waterQuality && count > 0) {
                                        waterQuality = {
                                            avg_ph_level: sumPh / count,
                                            avg_turbidity: count > 0 ? sumTurb / count : 0,
                                            avg_temperature: count > 0 ? sumTemp / count : 0,
                                            avg_dissolved_oxygen: count > 0 ? sumDo / count : 0,
                                            sample_count: count,
                                        };
                                    }
                                    if (!trashCollection) {
                                        trashCollection = {
                                            trash_by_type: {},
                                            total_weight: maxTrash,
                                            total_items: 0,
                                        };
                                    }
                                }
                                catch { }
                            }
                            // Individual last sample
                            const sample = u.missionId ? this.latestEnvByMission.get(u.missionId) : undefined;
                            if (sample) {
                                individual = {
                                    ph_level: sample.ph,
                                    turbidity: sample.turbidity,
                                    temperature: sample.temperatureC,
                                    dissolved_oxygen: sample.doMgL,
                                };
                            }
                            const updatesFs = {
                                status: 'completed',
                                actual_end_time: admin.firestore.FieldValue.serverTimestamp(),
                                updated_at: admin.firestore.FieldValue.serverTimestamp(),
                            };
                            if (waterQuality)
                                updatesFs['water_quality'] = waterQuality;
                            if (trashCollection)
                                updatesFs['trash_collection'] = trashCollection;
                            if (individual) {
                                updatesFs['ph_level'] = individual['ph_level'];
                                updatesFs['turbidity'] = individual['turbidity'];
                                updatesFs['temperature'] = individual['temperature'];
                                updatesFs['dissolved_oxygen'] = individual['dissolved_oxygen'];
                            }
                            console.log('[Simulator] Updating deployment with completion metrics:', {
                                deploymentId: depId,
                                scheduleId: schedId,
                                hasWaterQuality: !!waterQuality,
                                hasTrashCollection: !!trashCollection,
                            });
                            await fs.collection('deployments').doc(depId).update(updatesFs);
                        }
                    }
                    catch { }
                }
            }
        }
        catch { }
    }
    async updateWeatherAlert(raining, recallingBots = true) {
        try {
            const ref = this.db.ref('weather_alerts/current');
            if (raining) {
                const alertData = {
                    active: true,
                    type: 'rain',
                    level: 'warning',
                    message: 'Rain detected - recalling all deployed bots',
                    auto_recall_enabled: recallingBots,
                    timestamp: admin.database.ServerValue.TIMESTAMP,
                    updated_at: Date.now(),
                };
                console.log('Setting weather alert (RAIN):', alertData);
                await ref.set(alertData);
                console.log('Weather alert set successfully');
            }
            else {
                const alertData = {
                    active: false,
                    type: 'none',
                    level: 'none',
                    message: null,
                    auto_recall_enabled: false,
                    timestamp: admin.database.ServerValue.TIMESTAMP,
                    updated_at: Date.now(),
                };
                console.log('Clearing weather alert:', alertData);
                await ref.set(alertData);
                console.log('Weather alert cleared successfully');
            }
        }
        catch (e) {
            console.error('Failed to update weather alert:', e);
        }
    }
}
exports.FirebaseDataSink = FirebaseDataSink;
