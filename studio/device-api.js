/**
 * EmpowerOS STUDIO — Device API
 *
 * WebSocket server for hardware device communication.
 * Handles: pad hits, knob turns, fader moves, button presses,
 * NFC card reads, device registration, OTA firmware updates.
 *
 * Target latency: <15ms pad-to-sound
 *
 * Usage: node device-api.js [--port 3000]
 */

import { WebSocketServer } from 'ws';
import { EventEmitter } from 'events';
import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = parseInt(process.env.STUDIO_DEVICE_PORT || '3000');
const DATA_DIR = join(__dirname, '.data');
const DEVICES_FILE = join(DATA_DIR, 'devices.json');
const NFC_REGISTRY_FILE = join(DATA_DIR, 'nfc-registry.json');

mkdirSync(DATA_DIR, { recursive: true });

// ── Device Manager ──────────────────────────
class DeviceManager extends EventEmitter {
  constructor() {
    super();

    this.devices = this.loadJSON(DEVICES_FILE, {});
    this.nfcRegistry = this.loadJSON(NFC_REGISTRY_FILE, {});
    this.connections = new Map(); // deviceId → ws

    // Current mode per device
    this.deviceModes = {}; // deviceId → 'producer'|'dj'|'karaoke'|'ai'|'live'
  }

  loadJSON(path, fallback) {
    try {
      if (existsSync(path)) return JSON.parse(readFileSync(path, 'utf-8'));
    } catch {}
    return fallback;
  }

  saveDevices() {
    writeFileSync(DEVICES_FILE, JSON.stringify(this.devices, null, 2));
  }

  saveNFCRegistry() {
    writeFileSync(NFC_REGISTRY_FILE, JSON.stringify(this.nfcRegistry, null, 2));
  }

  // ── Device Registration ─────────────────
  registerDevice(deviceId, info) {
    this.devices[deviceId] = {
      id: deviceId,
      name: info.name || `STUDIO-${deviceId.slice(-4)}`,
      model: info.model || 'pro',
      firmware: info.firmware || '0.0.0',
      registeredAt: new Date().toISOString(),
      lastSeen: new Date().toISOString(),
    };
    this.saveDevices();
    console.log(`[device] Registered: ${this.devices[deviceId].name} (${deviceId})`);
    return this.devices[deviceId];
  }

  updateLastSeen(deviceId) {
    if (this.devices[deviceId]) {
      this.devices[deviceId].lastSeen = new Date().toISOString();
    }
  }

  // ── NFC Card Registry ───────────────────
  registerNFCCard(cardId, mapping) {
    this.nfcRegistry[cardId] = {
      cardId,
      type: mapping.type || 'sample', // sample, kit, preset, track
      resource: mapping.resource,
      name: mapping.name || `Card ${cardId.slice(-4)}`,
      registeredAt: new Date().toISOString(),
    };
    this.saveNFCRegistry();
    return this.nfcRegistry[cardId];
  }

  lookupNFCCard(cardId) {
    return this.nfcRegistry[cardId] || null;
  }

  // ── Mode Management ─────────────────────
  setMode(deviceId, mode) {
    const validModes = ['producer', 'dj', 'karaoke', 'ai', 'live'];
    if (!validModes.includes(mode)) return false;
    this.deviceModes[deviceId] = mode;
    this.emit('mode_change', { deviceId, mode });
    return true;
  }

  getMode(deviceId) {
    return this.deviceModes[deviceId] || 'producer';
  }

  // ── OTA Firmware Update ─────────────────
  getLatestFirmware() {
    // In production, this would check a firmware server
    return {
      version: '0.2.0',
      url: null, // firmware binary URL
      checksum: null,
      releaseNotes: 'EmpowerOS STUDIO v0.2.0 — initial release',
    };
  }

  needsUpdate(deviceId) {
    const device = this.devices[deviceId];
    if (!device) return false;
    const latest = this.getLatestFirmware();
    return device.firmware !== latest.version;
  }

  // ── State ───────────────────────────────
  getState() {
    return {
      devices: this.devices,
      connectedDevices: Array.from(this.connections.keys()),
      nfcCards: Object.keys(this.nfcRegistry).length,
    };
  }
}

