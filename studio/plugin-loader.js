/**
 * EmpowerOS STUDIO — Plugin Loader
 *
 * Hot-reload JavaScript effect/instrument modules.
 * Plugin API: { name, type, version, controls[], process(buffer, params) }
 *
 * Usage: imported by audio-engine.js, managed by empoweros-plugin CLI
 */

import { readFileSync, readdirSync, existsSync, watchFile, unwatchFile } from 'fs';
import { join, dirname, basename, extname } from 'path';
import { fileURLToPath } from 'url';
import { EventEmitter } from 'events';
import { pathToFileURL } from 'url';

const __dirname = dirname(fileURLToPath(import.meta.url));

const BUILTIN_DIR = join(__dirname, 'plugins');
const USER_DIR = join(process.env.HOME || '', '.empoweros', 'studio', 'plugins');

class PluginLoader extends EventEmitter {
  constructor() {
    super();
    this.plugins = new Map();
    this.watchers = new Map();
  }

  // ── Load a single plugin ────────────────
  async loadPlugin(filePath) {
    try {
      // Use dynamic import with cache-busting for hot reload
      const moduleURL = pathToFileURL(filePath).href + `?t=${Date.now()}`;
      const mod = await import(moduleURL);
      const plugin = mod.default || mod;

      if (!plugin.name || !plugin.type) {
        console.error(`[plugins] Invalid plugin (missing name/type): ${filePath}`);
        return null;
      }

      this.plugins.set(plugin.name, {
        ...plugin,
        filePath,
        loadedAt: new Date().toISOString(),
      });

      console.log(`[plugins] Loaded: ${plugin.name} (${plugin.type}) v${plugin.version || '1.0'}`);
      this.emit('loaded', { name: plugin.name, type: plugin.type });
      return plugin;
    } catch (err) {
      console.error(`[plugins] Failed to load ${filePath}:`, err.message);
      return null;
    }
  }

  // ── Load all plugins from a directory ───
  async loadDirectory(dir) {
    if (!existsSync(dir)) return;

    const files = readdirSync(dir).filter(f => extname(f) === '.js');
    for (const file of files) {
      await this.loadPlugin(join(dir, file));
    }
  }

  // ── Load all (built-in + user) ──────────
  async loadAll() {
    await this.loadDirectory(BUILTIN_DIR);
    await this.loadDirectory(USER_DIR);
    console.log(`[plugins] ${this.plugins.size} plugins loaded`);
  }

  // ── Hot-reload: watch for file changes ──
  watchPlugin(filePath) {
    if (this.watchers.has(filePath)) return;

    watchFile(filePath, { interval: 1000 }, async () => {
      console.log(`[plugins] Reloading: ${basename(filePath)}`);
      await this.loadPlugin(filePath);
      this.emit('reloaded', { filePath });
    });

    this.watchers.set(filePath, true);
  }

  watchAll() {
    for (const [, plugin] of this.plugins) {
      if (plugin.filePath) this.watchPlugin(plugin.filePath);
    }
  }

  // ── Unload plugin ──────────────────────
  unloadPlugin(name) {
    const plugin = this.plugins.get(name);
    if (!plugin) return false;

    if (plugin.filePath && this.watchers.has(plugin.filePath)) {
      unwatchFile(plugin.filePath);
      this.watchers.delete(plugin.filePath);
    }

    this.plugins.delete(name);
    this.emit('unloaded', { name });
    return true;
  }

  // ── Get plugin by name ─────────────────
  get(name) {
    return this.plugins.get(name) || null;
  }

  // ── List all plugins ───────────────────
  list() {
    return Array.from(this.plugins.values()).map(p => ({
      name: p.name,
      type: p.type,
      version: p.version || '1.0',
      controls: p.controls || [],
      builtin: p.filePath?.startsWith(BUILTIN_DIR) || false,
    }));
  }

  // ── Process audio through a plugin ─────
  process(pluginName, buffer, params = {}) {
    const plugin = this.plugins.get(pluginName);
    if (!plugin || !plugin.process) return buffer;
    try {
      return plugin.process(buffer, params);
    } catch (err) {
      console.error(`[plugins] Process error in ${pluginName}:`, err.message);
      return buffer;
    }
  }
}

// ── Plugin template generator ───────────────
function generatePluginTemplate(name) {
  return `/**
 * ${name} — EmpowerOS STUDIO Plugin
 */

export default {
  name: '${name}',
  type: 'effect',  // 'effect' or 'instrument'
  version: '1.0.0',

  controls: [
    { name: 'intensity', type: 'knob', min: 0, max: 1, default: 0.5 },
    { name: 'mix', type: 'knob', min: 0, max: 1, default: 0.5 },
  ],

  process(buffer, params) {
    const intensity = params.intensity ?? 0.5;
    const mix = params.mix ?? 0.5;

    // Process audio buffer here
    // buffer is a Float32Array of audio samples
    const output = new Float32Array(buffer.length);
    for (let i = 0; i < buffer.length; i++) {
      const dry = buffer[i];
      const wet = dry; // Replace with your effect processing
      output[i] = dry * (1 - mix) + wet * mix;
    }
    return output;
  },
};
`;
}

export { PluginLoader, generatePluginTemplate, BUILTIN_DIR, USER_DIR };
