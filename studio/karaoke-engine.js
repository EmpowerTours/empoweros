/**
 * EmpowerOS STUDIO — Karaoke Engine
 *
 * Real-time vocal isolation (Demucs), lyrics sync, mic input mixing,
 * vocal effects, and pitch scoring.
 *
 * Usage: node karaoke-engine.js [--port 3003]
 */

import { WebSocketServer } from 'ws';
import { EventEmitter } from 'events';
import { spawn } from 'child_process';
import { existsSync, mkdirSync, writeFileSync, readFileSync } from 'fs';
import { join, dirname, basename } from 'path';
import { fileURLToPath } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const PORT = parseInt(process.env.STUDIO_KARAOKE_PORT || '3003');
const CACHE_DIR = join(__dirname, '.cache', 'karaoke');

// ── Karaoke Engine Core ─────────────────────
class KaraokeEngine extends EventEmitter {
  constructor() {
    super();

    this.currentSong = null;
    this.isPlaying = false;
    this.vocals = null;       // isolated vocals track
    this.instrumental = null;  // instrumental track
    this.lyrics = [];         // synced lyrics array
    this.micVolume = 1.0;
    this.instrumentalVolume = 0.8;
    this.score = { total: 0, notes: 0, accuracy: 0 };

    // Vocal effects
    this.vocalEffects = {
      reverb: { active: true, value: 0.3 },
      autotune: { active: false, value: 0.5, key: 'C' },
      harmonizer: { active: false, value: 0.4, interval: 'third' },
      voiceChanger: { active: false, type: 'none' }, // none, deep, high, robot
    };

    mkdirSync(CACHE_DIR, { recursive: true });
  }

  // ── Vocal Isolation (Demucs) ────────────
  async separateVocals(inputPath) {
    const outputDir = join(CACHE_DIR, basename(inputPath, '.mp3'));

    // Check cache
    if (existsSync(join(outputDir, 'htdemucs', basename(inputPath, '.mp3'), 'vocals.wav'))) {
      console.log('[karaoke] Using cached separation');
      return {
        vocals: join(outputDir, 'htdemucs', basename(inputPath, '.mp3'), 'vocals.wav'),
        instrumental: join(outputDir, 'htdemucs', basename(inputPath, '.mp3'), 'no_vocals.wav'),
      };
    }

    console.log('[karaoke] Separating vocals with Demucs...');
    this.emit('status', { state: 'separating', song: inputPath });

    return new Promise((resolve, reject) => {
      const demucs = spawn('demucs', [
        '--two-stems', 'vocals',
        '--out', outputDir,
        inputPath,
      ], { stdio: ['pipe', 'pipe', 'pipe'] });

      let stderr = '';
      demucs.stderr.on('data', d => {
        stderr += d.toString();
        // Parse progress from demucs output
        const match = d.toString().match(/(\d+)%/);
        if (match) {
          this.emit('progress', { percent: parseInt(match[1]) });
        }
      });

      demucs.on('close', (code) => {
        if (code !== 0) {
          reject(new Error(`Demucs failed (code ${code}): ${stderr}`));
          return;
        }

        const songName = basename(inputPath, '.mp3');
        resolve({
          vocals: join(outputDir, 'htdemucs', songName, 'vocals.wav'),
          instrumental: join(outputDir, 'htdemucs', songName, 'no_vocals.wav'),
        });
      });

      demucs.on('error', (err) => {
        if (err.code === 'ENOENT') {
          reject(new Error('Demucs not installed. Install: pip install demucs'));
        } else {
          reject(err);
        }
      });
    });
  }

  // ── Lyrics Fetch ────────────────────────
  async fetchLyrics(artist, title) {
    try {
      const fetch = (await import('node-fetch')).default;
      // Try lyrics.ovh API (free, no key needed)
      const resp = await fetch(`https://api.lyrics.ovh/v1/${encodeURIComponent(artist)}/${encodeURIComponent(title)}`);
      if (!resp.ok) return [];

      const data = await resp.json();
      if (!data.lyrics) return [];

      // Parse into timed segments (estimate timing from line count)
      const lines = data.lyrics.split('\n').filter(l => l.trim());
      const estimatedDuration = 240; // 4 min estimate
      const timePerLine = estimatedDuration / lines.length;

      return lines.map((text, i) => ({
        time: i * timePerLine,
        text: text.trim(),
        duration: timePerLine,
      }));
    } catch {
      return [];
    }
  }

  // ── Load Song ───────────────────────────
  async loadSong(songPath, artist = '', title = '') {
    this.emit('status', { state: 'loading', song: songPath });

    // Separate vocals
    const { vocals, instrumental } = await this.separateVocals(songPath);
    this.vocals = vocals;
    this.instrumental = instrumental;
    this.currentSong = { path: songPath, artist, title };

    // Fetch lyrics
    if (artist && title) {
      this.lyrics = await this.fetchLyrics(artist, title);
    }

    // Reset score
    this.score = { total: 0, notes: 0, accuracy: 0 };

    this.emit('song_loaded', {
      song: this.currentSong,
      hasLyrics: this.lyrics.length > 0,
      lyricsCount: this.lyrics.length,
    });

    return {
      song: this.currentSong,
      vocals,
      instrumental,
      lyrics: this.lyrics,
    };
  }

