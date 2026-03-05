/**
 * Vinyl Crackle — Authentic vinyl record noise
 * EmpowerOS STUDIO Built-in Plugin
 */

export default {
  name: 'vinyl-crackle',
  type: 'effect',
  version: '1.0.0',

  controls: [
    { name: 'density', type: 'knob', min: 0, max: 1, default: 0.4 },
    { name: 'volume', type: 'knob', min: 0, max: 1, default: 0.15 },
    { name: 'hiss', type: 'knob', min: 0, max: 1, default: 0.1 },
  ],

  process(buffer, params) {
    const density = params.density ?? 0.4;
    const volume = params.volume ?? 0.15;
    const hiss = params.hiss ?? 0.1;

    const output = new Float32Array(buffer.length);

    for (let i = 0; i < buffer.length; i++) {
      let noise = 0;

      // Crackle pops (sporadic)
      if (Math.random() < density * 0.005) {
        noise += (Math.random() - 0.5) * volume * 2;
      }

      // Surface noise (constant hiss)
      noise += (Math.random() - 0.5) * hiss * 0.05;

      // Subtle low-frequency rumble
      noise += Math.sin(i / 44100 * 2 * Math.PI * 33.3) * 0.001;

      output[i] = buffer[i] + noise;
    }

    return output;
  },
};
