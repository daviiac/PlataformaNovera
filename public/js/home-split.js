/*
 * Desafio dos 21 dias: tela inicial dividida ao meio (só enquanto o desafio está ligado e no período).
 *   Esquerda → evento (vai para /desafio).  Direita → a plataforma de sempre (a página por baixo).
 *
 * A tela dividida é uma camada POR CIMA da página de login, que continua exatamente igual:
 * ao escolher a plataforma a camada some e a página de sempre fica livre, sem nenhuma mudança.
 * Desafio desligado (ou fora do período): nada é criado e a tela inicial é a de hoje.
 */
(function (root) {
  'use strict';

  const EXPAND_MS = 750; // duração da ampliação da metade escolhida
  const TARGETS = { event: '/desafio', platform: null }; // null = revela a plataforma por baixo
  // "Garantir meu passaporte": leva à segunda tela, o calendário do desafio (cadastro e atividades)
  const CALENDAR_URL = '/desafio-calendario';
  const passportTarget = () => ({ url: CALENDAR_URL, newTab: false });
  const SIDES = ['event', 'platform'];
  const MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro'];
  const DAY_MS = 24 * 60 * 60 * 1000;

  /** Estado da tela dividida: qual metade está sob o mouse e qual foi escolhida (ampliada). */
  const initialState = () => ({ hover: null, focus: null });

  /**
   * hover/leave mudam o destaque; choose amplia a metade e trava a tela (depois de escolher,
   * passar o mouse ou clicar no outro lado não muda mais nada).
   */
  function reduce(state, action) {
    if (state.focus) return state;
    switch (action.type) {
      case 'hover': return SIDES.includes(action.side) ? { ...state, hover: action.side } : state;
      case 'leave': return action.side && action.side !== state.hover ? state : { ...state, hover: null };
      case 'choose': return SIDES.includes(action.side) ? { hover: action.side, focus: action.side } : state;
      default: return state;
    }
  }

  /** Para onde vai depois da ampliação: a página do evento ou a própria plataforma (revelar). */
  const destination = (side) => (side === 'event' ? { navigate: TARGETS.event } : { reveal: true });

  /** "1 a 21 de dezembro" / "25 de nov. a 15 de dez." */
  function formatPeriod(start, end) {
    const [, m1, d1] = String(start).split('-').map(Number);
    const [, m2, d2] = String(end).split('-').map(Number);
    if (!m1 || !m2) return '';
    if (m1 === m2) return `${d1} a ${d2} de ${MONTHS[m2 - 1]}`;
    return `${d1} de ${MONTHS[m1 - 1].slice(0, 3)}. a ${d2} de ${MONTHS[m2 - 1].slice(0, 3)}.`;
  }

  /** "11 de janeiro" */
  function formatDay(date) {
    const [, m, d] = String(date).split('-').map(Number);
    return m && d ? `${d} de ${MONTHS[m - 1]}` : '';
  }

  /** AAAA-MM-DD somado de n dias. */
  function addDays(date, n) {
    return new Date(Date.parse(`${date}T00:00:00Z`) + n * DAY_MS).toISOString().slice(0, 10);
  }

  /** Dias da semana em inglês, por extenso (0 = domingo), e o dia da semana de uma data AAAA-MM-DD. */
  const WEEKDAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
  const weekdayIndex = (date) => new Date(Date.parse(`${date}T00:00:00Z`)).getUTCDay();
  const weekday = (date) => WEEKDAYS[weekdayIndex(date)];

  /** Início do evento: 00h de Brasília (UTC-3, sem horário de verão) do dia informado. */
  function eventStart(date) {
    const t = Date.parse(`${date}T00:00:00-03:00`);
    return Number.isNaN(t) ? null : t;
  }

  /** Quanto falta (dias, horas, minutos, segundos) até o início; done quando já começou. */
  function countdown(target, now) {
    const left = Math.max(0, Math.floor((target - now) / 1000));
    return {
      done: target - now <= 0,
      days: Math.floor(left / 86400),
      hours: Math.floor((left % 86400) / 3600),
      minutes: Math.floor((left % 3600) / 60),
      seconds: left % 60,
    };
  }

  // ------------------------------------------------ peças visuais (usadas aqui e na página /desafio)

  const COUNT_UNITS = [['days', 'Dias'], ['hours', 'Horas'], ['minutes', 'Minutos'], ['seconds', 'Segundos']];

  /** Cronômetro em caixinhas (DIAS · HORAS · MINUTOS · SEGUNDOS). Devolve a função que para. */
  function renderCountdown(box, date, { onDone } = {}) {
    const target = eventStart(date);
    if (!box || target == null) return () => {};
    box.textContent = '';
    box.setAttribute('role', 'timer');
    box.setAttribute('aria-label', `Contagem regressiva até ${formatDay(date)}`);
    const nums = {};
    COUNT_UNITS.forEach(([key, label]) => {
      const cell = document.createElement('div');
      cell.className = 'ev-count-box';
      const n = document.createElement('strong');
      const l = document.createElement('span');
      l.textContent = label;
      cell.append(n, l);
      box.appendChild(cell);
      nums[key] = n;
    });
    let timer = null;
    const tick = () => {
      const c = countdown(target, Date.now());
      COUNT_UNITS.forEach(([key]) => {
        const v = String(c[key]).padStart(2, '0');
        if (nums[key].textContent !== v) nums[key].textContent = v;
      });
      if (c.done) {
        if (timer) clearInterval(timer);
        timer = null;
        if (onDone) onDone();
      }
    };
    tick();
    if (target > Date.now()) timer = setInterval(tick, 1000);
    return () => { if (timer) clearInterval(timer); };
  }

  /** Choque no "21 dias": dois raios brancos que descem do topo, clarão e onda (a animação fica no CSS). */
  const BOLTS = [
    ['M30 0 L55 40 L38 46 L72 92 L52 98 L88 150', 'M55 40 L80 52 L70 70'],
    ['M95 0 L66 38 L84 46 L50 90 L70 96 L36 150', 'M66 38 L42 50 L50 66'],
  ];
  function mountZap(box) {
    if (!box || box.querySelector('.ev-zap')) return;
    const SVG = 'http://www.w3.org/2000/svg';
    const zap = document.createElement('span');
    zap.className = 'ev-zap';
    zap.setAttribute('aria-hidden', 'true');
    ['ev-zap-flash', 'ev-zap-ring'].forEach((cls) => {
      const s = document.createElement('span');
      s.className = cls;
      zap.appendChild(s);
    });
    BOLTS.forEach((paths, i) => {
      const svg = document.createElementNS(SVG, 'svg');
      svg.setAttribute('class', `ev-zap-bolt ev-zap-bolt-${i + 1}`);
      svg.setAttribute('viewBox', '0 0 120 150');
      paths.forEach((d, j) => {
        const p = document.createElementNS(SVG, 'path');
        p.setAttribute('d', d);
        if (j) p.setAttribute('class', 'is-branch');
        svg.appendChild(p);
      });
      zap.appendChild(svg);
    });
    box.prepend(zap);
  }

  const logic = {
    EXPAND_MS, TARGETS, CALENDAR_URL, passportTarget, initialState, reduce, destination, formatPeriod, formatDay, addDays, eventStart, countdown,
    renderCountdown, mountZap, WEEKDAYS, weekdayIndex, weekday,
  };
  if (typeof module !== 'undefined' && module.exports) { module.exports = logic; return; }
  root.NoveraSplit = logic;

  // ---------------------------------------------------------------- navegador
  const onHome = ['/', '/index.html'].includes(root.location.pathname);
  // Links diretos (ex.: /#cadastro) vão direto para a plataforma.
  if (!onHome || root.location.hash) return;

  async function start() {
    let event;
    try {
      const [me, ev] = await Promise.all([
        Novera.api('/api/auth/me').catch(() => null),
        Novera.api('/api/event/challenge'),
      ]);
      if (me?.user) return; // já logado: a página de sempre leva para a área certa
      event = ev;
    } catch { return; }
    if (!event?.active) return;
    mount(event);
  }

  function el(tag, cls, text) {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  /** "DESAFIO DOS / 21 DIAS" com o 21 bem grande. */
  function bigTitle(tag) {
    const h = el(tag, 'ev-title');
    const main = el('span', 'ev-title-main');
    main.append(el('span', 'ev-21', '21'), el('span', 'ev-title-days', 'dias'));
    h.append(el('span', 'ev-title-top', 'Desafio dos'), main);
    mountZap(main);
    return h;
  }

  let stopCount = () => {};

  function buildEvent(event) {
    const side = el('button', 'split-side split-event');
    side.type = 'button';
    side.dataset.side = 'event';
    side.setAttribute('aria-label', 'Desafio dos 21 dias: entrar no desafio');
    const inner = el('div', 'split-inner');

    const badges = el('div', 'split-badges');
    const fresh = el('span', 'split-new');
    fresh.append(el('span', 'split-new-ping'), 'Desafio de inglês · 100% online');
    badges.append(fresh, el('span', 'ev-urgent', '⚡ Vagas limitadas'));

    const lead = el('p', 'split-lead');
    lead.append('Um desafio de ', el('strong', null, 'aulas de inglês'), ' da Novera: ',
      el('span', 'split-gold', '21 dias'), ' praticando, conversando ao vivo e valendo prêmios.');

    const wrap = el('div', 'ev-count-wrap');
    const label = el('span', 'ev-count-label', `Começa em ${formatDay(event.eventDate)}`);
    const count = el('div', 'ev-count');
    wrap.append(label, count);
    stopCount = renderCountdown(count, event.eventDate, {
      onDone: () => { label.textContent = '🔥 O desafio já começou!'; count.hidden = true; },
    });

    // preço: aluno Novera não paga; quem não é aluno garante a vaga por R$ 49,90
    const plan = (cls, who, value, lead) => {
      const box = el('div', `ev-plan ${cls}`);
      const big = el('strong', 'ev-plan-price');
      if (typeof value === 'string') big.textContent = value;
      else big.append(el('small', null, 'R$'), value[0], el('small', null, value[1]));
      box.append(el('span', 'ev-plan-who', who));
      if (lead) box.appendChild(el('span', 'ev-plan-lead', lead));
      box.appendChild(big);
      return box;
    };
    const price = el('div', 'ev-offer ev-offer-mini');
    const plans = el('div', 'ev-offer-plans');
    const or = el('span', 'ev-plan-or', 'ou');
    or.setAttribute('aria-hidden', 'true');
    plans.append(plan('ev-plan-free', '💜 Já é aluno Novera?', 'GRÁTIS', 'Seu passaporte é'), or,
      plan('ev-plan-paid', 'Ainda não é aluno?', ['49', ',90'], 'Participe por apenas'));
    price.appendChild(plans);

    const cta = el('span', 'split-cta split-cta-event');
    cta.append('🎟️ Garantir meu passaporte ', el('span', 'arrow', '→'));
    const hurry = el('span', 'ev-hurry', '🔥 Corre! As vagas são limitadas.');

    inner.append(badges, bigTitle('h2'), lead, price, wrap, cta, hurry);

    const paper = el('span', 'split-paper');
    paper.setAttribute('aria-hidden', 'true');
    const curl = el('span', 'split-curl');
    curl.setAttribute('aria-hidden', 'true');
    side.append(paper, curl, inner);
    return side;
  }

  function buildPlatform() {
    const side = el('button', 'split-side split-platform');
    side.type = 'button';
    side.dataset.side = 'platform';
    side.setAttribute('aria-label', 'Plataforma Novera: entrar na plataforma');
    // Sem cartão: a folha de baixo é a própria tela de login, vista através de um véu leve.
    // Só um aviso discreto indica que é para tocar ali.
    const peek = el('span', 'split-peek');
    peek.append('Entrar na plataforma ', el('span', 'arrow', '→'));
    side.appendChild(peek);
    return side;
  }

  function mount(event) {
    const page = document.querySelector('main');
    const split = el('div', 'split');
    split.setAttribute('role', 'region');
    split.setAttribute('aria-label', 'Escolha: Desafio dos 21 dias ou Plataforma Novera');
    // Duas folhas: a do evento por cima (com a ponta dobrada) e a da Novera Academy por baixo.
    const under = el('div', 'split-under');
    under.setAttribute('aria-hidden', 'true');
    split.append(buildEvent(event), under, buildPlatform());

    let state = initialState();
    function apply(next) {
      if (next === state) return;
      state = next;
      if (state.hover) split.dataset.hover = state.hover; else delete split.dataset.hover;
      if (state.focus) split.dataset.focus = state.focus;
    }

    const reduced = root.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
    function choose(side) {
      if (state.focus) return;
      apply(reduce(state, { type: 'choose', side }));
      split.querySelectorAll('.split-side').forEach((b) => { b.disabled = true; });
      const dest = destination(side);
      setTimeout(() => {
        if (dest.navigate) { root.location.assign(dest.navigate); return; }
        // Plataforma: a camada some e a página de login de sempre fica livre.
        split.classList.add('is-leaving');
        setTimeout(() => {
          stopCount();
          split.remove();
          document.documentElement.classList.remove('split-open');
          if (page) page.inert = false;
          document.getElementById('login-identifier')?.focus({ preventScroll: true });
        }, reduced ? 0 : 380);
      }, reduced ? 0 : EXPAND_MS);
    }

    split.querySelectorAll('.split-side').forEach((b) => {
      const side = b.dataset.side;
      b.addEventListener('pointerenter', () => apply(reduce(state, { type: 'hover', side })));
      b.addEventListener('pointerleave', () => apply(reduce(state, { type: 'leave', side })));
      b.addEventListener('focus', () => apply(reduce(state, { type: 'hover', side })));
      b.addEventListener('blur', () => apply(reduce(state, { type: 'leave', side })));
      b.addEventListener('click', (e) => {
        // "Garantir meu passaporte" abre o calendário do desafio; o resto da folha leva à página do evento
        if (side === 'event' && e.target.closest?.('.split-cta-event')) {
          const go = passportTarget(root.location.hostname);
          if (go.newTab) root.open(go.url, '_blank', 'noopener');
          else root.location.assign(go.url);
          return;
        }
        choose(side);
      });
    });

    document.documentElement.classList.add('split-open');
    if (page) page.inert = true;
    document.body.appendChild(split);
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start);
  else start();
})(typeof window !== 'undefined' ? window : globalThis);
