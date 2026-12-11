'use strict';

// Desafio dos 21 dias: cadastro do participante (nome e senha), atividade só no próprio dia,
// atividades extras para dias perdidos, gravação de áudio, painel da equipe e LGPD.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'novera-event-'));
process.env.PGLITE_DIR = 'memory';
process.env.UPLOAD_DIR = path.join(tmp, 'uploads');
process.env.SIGNUP_APPROVAL = 'off';
for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VERCEL', 'POSTGRES_URL',
  'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY']) delete process.env[k];

const app = require('../src/app');
const db = require('../src/db');
const challenge = require('../src/challenge');
const C = require('../src/challenge-content');
const { ensureAdmin, ensureTeacher } = require('../scripts/seed');

const TEST_ADMIN_USER = 'admin-evento';
const TEST_ADMIN_PASSWORD = 'Lago#Verde2026y';
// senhas fictícias, só deste teste
const PASS_ANA = 'Sol#Forte2027';
const PASS_BIA = 'Mar#Calmo2027';

let server;
let base;

function client() {
  let cookie = '';
  return async (method, url, { json, raw, type } = {}) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    let body;
    if (json) { headers['content-type'] = 'application/json'; body = JSON.stringify(json); }
    if (raw) { headers['content-type'] = type; body = raw; }
    const res = await fetch(base + url, { method, headers, body, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* HTML ou áudio */ }
    return { status: res.status, data, headers: res.headers };
  };
}