// ── WebSocket Server ────────────────────────
function startServer(audioEngine = null) {
  const manager = new DeviceManager();
  const wss = new WebSocketServer({ port: PORT });

  console.log(`[device] Device API listening on ws://localhost:${PORT}`);
  console.log(`[device] Registered devices: ${Object.keys(manager.devices).length}`);
  console.log(`[device] NFC cards: ${Object.keys(manager.nfcRegistry).length}`);

  wss.on('connection', (ws) => {
    let deviceId = null;

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        switch (msg.type) {
          // ── Device Lifecycle ───────────
          case 'register': {
            deviceId = msg.deviceId;
            const device = manager.registerDevice(deviceId, msg);
            manager.connections.set(deviceId, ws);
            ws.send(JSON.stringify({
              type: 'registered',
              device,
              mode: manager.getMode(deviceId),
              needsUpdate: manager.needsUpdate(deviceId),
            }));
            break;
          }

          case 'heartbeat': {
            if (deviceId) manager.updateLastSeen(deviceId);
            ws.send(JSON.stringify({ type: 'heartbeat_ack', timestamp: Date.now() }));
            break;
          }

          // ── Input Events (low-latency) ──
          case 'pad_hit': {
            // Forward immediately to audio engine
            if (audioEngine) {
              audioEngine.emit('tool', {
                name: 'pad_trigger',
                input: { pad: msg.pad, velocity: msg.velocity || 1.0 },
              });
            }
            manager.emit('pad_hit', { deviceId, pad: msg.pad, velocity: msg.velocity });
            break;
          }

          case 'knob_turn': {
            if (audioEngine) {
              audioEngine.emit('tool', {
                name: 'set_effect',
                input: { effect: msg.control, value: msg.value },
              });
            }
            manager.emit('knob_turn', { deviceId, knob: msg.knob, value: msg.value, control: msg.control });
            break;
          }

          case 'fader_move': {
            if (audioEngine) {
              audioEngine.emit('tool', {
                name: 'set_volume',
                input: { level: msg.value, track: msg.target },
              });
            }
            manager.emit('fader_move', { deviceId, value: msg.value, target: msg.target });
            break;
          }

          case 'button_press': {
            manager.emit('button_press', { deviceId, button: msg.button, action: msg.action });
            break;
          }

          // ── Mode Switch ────────────────
          case 'mode_switch': {
            manager.setMode(deviceId || msg.deviceId, msg.mode);
            ws.send(JSON.stringify({ type: 'mode_changed', mode: msg.mode }));
            break;
          }

          // ── NFC ────────────────────────
          case 'nfc_read': {
            const card = manager.lookupNFCCard(msg.cardId);
            if (card) {
              ws.send(JSON.stringify({ type: 'nfc_resolved', card }));
              // Auto-load the resource
              if (audioEngine && card.type === 'kit') {
                audioEngine.emit('tool', { name: 'load_sample', input: { name: card.resource } });
              }
            } else {
              ws.send(JSON.stringify({ type: 'nfc_unknown', cardId: msg.cardId }));
            }
            break;
          }

          case 'nfc_register': {
            const registered = manager.registerNFCCard(msg.cardId, msg.mapping);
            ws.send(JSON.stringify({ type: 'nfc_registered', card: registered }));
            break;
          }

          // ── Firmware ───────────────────
          case 'check_update': {
            const firmware = manager.getLatestFirmware();
            ws.send(JSON.stringify({
              type: 'update_info',
              firmware,
              needsUpdate: manager.needsUpdate(deviceId || msg.deviceId),
            }));
            break;
          }

          // ── State ──────────────────────
          case 'get_state': {
            ws.send(JSON.stringify({ type: 'state', ...manager.getState() }));
            break;
          }

          default:
            console.log(`[device] Unknown message type: ${msg.type}`);
        }
      } catch (err) {
        console.error('[device] Message error:', err.message);
      }
    });

    ws.on('close', () => {
      if (deviceId) {
        manager.connections.delete(deviceId);
        console.log(`[device] Device disconnected: ${deviceId}`);
      }
    });
  });

  return { wss, manager };
}

if (process.argv[1] && process.argv[1].endsWith('device-api.js')) {
  startServer();
}

export { DeviceManager, startServer };
