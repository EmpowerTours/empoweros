/**
 * EmpowerOS STUDIO — Audio Engine
 *
 * Tone.js-based synthesis, effects, sampling, sequencing, mixing, and DJ engine.
 * Receives commands via WebSocket or internal events from voice-server.
 *
 * Usage: node audio-engine.js [--port 3002]
 */

import { WebSocketServer } from 'ws';
import { EventEmitter } from 'events';
import { readFileSync, readdirSync, existsSync } from 'fs';
import { join, dirname, extname } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = parseInt(process.env.STUDIO_AUDIO_PORT || '3002');

// ── Audio Engine Core ───────────────────────
class AudioEngine extends EventEmitter {
  constructor() {
    super();

    // Mixer state
    this.tracks = {};
    this.masterVolume = 0.8;
    this.bpm = 120;
    this.isPlaying = false;

    // Effects chain state
    this.effects = {
      reverb: { active: false, value: 0.3 },
      delay: { active: false, value: 0.25, time: '8n' },
      filter: { active: false, value: 0.5, type: 'lowpass', frequency: 2000 },
      distortion: { active: false, value: 0.2 },
      chorus: { active: false, value: 0.4 },
    };

    // Sampler state
    this.pads = new Array(12).fill(null);
    this.sampleKits = {};
    this.loadDefaultKits();

    // Sequencer state
    this.patterns = {};
    this.currentPattern = null;
    this.sequencerSteps = 16;
    this.quantize = '16n';

    // DJ state
    this.decks = {
      A: { track: null, playing: false, bpm: 0, position: 0, volume: 1.0, hotCues: [] },
      B: { track: null, playing: false, bpm: 0, position: 0, volume: 1.0, hotCues: [] },
    };
    this.crossfade = 0.5; // 0=A, 1=B

    // Plugin state
    this.plugins = {};

    // Handle tool calls from voice server
    this.on('tool', this.handleTool.bind(this));
  }

  loadDefaultKits() {
    const samplesDir = join(__dirname, 'samples');
    const categories = ['kicks', 'snares', 'hats', 'bass', 'synths', 'fx'];

    for (const cat of categories) {
      const dir = join(samplesDir, cat);
      if (existsSync(dir)) {
        const files = readdirSync(dir).filter(f => ['.wav', '.mp3', '.ogg'].includes(extname(f)));
        this.sampleKits[cat] = files.map(f => join(dir, f));
      }
    }
  }

  // ── Pad / Sample Control ────────────────
  loadSample(padIndex, samplePath) {
    if (padIndex < 0 || padIndex >= 12) return;
    this.pads[padIndex] = { path: samplePath, loaded: true };
    this.emit('pad_loaded', { pad: padIndex, sample: samplePath });
  }

  loadKit(kitName) {
    const kit = this.sampleKits[kitName];
    if (!kit) return false;
    kit.slice(0, 12).forEach((sample, i) => this.loadSample(i, sample));
    return true;
  }

  triggerPad(padIndex, velocity = 1.0) {
    const pad = this.pads[padIndex];
    if (!pad || !pad.loaded) return;
    this.emit('pad_trigger', { pad: padIndex, velocity, sample: pad.path });
  }

  // ── Effects Control ─────────────────────
  setEffect(name, value) {
    if (this.effects[name]) {
      this.effects[name].active = value > 0;
      this.effects[name].value = Math.max(0, Math.min(1, value));
      this.emit('effect_change', { effect: name, ...this.effects[name] });
      return true;
    }
    // Check plugins
    if (this.plugins[name]) {
      this.plugins[name].params.intensity = value;
      this.emit('plugin_change', { plugin: name, params: this.plugins[name].params });
      return true;
    }
    return false;
  }

  // ── Mixer Control ───────────────────────
  setTrackVolume(trackName, volume) {
    if (!this.tracks[trackName]) {
      this.tracks[trackName] = { volume: 1.0, pan: 0, mute: false, solo: false };
    }
    this.tracks[trackName].volume = Math.max(0, Math.min(1, volume));
    this.emit('mixer_change', { track: trackName, ...this.tracks[trackName] });
  }

