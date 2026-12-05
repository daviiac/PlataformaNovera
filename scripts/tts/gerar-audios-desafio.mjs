/* Gera os áudios do Desafio dos 21 dias com a Kokoro (voz neural gratuita, Apache 2.0), no próprio computador.
   Uso (dentro de scripts/tts):  npm install  e depois  node gerar-audios-desafio.mjs
   - Lê os textos em inglês de src/challenge-content.js (Listening, Ouça e repita, Reading e Ditado, em todos os níveis).
   - Mistura sotaques: americano e britânico, voz feminina e masculina; cada nível de um mesmo dia e cada frase
     de uma lista sai com uma voz diferente, para o aluno se acostumar com vários jeitos de falar.
   - Salva MP3 em public/audio/desafio/<chave>.mp3 e o índice public/audio/desafio/manifest.json.
     A chave é o SHA-1 do texto (o navegador calcula a mesma chave para achar o arquivo).
   - Precisa do ffmpeg instalado (converte para MP3 e deixa o volume igual em todos os áudios).
   - Só gera o que falta: rode de novo depois de mudar ou incluir textos. Use --tudo para refazer todos. */
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { KokoroTTS } from 'kokoro-js';

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const require = createRequire(import.meta.url);
const C = require(path.join(root, 'src', 'challenge-content.js'));
const OUT = path.join(root, 'public', 'audio', 'desafio');
const REDO = process.argv.includes('--tudo');

// Vozes da Kokoro (as de melhor qualidade de cada sotaque). Ordem pensada para alternar sotaque e voz.
const VOICES = [
  { id: 'af_heart', accent: 'us', gender: 'f' },
  { id: 'bm_george', accent: 'uk', gender: 'm' },
  { id: 'af_bella', accent: 'us', gender: 'f' },
  { id: 'bf_emma', accent: 'uk', gender: 'f' },
  { id: 'am_michael', accent: 'us', gender: 'm' },
  { id: 'bm_fable', accent: 'uk', gender: 'm' },
];
const TIER_ORDER = { basic: 0, mid: 1, adv: 2, starter: 3 };
// A1 e A2 um pouco mais devagar; os outros no ritmo natural.
const SPEED = { starter: 0.85, basic: 0.9, mid: 1, adv: 1 };

const keyOf = (text) => createHash('sha1').update(text, 'utf8').digest('hex').slice(0, 16);
// texto em português (instruções, situações) não vira áudio em inglês
const isEnglish = (t) => /[a-z]/i.test(t) && !/[ãõçáéíóúâêôà]/i.test(t) && !/\b(você|não|uma|para|pela|ele|ela|com|que)\b/i.test(t);

/** Junta todos os textos falados, com a voz escolhida para cada um. */
function collect() {
  const jobs = new Map();
  const add = (text, voice, speed) => {
    if (!text || !isEnglish(text) || jobs.has(text)) return;
    jobs.set(text, { text, voice, speed });
  };
  const fromContent = (content, seed, tier) => {
    if (!content) return;
    const speed = SPEED[tier] ?? 1;
    let n = 0; // cada texto/frase do mesmo conteúdo pega a próxima voz da roda
    for (const b of content.blocks || []) {
      if (b.t === 'listen' || b.t === 'reading') add(b.text, VOICES[(seed + n++) % VOICES.length], speed);
      if (b.t === 'speak') b.items.forEach((t) => add(t, VOICES[(seed + n++) % VOICES.length], speed));
    }
    if (content.task?.kind === 'dictation') content.task.sentences.forEach((t) => add(t, VOICES[(seed + n++) % VOICES.length], speed));
  };
  for (const day of Object.keys(C.DAYS).map(Number).sort((a, b) => a - b)) {
    for (const tier of C.TIERS) fromContent(C.tierContent(day, tier), day * 2 + TIER_ORDER[tier] * 3, tier);
  }
  // atividades extras (recuperação): mesmo formato, se tiverem áudio
  for (const [day, extra] of Object.entries(C.EXTRAS || {})) {
    if (extra && typeof extra === 'object') fromContent(extra, Number(day) * 5 + 1, 'mid');
  }
  return [...jobs.values()];
}

