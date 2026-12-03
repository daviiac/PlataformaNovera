'use strict';

const path = require('node:path');
const express = require('express');
const cookieParser = require('cookie-parser');
const config = require('./config');
const { ROOT_DIR, IS_VERCEL } = config;
const { loadUser } = require('./auth');
const { storage } = require('./storage');

const app = express();
app.disable('x-powered-by');
// Na Vercel (ou atrás de outro proxy) o IP real do cliente vem em X-Forwarded-For.
if (IS_VERCEL || process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

// Cabeçalhos de segurança. Em produção os arquivos vêm de URLs assinadas do Supabase,
// então o domínio do Storage é liberado para upload (connect), mídia e PDF (frame).
// (As páginas estáticas servidas pela CDN recebem os mesmos cabeçalhos via vercel.json.)
const storageOrigin = storage.origin ? ` ${storage.origin}` : '';
// YouTube: só o player oficial (script da API, iframe sem cookies e miniaturas).
const YT_SCRIPT = ' https://www.youtube.com https://s.ytimg.com';
const YT_FRAME = ' https://www.youtube-nocookie.com https://www.youtube.com';
const YT_IMG = ' https://i.ytimg.com';
// Canva: apresentações das aulas no modo de visualização (?embed).
const CANVA_FRAME = ' https://www.canva.com https://canva.com';
const CSP = [
  "default-src 'self'",
  `script-src 'self'${YT_SCRIPT}`,
  "style-src 'self' https://fonts.googleapis.com",
  "font-src 'self' https://fonts.gstatic.com",
  `img-src 'self' data:${storageOrigin}${YT_IMG}`,
  // blob: ouvir a gravação antes de enviar (Desafio dos 21 dias); o áudio nunca sai do navegador nesse momento.
  `media-src 'self' blob:${storageOrigin}`,
  `frame-src 'self'${storageOrigin}${YT_FRAME}${CANVA_FRAME}`,
  `connect-src 'self'${storageOrigin}`,
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'self'",
  ...(config.IS_PRODUCTION ? ['upgrade-insecure-requests'] : []),
].join('; ');

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'X-Frame-Options': 'SAMEORIGIN',
  'Referrer-Policy': 'strict-origin-when-cross-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=(), payment=(), usb=(), browsing-topics=()',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Content-Security-Policy': CSP,
  // Só HTTPS por 2 anos (o navegador nunca mais tenta HTTP neste domínio).
  ...(config.IS_PRODUCTION ? { 'Strict-Transport-Security': 'max-age=63072000; includeSubDomains' } : {}),
};

// Microfone: só a tela do calendário do Desafio dos 21 dias pode pedir (gravação das atividades de fala).
const MIC_PAGES = new Set(['/desafio-calendario', '/desafio-calendario.html']);
const MIC_POLICY = SECURITY_HEADERS['Permissions-Policy'].replace('microphone=()', 'microphone=(self)');

app.use((req, res, next) => {
  res.set(SECURITY_HEADERS);
  if (MIC_PAGES.has(req.path)) res.set('Permissions-Policy', MIC_POLICY);
  // Respostas da API podem conter dados do usuário: nunca guardar em cache compartilhado.
  if (req.path.startsWith('/api/')) res.set({ 'Cache-Control': 'no-store', 'X-Robots-Tag': 'noindex' });
  next();
});

// Defesa contra CSRF (além do cookie SameSite=Strict): pedidos que alteram dados
// vindos de outro site são recusados. Ferramentas sem Origin (curl, testes) passam.
const SAFE_METHODS = new Set(['GET', 'HEAD', 'OPTIONS']);
app.use('/api', (req, res, next) => {
  if (SAFE_METHODS.has(req.method)) return next();
  // O navegador informa de onde veio o pedido: de outro site, nunca altera dados.
  if (req.get('sec-fetch-site') === 'cross-site') return res.status(403).json({ error: 'Origem não permitida.' });
  const origin = req.get('origin');
  if (!origin) return next();
  let host = null;
  try { host = new URL(origin).host; } catch { /* origem inválida */ }
  if (host !== req.get('host')) return res.status(403).json({ error: 'Origem não permitida.' });
  next();
});

app.use(express.json({ limit: '100kb' }));
app.use(cookieParser());
app.use(loadUser);

// Senha provisória: até criar uma senha nova, o aluno só pode ver quem está logado,
// sair ou trocar a senha (verificado no servidor, não dá para pular pelo navegador).
const ALLOWED_WITH_TEMP_PASSWORD = new Set(['/api/auth/me', '/api/auth/logout', '/api/auth/change-password', '/api/health']);
app.use('/api', (req, res, next) => {
  if (req.user?.mustChangePassword && !ALLOWED_WITH_TEMP_PASSWORD.has(req.originalUrl.split('?')[0])) {
    return res.status(403).json({ error: 'Crie uma senha nova para continuar.', code: 'PASSWORD_CHANGE_REQUIRED' });
  }
  next();
});