  setMasterVolume(volume) {
    this.masterVolume = Math.max(0, Math.min(1, volume));
    this.emit('master_volume', { volume: this.masterVolume });
  }

  // ── Sequencer ───────────────────────────
  createPattern(name, steps = 16) {
    this.patterns[name] = {
      name,
      steps,
      tracks: {},
      bpm: this.bpm,
    };
    return this.patterns[name];
  }

  addToPattern(patternName, trackName, stepData) {
    const pattern = this.patterns[patternName];
    if (!pattern) return false;
    pattern.tracks[trackName] = stepData;
    return true;
  }

  setBPM(bpm) {
    this.bpm = Math.max(30, Math.min(300, bpm));
    this.emit('bpm_change', { bpm: this.bpm });
  }

  // ── DJ Engine ───────────────────────────
  loadDeck(deck, trackPath) {
    if (!this.decks[deck]) return false;
    this.decks[deck].track = trackPath;
    this.decks[deck].position = 0;
    this.emit('deck_load', { deck, track: trackPath });
    return true;
  }

  playDeck(deck) {
    if (!this.decks[deck]?.track) return false;
    this.decks[deck].playing = true;
    this.emit('deck_play', { deck });
    return true;
  }

  stopDeck(deck) {
    if (!this.decks[deck]) return false;
    this.decks[deck].playing = false;
    this.emit('deck_stop', { deck });
    return true;
  }

  setCrossfade(value) {
    this.crossfade = Math.max(0, Math.min(1, value));
    this.emit('crossfade', { value: this.crossfade });
  }

  setHotCue(deck, index, position) {
    if (!this.decks[deck]) return;
    this.decks[deck].hotCues[index] = position;
    this.emit('hotcue_set', { deck, index, position });
  }

  // ── Beat Generation ─────────────────────
  generateBeat(style, bpm) {
    const patterns = {
      'trap': {
        kick:  [1,0,0,0, 0,0,1,0, 0,0,0,0, 1,0,0,0],
        snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
      },
      'boom-bap': {
        kick:  [1,0,0,0, 0,0,0,0, 1,0,1,0, 0,0,0,0],
        snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,1,0],
      },
      'house': {
        kick:  [1,0,0,0, 1,0,0,0, 1,0,0,0, 1,0,0,0],
        snare: [0,0,0,0, 1,0,0,0, 0,0,0,0, 1,0,0,0],
        hat:   [0,0,1,0, 0,0,1,0, 0,0,1,0, 0,0,1,0],
      },
      'lo-fi': {
        kick:  [1,0,0,0, 0,0,1,0, 0,1,0,0, 0,0,0,0],
        snare: [0,0,0,0, 1,0,0,1, 0,0,0,0, 1,0,0,0],
        hat:   [1,0,1,0, 1,0,1,0, 1,0,1,0, 1,0,0,1],
      },
      'drum-n-bass': {
        kick:  [1,0,0,0, 0,0,1,0, 0,0,0,0, 0,0,1,0],
        snare: [0,0,0,0, 1,0,0,0, 0,1,0,0, 1,0,0,0],
        hat:   [1,1,1,1, 1,1,1,1, 1,1,1,1, 1,1,1,1],
      },
    };

    const pattern = patterns[style] || patterns['trap'];
    this.setBPM(bpm || (style === 'drum-n-bass' ? 170 : style === 'house' ? 128 : 90));

    const name = `${style}-${Date.now()}`;
    this.createPattern(name);
    for (const [track, steps] of Object.entries(pattern)) {
      this.addToPattern(name, track, steps);
    }

