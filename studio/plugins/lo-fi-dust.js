/**
 * Lo-Fi Dust — Bitcrusher + noise + tape wobble
 * EmpowerOS STUDIO Built-in Plugin
 */

export default {
  name: 'lo-fi-dust',
  type: 'effect',
  version: '1.0.0',

  controls: [
    { name: 'bits', type: 'knob', min: 4, max: 16, default: 12 },
    { name: 'dust', type: 'knob', min: 0, max: 1, default: 0.3 },
    { name: 'wobble', type: 'knob', min: 0, max: 1, default: 0.2 },
    { name: 'mix', type: 'knob', min: 0, max: 1, default: 0.6 },
  ],

  process(buffer, params) {
    const bits = Math.floor(params.bits ?? 12);
    const dust = params.dust ?? 0.3;
    const wobble = params.wobble ?? 0.2;
    const mix = params.mix ?? 0.6;

    const levels = Math.pow(2, bits);
    const output = new Float32Array(buffer.length);

    for (let i = 0; i < buffer.length; i++) {
      let sample = buffer[i];

      // Bitcrushing
      sample = Math.round(sample * levels) / levels;

      // Vinyl dust (random crackle)
      if (Math.random() < dust * 0.01) {
        sample += (Math.random() - 0.5) * 0.1;
      }

      // Tape wobble (slow LFO on pitch)
      const lfo = Math.sin(i / 44100 * 2 * Math.PI * 0.5) * wobble * 0.002;
      sample *= (1 + lfo);

      output[i] = buffer[i] * (1 - mix) + sample * mix;
    }

    return output;
  },
};
