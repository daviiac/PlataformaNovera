'use strict';

/**
 * Desafio dos 21 dias: participantes (cadastro só com nome e senha) e painel do evento.
 *
 * Segurança e LGPD:
 *  - o participante tem cadastro e sessão próprios (cookie "novera_event", httpOnly + SameSite=Strict),
 *    separados das contas da plataforma; a senha fica só como hash bcrypt;
 *  - o servidor decide qual dia está liberado (data de Brasília no servidor): mudar o relógio do
 *    computador não libera dias futuros nem reabre dias que já passaram;
 *  - dados mínimos: nome, senha (hash), nível do teste e as entregas; o participante pode baixar e
 *    apagar tudo; áudios ficam no armazenamento privado e só ele e a equipe ouvem;
 *  - limites de tentativas contra força bruta e cadastro em massa.
 */

const crypto = require('node:crypto');
const express = require('express');
const db = require('../db');
const { IS_PRODUCTION } = require('../config');
const {
  ah, hashPassword, verifyPassword, rateLimit, resetRateLimit, requireTeacher, requireAdmin, createSession: createPlatformSession,
} = require('../auth');
const challenge = require('../challenge');
const C = require('../challenge-content');
const { storage, EVENT_AUDIO_TYPES, isEventAudioPath, newEventAudioPath, isAudioRecording } = require('../storage');
const PasswordPolicy = require('../../public/js/password-policy');

const COOKIE = 'novera_event';
const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const TOTAL = 21;
const MIN = 60 * 1000;
const MIN_PASSWORD = 8;
const AUDIO_MAX_BYTES = 4 * 1024 * 1024; // ~3 min de voz cabem com folga (e abaixo do limite da Vercel)
const LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1'];

const sha256 = (v) => crypto.createHash('sha256').update(v).digest('hex');
const cookieOptions = () => ({ httpOnly: true, sameSite: 'strict', secure: IS_PRODUCTION, path: '/' });

