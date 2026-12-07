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

  // ---------- Cronômetro até o início (00h de Brasília) ----------
  // O "Dia X de 21" não aparece aqui: só no calendário, para quem já entrou no evento.
  $('ev-count-label').textContent = `O desafio começa em ${startLabel}`;

  function showStarted() {
    $('ev-count').hidden = true;
    $('ev-final-count-wrap').hidden = true;
    $('ev-count-label').textContent = '🔥 O desafio já começou! Entre para ver o seu dia.';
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
    li.className = 'ev-day';
    const label = document.createElement('strong');
    label.textContent = n === TOTAL ? 'Dia 21 🏁' : `Dia ${n}`;
    const iso = S.addDays(start, i);
    const week = document.createElement('em');
    week.className = 'ev-day-week';
    week.textContent = S.weekday(iso);
    const date = document.createElement('span');
    date.textContent = fmt.format(new Date(Date.parse(`${iso}T00:00:00Z`)));
    li.append(label, week, date);
    journey.appendChild(li);
  }
  // "Garantir meu passaporte" são links diretos para o calendário do desafio (no próprio HTML).
})();