/** Frases do texto (a Kokoro fala melhor frase a frase; entre elas entra uma pausa curta). */
function sentences(text) {
  return (String(text).replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["')\]]*|$)/g) || [])
    .map((s) => s.trim()).filter(Boolean);
}

function wav(samples, rate) {
  const buf = Buffer.alloc(44 + samples.length * 2);
  buf.write('RIFF', 0); buf.writeUInt32LE(36 + samples.length * 2, 4); buf.write('WAVE', 8);
  buf.write('fmt ', 12); buf.writeUInt32LE(16, 16); buf.writeUInt16LE(1, 20); buf.writeUInt16LE(1, 22);
  buf.writeUInt32LE(rate, 24); buf.writeUInt32LE(rate * 2, 28); buf.writeUInt16LE(2, 32); buf.writeUInt16LE(16, 34);
  buf.write('data', 36); buf.writeUInt32LE(samples.length * 2, 40);
  for (let i = 0; i < samples.length; i += 1) buf.writeInt16LE(Math.round(Math.max(-1, Math.min(1, samples[i])) * 32767), 44 + i * 2);
  return buf;
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true });
  const manifestPath = path.join(OUT, 'manifest.json');
  const old = fs.existsSync(manifestPath) ? JSON.parse(fs.readFileSync(manifestPath, 'utf8')) : {};
  const jobs = collect();
  console.log(`${jobs.length} textos para falar.`);
  console.log('Carregando a voz Kokoro (na primeira vez ela é baixada)…');
  const tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', { dtype: 'q8', device: 'cpu' });
  const manifest = {};
  const tmp = path.join(os.tmpdir(), `novera-tts-${process.pid}.wav`);
  let made = 0;
  for (const [i, job] of jobs.entries()) {
    const key = keyOf(job.text);
    const file = `${key}.mp3`;
    const entry = { src: `/audio/desafio/${file}`, voice: job.voice.id, accent: job.voice.accent, gender: job.voice.gender };
    manifest[key] = entry;
    const same = old[key] && old[key].voice === entry.voice && fs.existsSync(path.join(OUT, file));
    if (same && !REDO) continue;
    const parts = [];
    let rate = 24000;
    for (const s of sentences(job.text)) {
      const audio = await tts.generate(s, { voice: job.voice.id, speed: job.speed });
      rate = audio.sampling_rate;
      parts.push(audio.audio, new Float32Array(Math.round(rate * 0.28))); // pausa natural entre frases
    }
    const total = parts.reduce((n, p) => n + p.length, 0);
    const all = new Float32Array(total);
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    fs.writeFileSync(tmp, wav(all, rate));
    // MP3 mono 64 kbps com volume igualado (loudnorm)
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-af', 'loudnorm=I=-16:TP=-1.5:LRA=11', '-ar', '24000', '-ac', '1', '-codec:a', 'libmp3lame', '-b:a', '64k', path.join(OUT, file)]);
    made += 1;
    console.log(`[${i + 1}/${jobs.length}] ${job.voice.id} (${job.voice.accent}) ${job.text.slice(0, 60)}…`);
  }
  fs.rmSync(tmp, { force: true });
  // arquivos que não estão mais em uso saem da pasta
  for (const f of fs.readdirSync(OUT)) {
    if (f.endsWith('.mp3') && !manifest[f.replace(/\.mp3$/, '')]) fs.rmSync(path.join(OUT, f));
  }
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 1)}\n`);
  console.log(`Pronto: ${made} áudio(s) novo(s), ${Object.keys(manifest).length} no total.`);
}

main().catch((err) => { console.error(err); process.exit(1); });
