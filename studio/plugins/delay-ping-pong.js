/**
 * Delay Ping-Pong — Stereo bouncing delay
 * EmpowerOS STUDIO Built-in Plugin
 */

export default {
  name: 'delay-ping-pong',
  type: 'effect',
  version: '1.0.0',

  controls: [
    { name: 'time', type: 'knob', min: 50, max: 1000, default: 250, unit: 'ms' },
    { name: 'feedback', type: 'knob', min: 0, max: 0.95, default: 0.5 },
    { name: 'mix', type: 'knob', min: 0, max: 1, default: 0.4 },
  ],

  process(buffer, params) {
    const timeMs = params.time ?? 250;
    const feedback = Math.min(params.feedback ?? 0.5, 0.95);
    const mix = params.mix ?? 0.4;

    const sampleRate = 44100;
    const delaySamples = Math.floor(timeMs * sampleRate / 1000);
    const delayBuf = new Float32Array(delaySamples);
    let writePos = 0;

    const output = new Float32Array(buffer.length);

    for (let i = 0; i < buffer.length; i++) {
      const readPos = writePos;
      const delayed = delayBuf[readPos];

      delayBuf[writePos] = buffer[i] + delayed * feedback;
      writePos = (writePos + 1) % delaySamples;

      output[i] = buffer[i] * (1 - mix) + delayed * mix;
    }

    return output;
  },
};