  // ── Playback Control ────────────────────
  play() {
    if (!this.instrumental) return false;
    this.isPlaying = true;
    this.emit('play', { song: this.currentSong });
    return true;
  }

  pause() {
    this.isPlaying = false;
    this.emit('pause');
    return true;
  }

  stop() {
    this.isPlaying = false;
    this.emit('stop');
    return true;
  }

  // ── Vocal Effects ───────────────────────
  setVocalEffect(effect, params) {
    if (this.vocalEffects[effect]) {
      Object.assign(this.vocalEffects[effect], params);
      this.emit('vocal_effect', { effect, ...this.vocalEffects[effect] });
      return true;
    }
    return false;
  }

  // ── Pitch Scoring ───────────────────────
  scorePitch(userPitch, referencePitch, timing) {
    // Simple pitch accuracy scoring
    const pitchDiff = Math.abs(userPitch - referencePitch);
    const pitchScore = Math.max(0, 100 - pitchDiff * 10);
    const timingScore = Math.max(0, 100 - Math.abs(timing) * 50);

    const noteScore = (pitchScore * 0.7 + timingScore * 0.3);
    this.score.notes++;
    this.score.total += noteScore;
    this.score.accuracy = this.score.total / this.score.notes;

    this.emit('pitch_score', {
      noteScore: Math.round(noteScore),
      accuracy: Math.round(this.score.accuracy),
      totalNotes: this.score.notes,
    });

    return noteScore;
  }

  // ── State ───────────────────────────────
  getState() {
    return {
      currentSong: this.currentSong,
      isPlaying: this.isPlaying,
      hasVocals: !!this.vocals,
      hasInstrumental: !!this.instrumental,
      lyricsCount: this.lyrics.length,
      micVolume: this.micVolume,
      instrumentalVolume: this.instrumentalVolume,
      vocalEffects: this.vocalEffects,
      score: this.score,
    };
  }
}

// ── WebSocket Server ────────────────────────
function startServer() {
  const engine = new KaraokeEngine();
  const wss = new WebSocketServer({ port: PORT });

  console.log(`[karaoke] Karaoke engine listening on ws://localhost:${PORT}`);

  const broadcast = (type, data) => {
    const msg = JSON.stringify({ type, ...data });
    wss.clients.forEach(client => {
      if (client.readyState === 1) client.send(msg);
    });
  };

  engine.on('status', d => broadcast('status', d));
  engine.on('progress', d => broadcast('progress', d));
  engine.on('song_loaded', d => broadcast('song_loaded', d));
  engine.on('play', d => broadcast('play', d));
  engine.on('pause', d => broadcast('pause', d));
  engine.on('stop', d => broadcast('stop', d));
  engine.on('pitch_score', d => broadcast('pitch_score', d));
  engine.on('vocal_effect', d => broadcast('vocal_effect', d));

  wss.on('connection', (ws) => {
    console.log('[karaoke] Client connected');
    ws.send(JSON.stringify({ type: 'state', ...engine.getState() }));

    ws.on('message', async (raw) => {
      try {
        const msg = JSON.parse(raw.toString());

        switch (msg.type) {
          case 'load_song':
            const result = await engine.loadSong(msg.path, msg.artist, msg.title);
            ws.send(JSON.stringify({ type: 'song_ready', ...result }));
            break;
          case 'play':
            engine.play();
            break;
          case 'pause':
            engine.pause();
            break;
          case 'stop':
            engine.stop();
            break;
          case 'vocal_effect':
            engine.setVocalEffect(msg.effect, msg.params);
            break;
          case 'mic_volume':
            engine.micVolume = Math.max(0, Math.min(1, msg.value));
            break;
          case 'instrumental_volume':
            engine.instrumentalVolume = Math.max(0, Math.min(1, msg.value));
            break;
          case 'pitch':
            engine.scorePitch(msg.userPitch, msg.referencePitch, msg.timing);
            break;
          case 'get_state':
            ws.send(JSON.stringify({ type: 'state', ...engine.getState() }));
            break;
        }
      } catch (err) {
        console.error('[karaoke] Error:', err.message);
        ws.send(JSON.stringify({ type: 'error', message: err.message }));
      }
    });

    ws.on('close', () => console.log('[karaoke] Client disconnected'));
  });

  return { wss, engine };
}

if (process.argv[1] && process.argv[1].endsWith('karaoke-engine.js')) {
  startServer();
}

export { KaraokeEngine, startServer };
