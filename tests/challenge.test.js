'use strict';

// Desafio dos 21 dias: tela inicial dividida, página do evento e liga/desliga no Painel Admin.
const { test, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'novera-challenge-'));
process.env.PGLITE_DIR = 'memory';
process.env.UPLOAD_DIR = path.join(tmp, 'uploads');
process.env.SIGNUP_APPROVAL = 'off';
for (const k of ['DATABASE_URL', 'SUPABASE_URL', 'SUPABASE_SERVICE_ROLE_KEY', 'VERCEL', 'POSTGRES_URL',
  'NEXT_PUBLIC_SUPABASE_URL', 'SUPABASE_SECRET_KEY']) delete process.env[k];

const app = require('../src/app');
const db = require('../src/db');
const challenge = require('../src/challenge');
const split = require('../public/js/home-split');
const { ensureAdmin } = require('../scripts/seed');

const ROOT = path.join(__dirname, '..');
const TEST_ADMIN_USER = 'admin-desafio';
const TEST_ADMIN_PASSWORD = 'Rio#Azul2026x';

let server;
let base;

function client() {
  let cookie = '';
  return async (method, url, { json } = {}) => {
    const headers = {};
    if (cookie) headers.cookie = cookie;
    if (json) headers['content-type'] = 'application/json';
    const res = await fetch(base + url, { method, headers, body: json ? JSON.stringify(json) : undefined, redirect: 'manual' });
    const set = res.headers.get('set-cookie');
    if (set) cookie = set.split(';')[0];
    const text = await res.text();
    let data = text;
    try { data = JSON.parse(text); } catch { /* HTML */ }
    return { status: res.status, data, headers: res.headers };
  };
}

async function adminClient() {
  const c = client();
  const r = await c('POST', '/api/auth/login', { json: { identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD } });
  assert.equal(r.status, 200);
  return c;
}

