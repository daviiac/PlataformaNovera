'use strict';

/**
 * Desafio dos 21 dias: configuração guardada em app_settings (chave "challenge21").
 *
 * - enabled: liga/desliga a tela dividida na tela inicial (Painel Admin).
 * - startDate / endDate: período em que a tela dividida aparece (AAAA-MM-DD, datas de Brasília, inclusivas).
 * - eventDate: dia em que os 21 dias começam (o cronômetro conta até 00h de Brasília desse dia).
 * - rules: regras do desafio, uma por item.
 * - introVideo: vídeo do 1º dia do calendário ({ path, name, mime }), enviado só pelo administrador.
 *
 * Desligar só muda "enabled": datas e regras ficam guardadas e voltam iguais ao religar.
 */

const db = require('./db');
const { ALLOWED, extOf, isValidObjectPath } = require('./storage');

const KEY = 'challenge21';
const MAX_RULES = 12;
const MAX_RULE_LEN = 200;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const DEFAULT_RULES = [
  '21 dias seguidos praticando inglês.',
  'Uma missão por dia, de uns 15 minutos.',
  'Marque cada dia concluído para manter a sequência.',
  'Se perder um dia, retome no dia seguinte sem desistir.',
];

const DEFAULT_EVENT_DATE = '2027-01-11';

const DEFAULTS = Object.freeze({ enabled: false, startDate: null, endDate: null, eventDate: DEFAULT_EVENT_DATE, rules: DEFAULT_RULES, introVideo: null });

/** Vídeo aceito no 1º dia: só os tipos de vídeo da lista branca do armazenamento. */
const isVideoFile = (name) => ALLOWED[extOf(name)]?.kind === 'video';

function normalizeVideo(v) {
  if (!v || typeof v !== 'object' || !isValidObjectPath(v.path) || !isVideoFile(v.path)) return null;
  return { path: v.path, name: String(v.name || '').slice(0, 200) || 'video', mime: ALLOWED[extOf(v.path)].mime };
}

/** Hoje em Brasília, no formato AAAA-MM-DD. */
function todayBR(now = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

function isValidDate(s) {
  if (typeof s !== 'string' || !DATE_RE.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

function normalizeRules(input) {
  const list = Array.isArray(input) ? input : String(input ?? '').split('\n');
  return list
    .map((r) => (typeof r === 'string' ? r.trim().slice(0, MAX_RULE_LEN) : ''))
    .filter(Boolean)
    .slice(0, MAX_RULES);
}

function withDefaults(value) {
  const v = value && typeof value === 'object' ? value : {};
  return {
    enabled: v.enabled === true,
    startDate: isValidDate(v.startDate) ? v.startDate : null,
    endDate: isValidDate(v.endDate) ? v.endDate : null,
    eventDate: isValidDate(v.eventDate) ? v.eventDate : DEFAULT_EVENT_DATE,
    rules: Array.isArray(v.rules) ? normalizeRules(v.rules) : [...DEFAULT_RULES],
    introVideo: normalizeVideo(v.introVideo),
  };
}

/** Está aparecendo agora? Ligado e com a data de hoje dentro do período. */
function isActive(cfg, now = new Date()) {
  if (!cfg.enabled || !cfg.startDate || !cfg.endDate) return false;
  const today = todayBR(now);
  return today >= cfg.startDate && today <= cfg.endDate;
}

/** "agora" | "desligado" | "sem-periodo" | "antes" | "encerrado" — para o Painel Admin. */
function statusOf(cfg, now = new Date()) {
  if (!cfg.enabled) return 'desligado';
  if (!cfg.startDate || !cfg.endDate) return 'sem-periodo';
  const today = todayBR(now);
  if (today < cfg.startDate) return 'antes';
  if (today > cfg.endDate) return 'encerrado';
  return 'agora';
}

async function load() {
  const row = await db.one('SELECT value FROM app_settings WHERE key = $1', [KEY]);
  let value = row?.value;
  if (typeof value === 'string') { try { value = JSON.parse(value); } catch { value = null; } }
  return withDefaults(value);
}

async function save(cfg, userId) {
  const value = withDefaults(cfg);
  await db.query(`
    INSERT INTO app_settings (key, value, updated_by, updated_at) VALUES ($1, $2::jsonb, $3, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_by = EXCLUDED.updated_by, updated_at = now()
  `, [KEY, JSON.stringify(value), userId || null]);
  return value;
}

/**
 * Valida uma alteração vinda do Painel Admin e devolve a configuração nova.
 * Campos ausentes mantêm o valor atual (assim ligar/desligar nunca apaga as regras).
 */
function merge(current, body = {}) {
  const next = { ...current };
  if ('startDate' in body) {
    if (body.startDate && !isValidDate(body.startDate)) return { error: 'Data de início inválida.' };
    next.startDate = body.startDate || null;
  }
  if ('endDate' in body) {
    if (body.endDate && !isValidDate(body.endDate)) return { error: 'Data de fim inválida.' };
    next.endDate = body.endDate || null;
  }
  if ('eventDate' in body) {
    if (!isValidDate(body.eventDate)) return { error: 'Data de início do evento inválida.' };
    next.eventDate = body.eventDate;
  }
  if ('rules' in body) {
    const rules = normalizeRules(body.rules);
    if (!rules.length) return { error: 'Escreva pelo menos uma regra do desafio.' };
    next.rules = rules;
  }
  if ('enabled' in body) next.enabled = body.enabled === true;

  if (next.startDate && next.endDate && next.endDate < next.startDate) {
    return { error: 'A data de fim precisa ser igual ou depois da data de início.' };
  }
  if (next.enabled && (!next.startDate || !next.endDate)) {
    return { error: 'Defina a data de início e a de fim antes de ligar o desafio.' };
  }
  return { value: next };
}

/** O que a tela inicial e a página do desafio podem ver (nada quando não está aparecendo). */
function publicView(cfg, now = new Date()) {
  if (!isActive(cfg, now)) return { active: false };
  return {
    active: true, startDate: cfg.startDate, endDate: cfg.endDate, eventDate: cfg.eventDate, rules: cfg.rules,
    hasVideo: Boolean(cfg.introVideo),
  };
}

module.exports = {
  KEY, DEFAULT_RULES, DEFAULT_EVENT_DATE, DEFAULTS, MAX_RULES, todayBR, isValidDate, isActive, statusOf, load, save, merge, publicView,
  isVideoFile, normalizeVideo,
};
