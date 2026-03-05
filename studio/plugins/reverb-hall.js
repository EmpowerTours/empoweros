/**
 * Reverb Hall — Large hall reverb effect
 * EmpowerOS STUDIO Built-in Plugin
 */

export default {
  name: 'reverb-hall',
  type: 'effect',
  version: '1.0.0',

  controls: [
    { name: 'decay', type: 'knob', min: 0.1, max: 10, default: 3.0, unit: 's' },
    { name: 'damping', type: 'knob', min: 0, max: 1, default: 0.5 },
    { name: 'mix', type: 'knob', min: 0, max: 1, default: 0.35 },
  ],

  // Simple Schroeder reverb approximation
  process(buffer, params) {
    const decay = params.decay ?? 3.0;
    const damping = params.damping ?? 0.5;
    const mix = params.mix ?? 0.35;

    const sampleRate = 44100;
    const delayLengths = [1557, 1617, 1491, 1422].map(d => Math.floor(d * decay / 3));
    const allpassLengths = [225, 556, 441, 341];

    const output = new Float32Array(buffer.length);
    const delays = delayLengths.map(len => ({ buf: new Float32Array(len), pos: 0 }));

    for (let i = 0; i < buffer.length; i++) {
      let wet = 0;

      // Comb filters
      for (const delay of delays) {
        const delayed = delay.buf[delay.pos];
        const feedback = delayed * (1 - damping) * 0.8;
        delay.buf[delay.pos] = buffer[i] + feedback;
        delay.pos = (delay.pos + 1) % delay.buf.length;
        wet += delayed;
      }

      wet /= delays.length;
      output[i] = buffer[i] * (1 - mix) + wet * mix;
    }

    return output;
  },
};
