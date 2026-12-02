/* Calendário do Desafio dos 21 dias (tela de teste aberta por "Garantir meu passaporte").
   Domingo antes do início: vídeo de boas-vindas (o administrador envia por aqui).
   Dia 1: teste de nivelamento. Dias 2 a 21: atividade do dia, atividades surpresa (dias 7, 14 e 18) e
   encontros de conversação às 10h (dias 6 e 13). 05/02 (25 dias depois do início): resultado do desafio.
   Os links das atividades ainda não existem: os botões só avisam. */
(function (root) {
  'use strict';

  const S = typeof module !== 'undefined' && module.exports ? require('./home-split') : root.NoveraSplit;
  const TOTAL = 21;
  const MEET_DAYS = [6, 13];
  const SURPRISE_DAYS = [7, 14, 18];
  const RESULT_OFFSET = 25; // 11/01 + 25 dias = 05/02
  const POINTS = { link: '1 ponto', surprise: '2 pontos', meet: '3 pontos' };
  const WEEKDAYS_EN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

  /** O que acontece no dia n (1 a 21) do desafio. */
  function dayPlan(n) {
    if (n === 1) return [{ type: 'placement', label: '📝 Teste de nivelamento' }];
    if (n === TOTAL) return [];
    if (MEET_DAYS.includes(n)) return [{ type: 'meet', label: '🗣️ Encontro 10h' }];
    const items = [{ type: 'link', label: '🔗 Atividade' }];
    if (SURPRISE_DAYS.includes(n)) items.push({ type: 'surprise', label: '😮 Surpresa' });
    return items;
  }

  /**
   * Células do calendário (semana começando no domingo, dias da semana em inglês):
   * o domingo antes do início traz o vídeo de boas-vindas, depois os 21 dias e, 25 dias depois do início,
   * o card do resultado. As outras casas ficam vazias.
   */
  function calendarCells(start) {
    const cells = [];
    const lead = S.weekdayIndex(start);
    const resultDate = S.addDays(start, RESULT_OFFSET);
    const info = (date) => ({ date, weekday: WEEKDAYS_EN[S.weekdayIndex(date)] });
    for (let i = lead; i > 0; i -= 1) {
      const date = S.addDays(start, -i);
      cells.push(i === 1 && S.weekdayIndex(date) === 0
        ? { ...info(date), welcome: true, plan: [{ type: 'video', label: '🎬 Assistir vídeo' }] }
        : { blank: true });
    }
    for (let i = 0; i < TOTAL; i += 1) cells.push({ ...info(S.addDays(start, i)), n: i + 1, plan: dayPlan(i + 1) });
    for (let i = TOTAL; i <= RESULT_OFFSET; i += 1) {
      const date = S.addDays(start, i);
      cells.push(date === resultDate ? { ...info(date), result: true, plan: [] } : { blank: true });
    }
    while (cells.length % 7) cells.push({ blank: true });
    return cells;
  }

  const logic = { TOTAL, MEET_DAYS, SURPRISE_DAYS, RESULT_OFFSET, POINTS, WEEKDAYS_EN, dayPlan, calendarCells };
  if (typeof module !== 'undefined' && module.exports) { module.exports = logic; return; }

  // ---------------------------------------------------------------- navegador
  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  const MESSAGES = {
    link: (n) => `🔗 Dia ${n}: o link da atividade aparece aqui no dia, das 07h00 às 23h59. Vale ${POINTS.link} (atrasada vale 0,5).`,
    surprise: (n) => `😮 Dia ${n}: a atividade surpresa é revelada no grupo do WhatsApp, com prazo reduzido. Vale ${POINTS.surprise}.`,
    meet: (n) => `🗣️ Dia ${n}: encontro oficial de conversação às 10h. O link aparece aqui no dia. Vale ${POINTS.meet}.`,
  };

  (async () => {
    let event = { active: false };
    let me = null;
    try {
      [event, me] = await Promise.all([
        Novera.api('/api/event/challenge'),
        Novera.api('/api/auth/me').catch(() => null),
      ]);
    } catch { /* fica como fechado */ }

    if (!event?.active) { $('cal-closed').hidden = false; return; }
    $('cal-open').hidden = false;
    const isAdmin = me?.user?.role === 'admin';
    const start = event.eventDate;
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());

    S.mountZap(document.querySelector('.ev-cal-head .ev-title-main'));
    $('cal-period').textContent = `${S.formatPeriod(start, S.addDays(start, TOTAL - 1))} · 21 dias de imersão no inglês`;
    $('cal-count-label').textContent = `Começa em ${S.formatDay(start)}`;
    S.renderCountdown($('cal-count'), start, { onDone: () => { $('cal-count-wrap').hidden = true; } });

    // ---------- Calendário ----------
    const note = $('cal-note');
    const say = (text) => {
      note.textContent = text;
      note.classList.remove('is-pop');
      requestAnimationFrame(() => note.classList.add('is-pop'));
    };
    const grid = $('cal-grid');
    const dayCells = [];
    calendarCells(start).forEach((cell, idx) => {
      const li = el('li', cell.blank ? 'ev-cal-day is-blank' : 'ev-cal-day');
      li.style.setProperty('--i', idx);
      if (cell.blank) { li.setAttribute('aria-hidden', 'true'); grid.appendChild(li); return; }
      if (cell.date < today) li.classList.add('is-past');
      if (cell.date === today) { li.classList.add('is-today'); li.setAttribute('aria-current', 'date'); }
      if (cell.n === 1) li.classList.add('is-first');
      if (cell.n === TOTAL) li.classList.add('is-last');
      if (cell.welcome) li.classList.add('is-welcome');
      const [, m, d] = cell.date.split('-');
      const head = el('div', 'ev-cal-day-head');
      const tag = cell.n ? `Dia ${cell.n}` : (cell.welcome ? 'Welcome' : 'Resultado');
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
        const b = el('button', `ev-chip ev-chip-${item.type}`, item.label);
        b.type = 'button';
        b.addEventListener('click', () => {
          if (item.type === 'video') openVideo();
          else if (item.type === 'placement') NoveraLevelTest.open({ onDone: () => showLevel(true) });
          else say(MESSAGES[item.type](cell.n));
        });
        chips.appendChild(b);
      });
      if (cell.plan.length) li.appendChild(chips);
      grid.appendChild(li);
      dayCells.push(li);
    });

    // ---------- Nível validado no teste de nivelamento: em destaque acima do calendário ----------
    function showLevel(fresh) {
      const r = NoveraLevelTest.saved();
      const box = $('cal-level');
      if (!r) { box.hidden = true; return; }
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
        el('span', 'ev-cal-level-desc', r.pt),
      );
      const scale = el('ol', 'ev-lt-scale');
      scale.setAttribute('aria-label', 'Escala de níveis do A1 ao C1');
      NoveraLevelTest.LEVELS.forEach((lv, i) => {
        const li = el('li', i === r.index ? 'is-on' : (i < r.index ? 'is-below' : ''), lv.code);
        if (i === r.index) li.setAttribute('aria-current', 'step');
        scale.appendChild(li);
      });
      info.appendChild(scale);
      const again = el('button', 'ev-cal-level-again', '↻ Refazer teste');
      again.type = 'button';
      again.addEventListener('click', () => NoveraLevelTest.open({ onDone: () => showLevel(true) }));
      box.append(badge, info, again);
      box.hidden = false;
      box.classList.toggle('is-new', Boolean(fresh));
      if (fresh) box.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
    showLevel(false);

    $('cal-late').addEventListener('click', () => say('⏰ A atividade extra para recuperar pontos aparece aqui durante o desafio.'));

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

    // ---------- Vídeo do 1º dia ----------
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
      if (typeof dialog.showModal === 'function') dialog.showModal(); else dialog.setAttribute('open', '');
    }
    $('cal-video-close').addEventListener('click', () => { player.pause(); dialog.close(); });
    dialog.addEventListener('close', () => player.pause());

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
        status.textContent = '✅ Vídeo enviado. Ele já aparece no domingo antes do início do desafio.';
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
