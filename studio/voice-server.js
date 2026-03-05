/**
 * EmpowerOS STUDIO — Voice AI Server
 *
 * WebSocket server accepting audio from hardware devices.
 * Pipeline: Audio → Whisper STT → Claude AI → Tool Execution → Edge-TTS → Speaker
 *
 * Usage: node voice-server.js [--port 3001]
 */

import { WebSocketServer } from 'ws';
import { readFileSync } from 'fs';
import { join, dirname } from 'path';
import { fileURLToPath } from 'url';
import { spawn } from 'child_process';

const __dirname = dirname(fileURLToPath(import.meta.url));

// ── Config ──────────────────────────────────
const PORT = parseInt(process.env.STUDIO_VOICE_PORT || '3001');
const ANTHROPIC_API_KEY = process.env.ANTHROPIC_API_KEY || '';
const WHISPER_MODE = process.env.WHISPER_MODE || 'api'; // 'api' or 'local'

const toolsConfig = JSON.parse(readFileSync(join(__dirname, 'config/tools.json'), 'utf-8'));
const persona = readFileSync(join(__dirname, 'config/persona.txt'), 'utf-8');
const wakeWords = readFileSync(join(__dirname, 'config/wake-words.txt'), 'utf-8')
  .split('\n')
  .map(l => l.trim().toLowerCase())
  .filter(l => l && !l.startsWith('#'));

// ── Whisper STT ─────────────────────────────
async function transcribeAudio(audioBuffer) {
  if (WHISPER_MODE === 'local') {
    return transcribeLocal(audioBuffer);
  }
  return transcribeAPI(audioBuffer);
}

async function transcribeAPI(audioBuffer) {
  const fetch = (await import('node-fetch')).default;
  const FormData = (await import('node-fetch')).FormData;
  const { Blob } = (await import('node-fetch'));

  const formData = new FormData();
  formData.append('file', new Blob([audioBuffer], { type: 'audio/wav' }), 'audio.wav');
  formData.append('model', 'whisper-1');
  formData.append('language', 'en');

  const resp = await fetch('https://api.openai.com/v1/audio/transcriptions', {
    method: 'POST',
    headers: { 'Authorization': `Bearer ${process.env.OPENAI_API_KEY || ''}` },
    body: formData,
  });

  const data = await resp.json();
  return data.text || '';
}

function transcribeLocal(audioBuffer) {
  return new Promise((resolve, reject) => {
    const whisper = spawn('whisper', ['--model', 'base', '--language', 'en', '--output_format', 'txt', '-'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    let output = '';
    whisper.stdout.on('data', d => output += d.toString());
    whisper.on('close', () => resolve(output.trim()));
    whisper.on('error', reject);
    whisper.stdin.write(audioBuffer);
    whisper.stdin.end();
  });
}

// ── Claude AI ───────────────────────────────
async function processIntent(text, conversationHistory = []) {
  const fetch = (await import('node-fetch')).default;

  const messages = [
    ...conversationHistory,
    { role: 'user', content: text },
  ];

  const resp = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'x-api-key': ANTHROPIC_API_KEY,
      'anthropic-version': '2023-06-01',
    },
    body: JSON.stringify({
      model: 'claude-sonnet-4-6',
      max_tokens: 256,
      system: persona,
      tools: toolsConfig.tools,
      messages,
    }),
  });

  return resp.json();
}

// ── Edge-TTS ────────────────────────────────
function textToSpeech(text) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    const tts = spawn('edge-tts', ['--voice', 'en-US-AriaNeural', '--text', text, '--write-media', '-'], {
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    tts.stdout.on('data', d => chunks.push(d));
    tts.on('close', () => resolve(Buffer.concat(chunks)));
    tts.on('error', reject);
  });
}

// ── Wake Word Detection ─────────────────────
function containsWakeWord(text) {
  const lower = text.toLowerCase();
  return wakeWords.some(w => lower.includes(w));
}

function stripWakeWord(text) {
  let lower = text.toLowerCase();
  for (const w of wakeWords) {
    lower = lower.replace(w, '').trim();
  }
  return lower || text;
}

// ── Tool Execution ──────────────────────────
async function executeTool(toolName, toolInput, audioEngine) {
  console.log(`[voice] Executing tool: ${toolName}`, toolInput);

  // Forward tool call to audio engine via internal event
  if (audioEngine) {
    audioEngine.emit('tool', { name: toolName, input: toolInput });
  }

  // Return confirmation (actual execution handled by audio engine)
  return { success: true, tool: toolName, input: toolInput };
}

// ── WebSocket Server ────────────────────────
function startServer(audioEngine = null) {
  const wss = new WebSocketServer({ port: PORT });

  console.log(`[voice] Voice AI server listening on ws://localhost:${PORT}`);
  console.log(`[voice] Whisper mode: ${WHISPER_MODE}`);
  console.log(`[voice] Wake words: ${wakeWords.join(', ')}`);

  wss.on('connection', (ws) => {
    console.log('[voice] Client connected');
    const conversationHistory = [];

    ws.on('message', async (data) => {
      try {
        // Check if it's a JSON command or raw audio
        let message;
        try {
          message = JSON.parse(data.toString());
        } catch {
          // Raw audio buffer
          message = { type: 'audio', data };
        }

        if (message.type === 'audio') {
          // Transcribe audio
          const text = await transcribeAudio(message.data || data);
          console.log(`[voice] Heard: "${text}"`);

          ws.send(JSON.stringify({ type: 'transcript', text }));

          // Check for wake word or process directly
          const command = containsWakeWord(text) ? stripWakeWord(text) : text;
          if (!command) return;

          // Process with Claude
          const response = await processIntent(command, conversationHistory);

          // Handle response
          if (response.content) {
            for (const block of response.content) {
              if (block.type === 'text') {
                ws.send(JSON.stringify({ type: 'response', text: block.text }));

                // Generate speech
                try {
                  const audio = await textToSpeech(block.text);
                  ws.send(audio);
                } catch (e) {
                  console.error('[voice] TTS error:', e.message);
                }

                conversationHistory.push({ role: 'user', content: command });
                conversationHistory.push({ role: 'assistant', content: block.text });
              }

              if (block.type === 'tool_use') {
                const result = await executeTool(block.name, block.input, audioEngine);
                ws.send(JSON.stringify({ type: 'tool_result', tool: block.name, result }));
              }
            }
          }
        }

        if (message.type === 'text') {
          // Direct text command (from web client)
          const response = await processIntent(message.text, conversationHistory);
          if (response.content) {
            for (const block of response.content) {
              if (block.type === 'text') {
                ws.send(JSON.stringify({ type: 'response', text: block.text }));
              }
              if (block.type === 'tool_use') {
                const result = await executeTool(block.name, block.input, audioEngine);
                ws.send(JSON.stringify({ type: 'tool_result', tool: block.name, result }));
              }
            }
          }
        }
      } catch (err) {
        console.error('[voice] Error:', err.message);
        ws.send(JSON.stringify({ type: 'error', message: err.message }));
      }
    });

    ws.on('close', () => console.log('[voice] Client disconnected'));
  });

  return wss;
}

// ── Standalone Mode ─────────────────────────
if (process.argv[1] && process.argv[1].endsWith('voice-server.js')) {
  startServer();
}

export { startServer, processIntent, textToSpeech, transcribeAudio };