/** Data de Brasília deslocada em dias (AAAA-MM-DD). */
function day(offset) {
  const d = new Date(`${challenge.todayBR()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

/** Liga o desafio com "hoje" sendo o dia n (n = 1 é o início). */
const setToday = (n, extra = {}) => challenge.save({
  enabled: true, startDate: day(-40), endDate: day(40), eventDate: day(1 - n), rules: ['Regra'], ...extra,
});

const WEBM = Buffer.concat([Buffer.from([0x1a, 0x45, 0xdf, 0xa3]), Buffer.alloc(64, 1)]);

async function register(name, password, { keepPending = false } = {}) {
  // o limite de cadastros por IP (10 por hora) vale de verdade; aqui todos os testes saem do mesmo IP
  await db.query('DELETE FROM auth_attempts');
  const c = client();
  const r = await c('POST', '/api/event/p/register', { json: { name, password, confirm: password, consent: true } });
  // quem se cadastra pelo formulário espera a equipe liberar; nos outros testes já entra liberado
  if (r.status === 201 && !keepPending) await db.query('UPDATE challenge_participants SET approval_pending = false, approved_at = now() WHERE approval_pending');
  return { c, r };
}

before(async () => {
  await ensureAdmin({ username: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD, name: 'Admin Evento' });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

test('cadastro: só com o desafio aberto, nome e senha forte repetida duas vezes e aceite (LGPD)', async () => {
  await challenge.save({ enabled: false, startDate: day(-1), endDate: day(1), eventDate: day(0), rules: ['R'] });
  const closed = await register('Ana Lima', PASS_ANA);
  assert.equal(closed.r.status, 403, 'desafio desligado: sem cadastro');

  await setToday(2);
  const c = client();
  const bad = async (json, code) => {
    const r = await c('POST', '/api/event/p/register', { json });
    assert.equal(r.status, 400, JSON.stringify(json));
    if (code) assert.equal(r.data.code, code);
  };
  await bad({ name: 'Ana Lima', password: PASS_ANA, confirm: 'Outra#Senha1', consent: true }, 'PASSWORD_MISMATCH');
  await bad({ name: 'Ana Lima', password: 'fraca', confirm: 'fraca', consent: true }, 'WEAK_PASSWORD');
  await bad({ name: 'Ana Lima', password: 'Ab#1', confirm: 'Ab#1', consent: true }, 'WEAK_PASSWORD');
  await bad({ name: 'Ana Lima', password: PASS_ANA, confirm: PASS_ANA }, 'CONSENT_REQUIRED');
  await bad({ name: 'A1', password: PASS_ANA, confirm: PASS_ANA, consent: true }, 'BAD_NAME');
  await bad({ name: '<script>', password: PASS_ANA, confirm: PASS_ANA, consent: true }, 'BAD_NAME');

  const ok = await register('Ana  Lima', PASS_ANA);
  assert.equal(ok.r.status, 201);
  const cookie = ok.r.headers.get('set-cookie');
  assert.match(cookie, /novera_event=/);
  assert.match(cookie, /HttpOnly/i);
  assert.match(cookie, /SameSite=Strict/i);
  const me = await ok.c('GET', '/api/event/p/me');
  assert.equal(me.status, 200);
  assert.equal(me.data.name, 'Ana Lima');

  // mesmo nome (sem acento / maiúsculas) não duplica
  const dup = await register('ANA LÍMA', PASS_ANA);
  assert.equal(dup.r.status, 409);
  assert.equal(dup.r.data.code, 'NAME_TAKEN');

  // entrar: senha errada recusa com mensagem genérica; certa entra
  const l = client();
  const wrong = await l('POST', '/api/event/p/login', { json: { name: 'ana lima', password: 'Errada#123' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error, 'Nome ou senha incorretos.');
  const nobody = await l('POST', '/api/event/p/login', { json: { name: 'Ninguém Aqui', password: 'Errada#123' } });
  assert.equal(nobody.data.error, 'Nome ou senha incorretos.', 'não revela quem está inscrito');
  assert.equal((await l('POST', '/api/event/p/login', { json: { name: 'ana lima', password: PASS_ANA } })).status, 200);
  assert.equal((await l('GET', '/api/event/p/me')).status, 200);

  // a senha nunca fica em texto no banco
  const row = await db.one("SELECT password_hash FROM challenge_participants WHERE name_key = 'ana lima'");
  assert.match(row.password_hash, /^\$2[aby]\$/);
  assert.ok(!row.password_hash.includes(PASS_ANA));

  // sem sessão do desafio, nada abre
  assert.equal((await client()('GET', '/api/event/p/me')).status, 401);
});

test('atividade só no próprio dia (o servidor decide): futuro trancado, passado fechado', async () => {
  await setToday(2);
  const { c } = await register('Bruno Dias', 'Pao#Quente2027');
  const today = await c('GET', '/api/event/p/days/2');
  assert.equal(today.status, 200);
  // o conteúdo chega sem as respostas certas
  const quiz = today.data.content.tiers.mid.task;
  assert.equal(quiz.kind, 'quiz');
  assert.ok(quiz.questions.every((q) => !('a' in q)), 'respostas não vão para o navegador');
  assert.ok(!JSON.stringify(today.data).includes('"a":'));

  const future = await c('GET', '/api/event/p/days/3');
  assert.equal(future.status, 403);
  assert.equal(future.data.code, 'LOCKED_FUTURE');
  assert.equal((await c('POST', '/api/event/p/days/3', { json: { text: 'x' } })).status, 403);
  assert.equal((await c('GET', '/api/event/p/days/4')).data.code, 'LOCKED_FUTURE');
  // dia de encontro não tem entrega; o dia 7 (17/01) agora tem atividade (abre só no dia)
  assert.equal((await c('GET', '/api/event/p/days/6')).status, 404);
  assert.equal((await c('GET', '/api/event/p/days/7')).data.code, 'LOCKED_FUTURE');

  // entrega do quiz: corrigido no servidor, uma vez só
  const answers = C.tierContent(2, 'mid').task.questions.map((q) => q.a);
  answers[0] = (answers[0] + 1) % 3; // erra a primeira
  const incomplete = await c('POST', '/api/event/p/days/2', { json: { tier: 'mid', answers: [0] } });
  assert.equal(incomplete.status, 400);
  const sent = await c('POST', '/api/event/p/days/2', { json: { tier: 'mid', answers, open: ['I would pay more because it is fast.', 'Vertiport means landing place.'] } });
  assert.equal(sent.status, 201);
  assert.deepEqual(sent.data.score, { correct: 2, total: 3 });
  assert.deepEqual(sent.data.feedback.right, [false, true, true]);
  assert.equal((await c('POST', '/api/event/p/days/2', { json: { tier: 'mid', answers, open: ['a b', 'c d'] } })).status, 409);

  const me = (await c('GET', '/api/event/p/me')).data;
  assert.equal(me.today, 2);
  assert.equal(me.points, 1);
  assert.equal(me.days[1], 'today', 'o teste de nivelamento continua liberado depois do dia 1');
  assert.equal(me.days[2], 'done');
  assert.equal(me.days[3], 'locked');
  assert.deepEqual(me.extras, []);
  assert.equal(me.talkUrl, null, 'dia 2 sem conversa extra: nenhum link do Meet');
  assert.equal((await c('GET', '/api/event/p/days/2')).data.submission.score.correct, 2);

  // dia seguinte: o dia 2 fica fechado (entregue), o dia 3 abre
  await setToday(3);
  assert.equal((await c('GET', '/api/event/p/days/2')).data.code, 'LOCKED_PAST');
  assert.equal((await c('GET', '/api/event/p/days/3')).status, 200);

  // sala da conversa extra: o link só vem no próprio dia (15/01 e 23/01 não têm mais conversa extra)
  await setToday(5);
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, null, 'dia 5 (15/01): sem conversa extra');
  await setToday(13);
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, null, 'dia 13 (23/01): sem conversa extra');
  await setToday(8);
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, null, 'véspera: sem link');
  await setToday(9);
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, 'https://meet.google.com/cfe-wjeh-kon', 'no dia: link da sala');
  await setToday(10);
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, null, 'dia seguinte: sem link');
  await setToday(6);

  // atividade surpresa: o texto só no próprio dia, uma por dia e na ordem (1 no Day 7, 2 no 14, 3 no 18)
  assert.equal((await c('GET', '/api/event/p/me')).data.surprise, null, 'véspera: sem a surpresa');
  for (const [day, number, title] of [[7, 1, 'Hobby'], [14, 2, 'Tradução'], [18, 3, 'Música']]) {
    await setToday(day);
    const s = (await c('GET', '/api/event/p/me')).data.surprise;
    assert.equal(s.number, number, `Day ${day}: surpresa ${number}`);
    assert.equal(s.title, title);
    await setToday(day + 1);
    assert.equal((await c('GET', '/api/event/p/me')).data.surprise, null, `Day ${day + 1}: sem surpresa`);
  }
});

test('teste de nivelamento: liberado antes do início, guarda o nível e define a faixa das atividades', async () => {
  await setToday(-5); // o desafio ainda não começou
  const { c } = await register('Carla Reis', 'Uva#Doce2027');
  assert.equal((await c('GET', '/api/event/p/me')).data.days[1], 'today');
  assert.equal((await c('GET', '/api/event/p/days/2')).data.code, 'LOCKED_FUTURE', 'as outras atividades seguem trancadas');
  const bad = await c('POST', '/api/event/p/days/1/level', { json: { level: 'Z9', correct: 1, total: 21 } });
  assert.equal(bad.status, 400);
  const half = await c('POST', '/api/event/p/days/1/level', { json: { level: 'B2', correct: 10, total: 12 } });
  assert.equal(half.status, 400, 'teste pela metade não vale');
  const ok = await c('POST', '/api/event/p/days/1/level', { json: { level: 'B2', correct: 17, total: 21 } });
  assert.equal(ok.status, 201);
  assert.equal(ok.data.tier, 'mid', 'B1 e B2 ficam no intermediário');
  const me = (await c('GET', '/api/event/p/me')).data;
  assert.equal(me.level, 'B2');
  assert.equal(me.tier, 'mid');
  assert.deepEqual(Object.keys(me.tierLabels), ['starter', 'basic', 'mid', 'adv']);
  assert.equal(me.points, 1);
  assert.equal(me.days[1], 'done');
  assert.equal((await c('POST', '/api/event/p/days/1/level', { json: { level: 'C1', correct: 20, total: 21 } })).status, 409, 'só uma vez');
  // depois do fim do desafio, fecha
  await setToday(22);
  const late = await register('Davi Neto', 'Mar#Calmo2027');
  assert.equal((await late.c('POST', '/api/event/p/days/1/level', { json: { level: 'A2', correct: 6, total: 21 } })).data.code, 'EVENT_OVER');
});

test('gravação de áudio: só áudio de verdade, no dia certo, fica guardada para a equipe', async () => {
  await setToday(3); // dia 3: speaking (áudio)
  const { c } = await register('Davi Teste Audio', 'Lua#Cheia2027');
  assert.equal(C.tierContent(3, 'mid').task.kind, 'audio');
  const text = await c('POST', '/api/event/p/days/3', { json: { tier: 'mid', text: 'oi' } });
  assert.equal(text.status, 400, 'atividade de áudio não aceita texto');
  const fake = await c('POST', '/api/event/p/days/3/audio?tier=mid', { raw: Buffer.from('<html>não é áudio</html>'), type: 'audio/webm' });
  assert.equal(fake.status, 400);
  assert.equal(fake.data.code, 'BAD_AUDIO');
  const wrongType = await c('POST', '/api/event/p/days/3/audio?tier=mid', { raw: WEBM, type: 'text/plain' });
  assert.equal(wrongType.status, 400);
  const ok = await c('POST', '/api/event/p/days/3/audio?tier=mid', { raw: WEBM, type: 'audio/webm;codecs=opus' });
  assert.equal(ok.status, 201);
  assert.equal((await c('POST', '/api/event/p/days/3/audio?tier=mid', { raw: WEBM, type: 'audio/webm' })).status, 409);

  const sub = (await c('GET', '/api/event/p/days/3')).data.submission;
  assert.equal(sub.hasAudio, true);
  const mine = await c('GET', `/api/event/p/audio/${sub.id}`);
  assert.equal(mine.status, 200);
  assert.match(mine.headers.get('content-type'), /^audio\/webm/);
  // outro participante não ouve
  const other = await register('Outra Pessoa', 'Rio#Fundo2027');
  assert.equal((await other.c('GET', `/api/event/p/audio/${sub.id}`)).status, 404);
  // a gravação fica no armazenamento privado, com nome aleatório
  const row = await db.one('SELECT audio_path FROM challenge_submissions WHERE id = $1', [sub.id]);
  assert.match(row.audio_path, /^event-audio\/[0-9a-f-]{36}\.webm$/);
});

test('atividade extra: uma por dia perdido, vale 0,5 e só enquanto o desafio não acabou', async () => {
  await setToday(5);
  const { c } = await register('Elisa Prado', 'Flor#Azul2027');
  const me = (await c('GET', '/api/event/p/me')).data;
  assert.deepEqual(me.extras, [2, 3, 4], 'o teste de nivelamento continua liberado, não vira extra');
  assert.equal((await c('GET', '/api/event/p/extras/1')).data.code, 'NOT_MISSED');
  assert.equal((await c('GET', '/api/event/p/extras/5')).data.code, 'NOT_MISSED', 'o dia de hoje não é extra');
  assert.equal((await c('GET', '/api/event/p/extras/6')).status, 404, 'dia de encontro não tem extra');

  const textDay = [2, 3, 4].find((n) => C.extraFor(n).kind === 'text');
  const audioDay = [2, 3, 4].find((n) => C.extraFor(n).kind === 'audio');
  const view = await c('GET', `/api/event/p/extras/${textDay}`);
  assert.equal(view.status, 200);
  assert.equal(view.data.extra.kind, 'text');
  const short = await c('POST', `/api/event/p/extras/${textDay}`, { json: { text: 'too short' } });
  assert.equal(short.status, 400);
  const long = Array.from({ length: 90 }, (_, i) => `word${i}`).join(' ');
  assert.equal((await c('POST', `/api/event/p/extras/${textDay}`, { json: { text: long } })).status, 201);
  assert.equal((await c('POST', `/api/event/p/extras/${textDay}`, { json: { text: long } })).status, 409, 'uma extra por dia');
  assert.equal((await c('POST', `/api/event/p/extras/${audioDay}/audio`, { raw: WEBM, type: 'audio/webm' })).status, 201);

  const after = (await c('GET', '/api/event/p/me')).data;
  assert.equal(after.points, 1, 'duas extras = 0,5 + 0,5');
  assert.equal(after.days[textDay], 'recovered');
  assert.equal(after.extras.length, 1);

  // depois do dia 21 as extras fecham
  await setToday(22);
  const left = after.extras[0];
  assert.equal((await c('GET', `/api/event/p/extras/${left}`)).data.code, 'EVENT_OVER');
});

test('painel do evento: só equipe; vê inscritos, progresso, ouve áudios e avalia (o participante vê a avaliação)', async () => {
  await setToday(8); // dia 8: speaking (áudio)
  const { c } = await register('Fabio Nunes', 'Ceu#Limpo2027');
  assert.equal((await c('POST', '/api/event/p/days/8/audio', { raw: WEBM, type: 'audio/webm' })).status, 201);

  // participante do desafio não entra no painel
  assert.equal((await c('GET', '/api/event-admin/summary')).status, 401);
  assert.equal((await client()('GET', '/desafio-painel')).status, 302);

  // a equipe também entra pela janela do evento ("Já tenho cadastro") e vai para o painel
  const viaEvent = client();
  const wrongStaff = await viaEvent('POST', '/api/event/p/login', { json: { name: TEST_ADMIN_USER, password: 'Errada#2026zz' } });
  assert.equal(wrongStaff.status, 401);
  assert.equal(wrongStaff.data.error, 'Nome ou senha incorretos.');
  const staffLogin = await viaEvent('POST', '/api/event/p/login', { json: { name: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } });
  assert.equal(staffLogin.status, 200);
  assert.equal(staffLogin.data.redirect, '/desafio-painel');
  assert.equal((await viaEvent('GET', '/api/event-admin/summary')).status, 200);

  // modo equipe: abre qualquer dia (mesmo futuro) e as extras, corrige na hora e não salva nada
  const before = (await db.one('SELECT COUNT(*)::int AS n FROM challenge_submissions')).n;
  const future = await viaEvent('GET', '/api/event-admin/preview/days/20');
  assert.equal(future.status, 200);
  assert.ok(!JSON.stringify(future.data).includes('"a":'), 'nem a equipe recebe o gabarito no navegador');
  const answers = C.tierContent(2, 'adv').task.questions.map((q) => q.a);
  const graded = await viaEvent('POST', '/api/event-admin/preview/days/2', { json: { tier: 'adv', answers, open: ['one two', 'three four'] } });
  assert.equal(graded.status, 200);
  assert.equal(graded.data.score.correct, graded.data.score.total);
  assert.equal((await viaEvent('GET', '/api/event-admin/preview/extras/3')).status, 200);
  assert.equal((await viaEvent('GET', '/api/event-admin/preview/days/6')).status, 404, 'dia de encontro não tem atividade');
  assert.equal((await db.one('SELECT COUNT(*)::int AS n FROM challenge_submissions')).n, before, 'nada foi salvo');
  // participante do desafio não usa o modo equipe
  assert.equal((await c('GET', '/api/event-admin/preview/days/2')).status, 401);

  const admin = client();
  assert.equal((await admin('POST', '/api/auth/login', { json: { identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } })).status, 200);
  const page = await admin('GET', '/desafio-painel');
  assert.equal(page.status, 200);
  assert.match(page.data, /Painel do Desafio dos 21 dias/);

  const summary = (await admin('GET', '/api/event-admin/summary')).data;
  const total = (await db.one('SELECT COUNT(*)::int AS n FROM challenge_participants')).n;
  assert.equal(summary.total, total);
  const fabio = summary.participants.find((p) => p.name === 'Fabio Nunes');
  assert.equal(fabio.points, 1);
  assert.equal(fabio.dailyDone, 1);
  assert.ok(!('password_hash' in fabio) && !JSON.stringify(summary).includes('$2'), 'nada de senha no painel');

  const subs = (await admin('GET', `/api/event-admin/submissions?participant=${fabio.id}`)).data;
  assert.equal(subs.length, 1);
  assert.equal(subs[0].hasAudio, true);
  assert.equal(subs[0].taskKind, 'audio');
  const audio = await admin('GET', `/api/event-admin/submissions/${subs[0].id}/audio`);
  assert.equal(audio.status, 200);

  assert.equal((await admin('PATCH', `/api/event-admin/submissions/${subs[0].id}`, { json: { feedback: '' } })).status, 400);
  const review = await admin('PATCH', `/api/event-admin/submissions/${subs[0].id}`, { json: { feedback: 'Great pronunciation! Work on the "th" sound.' } });
  assert.equal(review.status, 200);
  const seen = (await c('GET', '/api/event/p/days/8')).data.submission;
  assert.equal(seen.feedback, 'Great pronunciation! Work on the "th" sound.');
  assert.equal(seen.reviewed, true);
  assert.equal((await admin('GET', `/api/event-admin/submissions?participant=${fabio.id}&pending=1`)).data.length, 0);
});

test('LGPD: o participante baixa os próprios dados e apaga tudo (com a senha); o admin também apaga', async () => {
  await setToday(3);
  const { c } = await register('Gabi Rocha', PASS_BIA);
  assert.equal((await c('POST', '/api/event/p/days/3/audio', { raw: WEBM, type: 'audio/webm' })).status, 201);
  const data = await c('GET', '/api/event/p/me/data');
  assert.equal(data.status, 200);
  assert.match(data.headers.get('content-disposition'), /attachment/);
  assert.equal(data.data.participante.name, 'Gabi Rocha');
  assert.equal(data.data.entregas.length, 1);
  assert.ok(!JSON.stringify(data.data).includes('password'));

  const { audio_path: file } = await db.one("SELECT audio_path FROM challenge_submissions s JOIN challenge_participants p ON p.id = s.participant_id WHERE p.name = 'Gabi Rocha'");
  const onDisk = path.join(process.env.UPLOAD_DIR, path.basename(file));
  assert.ok(fs.existsSync(onDisk));

  assert.equal((await c('DELETE', '/api/event/p/me', { json: { password: 'Errada#123' } })).status, 400);
  assert.equal((await c('DELETE', '/api/event/p/me', { json: { password: PASS_BIA } })).status, 200);
  assert.equal((await c('GET', '/api/event/p/me')).status, 401);
  assert.equal(await db.one("SELECT 1 FROM challenge_participants WHERE name = 'Gabi Rocha'"), null);
  assert.ok(!fs.existsSync(onDisk), 'a gravação também é apagada');
  assert.equal((await client()('POST', '/api/event/p/login', { json: { name: 'Gabi Rocha', password: PASS_BIA } })).status, 401);

  // pedido de exclusão feito à escola: só o administrador apaga pelo painel
  const { c: h } = await register('Helena Costa', 'Pe#Descalco2027');
  assert.equal((await h('GET', '/api/event/p/me')).status, 200);
  const id = (await db.one("SELECT id FROM challenge_participants WHERE name = 'Helena Costa'")).id;
  const admin = client();
  await admin('POST', '/api/auth/login', { json: { identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } });
  assert.equal((await admin('DELETE', `/api/event-admin/participants/${id}`)).status, 200);
  assert.equal((await h('GET', '/api/event/p/me')).status, 401);
});

test('quatro níveis: A1 básico, A2 iniciante, B1–B2 intermediário e C1 avançado, com conteúdo em todos os dias', () => {
  assert.deepEqual(C.TIERS, ['starter', 'basic', 'mid', 'adv']);
  assert.deepEqual(['A1', 'A2', 'B1', 'B2', 'C1'].map(C.tierOf), ['starter', 'basic', 'mid', 'mid', 'adv']);
  assert.equal(C.TIER_LABELS.starter, 'A1 · Básico');
  assert.equal(C.TIER_LABELS.basic, 'A2 · Iniciante');
  assert.equal(C.TIER_LABELS.mid, 'B1–B2 · Intermediário');
  assert.equal(C.TIER_LABELS.adv, 'C1 · Avançado');
  for (const day of Object.keys(C.DAYS)) {
    for (const tier of C.TIERS) assert.ok(C.tierContent(day, tier).task, `dia ${day}, faixa ${tier}: tem tarefa`);
  }
  // o A1 é mais leve que o A2 nas tarefas escritas
  for (const day of Object.keys(C.DAYS)) {
    const a1 = C.tierContent(day, 'starter').task;
    const a2 = C.tierContent(day, 'basic').task;
    if (a1.kind === 'text' && a2.kind === 'text' && a1 !== a2) assert.ok(a1.minWords < a2.minWords, `dia ${day}`);
  }
  for (const extra of C.EXTRAS) if (extra.kind === 'text') assert.ok(extra.minWords.starter > 0);
  // dia 7 (17/01): atividade nova, além da surpresa
  assert.ok(C.TASK_DAYS.includes(7));
});

test('aluno da plataforma entra no desafio com o mesmo login e senha e aparece no ranking ao vivo', async () => {
  await setToday(2);
  await db.query('DELETE FROM auth_attempts');
  const PASS_JULIA = 'Ipe#Amarelo2027'; // senha fictícia, só deste teste
  const s = client();
  const reg = await s('POST', '/api/auth/register', { json: {
    acceptTerms: true, guardianConsent: true, name: 'Julia Martins', email: 'julia@exemplo.com', username: 'julia.m', password: PASS_JULIA, level: 'A2',
  } });
  assert.equal(reg.status, 201);

  // senha errada: mesma mensagem genérica
  const e = client();
  const wrong = await e('POST', '/api/event/p/login', { json: { name: 'julia.m', password: 'Errada#2027x' } });
  assert.equal(wrong.status, 401);
  assert.equal(wrong.data.error, 'Nome ou senha incorretos.');
  // usuário da plataforma: entra como participante (não vai para o painel)
  const ok = await e('POST', '/api/event/p/login', { json: { name: 'julia.m', password: PASS_JULIA } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.student, true);
  assert.ok(!ok.data.redirect);
  const me = (await e('GET', '/api/event/p/me')).data;
  assert.equal(me.name, 'Julia Martins');
  assert.equal(me.points, 0);
  // pelo e-mail também entra, no mesmo participante
  const e2 = client();
  assert.equal((await e2('POST', '/api/event/p/login', { json: { name: 'JULIA@exemplo.com', password: PASS_JULIA } })).status, 200);
  const linked = await db.query("SELECT p.id, p.password_hash FROM challenge_participants p JOIN users u ON u.id = p.user_id WHERE u.username = 'julia.m'");
  assert.equal(linked.length, 1, 'um participante só por conta');
  assert.ok(!(await require('bcryptjs').compare(PASS_JULIA, linked[0].password_hash)), 'a senha da plataforma não é copiada');
  // o nome da conta não ocupa o nome de quem se inscreve pelo desafio
  assert.equal((await register('Julia Martins', 'Sol#Nascente2027')).r.status, 201);

  // pontua e aparece no ranking: só primeiro nome + inicial e os pontos
  const answers = C.tierContent(2, 'basic').task.questions.map((q) => q.a);
  assert.equal((await e('POST', '/api/event/p/days/2', { json: { tier: 'basic', answers, open: ['I would try it because it is fast.'] } })).status, 201);
  const rank = await e('GET', '/api/event/p/ranking');
  assert.equal(rank.status, 200);
  assert.equal(rank.data.me.name, 'Julia M.');
  assert.equal(rank.data.me.points, 1);
  assert.equal(rank.data.me.me, true);
  assert.ok(rank.data.top.length <= 10);
  rank.data.top.forEach((r, i) => {
    assert.deepEqual(Object.keys(r).sort(), ['me', 'name', 'points', 'pos']);
    if (i) assert.ok(r.points <= rank.data.top[i - 1].points && r.pos >= rank.data.top[i - 1].pos, 'em ordem de pontos');
  });
  assert.ok(!/password|\$2|"id"/.test(JSON.stringify(rank.data)), 'nada de senha nem id no ranking');
  assert.equal(rank.data.total, (await db.one('SELECT COUNT(*)::int AS n FROM challenge_participants')).n);
  // sem cadastro no desafio não vê; a equipe vê
  assert.equal((await client()('GET', '/api/event/p/ranking')).status, 401);
  const admin = client();
  await admin('POST', '/api/auth/login', { json: { identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } });
  const staffRank = await admin('GET', '/api/event/p/ranking');
  assert.equal(staffRank.status, 200);
  assert.equal(staffRank.data.me, null);

  // aluno desativado pela escola sai do desafio e não entra de novo
  await db.query("UPDATE users SET active = false WHERE username = 'julia.m'");
  assert.equal((await e('GET', '/api/event/p/me')).status, 401);
  assert.equal((await client()('POST', '/api/event/p/login', { json: { name: 'julia.m', password: PASS_JULIA } })).status, 401);
});

test('quem não é aluno espera a liberação: só o login do davi libera ou recusa no painel', async () => {
  await setToday(2);
  const PASS_DAVI = 'Serra#Alta2027'; // senha fictícia, só deste teste
  await ensureAdmin({ username: 'davi', password: PASS_DAVI, name: 'Davi Teste' });

  const { c, r } = await register('Carla Souza', 'Rio#Doce2027', { keepPending: true });
  assert.equal(r.status, 201);
  assert.equal(r.data.pending, true);
  const me = await c('GET', '/api/event/p/me');
  assert.equal(me.status, 200);
  assert.deepEqual(me.data, { name: 'Carla Souza', pending: true }, 'aguardando: só o nome, sem atividades');
  const blocked = await c('GET', '/api/event/p/ranking');
  assert.equal(blocked.status, 403);
  assert.equal(blocked.data.code, 'PENDING_APPROVAL');
  const answers = C.tierContent(2, 'basic').task.questions.map((q) => q.a);
  const early = await c('POST', '/api/event/p/days/2', { json: { tier: 'basic', answers, open: ['I would go there by bus.'] } });
  assert.equal(early.status, 403);
  assert.equal(early.data.code, 'PENDING_APPROVAL');
  // entrar de novo também mostra a espera
  const again = await client()('POST', '/api/event/p/login', { json: { name: 'Carla Souza', password: 'Rio#Doce2027' } });
  assert.equal(again.status, 200);
  assert.equal(again.data.pending, true);

  // outro administrador ou professor não libera
  const other = client();
  await other('POST', '/api/auth/login', { json: { identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } });
  assert.equal((await other('GET', '/api/event-admin/summary')).data.canApprove, false);
  assert.equal((await other('GET', '/api/event-admin/approvals')).status, 403);
  const carlaId = (await db.one("SELECT id FROM challenge_participants WHERE name = 'Carla Souza'")).id;
  assert.equal((await other('POST', `/api/event-admin/approvals/${carlaId}`)).status, 403);

  // davi vê quem espera; quem espera ainda não entra nos inscritos nem no ranking
  const davi = client();
  assert.equal((await davi('POST', '/api/auth/login', { json: { identifier: 'davi', password: PASS_DAVI } })).status, 200);
  const sum = (await davi('GET', '/api/event-admin/summary')).data;
  assert.equal(sum.canApprove, true);
  assert.equal(sum.pendingApprovals, 1);
  assert.ok(!sum.participants.some((p) => p.name === 'Carla Souza'));
  const list = (await davi('GET', '/api/event-admin/approvals')).data;
  assert.deepEqual(list.map((p) => p.name), ['Carla Souza']);
  assert.deepEqual(Object.keys(list[0]).sort(), ['createdAt', 'id', 'name']);

  // libera: a pessoa já entra no calendário e no ranking
  assert.equal((await davi('POST', `/api/event-admin/approvals/${carlaId}`)).status, 200);
  assert.equal((await davi('POST', `/api/event-admin/approvals/${carlaId}`)).status, 404, 'já liberada');
  const meNow = (await c('GET', '/api/event/p/me')).data;
  assert.ok(!meNow.pending);
  assert.equal(meNow.points, 0);
  assert.equal((await c('GET', '/api/event/p/ranking')).status, 200);
  assert.ok((await davi('GET', '/api/event-admin/summary')).data.participants.some((p) => p.name === 'Carla Souza'));

  // recusa: apaga a inscrição que esperava
  const duda = await register('Duda Reis', 'Lua#Cheia2027', { keepPending: true });
  const dudaId = (await davi('GET', '/api/event-admin/approvals')).data[0].id;
  assert.equal((await davi('DELETE', `/api/event-admin/approvals/${dudaId}`)).status, 200);
  assert.equal(await db.one('SELECT 1 FROM challenge_participants WHERE id = $1', [dudaId]), null);
  assert.equal((await duda.c('GET', '/api/event/p/me')).status, 401);
  assert.equal((await davi('DELETE', `/api/event-admin/approvals/${carlaId}`)).status, 404, 'quem já foi liberado não é recusado por aqui');
});

test('salas das conversas extras: davi e profnovera recebem todas; outra pessoa da equipe e alunos não', async () => {
  await setToday(2);
  const PASS_DAVI = 'Serra#Alta2027'; // senhas fictícias, só deste teste
  const PASS_PROF = 'Mar#Azul2027';
  const PASS_OTHER = 'Vale#Verde2027';
  await ensureAdmin({ username: 'davi', password: PASS_DAVI, name: 'Davi Teste' });
  await ensureTeacher({ username: 'profnovera', password: PASS_PROF, name: 'Professor(a) Novera' });
  await ensureTeacher({ username: 'outraprof', password: PASS_OTHER, name: 'Outra Professora' });
  const as = async (identifier, password) => {
    const c = client();
    assert.equal((await c('POST', '/api/auth/login', { json: { identifier, password } })).status, 200);
    return c;
  };
  for (const [user, pass] of [['davi', PASS_DAVI], ['profnovera', PASS_PROF]]) {
    const r = await (await as(user, pass))('GET', '/api/event-admin/talks');
    assert.equal(r.status, 200, user);
    assert.deepEqual(r.data.links, C.TALK_LINKS, `${user}: todas as salas, em qualquer dia`);
  }
  assert.equal((await (await as('outraprof', PASS_OTHER))('GET', '/api/event-admin/talks')).status, 403);
  assert.equal((await (await as(TEST_ADMIN_USER, TEST_ADMIN_PASSWORD))('GET', '/api/event-admin/talks')).status, 403);
  assert.equal((await client()('GET', '/api/event-admin/talks')).status, 401);
  const { c } = await register('Bia Lopes', 'Sol#Nascente2027');
  assert.equal((await c('GET', '/api/event-admin/talks')).status, 401, 'participante do evento não vê as salas');
  assert.equal((await c('GET', '/api/event/p/me')).data.talkUrl, null, 'Day 2: aluno sem sala');
  // texto das surpresas: a equipe confere antes do dia; aluno não
  const surprises = (await (await as('outraprof', PASS_OTHER))('GET', '/api/event-admin/surprises')).data.surprises;
  assert.deepEqual(Object.keys(surprises).map(Number), [7, 14, 18]);
  assert.equal((await c('GET', '/api/event-admin/surprises')).status, 401);
});

test('termos e condições: só depois da aprovação, uma vez, e o aceite fica gravado com id e nome', async () => {
  await setToday(2);
  const { c } = await register('Rafa Moura', 'Ceu#Limpo2027', { keepPending: true });
  // aguardando a aprovação: ainda não aceita os termos (a tela é a de espera)
  const early = await c('POST', '/api/event/p/terms', { json: { accept: true } });
  assert.equal(early.status, 403);
  assert.equal(early.data.code, 'PENDING_APPROVAL');
  const { id } = await db.one("SELECT id FROM challenge_participants WHERE name = 'Rafa Moura'");
  await db.query('UPDATE challenge_participants SET approval_pending = false, approved_at = now() WHERE id = $1', [id]);

  // aprovado: primeiro acesso mostra os termos
  assert.equal((await c('GET', '/api/event/p/me')).data.termsAccepted, false);
  assert.equal((await c('POST', '/api/event/p/terms', { json: {} })).status, 400, 'sem o aceite, não grava');
  assert.equal((await c('POST', '/api/event/p/terms', { json: { accept: true } })).status, 200);
  assert.equal((await c('GET', '/api/event/p/me')).data.termsAccepted, true, 'depois do aceite, não aparece mais');
  assert.equal((await c('POST', '/api/event/p/terms', { json: { accept: true } })).status, 200, 'aceitar de novo não duplica');
  const rows = await db.query('SELECT participant_id, name, terms_version, accepted_at FROM challenge_terms_acceptances WHERE participant_id = $1', [id]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].name, 'Rafa Moura');
  assert.ok(rows[0].terms_version && rows[0].accepted_at);
  // LGPD: o aceite aparece nos dados do participante e some com a exclusão
  assert.equal((await c('GET', '/api/event/p/me/data')).data.termos.length, 1);
  assert.equal((await client()('POST', '/api/event/p/terms', { json: { accept: true } })).status, 401);
  assert.equal((await c('DELETE', '/api/event/p/me', { json: { password: 'Ceu#Limpo2027' } })).status, 200);
  assert.equal((await db.query('SELECT 1 FROM challenge_terms_acceptances WHERE participant_id = $1', [id])).length, 0);
});

test('segurança: microfone liberado só na tela do calendário; pedidos de outro site são recusados', async () => {
  await setToday(2);
  const cal = await client()('GET', '/desafio-calendario');
  assert.equal(cal.status, 200);
  assert.match(cal.headers.get('permissions-policy'), /microphone=\(self\)/);
  assert.match(cal.headers.get('content-security-policy'), /media-src 'self' blob:/);
  assert.match((await client()('GET', '/desafio')).headers.get('permissions-policy'), /microphone=\(\)/);
  assert.match((await client()('GET', '/')).headers.get('permissions-policy'), /microphone=\(\)/);

  const res = await fetch(`${base}/api/event/p/register`, {
    method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://site-malicioso.example' },
    body: JSON.stringify({ name: 'Ataque Externo', password: PASS_ANA, confirm: PASS_ANA, consent: true }),
  });
  assert.equal(res.status, 403);

  // a página entrega o cadastro flutuante com só nome e senha (duas vezes)
  assert.match(cal.data, /id="cal-auth"/);
  assert.match(cal.data, /id="cal-auth-pass2"/);
  assert.doesNotMatch(cal.data, /type="email"/);
});