/** Data de Brasília deslocada em dias (AAAA-MM-DD). */
function day(offset) {
  const d = new Date(`${challenge.todayBR()}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + offset);
  return d.toISOString().slice(0, 10);
}

before(async () => {
  await ensureAdmin({ username: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD, name: 'Admin Desafio' });
  await new Promise((resolve) => { server = app.listen(0, resolve); });
  base = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.close();
  await db.close();
  fs.rmSync(tmp, { recursive: true, force: true });
});

// ---------------------------------------------------------------- tela dividida (comportamento)

test('passar o mouse destaca a metade certa e sair tira o destaque', () => {
  let s = split.initialState();
  assert.deepEqual(s, { hover: null, focus: null });

  s = split.reduce(s, { type: 'hover', side: 'event' });
  assert.equal(s.hover, 'event');
  s = split.reduce(s, { type: 'hover', side: 'platform' });
  assert.equal(s.hover, 'platform');

  // sair do lado que NÃO está destacado não apaga o destaque do outro
  assert.equal(split.reduce(s, { type: 'leave', side: 'event' }).hover, 'platform');
  s = split.reduce(s, { type: 'leave', side: 'platform' });
  assert.equal(s.hover, null);
  assert.equal(s.focus, null, 'só passar o mouse não amplia');

  assert.equal(split.reduce(s, { type: 'hover', side: 'outro' }), s, 'lado desconhecido é ignorado');
});

test('clicar na metade esquerda amplia o evento e leva ao login do desafio', () => {
  const s = split.reduce(split.initialState(), { type: 'choose', side: 'event' });
  assert.deepEqual(s, { hover: 'event', focus: 'event' });
  assert.deepEqual(split.destination('event'), { navigate: '/desafio' });
});

test('clicar na metade direita amplia a plataforma e revela a plataforma atual', () => {
  const s = split.reduce(split.initialState(), { type: 'choose', side: 'platform' });
  assert.deepEqual(s, { hover: 'platform', focus: 'platform' });
  assert.deepEqual(split.destination('platform'), { reveal: true });
});

test('depois de escolher, o outro lado não muda mais nada', () => {
  const s = split.reduce(split.initialState(), { type: 'choose', side: 'event' });
  assert.equal(split.reduce(s, { type: 'hover', side: 'platform' }), s);
  assert.equal(split.reduce(s, { type: 'leave', side: 'event' }), s);
  assert.equal(split.reduce(s, { type: 'choose', side: 'platform' }), s);
});

test('o CSS das folhas: o mouse amplia cada lado e o clique dá foco ao lado escolhido', () => {
  const css = fs.readFileSync(path.join(ROOT, 'public/css/event.css'), 'utf8');
  const vw = (sel) => Number((css.match(new RegExp(`${sel} \\{ --sheet: (\\d+)vw; \\}`)) || [])[1]);
  const base = Number(css.match(/\.split \{\s*--sheet: (\d+)vw/)[1]);
  // a folha do evento fica por cima da folha da Novera Academy
  assert.match(css, /\.split-platform \{[^}]*z-index: 1;/);
  assert.match(css, /\.split-event \{[^}]*z-index: 3;/);
  // Novera Academy sem cartão: só um véu leve sobre a própria tela de login
  assert.match(css, /\.split-platform \{[^}]*background: rgba\(10, 5, 22, 0\.36\)/);
  assert.match(css, /\.split\[data-hover="platform"\] \.split-platform \{ background-color: rgba\(10, 5, 22, 0\.1\); \}/, 'no mouse, o login aparece ainda mais');
  // passar o mouse: a folha do evento avança no evento e recua na plataforma
  assert.ok(vw('\\.split\\[data-hover="event"\\]') > base, 'hover no evento amplia a folha do evento');
  assert.ok(vw('\\.split\\[data-hover="platform"\\]') < base, 'hover na plataforma amplia o lado da plataforma');
  assert.match(css, /\.split\[data-hover="platform"\] \.split-event \{[^}]*--curl: 160px/, 'a ponta da folha levanta');
  assert.match(css, /\.split\[data-hover="event"\] \.split-event \.split-inner \{[^}]*split-float/, 'hover flutua o evento');
  assert.match(css, /\.split\[data-hover="platform"\] \.split-peek \{[^}]*scale\(1\.06\)/, 'hover destaca o aviso da plataforma');
  // clicar: evento cobre a tela; plataforma vira a folha do evento como página
  assert.equal(vw('\\.split\\[data-focus="event"\\]'), 100);
  assert.match(css, /\.split\[data-focus="event"\] \.split-platform \{ opacity: 0; \}/);
  assert.match(css, /\.split\[data-focus="platform"\] \.split-under \{[^}]*rotateY\(-100deg\); opacity: 0/);
  assert.match(css, /\.split \{[^}]*transition: --sheet/, 'ampliação com transição suave');
  assert.match(css, /prefers-reduced-motion: reduce/, 'respeita quem prefere menos animação');
  // fundo escuro com vidro, 21 roxo vivo contornado de branco, raios brancos de choque e cronômetro em caixinhas
  assert.match(css, /\.split-paper \{[^}]*background: var\(--ev-geo\)/);
  assert.match(css, /\.ev-21 \{[^}]*font-size: clamp\(5\.5rem/);
  assert.match(css, /\.ev-21 \{[^}]*color: var\(--ev-vivid\)[^}]*-webkit-text-stroke: 3px #fff/, '21 roxo vivo com contorno branco');
  assert.match(css, /\.ev-title-days \{[^}]*color: #fff/, '"dias" em branco sólido, fácil de ler');
  assert.match(css, /\.ev-zap-bolt path \{[^}]*stroke: #fff/, 'raios brancos');
  assert.match(css, /\.ev-title-main \{[^}]*animation: ev-zap-hit/, 'o 21 dias treme com o choque');
  assert.match(css, /\.split-cta \{[^}]*font-size: 1\.3rem/, 'botão do passaporte com fonte maior');
  assert.match(css, /\.split\[data-hover="event"\] \.split-event \.ev-21 \{[^}]*scale\(1\.05\)/, 'no mouse o 21 cresce');
  assert.match(css, /\.ev-count-box \{/);
});

test('período em português', () => {
  assert.equal(split.formatPeriod('2026-12-01', '2026-12-21'), '1 a 21 de dezembro');
  assert.equal(split.formatPeriod('2026-11-25', '2026-12-15'), '25 de nov. a 15 de dez.');
  assert.equal(split.formatDay('2027-01-11'), '11 de janeiro');
  assert.equal(split.addDays('2027-01-11', 20), '2027-01-31');
});

test('cronômetro: conta até 00h de Brasília do início do evento', () => {
  const start = split.eventStart('2027-01-11');
  assert.equal(new Date(start).toISOString(), '2027-01-11T03:00:00.000Z', '00h em Brasília = 03h UTC');
  const now = Date.parse('2027-01-09T23:58:30-03:00'); // faltam 1 dia, 0 h, 1 min e 30 s
  assert.deepEqual(split.countdown(start, now), { done: false, days: 1, hours: 0, minutes: 1, seconds: 30 });
  assert.deepEqual(split.countdown(start, start), { done: true, days: 0, hours: 0, minutes: 0, seconds: 0 });
  assert.equal(split.countdown(start, start + 5000).done, true, 'depois do início não fica negativo');
  assert.equal(split.countdown(start, start + 5000).seconds, 0);
  assert.equal(split.eventStart('data-ruim'), null);
});

// ---------------------------------------------------------------- páginas

test('tela inicial carrega a tela dividida sem mexer no login de sempre', async () => {
  const r = await client()('GET', '/');
  assert.equal(r.status, 200);
  assert.match(r.data, /<script src="\/js\/home-split\.js"><\/script>/);
  assert.match(r.data, /href="\/css\/event\.css"/);
  for (const id of ['login-form', 'register-form', 'login-identifier', 'login-password']) {
    assert.ok(r.data.includes(`id="${id}"`), `login atual mantém #${id}`);
  }
  // a tela dividida carrega DEPOIS do login.js: a plataforma funciona mesmo se o desafio falhar
  assert.ok(r.data.indexOf('/js/login.js') < r.data.indexOf('/js/home-split.js'));
});

test('a página do desafio tem só o "Garantir meu passaporte", sem login', async () => {
  const r = await client()('GET', '/desafio');
  assert.equal(r.status, 200);
  assert.doesNotMatch(r.data, /Login do desafio/);
  assert.doesNotMatch(r.data, /type="password"/);
  assert.match(r.data, /id="ev-apply-hero"[^>]*>🎟️ Garantir meu passaporte/);
  assert.match(r.data, /id="ev-apply-final"[^>]*>🎟️ Garantir meu passaporte/);
  assert.match(r.data, /Como funciona/);
  assert.match(r.data, /Sua jornada de 21 dias/);
  assert.match(r.data, /id="ev-apply-final"/);
  assert.match(r.data, /id="ev-count"/, 'cronômetro no topo');
  assert.match(r.data, /id="ev-final-count"/, 'cronômetro na chamada final');
  assert.match(r.data, /Corre, são vagas limitadas!/);
  assert.match(r.data, /Regras do desafio/);
});

test('o script do cartão do desafio no Painel Admin é só para administrador', async () => {
  const anon = await client()('GET', '/admin/admin-challenge.js');
  assert.equal(anon.status, 302);
  const admin = await adminClient();
  const ok = await admin('GET', '/admin/admin-challenge.js');
  assert.equal(ok.status, 200);
  const page = await admin('GET', '/admin');
  assert.match(page.data, /id="ch-enabled"/);
});

// ---------------------------------------------------------------- liga/desliga preservando as regras

test('começa desligado: a tela inicial fica como sempre', async () => {
  const r = await client()('GET', '/api/event/challenge');
  assert.deepEqual(r.data, { active: false });
});

