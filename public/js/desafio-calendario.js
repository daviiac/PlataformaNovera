/* Calendário do Desafio dos 21 dias (tela de teste aberta por "Garantir meu passaporte").
   Botão "Iniciar o evento" (acima do calendário): vídeo de boas-vindas (o administrador envia por aqui).
   Dia 1: teste de nivelamento, liberado desde o cadastro. Outros dias com atividade: abrem só no próprio dia (o servidor decide).
   Dias 6 e 13: encontro de conversação (só o nome). Dias 7, 14 e 18: atividade + atividade surpresa 1, 2 e 3
   (o texto vem do servidor só no próprio dia, em me.surprise; a equipe confere antes em /api/event-admin/surprises).
   Dias 5, 9, 13 e 17: conversa extra. Encontros, surpresas e conversas ficam travados fora do próprio dia;
   a sala do Meet da conversa extra vem do servidor só no dia (me.talkUrl). davi e profnovera, que conduzem
   as conversas, recebem todas as salas (/api/event-admin/talks) e abrem em qualquer dia.
   Dia que passou sem entrega: recupera com uma atividade extra (0,5 ponto).
   05/02 (25 dias depois do início): resultado do desafio. */
(function (root) {
  'use strict';

  const S = typeof module !== 'undefined' && module.exports ? require('./home-split') : root.NoveraSplit;
  const TOTAL = 21;
  const MEET_DAYS = [6, 13];
  const SURPRISE_DAYS = [7, 14, 18];
  const TALK_DAYS = [5, 9, 13, 17]; // conversa extra, além do que o dia já tem (15/01, 19/01, 23/01 e 27/01)
  const TASK_DAYS = [1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 14, 15, 16, 17, 18, 19, 20];
  const RESULT_OFFSET = 25; // 11/01 + 25 dias = 05/02
  /** Depois da inscrição: WhatsApp da Novera com a mensagem pronta para garantir o passaporte. */
  // api.whatsapp.com (e não wa.me): no redirecionamento do wa.me o emoji chegava quebrado (�)
  const WHATSAPP_URL = `https://api.whatsapp.com/send?phone=554896864208&text=${encodeURIComponent('Oii! Quero participar da Imersão de 21 Dias e garantir meu passaporte!')}`;
  // sem emoji: a página do WhatsApp mostra qualquer emoji da mensagem pronta como "�"
  const WEEKDAYS_EN = S.WEEKDAYS; // em inglês, por extenso

  /** O que acontece no dia n (1 a 21) do desafio. Encontros e surpresas são só o nome (sem link). */
  function dayPlan(n) {
    if (n === 1) return [{ type: 'placement', label: '📝 Teste de nivelamento' }];
    const items = [];
    if (MEET_DAYS.includes(n)) items.push({ type: 'meet', label: '🗣️ Encontro de conversação' });
    else if (TASK_DAYS.includes(n)) items.push({ type: 'link', label: '▶ Atividade' });
    if (SURPRISE_DAYS.includes(n)) items.push({ type: 'surprise', label: '😮 Atividade surpresa' });
    if (TALK_DAYS.includes(n)) items.push({ type: 'talk', label: '🗣️ Conversa extra' });
    return items;
  }

  /**
   * Células do calendário (semana começando no domingo, dias da semana em inglês):
   * os 21 dias e, 25 dias depois do início, o card do resultado. As outras casas ficam vazias
   * (o vídeo de boas-vindas fica no botão "Iniciar o evento", acima do calendário).
   */
  function calendarCells(start) {
    const cells = [];
    const lead = S.weekdayIndex(start);
    const resultDate = S.addDays(start, RESULT_OFFSET);
    const info = (date) => ({ date, weekday: WEEKDAYS_EN[S.weekdayIndex(date)] });
    for (let i = lead; i > 0; i -= 1) cells.push({ blank: true });
    for (let i = 0; i < TOTAL; i += 1) cells.push({ ...info(S.addDays(start, i)), n: i + 1, plan: dayPlan(i + 1) });
    for (let i = TOTAL; i <= RESULT_OFFSET; i += 1) {
      const date = S.addDays(start, i);
      cells.push(date === resultDate ? { ...info(date), result: true, plan: [] } : { blank: true });
    }
    while (cells.length % 7) cells.push({ blank: true });
    return cells;
  }

  /** Texto e ação do botão de atividade conforme a situação do dia (vinda do servidor). */
  function chipState(status) {
    switch (status) {
      case 'today': return { label: '▶ Fazer agora', cls: 'is-now', action: 'open' };
      case 'done': return { label: '✔ Feito · +1', cls: 'is-done', action: 'none' };
      case 'recovered': return { label: '♻️ Recuperado · +0,5', cls: 'is-recovered', action: 'none' };
      case 'missed': return { label: '⏰ Recuperar', cls: 'is-missed', action: 'extra' };
      case 'closed': return { label: 'Encerrado', cls: 'is-closed', action: 'none' };
      default: return { label: '🔒 Atividade', cls: 'is-locked', action: 'locked' };
    }
  }

  /**
   * Encontro, surpresa e conversa extra só valem no próprio dia: antes ficam travados, depois encerrados.
   * Sem dia de hoje (não entrou no evento) tudo fica travado.
   */
  function sideState(n, today) {
    if (!Number.isInteger(today)) return 'locked';
    if (n === today) return 'today';
    return n > today ? 'locked' : 'closed';
  }

  const logic = { TOTAL, MEET_DAYS, SURPRISE_DAYS, TALK_DAYS, TASK_DAYS, RESULT_OFFSET, WEEKDAYS_EN, WHATSAPP_URL, dayPlan, calendarCells, chipState, sideState };
  if (typeof module !== 'undefined' && module.exports) { module.exports = logic; return; }

  // ---------------------------------------------------------------- navegador
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  /** Selo do dia: ícone fixo à esquerda e o texto ao lado (o texto quebra só entre palavras). */
  const setChip = (b, label) => {
    const cut = label.indexOf(' ');
    b.replaceChildren(el('span', 'ev-chip-ico', label.slice(0, cut)), el('span', 'ev-chip-txt', label.slice(cut + 1)));
  };
  const showModal = (d) => { if (!d.open) { if (typeof d.showModal === 'function') d.showModal(); else d.setAttribute('open', ''); } };
  const ddmm = (iso) => { const [, m, d] = iso.split('-'); return `${d}/${m}`; };

  (async () => {
    let event = { active: false };
    let staff = null;
    try {
      [event, staff] = await Promise.all([
        Novera.api('/api/event/challenge'),
        Novera.api('/api/auth/me').then((r) => r.user).catch(() => null),
      ]);
    } catch { /* fica como fechado */ }

    if (!event?.active) { $('cal-closed').hidden = false; return; }
    $('cal-open').hidden = false;
    const isAdmin = staff?.role === 'admin';
    const isStaff = isAdmin || staff?.role === 'teacher';
    // davi e profnovera conduzem as conversas extras: o servidor entrega as salas só para eles (os demais recebem 403).
    // A equipe também confere o texto das atividades surpresa antes do dia.
    const [hostLinks, staffSurprises] = isStaff ? await Promise.all([
      Novera.api('/api/event-admin/talks').then((r) => r.links).catch(() => null),
      Novera.api('/api/event-admin/surprises').then((r) => r.surprises).catch(() => null),
    ]) : [null, null];
    const start = event.eventDate;
    const dateOf = (n) => S.addDays(start, n - 1);

    S.mountZap(document.querySelector('.ev-cal-head .ev-title-main'));
    $('cal-period').textContent = `${S.formatPeriod(start, S.addDays(start, TOTAL - 1))} · 21 dias de imersão no inglês`;
    $('cal-count-label').textContent = `Começa em ${S.formatDay(start)}`;
    S.renderCountdown($('cal-count'), start, { onDone: () => { $('cal-count-wrap').hidden = true; } });

    const note = $('cal-note');
    const say = (text) => {
      note.textContent = text;
      note.classList.remove('is-pop');
      requestAnimationFrame(() => note.classList.add('is-pop'));
    };

    let me = null;
    let staffMode = false; // administrador/professor sem cadastro de aluno: vê tudo aberto, sem salvar

    // ---------- Calendário ----------
    const grid = $('cal-grid');
    const dayCells = [];
    const taskChips = new Map(); // dia → botão da atividade
    const cellOf = new Map();
    const sideChips = []; // encontro, surpresa e conversa extra: abrem só no próprio dia
    calendarCells(start).forEach((cell, idx) => {
      const li = el('li', cell.blank ? 'ev-cal-day is-blank' : 'ev-cal-day');
      li.style.setProperty('--i', idx);
      if (cell.blank) { li.setAttribute('aria-hidden', 'true'); grid.appendChild(li); return; }
      if (cell.n === 1) li.classList.add('is-first');
      if (cell.n === TOTAL) li.classList.add('is-last');
      const [, m, d] = cell.date.split('-');
      const head = el('div', 'ev-cal-day-head');
      const tag = cell.n ? `Day ${cell.n}` : 'Resultado';
      head.append(el('strong', 'ev-cal-day-num', String(Number(d))), el('span', 'ev-cal-day-tag', tag));
      // o nome do dia só aparece dentro do cartão quando a linha "Sunday … Saturday" do topo some (tablet em pé e celular)
      const week = el('span', 'ev-cal-day-week');
      week.append(el('span', 'ev-cal-wd', `${cell.weekday} · `), `${d}/${m}`);
      li.append(head, week);
      if (cell.result) {
        li.classList.add('is-result');
        const card = el('button', 'ev-cal-result', '🏆 Resultado do desafio 21 dias');
        card.type = 'button';
        card.addEventListener('click', () => say(`🏆 ${d}/${m}: o resultado do Desafio dos 21 dias sai aqui, com a pontuação de cada participante.`));
        li.appendChild(card);
      }
      const chips = el('div', 'ev-cal-chips');
      cell.plan.forEach((item) => {
        // encontro, surpresa e conversa extra: travados fora do próprio dia (ver paint e onSide)
        if (item.type === 'meet' || item.type === 'surprise' || item.type === 'talk') {
          const s = el('button', `ev-chip ev-chip-${item.type}`);
          setChip(s, item.label);
          s.type = 'button';
          s.addEventListener('click', () => onSide(item, cell));
          sideChips.push({ b: s, item, n: cell.n });
          chips.appendChild(s);
          return;
        }
        const b = el('button', `ev-chip ev-chip-${item.type === 'placement' ? 'placement' : item.type}`);
        setChip(b, item.label);
        b.type = 'button';
        b.addEventListener('click', () => onChip(item.type, cell));
        if (item.type === 'link' || item.type === 'placement') taskChips.set(cell.n, b);
        chips.appendChild(b);
      });
      if (cell.plan.length) li.appendChild(chips);
      grid.appendChild(li);
      dayCells.push(li);
      if (cell.n) cellOf.set(cell.n, li);
    });

    function onChip(type, cell) {
      if (staffMode) {
        if (type === 'placement') NoveraLevelTest.open({ onDone: (r) => say(`👀 Modo equipe: o teste deu ${r.code}. Nada foi salvo.`) });
        else NoveraActivity.open({ mode: 'daily', day: cell.n, dateLabel: ddmm(cell.date), preview: true });
        return;
      }
      if (!me) { openAuth(); return; }
      const st = chipState(me.days[cell.n]);
      if (st.action === 'locked') { say(`🔒 Day ${cell.n}: a atividade abre em ${ddmm(cell.date)}, no próprio dia.`); return; }
      if (st.action === 'none') {
        say(me.days[cell.n] === 'closed' ? `Day ${cell.n}: encerrado.` : `✔ Day ${cell.n}: atividade entregue. Bom trabalho!`);
        return;
      }
      if (st.action === 'extra') { openExtra(cell.n); return; }
      if (type === 'placement') {
        NoveraLevelTest.open({ onDone: savePlacement });
        return;
      }
      NoveraActivity.open({ mode: 'daily', day: cell.n, dateLabel: ddmm(cell.date), me, onChange: refresh });
    }

    // nome de cada selo nas mensagens
    const SIDE_NAME = { meet: 'o encontro de conversação', surprise: 'a atividade surpresa', talk: 'a conversa extra' };
    const SIDE_TODAY = {
      meet: '🗣️ Hoje tem encontro de conversação! O link chega no grupo do WhatsApp.',
      surprise: '😮 Hoje tem atividade surpresa! O desafio é revelado no grupo do WhatsApp.',
      talk: '🗣️ Hoje tem conversa extra! O link da sala chega no grupo do WhatsApp.',
    };

    // ---------- Atividade surpresa (1 no Day 7, 2 no Day 14, 3 no Day 18): o texto vem do servidor ----------
    const surpriseDialog = $('cal-surprise');
    $('cal-surprise-close').addEventListener('click', () => surpriseDialog.close());
    // **trecho** vira negrito (montado com textContent, sem HTML)
    const richText = (tag, cls, text) => {
      const node = el(tag, cls);
      text.split('**').forEach((part, i) => { if (part) node.append(i % 2 ? el('strong', null, part) : part); });
      return node;
    };
    function openSurprise(s, cell, preview) {
      $('cal-surprise-kicker').textContent = `😮 Atividade surpresa ${s.number} de ${SURPRISE_DAYS.length} · Day ${cell.n} · ${ddmm(cell.date)}`;
      $('cal-surprise-title').textContent = s.title;
      const body = $('cal-surprise-body');
      body.replaceChildren();
      if (preview) body.append(el('p', 'ev-act-tip', `👀 Modo equipe: abre para os alunos só em ${ddmm(cell.date)}.`));
      s.blocks.forEach((b) => {
        if (typeof b === 'string') { body.append(richText('p', 'ev-act-p', b)); return; }
        if (b.notice) { body.append(richText('p', 'ev-act-tip', `⚠️ ${b.notice}`)); return; }
        const ol = el('ol', 'ev-act-steps');
        b.steps.forEach((t) => ol.append(richText('li', null, t)));
        body.append(ol);
      });
      showModal(surpriseDialog);
    }

    function onSide(item, cell) {
      const what = SIDE_NAME[item.type];
      const hostUrl = item.type === 'talk' && hostLinks?.[cell.n];
      if (hostUrl) { window.open(hostUrl, '_blank', 'noopener'); return; }
      if (staffMode) {
        // a equipe confere o texto da surpresa antes do dia
        if (item.type === 'surprise' && staffSurprises?.[cell.n]) { openSurprise(staffSurprises[cell.n], cell, true); return; }
        say(`👀 Modo equipe: ${what} do Day ${cell.n} abre para os alunos só em ${ddmm(cell.date)}.`);
        return;
      }
      if (!me) { openAuth(); return; }
      const st = sideState(cell.n, me.today);
      if (st === 'locked') { say(`🔒 Day ${cell.n}: ${what} abre em ${ddmm(cell.date)}, no próprio dia.`); return; }
      if (st === 'closed') { say(`Day ${cell.n}: ${what} já passou.`); return; }
      // hoje: a conversa extra com sala abre o Google Meet em outra aba; a surpresa abre o texto do dia
      if (item.type === 'talk' && me.talkUrl) { window.open(me.talkUrl, '_blank', 'noopener'); return; }
      if (item.type === 'surprise' && me.surprise) { openSurprise(me.surprise, cell, false); return; }
      say(SIDE_TODAY[item.type]);
    }

    async function savePlacement(r) {
      try {
        await Novera.api('/api/event/p/days/1/level', { method: 'POST', body: { level: r.code, correct: r.correct, total: r.total } });
      } catch (e) { say(`⚠️ ${e.message}`); }
      await refresh();
      showLevel(true);
    }

    function paint() {
      const today = me?.today;
      cellOf.forEach((li, n) => {
        li.classList.toggle('is-past', Boolean(today) && n < today);
        li.classList.toggle('is-today', n === today);
        if (n === today) li.setAttribute('aria-current', 'date'); else li.removeAttribute('aria-current');
      });
      sideChips.forEach(({ b, item, n }) => {
        const host = item.type === 'talk' && Boolean(hostLinks?.[n]);
        const st = host ? 'host' : (staffMode ? 'staff' : sideState(n, today));
        b.classList.remove('is-now', 'is-locked', 'is-closed');
        if (st === 'locked') b.classList.add('is-locked');
        if (st === 'closed') b.classList.add('is-closed');
        if (st === 'today' || st === 'host') b.classList.add('is-now');
        const open = host || (st === 'today' && item.type === 'talk' && me?.talkUrl);
        setChip(b, st === 'locked' ? `🔒 ${item.label.replace(/^\S+\s/, '')}` : `${item.label}${open ? ' ↗' : ''}`);
        const reveal = item.type === 'surprise' && ((st === 'today' && me?.surprise) || (staffMode && staffSurprises?.[n]));
        b.title = open ? 'Entrar na sala do Google Meet' : (reveal ? 'Ver a atividade surpresa' : '');
      });
      taskChips.forEach((b, n) => {
        if (staffMode) {
          b.classList.remove('is-done', 'is-recovered', 'is-missed', 'is-closed', 'is-locked');
          b.classList.add('is-now');
          setChip(b, n === 1 ? '📝 Teste de nivelamento' : '👀 Ver atividade');
          return;
        }
        const st = chipState(me?.days?.[n]);
        b.classList.remove('is-now', 'is-done', 'is-recovered', 'is-missed', 'is-closed', 'is-locked');
        b.classList.add(st.cls);
        setChip(b, n === 1 && (st.action === 'open' || st.action === 'locked') ? '📝 Teste de nivelamento' : st.label);
      });
      const extras = me?.extras || [];
      $('cal-late-sub').textContent = extras.length ? `Você tem ${extras.length} ${extras.length === 1 ? 'dia' : 'dias'} para recuperar →` : 'Então faça a atividade extra →';
    }

    // ---------- Participante ----------
    async function refresh() {
      try { me = await Novera.api('/api/event/p/me'); } catch (e) { me = null; if (e.status !== 401) say(`⚠️ ${e.message}`); }
      // inscrição de quem não é aluno: espera a equipe liberar (o calendário continua travado)
      const waiting = me?.pending ? me : null;
      if (waiting) me = null;
      showWait(waiting);
      staffMode = !me && !waiting && isStaff;
      document.body.classList.toggle('ev-cal-locked', !me && !staffMode);
      $('cal-me').hidden = !me;
      $('cal-staff').hidden = !staffMode;
      if (staffMode) $('cal-staff-name').textContent = staff.name || staff.username || 'equipe';
      $('cal-me-logout').hidden = !me && !staffMode && !waiting;
      $('cal-login').hidden = Boolean(me) || staffMode || Boolean(waiting);
      // progresso "Day X de 21": só para quem entrou no evento
      const running = Boolean(me) && me.today >= 1 && me.today <= TOTAL;
      $('cal-progress').hidden = !running;
      if (me) {
        $('cal-me-name').textContent = me.name;
        $('cal-me-points').textContent = String(me.points).replace('.', ',');
        $('cal-me-today').hidden = running;
        $('cal-me-today').textContent = me.today < 1 ? '⏳ O desafio ainda não começou' : '🏁 Desafio encerrado';
      }
      if (running) {
        const left = TOTAL - me.today;
        $('cal-progress-day').textContent = `🔥 Day ${me.today} de ${TOTAL}`;
        $('cal-progress-left').textContent = left === 0 ? 'último dia!' : `faltam ${left} ${left === 1 ? 'dia' : 'dias'}`;
        requestAnimationFrame(() => $('cal-progress-fill').style.setProperty('width', `${Math.round((me.today / TOTAL) * 100)}%`));
      }
      paint();
      showLevel(false);
      loadRanking();
      showTerms(Boolean(me) && !me.termsAccepted);
      return me;
    }

    // ---------- Termos e condições: uma vez, no primeiro acesso depois da liberação ----------
    const terms = $('cal-terms');
    terms.addEventListener('cancel', (e) => e.preventDefault()); // não fecha no Esc: só com o aceite
    // o Chrome às vezes fecha no Esc mesmo assim: sem o aceite, a janela volta
    terms.addEventListener('close', () => { if (me && !me.termsAccepted) showModal(terms); });
    function showTerms(show) {
      if (!show) { if (terms.open) terms.close(); return; }
      $('cal-terms-error').textContent = '';
      showModal(terms);
    }
    $('cal-terms-accept').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      btn.disabled = true;
      try {
        await Novera.api('/api/event/p/terms', { method: 'POST', body: { accept: true } });
        me.termsAccepted = true;
        terms.close();
        say('✅ Termos aceitos. Bom desafio!');
      } catch (err) {
        $('cal-terms-error').textContent = `⚠️ ${err.message}`;
      } finally { btn.disabled = false; }
    });
    $('cal-terms-logout').addEventListener('click', async () => {
      await Novera.api('/api/event/p/logout', { method: 'POST' }).catch(() => {});
      me = null;
      terms.close();
      await refresh();
      openAuth();
    });

    // ---------- Aguardando a equipe liberar o acesso (inscrição de quem não é aluno) ----------
    const wait = $('cal-wait');
    $('cal-wait-zap').href = WHATSAPP_URL;
    wait.addEventListener('cancel', (e) => e.preventDefault()); // não fecha no Esc: o calendário só abre depois da liberação
    let waitTimer = null;
    function showWait(p) {
      if (!p) {
        if (wait.open) wait.close();
        clearInterval(waitTimer);
        waitTimer = null;
        return;
      }
      $('cal-wait-name').textContent = p.name ? `, ${p.name}` : '';
      if (auth.open) auth.close();
      showModal(wait);
      // confere sozinho de tempos em tempos: liberou, o calendário abre
      if (!waitTimer) {
        waitTimer = setInterval(async () => {
          if (document.hidden) return;
          await refresh();
          if (me) say(`🎉 Acesso liberado, ${me.name}! Bem-vindo ao Desafio dos 21 dias.`);
        }, 30 * 1000);
      }
    }

    /** Contagem regressiva na tela de espera e, no fim, abre o WhatsApp (voltando, a tela de espera continua). */
    function countdownToWhatsApp(seconds) {
      const box = $('cal-wait-go');
      const num = $('cal-wait-go-num');
      let left = seconds;
      const paint = () => {
        num.textContent = String(left);
        $('cal-wait-go-sec').textContent = String(left);
        num.classList.remove('is-tick');
        void num.offsetWidth; // reinicia a animação a cada número
        num.classList.add('is-tick');
      };
      box.hidden = false;
      paint();
      const timer = setInterval(() => {
        left -= 1;
        if (left > 0) { paint(); return; }
        clearInterval(timer);
        box.hidden = true;
        window.location.href = WHATSAPP_URL;
      }, 1000);
    }

    // ---------- Pontuação em destaque e ranking ao vivo (coluna da direita) ----------
    const RANK_EVERY_MS = 45 * 1000; // só com a aba aberta e visível
    let lastPoints = null;
    const pts = (v) => String(v).replace('.', ',');
    async function loadRanking() {
      const list = $('cal-rank-list');
      if (!me && !staffMode) {
        list.replaceChildren(el('li', 'ev-cal-rank-empty', '🔒 Entre no desafio para ver o ranking.'));
        $('cal-score').hidden = true;
        return;
      }
      let r;
      try { r = await Novera.api('/api/event/p/ranking'); } catch { return; }
      const row = (it) => {
        const li = el('li', it.me ? 'is-me' : '');
        const medal = ['🥇', '🥈', '🥉'][it.pos - 1];
        li.append(el('span', 'ev-cal-rank-pos', medal || `${it.pos}º`), el('span', 'ev-cal-rank-name', it.me ? `${it.name} (você)` : it.name), el('span', 'ev-cal-rank-pts', pts(it.points)));
        return li;
      };
      const items = r.top.map(row);
      if (r.me && !r.top.some((it) => it.me)) items.push(el('li', 'is-gap', '⋯'), row(r.me));
      list.replaceChildren(...(items.length ? items : [el('li', 'ev-cal-rank-empty', 'Ninguém pontuou ainda. Seja o primeiro! 🚀')]));
      $('cal-rank-foot').textContent = `${r.total} ${r.total === 1 ? 'participante' : 'participantes'} · atualiza sozinho. Bora subir! 🚀`;
      const score = $('cal-score');
      score.hidden = !r.me;
      if (r.me) {
        $('cal-score-points').textContent = pts(r.me.points);
        $('cal-score-pos').textContent = r.me.points > 0 ? `🏅 Você está em ${r.me.pos}º lugar de ${r.total}` : 'Faça a atividade de hoje e entre no ranking!';
        if (lastPoints !== null && r.me.points > lastPoints) { score.classList.remove('is-bump'); void score.offsetWidth; score.classList.add('is-bump'); }
        lastPoints = r.me.points;
      }
    }
    setInterval(() => { if (!document.hidden) loadRanking(); }, RANK_EVERY_MS);
    document.addEventListener('visibilitychange', () => { if (!document.hidden) loadRanking(); });

    // ---------- Nível do teste de nivelamento: em destaque acima do calendário ----------
    function showLevel(fresh) {
      const box = $('cal-level');
      const lv = NoveraLevelTest.LEVELS.findIndex((l) => l.code === me?.level);
      if (lv < 0) { box.hidden = true; return; }
      const r = NoveraLevelTest.LEVELS[lv];
      box.replaceChildren();
      const badge = el('div', 'ev-cal-level-badge');
      const main = el('span', 'ev-title-main');
      main.appendChild(el('span', 'ev-21', r.code));
      badge.appendChild(main);
      S.mountZap(main);
      const info = el('div', 'ev-cal-level-info');
      info.append(
        el('span', 'ev-cal-level-label', '🎯 Seu nível de inglês'),
        el('strong', 'ev-cal-level-name', `${r.code} · ${r.name}`),
        el('span', 'ev-cal-level-desc', `${r.pt} As atividades abrem na faixa ${me.tierLabels[me.tier]}.`),
      );
      const scale = el('ol', 'ev-lt-scale');
      scale.setAttribute('aria-label', 'Escala de níveis do A1 ao C1');
      NoveraLevelTest.LEVELS.forEach((l, i) => {
        const li = el('li', i === lv ? 'is-on' : (i < lv ? 'is-below' : ''), l.code);
        if (i === lv) li.setAttribute('aria-current', 'step');
        scale.appendChild(li);
      });
      info.appendChild(scale);
      box.append(badge, info);
      box.hidden = false;
      box.classList.toggle('is-new', Boolean(fresh));
      if (fresh) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }

    // ---------- Cadastro e entrada (tela flutuante) ----------
    const auth = $('cal-auth');
    let mode = 'new';
    const setMode = (m) => {
      mode = m;
      $('cal-auth-tab-new').classList.toggle('is-on', m === 'new');
      $('cal-auth-tab-old').classList.toggle('is-on', m === 'old');
      $('cal-auth-tab-new').setAttribute('aria-selected', String(m === 'new'));
      $('cal-auth-tab-old').setAttribute('aria-selected', String(m === 'old'));
      auth.classList.toggle('is-login', m === 'old');
      $('cal-auth-pass').autocomplete = m === 'new' ? 'new-password' : 'current-password';
      $('cal-auth-name-label').textContent = m === 'new' ? 'Seu nome' : 'Usuário ou e-mail da plataforma (ou o nome do desafio)';
      $('cal-auth-name').placeholder = m === 'new' ? 'Ex.: Maria Souza' : 'Ex.: maria.souza';
      $('cal-auth-name').autocomplete = m === 'new' ? 'name' : 'username';
      $('cal-auth-submit').textContent = m === 'new' ? '🎟️ Garantir meu passaporte' : 'Entrar no desafio →';
      $('cal-auth-error').textContent = '';
    };
    $('cal-auth-tab-new').addEventListener('click', () => setMode('new'));
    $('cal-auth-tab-old').addEventListener('click', () => setMode('old'));
    $('cal-auth-close').addEventListener('click', () => auth.close());
    $('cal-login').addEventListener('click', () => openAuth());

    const checks = $('cal-auth-checks');
    const paintChecks = () => {
      const pw = $('cal-auth-pass').value;
      const res = PasswordPolicy.check(pw, { name: $('cal-auth-name').value });
      const list = [{ label: 'Pelo menos 8 caracteres', ok: pw.length >= 8 }, ...res.checks,
        { label: 'As duas senhas iguais', ok: pw.length > 0 && pw === $('cal-auth-pass2').value }];
      checks.replaceChildren(...list.map((c) => el('li', c.ok ? 'is-ok' : '', `${c.ok ? '✔' : '•'} ${c.label}`)));
      return list.every((c) => c.ok);
    };
    ['cal-auth-pass', 'cal-auth-pass2', 'cal-auth-name'].forEach((id) => $(id).addEventListener('input', () => { if (mode === 'new') paintChecks(); }));
    paintChecks();

    function openAuth() {
      $('cal-auth-staff').hidden = !isStaff;
      showModal(auth);
      setTimeout(() => $('cal-auth-name').focus(), 50);
    }

    $('cal-auth-form').addEventListener('submit', async (e) => {
      e.preventDefault();
      const errBox = $('cal-auth-error');
      errBox.textContent = '';
      const name = $('cal-auth-name').value.trim();
      const password = $('cal-auth-pass').value;
      if (!name || !password) { errBox.textContent = 'Preencha o nome e a senha.'; return; }
      if (mode === 'new') {
        if (!paintChecks()) { errBox.textContent = 'A senha ainda não cumpre todos os itens da lista.'; return; }
        if (!$('cal-auth-consent').checked) { errBox.textContent = 'Marque a caixa de confirmação para continuar.'; return; }
      }
      const btn = $('cal-auth-submit');
      btn.disabled = true;
      try {
        const r = await Novera.api(mode === 'new' ? '/api/event/p/register' : '/api/event/p/login', {
          method: 'POST',
          body: mode === 'new' ? { name, password, confirm: $('cal-auth-pass2').value, consent: true } : { name, password },
        });
        // login da equipe (administrador ou professor): vai para o painel do evento
        if (r?.staff) { window.location.href = r.redirect || '/desafio-painel'; return; }
        $('cal-auth-form').reset();
        paintChecks();
        const registered = mode === 'new';
        await refresh();
        if (me) { auth.close(); say(`👋 Bem-vindo de volta, ${me.name}!`); }
        // inscrição nova: tela de "aguardando confirmação" com contagem 5…1 e segue para o WhatsApp da Novera com a mensagem pronta
        if (registered) countdownToWhatsApp(5);
      } catch (err) {
        errBox.textContent = err.message;
        if (err.code === 'NAME_TAKEN') setTimeout(() => setMode('old'), 1800);
      } finally {
        btn.disabled = false;
      }
    });

    // na espera o botão "Sair" do topo fica atrás da janela: este link sai da inscrição e volta ao cadastro
    $('cal-wait-other').addEventListener('click', async () => {
      await Novera.api('/api/event/p/logout', { method: 'POST' }).catch(() => {});
      await refresh();
      openAuth();
    });

    $('cal-me-logout').addEventListener('click', async () => {
      if (staffMode) {
        // equipe: sai da conta da plataforma e a página volta a pedir o passaporte
        await Novera.api('/api/auth/logout', { method: 'POST' }).catch(() => {});
        window.location.reload();
        return;
      }
      await Novera.api('/api/event/p/logout', { method: 'POST' }).catch(() => {});
      await refresh();
      openAuth();
    });

    // ---------- Atividade (janela) ----------
    const act = $('cal-act');
    $('cal-act-close').addEventListener('click', () => act.close());
    act.addEventListener('close', () => NoveraActivity.close());

    // ---------- Recuperar pontos: atividades extras ----------
    const extrasDialog = $('cal-extras');
    $('cal-extras-close').addEventListener('click', () => extrasDialog.close());
    function openExtra(n) {
      if (extrasDialog.open) extrasDialog.close();
      NoveraActivity.open({ mode: 'extra', day: n, dateLabel: ddmm(dateOf(n)), me, onChange: refresh, preview: staffMode });
    }
    $('cal-late').addEventListener('click', () => {
      const list = $('cal-extras-list');
      list.replaceChildren();
      if (staffMode) {
        // equipe: todas as atividades extras, para conferir
        TASK_DAYS.filter((n) => n !== 1).forEach((n) => {
          const li = el('li');
          const b = el('button', 'ev-extras-btn', `👀 Extra · Day ${n} · ${ddmm(dateOf(n))}`);
          b.type = 'button';
          b.addEventListener('click', () => openExtra(n));
          li.appendChild(b);
          list.appendChild(li);
        });
        showModal(extrasDialog);
        return;
      }
      if (!me) { openAuth(); return; }
      if (!me.extras.length) {
        list.appendChild(el('li', 'ev-extras-empty', me.today < 2 ? 'Assim que um dia passar sem entrega, a atividade extra dele aparece aqui.' : '🎉 Nenhum dia para recuperar. Continue assim!'));
      }
      me.extras.forEach((n) => {
        const li = el('li');
        const b = el('button', 'ev-extras-btn', `⏰ Recuperar Day ${n} · ${ddmm(dateOf(n))}`);
        b.type = 'button';
        b.addEventListener('click', () => openExtra(n));
        li.appendChild(b);
        list.appendChild(li);
      });
      showModal(extrasDialog);
    });

    // ---------- Raios: de vez em quando um raio branco desce e dá um choque num dia ----------
    const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    setTimeout(() => grid.classList.add('is-in'), 1700); // entrada dos dias já terminou
    if (!calm && dayCells.length) {
      const strike = () => {
        if (document.hidden) return;
        const target = dayCells[Math.floor(Math.random() * dayCells.length)];
        S.mountZap(target);
        target.classList.remove('is-struck');
        void target.offsetWidth; // reinicia a animação
        target.classList.add('is-struck');
        setTimeout(() => target.classList.remove('is-struck'), 1300);
      };
      setTimeout(() => { strike(); setInterval(strike, 2100); }, 1900);
    }

    // ---------- Vídeo de boas-vindas ----------
    const dialog = $('cal-video');
    const player = $('cal-video-player');
    let hasVideo = Boolean(event.hasVideo);
    const showVideo = () => {
      player.hidden = !hasVideo;
      $('cal-video-empty').hidden = hasVideo;
      $('cal-upload-remove').hidden = !hasVideo;
      if (hasVideo && !player.getAttribute('src')) player.src = `/api/event/challenge/video?v=${Date.now()}`;
      if (!hasVideo) { player.removeAttribute('src'); player.load(); }
    };
    function openVideo() {
      showVideo();
      showModal(dialog);
    }
    $('cal-start').addEventListener('click', openVideo);
    $('cal-video-close').addEventListener('click', () => { player.pause(); dialog.close(); });
    dialog.addEventListener('close', () => player.pause());

    // ---------- Começa: quem não tem cadastro vê a tela flutuante ----------
    await refresh();
    if (!me && !staffMode && !wait.open) openAuth();

    if (!isAdmin) return;
    const form = $('cal-upload');
    const status = $('cal-upload-status');
    form.hidden = false;

    const sendFile = (upload, file) => new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open(upload.method || 'PUT', upload.url);
      Object.entries(upload.headers || {}).forEach(([k, v]) => xhr.setRequestHeader(k, v));
      xhr.upload.onprogress = (e) => { if (e.lengthComputable) status.textContent = `Enviando… ${Math.round((e.loaded / e.total) * 100)}%`; };
      xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`O envio falhou (erro ${xhr.status}).`)));
      xhr.onerror = () => reject(new Error('O envio falhou. Confira a internet e tente de novo.'));
      xhr.send(file);
    });

    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      const file = $('cal-upload-file').files[0];
      if (!file) { status.textContent = 'Escolha um vídeo primeiro.'; return; }
      $('cal-upload-send').disabled = true;
      status.textContent = 'Preparando o envio…';
      try {
        const { objectPath, upload } = await Novera.api('/api/admin/challenge/video/upload', { method: 'POST', body: { fileName: file.name, size: file.size } });
        await sendFile(upload, file);
        status.textContent = 'Salvando…';
        await Novera.api('/api/admin/challenge/video', { method: 'POST', body: { objectPath, originalName: file.name } });
        hasVideo = true;
        player.removeAttribute('src');
        form.reset();
        showVideo();
        status.textContent = '✅ Vídeo enviado. Ele já aparece no botão "Iniciar o evento".';
      } catch (err) {
        status.textContent = `⚠️ ${err.message}`;
      } finally {
        $('cal-upload-send').disabled = false;
      }
    });

    $('cal-upload-remove').addEventListener('click', async () => {
      try {
        await Novera.api('/api/admin/challenge/video', { method: 'DELETE' });
        hasVideo = false;
        showVideo();
        status.textContent = 'Vídeo removido.';
      } catch (err) {
        status.textContent = `⚠️ ${err.message}`;
      }
    });
  })();
}(typeof window !== 'undefined' ? window : globalThis));