/** Nome como aparece (espaços arrumados) e a chave usada para entrar (sem acento, minúsculas). */
const cleanName = (v) => (typeof v === 'string' ? v.normalize('NFC').replace(/\s+/g, ' ').trim() : '');
const nameKey = (name) => name.toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
const NAME_RE = /^[\p{L}][\p{L}' .-]{1,58}[\p{L}.]$/u;

/** Número do dia do desafio hoje (1 = início; pode ser < 1 antes e > 21 depois). */
function dayNumber(cfg, now = new Date()) {
  const today = challenge.todayBR(now);
  return Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${cfg.eventDate}T00:00:00Z`)) / 86400000) + 1;
}

const isTaskDay = (n) => C.TASK_DAYS.includes(n);

/** Situação de cada dia com atividade, para o calendário do participante. */
function dayStatus(n, today, subs) {
  const daily = subs.find((s) => s.kind === 'daily' && s.day === n);
  const extra = subs.find((s) => s.kind === 'extra' && s.day === n);
  if (daily) return 'done';
  if (extra) return 'recovered';
  // O teste de nivelamento fica liberado desde o cadastro até o fim do desafio (só uma vez).
  if (n === 1) return today <= TOTAL ? 'today' : 'closed';
  if (n === today) return 'today';
  if (n < today) return today <= TOTAL ? 'missed' : 'closed';
  return 'locked';
}

// ---------------------------------------------------------------- participante

const participantRouter = express.Router();

// O participante só existe enquanto o desafio está aparecendo (ligado e dentro do período).
async function loadEvent(req, res, next) {
  try {
    req.event = await challenge.load();
    if (!challenge.isActive(req.event)) return res.status(403).json({ error: 'O desafio não está aberto agora.', code: 'EVENT_CLOSED' });
    req.today = dayNumber(req.event);
    next();
  } catch (err) { next(err); }
}

async function loadParticipant(req, res, next) {
  try {
    req.participant = null;
    const token = req.cookies?.[COOKIE];
    if (token) {
      const row = await db.one(`
        SELECT p.id, p.name, p.level, p.created_at, p.approval_pending, s.expires_at, s.token_hash, u.active AS user_active
        FROM challenge_sessions s JOIN challenge_participants p ON p.id = s.participant_id
        LEFT JOIN users u ON u.id = p.user_id
        WHERE s.token_hash = $1`, [sha256(token)]);
      // aluno da plataforma desativado pela escola também sai do desafio
      if (row && Number(row.expires_at) >= Date.now() && row.user_active !== false) req.participant = row;
      else {
        if (row) await db.query('DELETE FROM challenge_sessions WHERE token_hash = $1', [row.token_hash]);
        res.clearCookie(COOKIE, cookieOptions());
      }
    }
    next();
  } catch (err) { next(err); }
}

/** Qualquer participante com sessão, inclusive quem ainda espera a liberação (só para /me, dados e exclusão). */
function requireAccount(req, res, next) {
  if (!req.participant) return res.status(401).json({ error: 'Entre com o seu nome e senha do desafio.', code: 'EVENT_LOGIN' });
  next();
}

/** Participante liberado: quem se inscreveu sem ser aluno só entra depois que a equipe confirma. */
function requireParticipant(req, res, next) {
  if (!req.participant) return res.status(401).json({ error: 'Entre com o seu nome e senha do desafio.', code: 'EVENT_LOGIN' });
  if (req.participant.approval_pending) {
    return res.status(403).json({ error: 'Seu acesso ainda está aguardando a confirmação da equipe Novera.', code: 'PENDING_APPROVAL' });
  }
  next();
}

async function createSession(res, participantId) {
  const token = crypto.randomBytes(32).toString('base64url');
  await db.query('DELETE FROM challenge_sessions WHERE expires_at < $1', [Date.now()]);
  await db.query('INSERT INTO challenge_sessions (token_hash, participant_id, expires_at) VALUES ($1, $2, $3)',
    [sha256(token), participantId, Date.now() + SESSION_TTL_MS]);
  res.cookie(COOKIE, token, { ...cookieOptions(), maxAge: SESSION_TTL_MS });
}

const keyOfBody = (req) => nameKey(cleanName(req.body?.name));
const registerLimiter = rateLimit([{ name: 'event-register-ip', windowMs: 60 * MIN, max: 10, keyFn: (req) => req.ip }]);
const loginLimiter = rateLimit([
  { name: 'event-login-id', windowMs: 15 * MIN, max: 8, keyFn: (req) => `${req.ip}|${keyOfBody(req)}` },
  { name: 'event-login-ip', windowMs: 15 * MIN, max: 200, keyFn: (req) => req.ip },
  { name: 'event-login-name', windowMs: 60 * MIN, max: 40, keyFn: keyOfBody },
]);
const submitLimiter = rateLimit([{ name: 'event-submit', windowMs: 60 * MIN, max: 60, keyFn: (req) => `p${req.participant?.id}` }]);

participantRouter.use(loadParticipant);

participantRouter.post('/register', loadEvent, registerLimiter, ah(async (req, res) => {
  const name = cleanName(req.body?.name);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  const confirm = typeof req.body?.confirm === 'string' ? req.body.confirm : '';
  if (!NAME_RE.test(name)) return res.status(400).json({ error: 'Escreva seu nome (de 3 a 60 letras, sem números).', code: 'BAD_NAME' });
  if (password !== confirm) return res.status(400).json({ error: 'As duas senhas não são iguais.', code: 'PASSWORD_MISMATCH' });
  const strength = PasswordPolicy.check(password, { name });
  if (password.length < MIN_PASSWORD || !strength.ok) {
    const missing = strength.checks.filter((c) => !c.ok).map((c) => c.label.toLowerCase());
    if (password.length < MIN_PASSWORD) missing.unshift(`pelo menos ${MIN_PASSWORD} caracteres`);
    return res.status(400).json({ error: `Senha fraca. Falta: ${missing.join('; ')}.`, code: 'WEAK_PASSWORD' });
  }
  if (req.body?.consent !== true) {
    return res.status(400).json({ error: 'Para participar, confirme a idade e aceite o uso dos dados só para o desafio.', code: 'CONSENT_REQUIRED' });
  }
  const key = nameKey(name);
  if (await db.one('SELECT 1 FROM challenge_participants WHERE name_key = $1', [key])) {
    return res.status(409).json({ error: 'Esse nome já está inscrito. Se for você, toque em "Já sou aluno" e entre com a sua senha. Se não, acrescente o sobrenome.', code: 'NAME_TAKEN' });
  }
  let row;
  try {
    // quem se inscreve por aqui não é aluno: paga pelo WhatsApp e espera a equipe liberar
    row = await db.one(`INSERT INTO challenge_participants (name, name_key, password_hash, consent_at, approval_pending)
                        VALUES ($1, $2, $3, now(), true) RETURNING id`, [name, key, await hashPassword(password)]);
  } catch (err) {
    if (err.code === '23505') return res.status(409).json({ error: 'Esse nome já está inscrito. Acrescente o sobrenome.', code: 'NAME_TAKEN' });
    throw err;
  }
  await createSession(res, row.id);
  res.status(201).json({ ok: true, pending: true });
}));

participantRouter.post('/login', loadEvent, loginLimiter, ah(async (req, res) => {
  const key = keyOfBody(req);
  const password = typeof req.body?.password === 'string' ? req.body.password : '';
  if (!key || !password) return res.status(400).json({ error: 'Informe o nome e a senha.' });
  const row = await db.one('SELECT id, password_hash, approval_pending FROM challenge_participants WHERE name_key = $1', [key]);
  if (row && (await verifyPassword(password, row.password_hash))) {
    await resetRateLimit('event-login-id', `${req.ip}|${key}`);
    await createSession(res, row.id);
    return res.json({ ok: true, pending: Boolean(row.approval_pending) });
  }
  // Contas da plataforma entram pela mesma janela, com o mesmo usuário (ou e-mail) e senha:
  //  - aluno: vira participante do desafio (ligado à conta, criado no primeiro acesso);
  //  - equipe (administrador ou professor): vai para o painel do evento.
  // Mesmo limite de tentativas e a mesma mensagem de erro genérica.
  const login = cleanName(req.body?.name).toLowerCase();
  const staff = await db.one(
    `SELECT id, role, name, email, username, password_hash, must_change_password, active, approval_pending
     FROM users WHERE username = $1 OR lower(email) = $1 ORDER BY (username = $1) DESC LIMIT 1`,
    [login],
  );
  if (!staff || staff.active === false || staff.approval_pending || !(await verifyPassword(password, staff.password_hash))) {
    return res.status(401).json({ error: 'Nome ou senha incorretos.' });
  }
  if (staff.role === 'student') {
    const participantId = await participantForUser(staff);
    await resetRateLimit('event-login-id', `${req.ip}|${key}`);
    await createSession(res, participantId);
    return res.json({ ok: true, student: true });
  }
  if (!staff.must_change_password && !PasswordPolicy.check(password, { name: staff.name, email: staff.email || staff.username }).ok) {
    await db.query('UPDATE users SET must_change_password = true WHERE id = $1', [staff.id]);
  }
  await resetRateLimit('event-login-id', `${req.ip}|${key}`);
  await createPlatformSession(res, staff.id, staff.role);
  res.json({ ok: true, staff: true, redirect: '/desafio-painel' });
}));

/**
 * Aluno da plataforma no desafio: um participante ligado à conta (user_id), criado no primeiro acesso.
 * A entrada é sempre pela senha da plataforma; a senha guardada aqui é aleatória e não serve para entrar.
 */
async function participantForUser(user) {
  const found = await db.one('SELECT id FROM challenge_participants WHERE user_id = $1', [user.id]);
  if (found) return found.id;
  const name = cleanName(user.name) || user.username || 'Aluno Novera';
  try {
    const row = await db.one(`INSERT INTO challenge_participants (name, name_key, password_hash, consent_at, user_id)
                              VALUES ($1, $2, $3, now(), $4) RETURNING id`,
    [name, `aluno:${user.id}`, await hashPassword(crypto.randomBytes(24).toString('base64url')), user.id]);
    return row.id;
  } catch (err) {
    // dois logins ao mesmo tempo: o outro já criou
    if (err.code === '23505') return (await db.one('SELECT id FROM challenge_participants WHERE user_id = $1', [user.id])).id;
    throw err;
  }
}

participantRouter.post('/logout', ah(async (req, res) => {
  const token = req.cookies?.[COOKIE];
  if (token) await db.query('DELETE FROM challenge_sessions WHERE token_hash = $1', [sha256(token)]);
  res.clearCookie(COOKIE, cookieOptions());
  res.json({ ok: true });
}));

const submissionsOf = (pid) => db.query(
  `SELECT id, kind, day, tier, answer, score, audio_path IS NOT NULL AS has_audio, half_points, feedback, reviewed_at, created_at
   FROM challenge_submissions WHERE participant_id = $1 ORDER BY created_at`, [pid]);

const publicSubmission = (s) => s && ({
  id: s.id, kind: s.kind, day: s.day, tier: s.tier, answer: s.answer, score: s.score, hasAudio: Boolean(s.has_audio),
  points: s.half_points / 2, feedback: s.feedback || '', reviewed: Boolean(s.reviewed_at), at: s.created_at,
});

/** Painel do participante: dia de hoje, pontos e a situação de cada dia. */
participantRouter.get('/me', loadEvent, requireAccount, ah(async (req, res) => {
  // aguardando a equipe liberar: só o nome (a tela mostra o aviso de espera)
  if (req.participant.approval_pending) return res.json({ name: req.participant.name, pending: true });
  const subs = await submissionsOf(req.participant.id);
  const days = {};
  for (const n of C.TASK_DAYS) days[n] = dayStatus(n, req.today, subs);
  const tier = C.tierOf(req.participant.level);
  res.json({
    name: req.participant.name, level: req.participant.level, tier, tierLabels: C.TIER_LABELS,
    today: req.today, total: TOTAL,
    points: subs.reduce((sum, s) => sum + s.half_points, 0) / 2,
    days,
    extras: Object.entries(days).filter(([, st]) => st === 'missed').map(([n]) => Number(n)),
    // sala da conversa extra: só no próprio dia (nos outros dias o selo fica travado)
    talkUrl: C.TALK_LINKS[req.today] || null,
    // atividade surpresa: o texto só no próprio dia
    surprise: C.SURPRISES[req.today] || null,
    // termos e condições: aparecem uma vez, no primeiro acesso depois da liberação
    termsAccepted: Boolean(await db.one('SELECT 1 FROM challenge_terms_acceptances WHERE participant_id = $1 AND terms_version = $2',
      [req.participant.id, TERMS_VERSION])),
  });
}));

/** Termos e condições do desafio: grava quem aceitou (id e nome), a versão e a hora. */
const TERMS_VERSION = '2026-12-08';
participantRouter.post('/terms', requireParticipant, ah(async (req, res) => {
  if (req.body?.accept !== true) return res.status(400).json({ error: 'Para continuar, aceite os termos e condições.', code: 'TERMS_REQUIRED' });
  await db.query(`INSERT INTO challenge_terms_acceptances (participant_id, name, terms_version) VALUES ($1, $2, $3)
                  ON CONFLICT (participant_id, terms_version) DO NOTHING`, [req.participant.id, req.participant.name, TERMS_VERSION]);
  res.json({ ok: true });
}));

/** Nome curto para o ranking: primeiro nome + inicial do sobrenome ("Maria S."). */
function rankName(name) {
  const parts = cleanName(name).split(' ').filter(Boolean);
  if (!parts.length) return 'Participante';
  return parts.length > 1 ? `${parts[0]} ${parts[parts.length - 1][0].toUpperCase()}.` : parts[0];
}

const RANK_TOP = 10;

/**
 * Ranking ao vivo (competição amigável): os 10 primeiros e a posição de quem está vendo.
 * Só para participantes e equipe; mostra só o primeiro nome + inicial e os pontos.
 * Empate: mesma posição; quem chegou primeiro aos pontos aparece antes.
 */
participantRouter.get('/ranking', loadEvent, ah(async (req, res) => {
  const isStaff = req.user && (req.user.role === 'admin' || req.user.role === 'teacher');
  if (!req.participant && !isStaff) return res.status(401).json({ error: 'Entre com o seu nome e senha do desafio.', code: 'EVENT_LOGIN' });
  if (req.participant?.approval_pending && !isStaff) return res.status(403).json({ error: 'Seu acesso ainda está aguardando a confirmação da equipe Novera.', code: 'PENDING_APPROVAL' });
  // só quem já foi liberado entra no ranking
  const rows = await db.query(`
    SELECT p.id, p.name, COALESCE(SUM(s.half_points), 0)::int AS hp, MAX(s.created_at) AS last_at
    FROM challenge_participants p LEFT JOIN challenge_submissions s ON s.participant_id = p.id
    WHERE NOT p.approval_pending
    GROUP BY p.id, p.name
    ORDER BY hp DESC, last_at ASC NULLS LAST, p.id ASC`);
  let pos = 0;
  const ranked = rows.map((r, i) => {
    if (i === 0 || r.hp !== rows[i - 1].hp) pos = i + 1;
    return { pos, id: r.id, name: rankName(r.name), points: r.hp / 2 };
  });
  const mine = req.participant ? ranked.find((r) => r.id === req.participant.id) : null;
  const pub = (r) => ({ pos: r.pos, name: r.name, points: r.points, me: Boolean(mine && r.id === mine.id) });
  res.set('Cache-Control', 'no-store');
  res.json({
    total: ranked.length,
    top: ranked.slice(0, RANK_TOP).map(pub),
    me: mine ? pub(mine) : null,
  });
}));

/** LGPD: o participante baixa tudo o que o desafio guarda sobre ele. */
participantRouter.get('/me/data', requireAccount, ah(async (req, res) => {
  const p = await db.one('SELECT name, level, consent_at, created_at FROM challenge_participants WHERE id = $1', [req.participant.id]);
  const subs = (await submissionsOf(req.participant.id)).map(publicSubmission);
  const termos = await db.query('SELECT name, terms_version, accepted_at FROM challenge_terms_acceptances WHERE participant_id = $1 ORDER BY accepted_at',
    [req.participant.id]);
  res.set('Content-Disposition', 'attachment; filename="meus-dados-desafio-21-dias.json"');
  res.json({ participante: p, entregas: subs, termos });
}));

/** LGPD: apaga o cadastro, as entregas e os áudios (pede a senha para confirmar). */
participantRouter.delete('/me', requireAccount, ah(async (req, res) => {
  // aluno da plataforma confirma com a senha da plataforma
  const row = await db.one(`SELECT COALESCE(u.password_hash, p.password_hash) AS password_hash
                            FROM challenge_participants p LEFT JOIN users u ON u.id = p.user_id WHERE p.id = $1`, [req.participant.id]);
  if (!(await verifyPassword(typeof req.body?.password === 'string' ? req.body.password : '', row?.password_hash))) {
    return res.status(400).json({ error: 'Senha incorreta.', code: 'WRONG_PASSWORD' });
  }
  await deleteParticipant(req.participant.id);
  res.clearCookie(COOKIE, cookieOptions());
  res.json({ ok: true });
}));

async function deleteParticipant(id) {
  const audios = await db.query('SELECT audio_path FROM challenge_submissions WHERE participant_id = $1 AND audio_path IS NOT NULL', [id]);
  await db.query('DELETE FROM challenge_participants WHERE id = $1', [id]);
  for (const a of audios) if (isEventAudioPath(a.audio_path)) await storage.remove(a.audio_path).catch(() => {});
}

// ---------- Regras de quando cada entrega pode ser feita (sempre no servidor) ----------

const dayParam = (req) => Number(req.params.day);
const pickTier = (req) => (C.TIERS.includes(req.body?.tier || req.query?.tier) ? (req.body?.tier || req.query.tier) : C.tierOf(req.participant.level));

/** Atividade do dia: só no próprio dia. */
function dailyGate(req, res) {
  const n = dayParam(req);
  if (!isTaskDay(n)) { res.status(404).json({ error: 'Esse dia não tem atividade.' }); return null; }
  if (n === 1) {
    if (req.today > TOTAL) { res.status(403).json({ error: 'O desafio terminou.', code: 'EVENT_OVER' }); return null; }
    return n;
  }
  if (n > req.today) { res.status(403).json({ error: 'Essa atividade ainda não abriu. Ela libera no próprio dia.', code: 'LOCKED_FUTURE' }); return null; }
  if (n < req.today) { res.status(403).json({ error: 'O dia dessa atividade já passou. Para recuperar os pontos, faça a atividade extra.', code: 'LOCKED_PAST' }); return null; }
  return n;
}

/** Atividade extra: recupera um dia que já passou sem entrega, até o último dia do desafio. */
async function extraGate(req, res) {
  const n = dayParam(req);
  if (!isTaskDay(n)) { res.status(404).json({ error: 'Esse dia não tem atividade.' }); return null; }
  if (n === 1 || n >= req.today) { res.status(403).json({ error: 'A atividade extra só aparece depois que o dia passa sem entrega.', code: 'NOT_MISSED' }); return null; }
  if (req.today > TOTAL) { res.status(403).json({ error: 'O desafio terminou: as atividades extras fecharam.', code: 'EVENT_OVER' }); return null; }
  const daily = await db.one("SELECT 1 FROM challenge_submissions WHERE participant_id = $1 AND kind = 'daily' AND day = $2", [req.participant.id, n]);
  if (daily) { res.status(403).json({ error: 'Você já fez a atividade desse dia.', code: 'NOT_MISSED' }); return null; }
  return n;
}

const findSubmission = (pid, kind, day) => db.one(
  `SELECT id, kind, day, tier, answer, score, audio_path IS NOT NULL AS has_audio, half_points, feedback, reviewed_at, created_at
   FROM challenge_submissions WHERE participant_id = $1 AND kind = $2 AND day = $3`, [pid, kind, day]);

async function saveSubmission(req, res, { kind, day, tier, answer, score, halfPoints, audio }) {
  try {
    const row = await db.one(`
      INSERT INTO challenge_submissions (participant_id, kind, day, tier, answer, score, audio_path, audio_mime, half_points)
      VALUES ($1, $2, $3, $4, $5::jsonb, $6::jsonb, $7, $8, $9) RETURNING id`,
    [req.participant.id, kind, day, tier, JSON.stringify(answer || {}), score ? JSON.stringify(score) : null, audio?.path || null, audio?.mime || null, halfPoints]);
    return row;
  } catch (err) {
    if (err.code === '23505') {
      if (audio) await storage.remove(audio.path).catch(() => {});
      res.status(409).json({ error: 'Você já entregou essa atividade.', code: 'ALREADY_SENT' });
      return null;
    }
    throw err;
  }
}

/** Recebe a gravação (corpo cru), confere que é áudio de verdade e guarda no armazenamento privado. */
async function storeAudio(req, res) {
  const type = String(req.get('content-type') || '').toLowerCase();
  const ext = type.startsWith('audio/webm') ? '.webm' : type.startsWith('audio/ogg') ? '.ogg'
    : (type.startsWith('audio/mp4') || type.startsWith('audio/x-m4a') || type.startsWith('audio/aac')) ? '.m4a' : null;
  const buf = req.body;
  if (!ext || !Buffer.isBuffer(buf) || !buf.length) { res.status(400).json({ error: 'Grave o áudio antes de enviar.', code: 'NO_AUDIO' }); return null; }
  if (!isAudioRecording(ext, buf)) { res.status(400).json({ error: 'Esse arquivo não parece ser uma gravação de áudio.', code: 'BAD_AUDIO' }); return null; }
  const path = newEventAudioPath(ext);
  await storage.put(path, buf, EVENT_AUDIO_TYPES[ext].mime);
  return { path, mime: EVENT_AUDIO_TYPES[ext].mime };
}

const rawAudio = express.raw({ type: ['audio/*'], limit: AUDIO_MAX_BYTES });

/** Conteúdo do dia (só no dia) e a entrega já feita, se houver. */
participantRouter.get('/days/:day', loadEvent, requireParticipant, ah(async (req, res) => {
  const n = dailyGate(req, res);
  if (!n) return;
  const sub = await findSubmission(req.participant.id, 'daily', n);
  res.json({ content: n === 1 ? { day: 1, skill: 'Placement', title: 'Teste de nivelamento' } : C.publicDay(n), tier: C.tierOf(req.participant.level), submission: publicSubmission(sub) });
}));

// Dia 1: o resultado do teste de nivelamento vira o nível do participante (e vale o ponto do dia).
participantRouter.post('/days/1/level', loadEvent, requireParticipant, submitLimiter, ah(async (req, res) => {
  req.params.day = '1';
  if (!dailyGate(req, res)) return;
  const level = String(req.body?.level || '');
  const correct = Number(req.body?.correct);
  const total = Number(req.body?.total);
  if (!LEVELS.includes(level) || !Number.isInteger(correct) || !Number.isInteger(total) || total !== 21 || correct < 0 || correct > total) {
    return res.status(400).json({ error: 'Resultado do teste inválido.' });
  }
  const saved = await saveSubmission(req, res, { kind: 'daily', day: 1, tier: C.tierOf(level), answer: { level }, score: { correct, total }, halfPoints: 2 });
  if (!saved) return;
  await db.query('UPDATE challenge_participants SET level = $1 WHERE id = $2', [level, req.participant.id]);
  res.status(201).json({ ok: true, level, tier: C.tierOf(level) });
}));

participantRouter.post('/days/:day', loadEvent, requireParticipant, submitLimiter, ah(async (req, res) => {
  const n = dailyGate(req, res);
  if (!n || n === 1) { if (n === 1) res.status(400).json({ error: 'O dia 1 é o teste de nivelamento.' }); return; }
  const tier = pickTier(req);
  const task = C.tierContent(n, tier).task;
  const check = C.checkSubmission(task, req.body || {}, tier);
  if (check.error) return res.status(400).json({ error: check.error });
  if (check.needsAudio) return res.status(400).json({ error: 'Essa atividade é de áudio: grave pela tela.' });
  const saved = await saveSubmission(req, res, { kind: 'daily', day: n, tier, answer: check.answer, score: check.score, halfPoints: 2 });
  if (!saved) return;
  res.status(201).json({ ok: true, score: check.score, feedback: check.feedback, points: 1 });
}));

participantRouter.post('/days/:day/audio', loadEvent, requireParticipant, submitLimiter, rawAudio, ah(async (req, res) => {
  const n = dailyGate(req, res);
  if (!n) return;
  const tier = pickTier(req);
  const task = n === 1 ? null : C.tierContent(n, tier).task;
  if (task?.kind !== 'audio') return res.status(400).json({ error: 'Essa atividade não é de áudio.' });
  if (await findSubmission(req.participant.id, 'daily', n)) return res.status(409).json({ error: 'Você já entregou essa atividade.', code: 'ALREADY_SENT' });
  const audio = await storeAudio(req, res);
  if (!audio) return;
  const saved = await saveSubmission(req, res, { kind: 'daily', day: n, tier, answer: {}, score: null, halfPoints: 2, audio });
  if (!saved) return;
  res.status(201).json({ ok: true, points: 1 });
}));

/** Atividade extra de um dia perdido. */
participantRouter.get('/extras/:day', loadEvent, requireParticipant, ah(async (req, res) => {
  const n = dayParam(req);
  const done = isTaskDay(n) ? await findSubmission(req.participant.id, 'extra', n) : null;
  if (!done && !(await extraGate(req, res))) return;
  const extra = C.extraFor(n);
  res.json({ day: n, extra: { ...extra, minWords: extra.minWords?.[C.tierOf(req.participant.level)] }, submission: publicSubmission(done) });
}));

participantRouter.post('/extras/:day', loadEvent, requireParticipant, submitLimiter, ah(async (req, res) => {
  const n = await extraGate(req, res);
  if (!n) return;
  const tier = C.tierOf(req.participant.level);
  const extra = C.extraFor(n);
  if (extra.kind !== 'text') return res.status(400).json({ error: 'Essa atividade é de áudio: grave pela tela.' });
  const check = C.checkSubmission({ kind: 'text', minWords: extra.minWords }, req.body || {}, tier);
  if (check.error) return res.status(400).json({ error: check.error });
  const saved = await saveSubmission(req, res, { kind: 'extra', day: n, tier, answer: check.answer, score: null, halfPoints: 1 });
  if (!saved) return;
  res.status(201).json({ ok: true, points: 0.5 });
}));

participantRouter.post('/extras/:day/audio', loadEvent, requireParticipant, submitLimiter, rawAudio, ah(async (req, res) => {
  const n = await extraGate(req, res);
  if (!n) return;
  if (C.extraFor(n).kind !== 'audio') return res.status(400).json({ error: 'Essa atividade não é de áudio.' });
  if (await findSubmission(req.participant.id, 'extra', n)) return res.status(409).json({ error: 'Você já entregou essa atividade.', code: 'ALREADY_SENT' });
  const audio = await storeAudio(req, res);
  if (!audio) return;
  const saved = await saveSubmission(req, res, { kind: 'extra', day: n, tier: C.tierOf(req.participant.level), answer: {}, score: null, halfPoints: 1, audio });
  if (!saved) return;
  res.status(201).json({ ok: true, points: 0.5 });
}));

/** O participante ouve a própria gravação. */
participantRouter.get('/audio/:id', requireParticipant, ah(async (req, res) => {
  const row = await db.one('SELECT audio_path, audio_mime FROM challenge_submissions WHERE id = $1 AND participant_id = $2', [Number(req.params.id) || 0, req.participant.id]);
  if (!row?.audio_path || !isEventAudioPath(row.audio_path)) return res.status(404).json({ error: 'Áudio não encontrado.' });
  await storage.send(res, { stored_name: row.audio_path, original_name: 'gravacao', mime_type: row.audio_mime }, { inline: true });
}));

// ---------------------------------------------------------------- painel (administrador e professores)

const staffRouter = express.Router();
staffRouter.use(requireTeacher);

const taskTitle = (kind, day) => {
  if (kind === 'extra') return `Extra · ${C.extraFor(day).title}`;
  if (day === 1) return 'Teste de nivelamento';
  return C.DAYS[day] ? `${C.DAYS[day].skill} · ${C.DAYS[day].title}` : `Dia ${day}`;
};
const taskKind = (kind, day, tier) => {
  if (kind === 'extra') return C.extraFor(day).kind;
  if (day === 1) return 'placement';
  return C.tierContent(day, tier)?.task?.kind || null;
};

// ---------- Modo equipe: o administrador e os professores abrem qualquer dia para conferir ----------
// Sem trava de data e sem salvar nada: a correção aparece, mas não vira entrega nem ponto.
const previewDay = (req, res) => {
  const n = dayParam(req);
  if (!isTaskDay(n) || n === 1) { res.status(404).json({ error: 'Esse dia não tem atividade.' }); return null; }
  return n;
};
const previewTier = (req) => (C.TIERS.includes(req.body?.tier) ? req.body.tier : 'mid');

staffRouter.get('/preview/days/:day', ah(async (req, res) => {
  const n = previewDay(req, res);
  if (!n) return;
  res.json({ content: C.publicDay(n), tier: 'mid', tierLabels: C.TIER_LABELS, submission: null, preview: true });
}));

staffRouter.post('/preview/days/:day', ah(async (req, res) => {
  const n = previewDay(req, res);
  if (!n) return;
  const tier = previewTier(req);
  const check = C.checkSubmission(C.tierContent(n, tier).task, req.body || {}, tier);
  if (check.error) return res.status(400).json({ error: check.error });
  if (check.needsAudio) return res.status(400).json({ error: 'Essa atividade é de áudio.' });
  res.json({ preview: true, score: check.score, feedback: check.feedback });
}));

staffRouter.get('/preview/extras/:day', ah(async (req, res) => {
  const n = previewDay(req, res);
  if (!n) return;
  const extra = C.extraFor(n);
  res.json({ day: n, extra: { ...extra, minWords: extra.minWords?.mid }, submission: null, preview: true });
}));

/** Resumo: quantas pessoas se inscreveram e o progresso de cada uma. */
staffRouter.get('/summary', ah(async (req, res) => {
  const cfg = await challenge.load();
  const people = await db.query(`
    SELECT p.id, p.name, p.level, p.created_at,
           COALESCE(SUM(s.half_points), 0)::int AS half_points,
           COUNT(s.id) FILTER (WHERE s.kind = 'daily')::int AS daily_done,
           COUNT(s.id) FILTER (WHERE s.kind = 'extra')::int AS extra_done,
           MAX(s.created_at) AS last_at
    FROM challenge_participants p LEFT JOIN challenge_submissions s ON s.participant_id = p.id
    WHERE NOT p.approval_pending
    GROUP BY p.id ORDER BY half_points DESC, p.name`);
  const pending = await db.one("SELECT COUNT(*)::int AS n FROM challenge_submissions WHERE reviewed_at IS NULL AND (audio_path IS NOT NULL OR answer ? 'text' OR answer ? 'open')");
  const waiting = await db.one('SELECT COUNT(*)::int AS n FROM challenge_participants WHERE approval_pending');
  res.json({
    eventDate: cfg.eventDate, today: dayNumber(cfg), active: challenge.isActive(cfg), taskDays: C.TASK_DAYS.length,
    total: people.length, pendingReviews: pending.n, pendingApprovals: waiting.n, canApprove: canApprove(req.user),
    participants: people.map((p) => ({
      id: p.id, name: p.name, level: p.level, createdAt: p.created_at, points: p.half_points / 2,
      dailyDone: p.daily_done, extraDone: p.extra_done, lastAt: p.last_at,
    })),
  });
}));

/** Entregas para avaliar (filtros: dia, participante, só as sem avaliação). */
staffRouter.get('/submissions', ah(async (req, res) => {
  const where = [];
  const params = [];
  if (req.query.day) { params.push(Number(req.query.day) || 0); where.push(`s.day = $${params.length}`); }
  if (req.query.participant) { params.push(Number(req.query.participant) || 0); where.push(`s.participant_id = $${params.length}`); }
  if (req.query.pending === '1') where.push('s.reviewed_at IS NULL');
  const rows = await db.query(`
    SELECT s.id, s.kind, s.day, s.tier, s.answer, s.score, s.audio_path IS NOT NULL AS has_audio, s.half_points,
           s.feedback, s.reviewed_at, s.created_at, p.name AS participant, u.name AS reviewer
    FROM challenge_submissions s
    JOIN challenge_participants p ON p.id = s.participant_id
    LEFT JOIN users u ON u.id = s.reviewed_by
    ${where.length ? `WHERE ${where.join(' AND ')}` : ''}
    ORDER BY s.created_at DESC LIMIT 300`, params);
  res.json(rows.map((s) => ({
    ...publicSubmission(s), participant: s.participant, reviewer: s.reviewer,
    title: taskTitle(s.kind, s.day), taskKind: taskKind(s.kind, s.day, s.tier), tierLabel: C.TIER_LABELS[s.tier] || s.tier,
  })));
}));

staffRouter.get('/submissions/:id/audio', ah(async (req, res) => {
  const row = await db.one('SELECT audio_path, audio_mime FROM challenge_submissions WHERE id = $1', [Number(req.params.id) || 0]);
  if (!row?.audio_path || !isEventAudioPath(row.audio_path)) return res.status(404).json({ error: 'Áudio não encontrado.' });
  await storage.send(res, { stored_name: row.audio_path, original_name: 'gravacao', mime_type: row.audio_mime }, { inline: true });
}));

/** Avaliação do professor: um comentário que o participante vê na atividade. */
staffRouter.patch('/submissions/:id', ah(async (req, res) => {
  const feedback = typeof req.body?.feedback === 'string' ? req.body.feedback.trim().slice(0, 2000) : '';
  if (!feedback) return res.status(400).json({ error: 'Escreva a avaliação.' });
  const row = await db.one(`UPDATE challenge_submissions SET feedback = $1, reviewed_by = $2, reviewed_at = now()
                            WHERE id = $3 RETURNING id`, [feedback, req.user.id, Number(req.params.id) || 0]);
  if (!row) return res.status(404).json({ error: 'Entrega não encontrada.' });
  res.json({ ok: true });
}));

// ---------- Salas das conversas extras: davi e profnovera conduzem e abrem a sala em qualquer dia ----------
const TALK_HOSTS = (process.env.EVENT_TALK_HOSTS || 'davi,profnovera').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const isTalkHost = (user) => Boolean(user && TALK_HOSTS.includes(String(user.username || '').toLowerCase()));

staffRouter.get('/talks', ah(async (req, res) => {
  if (!isTalkHost(req.user)) return res.status(403).json({ error: 'Só quem conduz as conversas extras vê as salas.', code: 'FORBIDDEN' });
  res.json({ links: C.TALK_LINKS });
}));

// ---------- Atividades surpresa: a equipe (administrador e professores) confere o texto antes do dia ----------
staffRouter.get('/surprises', ah(async (req, res) => {
  res.json({ surprises: C.SURPRISES });
}));

// ---------- Liberação de acesso: só o login do davi (administrador) libera quem pagou pelo WhatsApp ----------
const APPROVERS = (process.env.EVENT_APPROVERS || 'davi').split(',').map((s) => s.trim().toLowerCase()).filter(Boolean);
const canApprove = (user) => Boolean(user && user.role === 'admin' && APPROVERS.includes(String(user.username || '').toLowerCase()));
function requireApprover(req, res, next) {
  if (!canApprove(req.user)) return res.status(403).json({ error: 'Só o administrador do evento libera acessos.', code: 'FORBIDDEN' });
  next();
}

/** Quem se inscreveu e está esperando a liberação (mais antigo primeiro). */
staffRouter.get('/approvals', requireApprover, ah(async (req, res) => {
  const rows = await db.query('SELECT id, name, created_at FROM challenge_participants WHERE approval_pending ORDER BY created_at, id');
  res.json(rows.map((r) => ({ id: r.id, name: r.name, createdAt: r.created_at })));
}));

/** Libera o acesso: a pessoa já entra no calendário e no ranking. */
staffRouter.post('/approvals/:id', requireApprover, ah(async (req, res) => {
  const row = await db.one(`UPDATE challenge_participants SET approval_pending = false, approved_at = now()
                            WHERE id = $1 AND approval_pending RETURNING id`, [Number(req.params.id) || 0]);
  if (!row) return res.status(404).json({ error: 'Inscrição não encontrada (ou já liberada).' });
  res.json({ ok: true });
}));

/** Recusa: apaga a inscrição que ainda não foi liberada. */
staffRouter.delete('/approvals/:id', requireApprover, ah(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await db.one('SELECT 1 FROM challenge_participants WHERE id = $1 AND approval_pending', [id]))) {
    return res.status(404).json({ error: 'Inscrição não encontrada (ou já liberada).' });
  }
  await deleteParticipant(id);
  res.json({ ok: true });
}));

/** Só o administrador apaga um participante (LGPD: pedido de exclusão). */
staffRouter.delete('/participants/:id', requireAdmin, ah(async (req, res) => {
  const id = Number(req.params.id) || 0;
  if (!(await db.one('SELECT 1 FROM challenge_participants WHERE id = $1', [id]))) return res.status(404).json({ error: 'Participante não encontrado.' });
  await deleteParticipant(id);
  res.json({ ok: true });
}));

module.exports = { participantRouter, staffRouter, dayNumber };