test('só o administrador vê e altera o desafio', async () => {
  const anon = client();
  assert.equal((await anon('GET', '/api/admin/challenge')).status, 401);
  assert.equal((await anon('PATCH', '/api/admin/challenge', { json: { enabled: true } })).status, 401);

  const student = client();
  await student('POST', '/api/auth/register', { json: { acceptTerms: true, guardianConsent: true, name: 'Aluna', email: 'aluna@exemplo.com', username: 'aluna', password: 'Lago#Verde2026', level: 'A1' } });
  assert.equal((await student('GET', '/api/admin/challenge')).status, 403);
  assert.equal((await student('PUT', '/api/admin/challenge', { json: { enabled: true } })).status, 403);
});

test('validação: período obrigatório para ligar e fim depois do início', async () => {
  const admin = await adminClient();
  const noDates = await admin('PATCH', '/api/admin/challenge', { json: { enabled: true } });
  assert.equal(noDates.status, 400);
  const inverted = await admin('PUT', '/api/admin/challenge', { json: { startDate: day(5), endDate: day(1) } });
  assert.equal(inverted.status, 400);
  const badDate = await admin('PUT', '/api/admin/challenge', { json: { startDate: '2026-02-30', endDate: day(1) } });
  assert.equal(badDate.status, 400);
  const noRules = await admin('PUT', '/api/admin/challenge', { json: { rules: '  \n ' } });
  assert.equal(noRules.status, 400);
  assert.equal((await admin('PATCH', '/api/admin/challenge', { json: { enabled: 'sim' } })).status, 400);
  assert.equal((await admin('PUT', '/api/admin/challenge', { json: { eventDate: '11/01/2027' } })).status, 400);
  assert.equal((await admin('PUT', '/api/admin/challenge', { json: { eventDate: '' } })).status, 400);
});

