/* Página do Desafio dos 21 dias: cronômetro até o início, regras e calendário (dias da semana em inglês).
   "Garantir meu passaporte" abre o WhatsApp da Novera com a mensagem pronta. */
(async () => {
  const $ = (id) => document.getElementById(id);
  const S = NoveraSplit;
  let event = { active: false };
  try { event = await Novera.api('/api/event/challenge'); } catch { /* fica como fechado */ }

  if (!event.active) {
    $('ev-closed').hidden = false;
    return;
  }

  $('ev-open').hidden = false;
  S.mountZap(document.querySelector('.ev-hero .ev-title-main'));

  const start = event.eventDate;
  const TOTAL = 21;
  const end = S.addDays(start, TOTAL - 1);
  const startLabel = S.formatDay(start);

  // ---------- Cronômetro até o início (00h de Brasília) e, depois, o progresso ----------
  $('ev-count-label').textContent = `O desafio começa em ${startLabel}`;
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date());
  const dayN = Math.round((Date.parse(`${today}T00:00:00Z`) - Date.parse(`${start}T00:00:00Z`)) / 86400000) + 1;

  function showStarted() {
    $('ev-count-wrap').hidden = true;
    $('ev-final-count-wrap').hidden = true;
    const n = Math.max(1, dayN);
    $('ev-progress').hidden = false;
    if (n > TOTAL) {
      $('ev-progress-day').textContent = '🏁 Desafio concluído';
      $('ev-progress-left').textContent = '';
      $('ev-progress-fill').style.setProperty('width', '100%');
      return;
    }
    $('ev-progress-day').textContent = `🔥 Dia ${n} de ${TOTAL}`;
    const left = TOTAL - n;
    $('ev-progress-left').textContent = left === 0 ? 'último dia!' : `faltam ${left} ${left === 1 ? 'dia' : 'dias'}`;
    requestAnimationFrame(() => setTimeout(() => $('ev-progress-fill').style.setProperty('width', `${Math.round((n / TOTAL) * 100)}%`), 150));
  }
  S.renderCountdown($('ev-count'), start, { onDone: showStarted });
  S.renderCountdown($('ev-final-count'), start);

  // ---------- Faixa de avisos (duas cópias iguais para girar sem emenda) ----------
  const phrases = [
    '⚡ Corre, são vagas limitadas',
    '🎟️ Garanta seu passaporte',
    `📅 Começa em ${startLabel}`,
    '🚀 21 dias de imersão no inglês',
    '🔥 Não fique de fora do evento mais esperado',
    '💜 Quem entra agora começa na frente',
  ];
  const ticker = $('ev-ticker');
  for (let copy = 0; copy < 2; copy += 1) {
    const group = document.createElement('div');
    group.className = 'ev-ticker-group';
    phrases.forEach((p) => { const s = document.createElement('span'); s.textContent = p; group.appendChild(s); });
    ticker.appendChild(group);
  }

  // ---------- Regras ----------
  const list = $('ev-rules');
  (event.rules || []).forEach((rule) => {
    const li = document.createElement('li');
    li.textContent = rule;
    list.appendChild(li);
  });

  // ---------- Calendário: os 21 dias a partir do início do evento ----------
  $('ev-journey-sub').textContent = `${S.formatPeriod(start, end)} · um dia de cada vez.`;
  const journey = $('ev-journey');
  const fmt = new Intl.DateTimeFormat('pt-BR', { timeZone: 'UTC', day: '2-digit', month: '2-digit' });
  for (let i = 0; i < TOTAL; i += 1) {
    const n = i + 1;
    const li = document.createElement('li');
    li.className = `ev-day${n < dayN ? ' is-past' : ''}${n === dayN ? ' is-today' : ''}`;
    const label = document.createElement('strong');
    label.textContent = n === TOTAL ? 'Dia 21 🏁' : `Dia ${n}`;
    const iso = S.addDays(start, i);
    const week = document.createElement('em');
    week.className = 'ev-day-week';
    week.textContent = S.weekday(iso);
    const date = document.createElement('span');
    date.textContent = fmt.format(new Date(Date.parse(`${iso}T00:00:00Z`)));
    li.append(label, week, date);
    if (n === dayN) li.setAttribute('aria-current', 'date');
    journey.appendChild(li);
  }
  // "Garantir meu passaporte": no site são links diretos para o WhatsApp (no próprio HTML);
  // no ambiente de teste (localhost) levam à segunda tela, o calendário.
  const go = S.passportTarget(window.location.hostname);
  if (!go.newTab) {
    ['ev-apply-hero', 'ev-apply-final'].forEach((id) => {
      const a = $(id);
      a.href = go.url;
      a.removeAttribute('target');
      a.removeAttribute('rel');
    });
  }
})();