// ---------- Diagnóstico ----------
// Público: só diz se o serviço está de pé (sem revelar configuração).
// Administrador logado: vê também quais configurações existem (nunca os valores).
app.get('/api/health', async (req, res) => {
  const db = require('./db');
  let dbError = null;
  let dbMs = null;
  try {
    await db.query('SELECT 1');
    const t = process.hrtime.bigint();
    await db.query('SELECT 1');
    dbMs = Number(process.hrtime.bigint() - t) / 1e6;
  } catch (err) {
    dbError = err;
  }

  if (req.user?.role !== 'admin') {
    return res.status(dbError ? 503 : 200).json({ status: dbError ? 'indisponível' : 'ok' });
  }

  res.status(dbError ? 503 : 200).json({
    status: dbError ? 'indisponível' : 'ok',
    database: dbError
      ? `erro: ${dbError.code ? `[${dbError.code}] ` : ''}${String(dbError.message).replace(/\w+:\/\/\S+/g, '<url>').slice(0, 200)}`
      : 'ok',
    env: {
      DATABASE_URL: Boolean(config.DATABASE_URL),
      SUPABASE_URL: Boolean(config.SUPABASE_URL),
      SUPABASE_SERVICE_ROLE_KEY: Boolean(config.SUPABASE_SERVICE_ROLE_KEY),
      SUPABASE_PUBLISHABLE_KEY: Boolean(config.SUPABASE_PUBLISHABLE_KEY),
      SUPABASE_BUCKET: config.SUPABASE_BUCKET,
    },
    project: (config.SUPABASE_URL.match(/^https:\/\/([a-z0-9]+)\.supabase\.co/) || [])[1] || null,
    storage: storage.name,
    region: process.env.VERCEL_REGION || null,
    // Desempenho: tempo de uma consulta simples e o host do banco (só o nome, sem credenciais).
    dbMs: dbMs === null ? null : Math.round(dbMs * 10) / 10,
    dbHost: (() => { try { return new URL(config.DATABASE_URL).hostname; } catch { return null; } })(),
  });
});

// ---------- API ----------
app.use('/api/auth', require('./routes/auth'));
app.use('/api/placement', require('./routes/placement'));
app.use('/api/tracks', require('./routes/tracks'));
app.use('/api/materials', require('./routes/materials'));
app.use('/api/activities', require('./routes/activities'));
// Desafio dos 21 dias (tela dividida da tela inicial): público só leitura; ajustes só no Painel Admin.
const challengeRoutes = require('./routes/challenge');
// Participantes do desafio (cadastro só com nome e senha) e o painel do evento (administrador e professores).
const eventRoutes = require('./routes/challenge-event');
app.use('/api/event/p', eventRoutes.participantRouter);
app.use('/api/event-admin', eventRoutes.staffRouter);
app.use('/api/event', challengeRoutes.publicRouter);
app.use('/api/admin/challenge', challengeRoutes.adminRouter);
app.use('/api/admin', require('./routes/admin'));
app.use('/api/teacher', require('./routes/teacher'));
app.use('/api/homework', require('./routes/homework'));
app.use('/api/notifications', require('./routes/notifications'));
app.use('/api', (req, res) => res.status(404).json({ error: 'Rota não encontrada.' }));

// ---------- Páginas ----------
// O painel fica fora de /public e só é entregue a quem é admin no servidor.
const adminPage = (file) => (req, res) => {
  if (!req.user) return res.redirect('/');
  if (req.user.role !== 'admin') return res.redirect('/trilha');
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', file));
};
app.get(['/admin', '/admin.html'], adminPage('admin.html'));
app.get('/admin/admin.js', adminPage('admin.js'));
app.get('/admin/admin-activities.js', adminPage('admin-activities.js'));
app.get('/admin/admin-lessons.js', adminPage('admin-lessons.js'));
app.get('/admin/admin-challenge.js', adminPage('admin-challenge.js'));

// Controle Professor(a): página e script entregues só ao professor(a) e ao administrador.
const teacherPage = (file) => (req, res) => {
  if (!req.user) return res.redirect('/');
  if (req.user.role !== 'teacher' && req.user.role !== 'admin') return res.redirect('/trilha');
  res.set('Cache-Control', 'no-store');
  res.sendFile(path.join(ROOT_DIR, 'views', file));
};
app.get(['/professor', '/professor.html'], teacherPage('professor.html'));
app.get('/professor/professor.js', teacherPage('professor.js'));
// Painel do Desafio dos 21 dias: inscritos, progresso e avaliação das entregas.
app.get(['/desafio-painel', '/desafio-painel.html'], teacherPage('desafio-painel.html'));
app.get('/desafio-painel/desafio-painel.js', teacherPage('desafio-painel.js'));

// Na Vercel os arquivos de /public saem direto da CDN; localmente o Express os serve.
// Páginas HTML nunca ficam em cache: assim o navegador sempre recebe os cabeçalhos de
// segurança atuais (um cache antigo bloqueava as apresentações do Canva).
app.use(express.static(path.join(ROOT_DIR, 'public'), {
  extensions: ['html'],
  setHeaders: (res, file) => { if (file.endsWith('.html')) res.setHeader('Cache-Control', 'no-store, max-age=0'); },
}));
app.use((req, res) => res.status(404).sendFile(path.join(ROOT_DIR, 'public', 'index.html')));

// ---------- Erros ----------
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'JSON inválido.' });
  if (err.status && err.status < 500) return res.status(err.status).json({ error: err.message });
  console.error(err);
  if (res.headersSent) return;
  res.status(500).json({ error: 'Erro interno do servidor.' });
});

module.exports = app;