    this.currentPattern = name;
    this.emit('beat_generated', { style, bpm: this.bpm, pattern: name });
    return { pattern: name, style, bpm: this.bpm, tracks: pattern };
  }

  // ── Tool Handler ────────────────────────
  handleTool({ name, input }) {
    switch (name) {
      case 'make_beat':
        return this.generateBeat(input.style, input.bpm);
      case 'set_effect':
        return this.setEffect(input.effect, input.value);
      case 'load_sample':
        if (input.pad) return this.loadSample(input.pad - 1, input.name);
        return this.loadKit(input.name);
      case 'set_volume':
        if (input.track) return this.setTrackVolume(input.track, input.level);
        return this.setMasterVolume(input.level);
      case 'switch_mode':
        this.emit('mode_change', { mode: input.mode });
        return true;
      default:
        console.log(`[audio] Unhandled tool: ${name}`);
    }
  }

  // ── State Snapshot ──────────────────────
  getState() {
    return {
      bpm: this.bpm,
      masterVolume: this.masterVolume,
      effects: this.effects,
      pads: this.pads.map((p, i) => ({ pad: i, loaded: !!p, sample: p?.path || null })),
      tracks: this.tracks,
      decks: this.decks,
      crossfade: this.crossfade,
      currentPattern: this.currentPattern,
      plugins: Object.keys(this.plugins),
    };
  }
}

// ── WebSocket Server ────────────────────────
function startServer() {
  const engine = new AudioEngine();
  const wss = new WebSocketServer({ port: PORT });

  console.log(`[audio] Audio engine listening on ws://localhost:${PORT}`);

  // Broadcast engine events to all clients
  const broadcast = (type, data) => {
    const msg = JSON.stringify({ type, ...data });
    wss.clients.forEach(client => {
      if (client.readyState === 1) client.send(msg);
    });
  };

  engine.on('pad_trigger', d => broadcast('pad_trigger', d));
  engine.on('effect_change', d => broadcast('effect_change', d));
  engine.on('mixer_change', d => broadcast('mixer_change', d));
  engine.on('beat_generated', d => broadcast('beat_generated', d));
  engine.on('bpm_change', d => broadcast('bpm_change', d));
  engine.on('deck_load', d => broadcast('deck_load', d));
  engine.on('deck_play', d => broadcast('deck_play', d));
  engine.on('crossfade', d => broadcast('crossfade', d));
  engine.on('mode_change', d => broadcast('mode_change', d));

  wss.on('connection', (ws) => {
    console.log('[audio] Client connected');

    // Send current state on connect
    ws.send(JSON.stringify({ type: 'state', ...engine.getState() }));

    ws.on('message', (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        switch (msg.type) {
          case 'pad_hit':
            engine.triggerPad(msg.pad, msg.velocity || 1.0);
            break;
          case 'knob':
            engine.setEffect(msg.effect || msg.name, msg.value);
            break;
          case 'fader':
            if (msg.target === 'crossfade') engine.setCrossfade(msg.value);
            else if (msg.target === 'master') engine.setMasterVolume(msg.value);
            else engine.setTrackVolume(msg.target, msg.value);
            break;
          case 'bpm':
            engine.setBPM(msg.value);
            break;
          case 'load_kit':
            engine.loadKit(msg.kit);
            break;
          case 'make_beat':
            engine.generateBeat(msg.style, msg.bpm);
            break;
          case 'deck_load':
            engine.loadDeck(msg.deck, msg.track);
            break;
          case 'deck_play':
            engine.playDeck(msg.deck);
            break;
          case 'deck_stop':
            engine.stopDeck(msg.deck);
            break;
          case 'get_state':
            ws.send(JSON.stringify({ type: 'state', ...engine.getState() }));
            break;
          default:
            console.log(`[audio] Unknown message type: ${msg.type}`);
        }
      } catch (err) {
        console.error('[audio] Message error:', err.message);
      }
    });

    ws.on('close', () => console.log('[audio] Client disconnected'));
  });

  return { wss, engine };
}

// ── Standalone Mode ─────────────────────────
if (process.argv[1] && process.argv[1].endsWith('audio-engine.js')) {
  startServer();
}

export { AudioEngine, startServer };
