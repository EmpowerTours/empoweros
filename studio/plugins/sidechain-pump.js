/**
 * Sidechain Pump — Rhythmic volume ducking (EDM compressor effect)
 * EmpowerOS STUDIO Built-in Plugin
 */

export default {
  name: 'sidechain-pump',
  type: 'effect',
  version: '1.0.0',

  controls: [
    { name: 'amount', type: 'knob', min: 0, max: 1, default: 0.7 },
    { name: 'rate', type: 'knob', min: 0.25, max: 4, default: 1, unit: 'beats' },
    { name: 'curve', type: 'knob', min: 0.1, max: 2, default: 0.5 },
  ],

  process(buffer, params) {
    const amount = params.amount ?? 0.7;
    const rate = params.rate ?? 1;       // in beats
    const curve = params.curve ?? 0.5;
    const bpm = params.bpm ?? 120;

    const sampleRate = 44100;
    const samplesPerBeat = (60 / bpm) * sampleRate;
    const cycleLength = samplesPerBeat * rate;

    const output = new Float32Array(buffer.length);

    for (let i = 0; i < buffer.length; i++) {
      // Position within the pump cycle (0-1)
      const phase = (i % cycleLength) / cycleLength;

      // Envelope: quick duck then release
      // At phase 0 = full duck, rises back to 1.0
      const envelope = Math.pow(phase, curve);
      const gain = 1 - (amount * (1 - envelope));

      output[i] = buffer[i] * gain;
    }

    return output;
  },
};