test('desligar esconde a tela dividida e religar volta com as mesmas regras', async () => {
  const admin = await adminClient();
  const rules = 'Pratique todo dia.\nPoste o seu progresso.\n\nTermine os 21 dias.';
  const saved = await admin('PUT', '/api/admin/challenge', { json: { startDate: day(-2), endDate: day(18), rules, enabled: true } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.status, 'agora');
  const expectedRules = ['Pratique todo dia.', 'Poste o seu progresso.', 'Termine os 21 dias.'];
  assert.deepEqual(saved.data.rules, expectedRules);

  assert.equal(saved.data.eventDate, '2027-01-11', 'início do evento padrão: 11/01/2027');
  const custom = await admin('PUT', '/api/admin/challenge', { json: { eventDate: '2027-01-18' } });
  assert.equal(custom.data.eventDate, '2027-01-18');

  const on = await client()('GET', '/api/event/challenge');
  assert.deepEqual(on.data, { active: true, startDate: day(-2), endDate: day(18), eventDate: '2027-01-18', rules: expectedRules, hasVideo: false });

  // desliga (só o "ligado"): some da tela inicial…
  const off = await admin('PATCH', '/api/admin/challenge', { json: { enabled: false } });
  assert.equal(off.status, 200);
  assert.equal(off.data.status, 'desligado');
  assert.deepEqual((await client()('GET', '/api/event/challenge')).data, { active: false });
  // …mas período e regras continuam guardados
  const kept = await admin('GET', '/api/admin/challenge');
  assert.deepEqual(kept.data.rules, expectedRules);
  assert.equal(kept.data.startDate, day(-2));
  assert.equal(kept.data.endDate, day(18));
  assert.equal(kept.data.eventDate, '2027-01-18');

  // religa: volta exatamente com as regras já configuradas
  const again = await admin('PATCH', '/api/admin/challenge', { json: { enabled: true } });
  assert.equal(again.status, 200);
  assert.deepEqual((await client()('GET', '/api/event/challenge')).data, on.data);
});

test('fora do período não aparece, mesmo ligado', async () => {
  const admin = await adminClient();
  const future = await admin('PUT', '/api/admin/challenge', { json: { startDate: day(3), endDate: day(23), enabled: true } });
  assert.equal(future.data.status, 'antes');
  assert.deepEqual((await client()('GET', '/api/event/challenge')).data, { active: false });

  const past = await admin('PUT', '/api/admin/challenge', { json: { startDate: day(-30), endDate: day(-10) } });
  assert.equal(past.data.status, 'encerrado');
  assert.deepEqual((await client()('GET', '/api/event/challenge')).data, { active: false });

  // último dia do período ainda conta
  await admin('PUT', '/api/admin/challenge', { json: { startDate: day(-20), endDate: day(0) } });
  assert.equal((await client()('GET', '/api/event/challenge')).data.active, true);
});

// ---------------------------------------------------------------- calendário do evento

const cal = require('../public/js/desafio-calendario');

test('dias da semana em inglês, por extenso', () => {
  assert.equal(split.weekday('2027-01-11'), 'Monday');
  assert.equal(split.weekday('2027-01-17'), 'Sunday');
  assert.equal(split.weekday('2027-01-13'), 'Wednesday');
});

test('Garantir meu passaporte abre o calendário do desafio, no site e no ambiente de teste', async () => {
  const page = (await client()('GET', '/desafio')).data;
  for (const id of ['ev-apply-hero', 'ev-apply-final']) {
    const tag = page.match(new RegExp(`<a [^>]*id="${id}"[^>]*>`))?.[0] || '';
    assert.ok(tag.includes('href="/desafio-calendario"'), `${id} vai para o calendário`);
    assert.ok(!tag.includes('target="_blank"'), `${id} abre na mesma aba`);
  }
  assert.doesNotMatch(page, /wa\.me/);
  for (const host of ['plataformanovera.vercel.app', 'localhost']) {
    assert.deepEqual(split.passportTarget(host), { url: '/desafio-calendario', newTab: false }, host);
  }
  const homeJs = fs.readFileSync(path.join(ROOT, 'public/js/home-split.js'), 'utf8');
  assert.match(homeJs, /closest\?\.\('\.split-cta-event'\)[\s\S]{0,80}passportTarget\(root\.location\.hostname\)/);
  // o calendário vai para o ar sem o selo de tela de teste
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8'), /Tela de teste/);
});

test('calendário: nivelamento no dia 1, "Iniciar o evento" fora da grade, regras nos outros dias e resultado em 05/02', () => {
  assert.deepEqual(cal.dayPlan(1).map((i) => i.type), ['placement']);
  for (const n of [2, 3, 4, 8, 10, 11, 12, 15, 16, 19, 20]) {
    assert.deepEqual(cal.dayPlan(n).map((i) => i.type), ['link'], `dia ${n}: atividade do dia`);
  }
  for (const n of [7, 14, 18]) assert.deepEqual(cal.dayPlan(n).map((i) => i.type), ['link', 'surprise'], `dia ${n}: atividade + surpresa`);
  // 15/01, 19/01 e 27/01: atividade + conversa extra; 23/01 (dia 13): encontro + conversa extra
  for (const n of [5, 9, 17]) {
    assert.deepEqual(cal.dayPlan(n).map((i) => i.type), ['link', 'talk'], `dia ${n}: atividade + conversa extra`);
    assert.equal(cal.dayPlan(n)[1].label, '🗣️ Conversa extra');
  }
  assert.deepEqual(cal.dayPlan(6).map((i) => i.type), ['meet'], 'dia 6: encontro');
  assert.deepEqual(cal.dayPlan(13).map((i) => i.type), ['meet', 'talk'], 'dia 13: encontro + conversa extra');
  // salas do Meet das conversas extras (15/01, 19/01, 23/01 e 27/01): só no servidor, nunca no calendário público
  const { TALK_LINKS } = require('../src/challenge-content');
  assert.deepEqual(TALK_LINKS, {
    5: 'https://meet.google.com/fqe-dayh-nws', 9: 'https://meet.google.com/cfe-wjeh-kon', 13: 'https://meet.google.com/sqe-frph-csx',
    17: 'https://meet.google.com/urz-fnap-vqg',
  });
  assert.deepEqual(Object.keys(TALK_LINKS).map(Number), cal.TALK_DAYS, 'toda conversa extra tem sala');
  // atividades surpresa do material da equipe: 1 (Hobby), 2 (Tradução) e 3 (Música), uma em cada dia de surpresa
  const { SURPRISES } = require('../src/challenge-content');
  assert.deepEqual(Object.keys(SURPRISES).map(Number), cal.SURPRISE_DAYS);
  assert.deepEqual(cal.SURPRISE_DAYS.map((n) => [SURPRISES[n].number, SURPRISES[n].title]), [[1, 'Hobby'], [2, 'Tradução'], [3, 'Música']]);
  assert.match(SURPRISES[7].blocks[2].steps[1], /\*\*pesquise e escreva 15 palavras ou expressões\*\*/);
  assert.match(SURPRISES[14].blocks.join(' '), /pelo menos 200 palavras/);
  assert.match(SURPRISES[18].blocks[0], /\*\*5 artistas favoritos\*\*/);
  // tradução: termina pedindo a foto no grupo; as três terminam com o aviso dos pontos
  assert.equal(SURPRISES[14].blocks.at(-2), 'Envie no grupo do WhatsApp a foto da sua história/tradução para que valha o ponto de atividade surpresa.');
  for (const n of cal.SURPRISE_DAYS) {
    assert.match(SURPRISES[n].blocks.at(-1).notice, /^\*\*Atenção:\*\* os pontos das atividades surpresa só serão contabilizados se elas forem enviadas no grupo do WhatsApp do Desafio dos 21 dias\.$/, `Day ${n}: aviso dos pontos`);
  }
  const calJs = fs.readFileSync(path.join(ROOT, 'public/js/desafio-calendario.js'), 'utf8');
  assert.ok(!calJs.includes('meet.google.com'), 'link do Meet não fica no JS público');
  assert.ok(!calJs.includes('15 palavras') && !calJs.includes('artistas favoritos'), 'texto das surpresas não fica no JS público');
  assert.match(calJs, /if \(item\.type === 'surprise' && me\.surprise\) \{ openSurprise\(me\.surprise, cell, false\)/);
  assert.match(calJs, /if \(b\.notice\) \{ body\.append\(richText\('p', 'ev-act-tip', `⚠️ \$\{b\.notice\}`\)\)/, 'aviso dos pontos em destaque');
  // termos e condições: janela que só fecha com o aceite, uma vez depois da aprovação
  const calPageHtml = fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8');
  assert.match(calPageHtml, /id="cal-terms"[\s\S]*Termos e Condições de Participação – Desafio 21 Dias Novera[\s\S]*Premiação:[\s\S]*Política de reembolso:[\s\S]*Regras do evento:[\s\S]*Validação das atividades:[\s\S]*✅ Li e aceito os termos e condições/);
  assert.match(calJs, /showTerms\(Boolean\(me\) && !me\.termsAccepted\)/);
  assert.match(calJs, /terms\.addEventListener\('cancel', \(e\) => e\.preventDefault\(\)\)/, 'não fecha no Esc');
  assert.match(calJs, /Novera\.api\('\/api\/event\/p\/terms', \{ method: 'POST', body: \{ accept: true \} \}\)/);
  // painel do evento: botão de aprovar a inscrição
  assert.match(fs.readFileSync(path.join(ROOT, 'views/desafio-painel.js'), 'utf8'), /'✅ Aprovar inscrição'/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8'), /<dialog class="ev-cal-dialog ev-act" id="cal-surprise"/);
  for (let n = 1; n <= 21; n += 1) assert.ok(cal.dayPlan(n).every((i) => !i.url));
  // encontro, surpresa e conversa extra: travados antes do dia, abertos só no dia, encerrados depois
  assert.equal(cal.sideState(7, 6), 'locked');
  assert.equal(cal.sideState(7, 7), 'today');
  assert.equal(cal.sideState(7, 8), 'closed');
  assert.equal(cal.sideState(7, undefined), 'locked', 'sem entrar no evento, tudo travado');
  assert.equal(cal.sideState(1, -3), 'locked', 'antes do evento começar');
  assert.match(calJs, /if \(item\.type === 'talk' && me\.talkUrl\) \{ window\.open\(me\.talkUrl/);
  // davi e profnovera: as salas vêm do servidor e abrem em qualquer dia
  assert.match(calJs, /const \[hostLinks, staffSurprises\] = isStaff \? await Promise\.all\(\[\s*Novera\.api\('\/api\/event-admin\/talks'\)/);
  assert.match(calJs, /const hostUrl = item\.type === 'talk' && hostLinks\?\.\[cell\.n\];\s*if \(hostUrl\) \{ window\.open\(hostUrl/);
  // layout: nada passa da tela no celular e no tablet
  const baseCss = fs.readFileSync(path.join(ROOT, 'public/css/styles.css'), 'utf8');
  assert.match(baseCss, /@media \(max-width: 1024px\) \{\s*\.topbar-inner \{ flex-wrap: wrap;[^}]*\}\s*\.nav \{ order: 3; flex: 1 0 100%; flex-wrap: wrap;/, 'tablet: menu da equipe em linha própria');
  assert.match(baseCss, /\.btn \{ white-space: normal; text-align: center; max-width: 100%; \}/, 'celular: botão longo quebra a linha');
  const evCss = fs.readFileSync(path.join(ROOT, 'public/css/event.css'), 'utf8');
  assert.match(evCss, /\.ev-nav > \.ev-back:not\(\.ev-logout\) \{ margin-left: auto; \}/, 'só o "Voltar" do topo vai para a direita');
  assert.doesNotMatch(evCss, /\n  \.ev-back:not\(\.ev-logout\) \{ margin-left: auto; \}/);
  const actCss = fs.readFileSync(path.join(ROOT, 'public/css/activities.css'), 'utf8');
  assert.match(actCss, /\.lesson-main \{ display: grid; grid-template-columns: minmax\(0, 1fr\);/, 'admin: aulas não passam do cartão');
  assert.match(actCss, /\.lesson-link input \{ flex: 1; min-width: min\(200px, 100%\);/);
  assert.match(actCss, /\.lesson-hw \.tag \{ max-width: 100%; white-space: normal; \}/);
  // selos dos dias: ícone separado do texto e sem hifenização ("conversa-ção")
  assert.match(calJs, /const setChip = \(b, label\) => \{[\s\S]{0,200}'ev-chip-ico'[\s\S]{0,80}'ev-chip-txt'/);
  assert.doesNotMatch(calJs, /b\.textContent = /, 'texto dos selos sempre pelo setChip');
  assert.match(evCss, /\.ev-cal-chips \.ev-chip \{[^}]*flex-direction: column;[^}]*hyphens: manual;/);
  assert.doesNotMatch(evCss, /hyphens: auto/);
  // cada tipo com a sua cor, também no dia, feito ou travado; encontro e conversa extra nunca com a mesma cor
  const rgbOf = (cls) => (evCss.match(new RegExp(`\\.ev-chip-${cls} \\{ --chip-rgb: ([\\d, ]+); \\}`)) || [])[1];
  const typeColors = ['placement', 'link', 'surprise', 'meet', 'talk'].map(rgbOf);
  assert.ok(typeColors.every(Boolean), 'todo tipo tem --chip-rgb');
  assert.equal(new Set([...typeColors, (evCss.match(/\.ev-chip-late, \.ev-chip-extra \{ --chip-rgb: ([\d, ]+); \}/) || [])[1]]).size, 6, 'seis tipos, seis cores');
  assert.notEqual(rgbOf('meet'), rgbOf('talk'));
  assert.match(evCss, /\.ev-chip\.is-now \{ --chip-bg: rgba\(var\(--chip-rgb\), 0\.3\);/, 'hoje: a cor do próprio tipo');
  assert.match(evCss, /\.ev-chip\.is-locked, \.ev-chip\.is-closed \{ --chip-bg: rgba\(var\(--chip-rgb\), 0\.07\);/, 'travado: a cor do tipo apagada');
  const calHtml = fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8');
  assert.match(calHtml, /class="ev-chip ev-chip-meet"><span>🗣️ Encontro de conversação<\/span>/);
  assert.match(calHtml, /class="ev-chip ev-chip-talk"><span>🗣️ Conversa extra<\/span>/, 'legenda: conversa extra separada do encontro');
  assert.match(calJs, /setChip\(b, n === 1 \? '📝 Teste de nivelamento' : '👀 Ver atividade'\)/, 'modo equipe: dia 1 com o nome do teste');
  assert.ok(!calJs.includes('Ver o teste'));
  assert.match(calJs, /n === 1 && \(st\.action === 'open' \|\| st\.action === 'locked'\) \? '📝 Teste de nivelamento'/, 'aluno: dia 1 com o nome do teste');
  assert.ok(!calJs.includes('Fazer o teste'));
  // o calendário e o servidor concordam sobre quais dias têm atividade
  assert.deepEqual(cal.TASK_DAYS, require('../src/challenge-content').TASK_DAYS);
  assert.deepEqual(cal.dayPlan(21), [], 'dia 21 sem o selo da premiação');
  // nada do aplicativo GymRats
  for (let n = 1; n <= 21; n += 1) assert.ok(cal.dayPlan(n).every((i) => !/gymrats/i.test(i.label)));

  // semana começa no domingo (Sunday): 11/01/2027 é segunda; o domingo 10/01 fica vazio
  // (o vídeo de boas-vindas não é um dia da semana: fica no botão "Iniciar o evento")
  const cells = cal.calendarCells('2027-01-11');
  assert.equal(cells.length % 7, 0);
  assert.equal(cells[0].blank, true);
  assert.ok(cells.every((c) => !c.welcome && !(c.plan || []).some((i) => i.type === 'video')));
  assert.equal(cells[1].n, 1);
  assert.equal(cells[1].weekday, 'Monday');
  assert.equal(cells.filter((c) => c.n).length, 21);
  assert.equal(cells.find((c) => c.n === 21).date, '2027-01-31');
  const result = cells.find((c) => c.result);
  assert.equal(result.date, '2027-02-05');
  assert.equal(result.weekday, 'Friday');
  assert.equal(cells.filter((c) => !c.blank).length, 22, '21 dias + resultado');
  const calPage = fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8');
  assert.ok(calPage.indexOf('id="cal-start"') > -1 && calPage.indexOf('id="cal-start"') < calPage.indexOf('id="cal-grid"'), '"Iniciar o evento" acima do calendário');
  assert.match(calPage, /Iniciar o evento/);
  // ranking ao vivo à direita do calendário e pontuação em destaque
  assert.ok(calPage.indexOf('id="cal-grid"') < calPage.indexOf('id="cal-rank-list"'));
  assert.match(calPage, /id="cal-score"/);
  const css = fs.readFileSync(path.join(ROOT, 'public/css/event.css'), 'utf8');
  assert.match(css, /grid-template-areas: "side main rank"/);
  // teste de nivelamento com cor própria, também no modo equipe (is-now)
  assert.match(css, /\.ev-chip-placement \{ --chip-rgb: 255, 154, 77; \}/, 'laranja');
  assert.match(css, /\.ev-chip-placement, \.ev-chip\.ev-chip-placement\.is-now \{[^}]*--chip-line: rgb\(var\(--chip-rgb\)\)/);
});

test('cadastro do evento: "Já sou aluno" em destaque, texto curto e WhatsApp depois da inscrição', () => {
  const calPage = fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8');
  assert.match(calPage, /Crie seu acesso ao Desafio dos 21 dias\. É rapidinho!<\/p>/);
  assert.doesNotMatch(calPage, /só nome e senha\./);
  assert.doesNotMatch(calPage, /Já tenho cadastro/);
  assert.match(calPage, /class="ev-auth-tab-student" id="cal-auth-tab-old"[^>]*>⭐ Já sou aluno</);
  assert.ok(calPage.indexOf('id="cal-auth-tab-old"') < calPage.indexOf('id="cal-auth-tab-new"'), '"Já sou aluno" vem primeiro');
  assert.match(calPage, /mesmo usuário \(ou e-mail\) e senha da plataforma/);
  // mensagem pronta sem emoji: a página do WhatsApp mostra qualquer emoji como "�"
  assert.equal(cal.WHATSAPP_URL, `https://api.whatsapp.com/send?phone=554896864208&text=${encodeURIComponent('Oii! Quero participar da Imersão de 21 Dias e garantir meu passaporte!')}`);
  assert.ok(!/%F0|%E2%9C|%EF%B8/i.test(cal.WHATSAPP_URL), 'nenhum emoji na mensagem');
  // só a inscrição nova vai para o WhatsApp, depois de uma contagem de 5 a 1 na tela de espera
  const calJs = fs.readFileSync(path.join(ROOT, 'public/js/desafio-calendario.js'), 'utf8');
  assert.match(calJs, /if \(registered\) countdownToWhatsApp\(5\);/);
  assert.match(calJs, /clearInterval\(timer\);\s*box\.hidden = true;\s*window\.location\.href = WHATSAPP_URL;/);
  assert.match(calPage, /id="cal-wait-go"[^>]*hidden>[\s\S]*Você vai ser direcionado para o <strong>WhatsApp<\/strong> em <strong id="cal-wait-go-sec">5<\/strong>/);
});

test('página do evento: prêmios em pódio e preço (aluno Novera grátis, R$ 49,90 para quem não é aluno)', async () => {
  const page = (await client()('GET', '/desafio')).data;
  assert.match(page, /id="premios"/);
  for (const t of ['100 <small>reais</small>', '1 mês de curso gratuito', 'Mentoria com a Ana Raissa', 'como aprender qualquer idioma com métodos descomplicados',
    '50 <small>reais</small>', '15% de desconto', '10% de desconto', 'até <strong>100 reais</strong>']) {
    assert.ok(page.includes(t), `prêmio "${t}"`);
  }
  assert.ok(!page.includes('Mentoria com o Davi'), 'o 2º lugar leva a mentoria de viagem');
  const second = page.slice(page.indexOf('ev-prize-2'), page.indexOf('ev-prize-3'));
  assert.ok(second.includes('Mentoria de viagem com o Davi'), '2º lugar: mentoria de viagem');
  assert.ok(page.indexOf('ev-prize-1') < page.indexOf('ev-prize-2') && page.indexOf('ev-prize-2') < page.indexOf('ev-prize-3'));
  // oferta: dois valores grandes e o botão dentro do bloco (topo e final)
  const offers = page.split('class="ev-offer"').slice(1);
  assert.equal(offers.length, 2);
  for (const [i, id] of [[0, 'ev-apply-hero'], [1, 'ev-apply-final']]) {
    const o = offers[i].slice(0, offers[i].indexOf('ev-offer-note'));
    assert.match(o, /💜 Já é aluno Novera\?<\/span>\s*<span class="ev-plan-lead">Seu passaporte é<\/span>\s*<strong class="ev-plan-price">GRÁTIS<\/strong>\s*<\/div>\s*<span class="ev-plan-or" aria-hidden="true">ou<\/span>/);
    assert.match(o, /Ainda não é aluno\?<\/span>\s*<span class="ev-plan-lead">Participe por apenas<\/span>\s*<strong class="ev-plan-price"><small>R\$<\/small>49<small>,90<\/small><\/strong>/);
    assert.ok(o.indexOf('ev-offer-plans') < o.indexOf(`id="${id}"`), 'botão separado, abaixo dos valores');
    assert.ok(o.includes(`id="${id}"`), `${id} dentro da oferta`);
  }
  assert.ok(!page.includes('ev-price'), 'o bloco antigo de preço saiu');
  // o "Dia X de 21" só aparece no calendário, depois de entrar no evento
  assert.ok(!page.includes('ev-progress'), 'sem barra de dias na página do evento');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'public/js/desafio.js'), 'utf8'), /ev-progress|is-today|is-past/);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8'), /id="cal-progress" hidden/);
  const homeJs = fs.readFileSync(path.join(ROOT, 'public/js/home-split.js'), 'utf8');
  assert.match(homeJs, /'ev-offer ev-offer-mini'/, 'a oferta também aparece na tela inicial');
  assert.match(homeJs, /'💜 Já é aluno Novera\?', 'GRÁTIS', 'Seu passaporte é'/);
  // topo explica que é um desafio de aulas de inglês
  assert.match(page, /Um desafio de <strong>aulas de inglês<\/strong>/);
  assert.equal((page.match(/<li><span class="ev-hero-fact-icon"/g) || []).length, 3, 'três destaques no topo');
  assert.ok(!page.includes('Novidade chegando'), 'selo antigo saiu');
  // na tela de espera dá para sair e refazer o cadastro
  assert.match(fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8'), /id="cal-wait-other">Não é você\? Fazer outra inscrição</);
  assert.match(fs.readFileSync(path.join(ROOT, 'public/js/desafio-calendario.js'), 'utf8'), /'cal-wait-other'\)\.addEventListener\('click', async \(\) => \{\s*await Novera\.api\('\/api\/event\/p\/logout'/);
  // ícone da Novera na aba do navegador, em todas as páginas
  for (const dir of ['public', 'views']) {
    for (const f of fs.readdirSync(path.join(ROOT, dir)).filter((n) => n.endsWith('.html'))) {
      assert.match(fs.readFileSync(path.join(ROOT, dir, f), 'utf8'), /<link rel="icon" type="image\/png" sizes="32x32" href="\/img\/favicon-32\.png">/, `${dir}/${f}`);
    }
  }
  assert.ok(fs.existsSync(path.join(ROOT, 'public/img/favicon-32.png')));
});

test('teste de nivelamento: 21 perguntas, sobe quando acerta, desce quando erra e só vale se terminar', () => {
  const lt = require('../public/js/desafio-nivel');
  assert.equal(lt.TOTAL, 21);
  assert.deepEqual(lt.LEVELS.map((l) => l.code), ['A1', 'A2', 'B1', 'B2', 'C1']);
  lt.LEVELS.forEach((_, i) => assert.ok(lt.BANK.filter((q) => q.level === i).length >= 10, `${lt.LEVELS[i].code} tem 10+ perguntas`));
  lt.BANK.forEach((q) => assert.ok(q.options.length === 4 && q.answer >= 0 && q.answer < 4, q.id));

  /** Aluno simulado que sabe até o nível "know" (acerta tudo até ele e erra o resto). */
  const run = (know, answers = lt.TOTAL) => {
    let s = lt.initialState();
    const asked = [];
    for (let i = 0; i < answers; i += 1) {
      const q = lt.pickQuestion(s.level, s.history.map((h) => h.id), () => 0);
      assert.ok(!asked.includes(q.id), 'não repete pergunta');
      asked.push(q.id);
      s = lt.step(s, q, q.level <= know);
    }
    return s;
  };
  assert.equal(lt.finalLevel(run(4).history).code, 'C1', 'acerta tudo: sobe até o C1');
  assert.equal(lt.finalLevel(run(-1).history).code, 'A1', 'erra tudo: desce até o A1');
  assert.equal(lt.finalLevel(run(2).history).code, 'B1', 'sabe até o B1: equilibra no B1');
  assert.equal(lt.finalLevel(run(1).history).code, 'A2', 'sabe até o A2: equilibra no A2');
  // começa no A2 e acertar sobe; errar desce
  const first = lt.pickQuestion(lt.initialState().level, [], () => 0);
  assert.equal(first.level, 1);
  assert.equal(lt.step(lt.initialState(), first, true).level, 2);
  assert.equal(lt.step(lt.initialState(), first, false).level, 0);
  // pela metade não valida
  assert.equal(lt.finalLevel(run(3, 20).history), null);
  assert.equal(lt.finalLevel([]), null);

  // o nível aparece em destaque no fim do teste e, depois, acima do calendário (não dentro dos dias)
  const ltSrc = fs.readFileSync(path.join(ROOT, 'public/js/desafio-nivel.js'), 'utf8');
  assert.match(ltSrc, /'ev-lt-result'/);
  assert.match(ltSrc, /'ev-lt-scale'/);
  assert.match(ltSrc, /localStorage\.setItem\(STORE/, 'guarda o nível só quando termina');
  const calSrc = fs.readFileSync(path.join(ROOT, 'public/js/desafio-calendario.js'), 'utf8');
  assert.match(calSrc, /NoveraLevelTest\.open\(\{ onDone: savePlacement \}\)/);
  assert.match(calSrc, /\/api\/event\/p\/days\/1\/level/, 'o nível do teste fica guardado no servidor');
  assert.doesNotMatch(calSrc, /b\.textContent = `✅ Nível/, 'o selo do dia continua "Teste de nivelamento"');
  const calPage = fs.readFileSync(path.join(ROOT, 'public/desafio-calendario.html'), 'utf8');
  assert.ok(calPage.indexOf('id="cal-level"') < calPage.indexOf('id="cal-grid"'), 'destaque do nível fica em cima do calendário');
});

test('tela do calendário com raios (em construção) e o novo Como funciona', async () => {
  const page = await client()('GET', '/desafio');
  assert.match(page.data, /Como funciona o Desafio de 21 dias\?/);
  for (const t of ['1 ponto', '0,5 ponto', '2 pontos', '3 pontos por encontro', '07h00 às 23h59', 'pelo menos 3 participantes']) {
    assert.ok(page.data.includes(t), `Como funciona traz "${t}"`);
  }

  const r = await client()('GET', '/desafio-calendario');
  assert.equal(r.status, 200);
  assert.match(r.data, /id="cal-grid"/);
  assert.match(r.data, /<span>Sunday<\/span><span>Monday<\/span><span>Tuesday<\/span>/, 'dias da semana em inglês, por extenso');
  assert.match(r.data, /id="cal-title">January</);
  assert.doesNotMatch(r.data, /id="cal-open-video"/, 'sem o card da gravação na lateral');
  assert.match(r.data, /\/js\/desafio-nivel\.js/);
  assert.match(r.data, /recuperar pontos/);
  assert.doesNotMatch(r.data, /gymrats/i);
  const css = fs.readFileSync(path.join(ROOT, 'public/css/event.css'), 'utf8');
  assert.match(css, /\.ev-cal-day\.is-struck \.ev-zap-bolt-1 path \{[^}]*animation: ev-zap/, 'raio cai nos dias');
  assert.match(css, /\.ev-cal-grid\.is-in \.ev-cal-day \{ animation: none; \}/, 'o dia não some depois do raio');
  // responsivo: tablet deitado (lateral vai para cima), tablet em pé (3 colunas) e celular (2 colunas)
  assert.match(css, /@media \(max-width: 1180px\) \{\s*\.ev-cal-body \{ grid-template-columns: 1fr; \}/);
  assert.match(css, /@media \(max-width: 900px\) \{[^@]*\.ev-cal-grid \{ grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/);
  assert.match(css, /@media \(max-width: 600px\) \{[^@]*\.ev-cal-grid \{ grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  // tela inicial: tablet em pé usa a folha empilhada, como o celular
  assert.match(css, /@media \(max-width: 900px\) \{\s*\.split \{ --sheet: 66dvh/);
  assert.match(css, /\.ev-lt-opts \{ grid-template-columns: 1fr; \}/, 'teste de nivelamento em uma coluna no celular');
  // 7 colunas: número em cima e selo embaixo (lado a lado não cabe quando a tela diminui)
  assert.match(css, /\.ev-cal-day-head \{ display: flex; flex-direction: column; align-items: flex-start;/);
  assert.match(css, /@media \(max-width: 900px\) \{[^@]*\.ev-cal-day-head \{ flex-direction: row;/);
  assert.match(css, /\.ev-cal-day \{[^}]*backdrop-filter: blur/, 'dias em caixas de vidro');
});

test('vídeo do dia 1: só o administrador envia; todos assistem enquanto o desafio aparece', async () => {
  const admin = await adminClient();
  await admin('PUT', '/api/admin/challenge', { json: { startDate: day(-1), endDate: day(20), enabled: true } });
  assert.equal((await client()('GET', '/api/event/challenge')).data.hasVideo, false);
  assert.equal((await client()('GET', '/api/event/challenge/video')).status, 404);

  // quem não é administrador não envia
  assert.equal((await client()('POST', '/api/admin/challenge/video/upload', { json: { fileName: 'a.mp4', size: 10 } })).status, 401);
  // só vídeo
  assert.equal((await admin('POST', '/api/admin/challenge/video/upload', { json: { fileName: 'a.pdf', size: 10 } })).status, 400);

  const bytes = Buffer.concat([Buffer.from([0, 0, 0, 0x18]), Buffer.from('ftypmp42'), Buffer.alloc(64, 1)]);
  const up = await admin('POST', '/api/admin/challenge/video/upload', { json: { fileName: 'boas-vindas.mp4', size: bytes.length } });
  assert.equal(up.status, 201);
  const put = await fetch(base + up.data.upload.url, {
    method: 'PUT', body: bytes,
    headers: { ...up.data.upload.headers, cookie: (await (async () => {
      const res = await fetch(`${base}/api/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ identifier: TEST_ADMIN_USER, password: TEST_ADMIN_PASSWORD }) });
      return res.headers.get('set-cookie').split(';')[0];
    })()) },
  });
  assert.equal(put.status, 201);
  const saved = await admin('POST', '/api/admin/challenge/video', { json: { objectPath: up.data.objectPath, originalName: 'boas-vindas.mp4' } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.introVideo.name, 'boas-vindas.mp4');

  assert.equal((await client()('GET', '/api/event/challenge')).data.hasVideo, true);
  const video = await fetch(`${base}/api/event/challenge/video`);
  assert.equal(video.status, 200);
  assert.equal(video.headers.get('content-type'), 'video/mp4');

  // desligar ou religar o desafio mantém o vídeo
  await admin('PATCH', '/api/admin/challenge', { json: { enabled: false } });
  assert.equal((await client()('GET', '/api/event/challenge/video')).status, 404, 'desligado: vídeo some');
  await admin('PATCH', '/api/admin/challenge', { json: { enabled: true } });
  assert.equal((await client()('GET', '/api/event/challenge')).data.hasVideo, true);
  // o PUT do Painel Admin não troca o vídeo por outro caminho
  await admin('PUT', '/api/admin/challenge', { json: { introVideo: { path: 'materials/x.mp4', name: 'x.mp4' } } });
  assert.equal((await admin('GET', '/api/admin/challenge')).data.introVideo.name, 'boas-vindas.mp4');

  const removed = await admin('DELETE', '/api/admin/challenge/video');
  assert.equal(removed.data.introVideo, null);
  assert.equal((await client()('GET', '/api/event/challenge/video')).status, 404);
});