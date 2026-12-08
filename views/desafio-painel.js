/* Painel do Desafio dos 21 dias (administrador e professores): quantas pessoas se inscreveram,
   o progresso de cada uma e as entregas (respostas, textos e áudios) para avaliar. */
(async () => {
  'use strict';

  const $ = (id) => document.getElementById(id);
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const date = (v) => (v ? new Date(v).toLocaleString('pt-BR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }) : '—');
  const pts = (n) => String(n).replace('.', ',');

  const me = (await Novera.api('/api/auth/me').catch(() => ({ user: null }))).user;
  const isAdmin = me?.role === 'admin';
  $('pn-admin-link').hidden = !isAdmin;

  let summary = null;

  function stat(label, value, hint) {
    const box = el('div', 'ev-panel-stat');
    box.append(el('strong', null, value), el('span', null, label));
    if (hint) box.appendChild(el('em', null, hint));
    return box;
  }

  async function loadSummary() {
    summary = await Novera.api('/api/event-admin/summary');
    const s = summary;
    const avg = s.total ? (s.participants.reduce((a, p) => a + p.points, 0) / s.total).toFixed(1) : '0';
    const todayLabel = !s.active ? 'Desafio desligado' : (s.today < 1 ? `Começa em ${1 - s.today} dia(s)` : (s.today > 21 ? 'Encerrado' : `Dia ${s.today} de 21`));
    $('pn-stats').replaceChildren(
      stat('pessoas inscritas', String(s.total)),
      stat('hoje', todayLabel),
      stat('entregas aguardando avaliação', String(s.pendingReviews)),
      ...(s.canApprove ? [stat('aguardando aprovação', String(s.pendingApprovals))] : []),
      stat('média de pontos', pts(avg)),
    );

    const body = $('pn-people');
    body.replaceChildren();
    $('pn-people-empty').hidden = s.participants.length > 0;
    const personSel = $('pn-person');
    const current = personSel.value;
    personSel.replaceChildren(new Option('Todos os participantes', ''));
    s.participants.forEach((p) => {
      personSel.appendChild(new Option(p.name, String(p.id)));
      const tr = el('tr');
      const progress = el('td');
      const bar = el('span', 'ev-panel-bar');
      const fill = el('span', 'ev-panel-bar-fill');
      fill.style.setProperty('width', `${Math.round((p.dailyDone / s.taskDays) * 100)}%`);
      bar.appendChild(fill);
      progress.append(bar, el('span', 'ev-panel-bar-text', `${p.dailyDone}/${s.taskDays}`));
      const actions = el('td', 'ev-panel-actions');
      const see = el('button', 'ev-panel-btn', 'Ver entregas');
      see.type = 'button';
      see.addEventListener('click', () => { personSel.value = String(p.id); $('pn-pending').checked = false; loadSubs(); $('pn-subs').scrollIntoView({ behavior: 'smooth' }); });
      actions.appendChild(see);
      if (isAdmin) {
        const del = el('button', 'ev-panel-btn ev-panel-btn-danger', 'Apagar');
        del.type = 'button';
        del.addEventListener('click', async () => {
          if (!window.confirm(`Apagar ${p.name} e todas as entregas e gravações? Isso não pode ser desfeito.`)) return;
          try { await Novera.api(`/api/event-admin/participants/${p.id}`, { method: 'DELETE' }); await refresh(); } catch (e) { window.alert(e.message); }
        });
        actions.appendChild(del);
      }
      tr.append(el('td', 'ev-panel-name', p.name), el('td', null, p.level || '—'), el('td', 'ev-panel-pts', pts(p.points)), progress,
        el('td', null, String(p.extraDone)), el('td', null, date(p.createdAt)), el('td', null, date(p.lastAt)), actions);
      body.appendChild(tr);
    });
    personSel.value = current;
  }

  for (let d = 1; d <= 20; d += 1) $('pn-day').appendChild(new Option(`Dia ${d}`, String(d)));

  function subCard(s) {
    const card = el('article', `ev-panel-sub${s.reviewed ? ' is-reviewed' : ''}`);
    const head = el('div', 'ev-panel-sub-head');
    head.append(
      el('strong', null, s.participant),
      el('span', 'ev-panel-tag', s.kind === 'extra' ? `Recupera o dia ${s.day}` : `Dia ${s.day}`),
      el('span', 'ev-panel-sub-title', s.title),
      el('span', 'ev-panel-muted', `${s.tierLabel} · ${date(s.at)} · +${pts(s.points)}`),
    );
    card.appendChild(head);
    if (s.score) card.appendChild(el('p', 'ev-panel-score', `Acertos: ${s.score.correct} de ${s.score.total} (${Math.round((s.score.correct / s.score.total) * 100)}%)`));
    if (s.answer?.level) card.appendChild(el('p', 'ev-panel-score', `Nível no teste: ${s.answer.level}`));
    if (s.answer?.text) card.appendChild(el('blockquote', 'ev-act-quote', s.answer.text));
    (s.answer?.open || []).forEach((t) => card.appendChild(el('blockquote', 'ev-act-quote', t)));
    (s.answer?.sentences || []).forEach((t, i) => card.appendChild(el('p', 'ev-panel-muted', `Frase ${i + 1}: ${t}`)));
    if (s.hasAudio) {
      const a = el('audio', 'ev-act-rec-audio');
      a.controls = true;
      a.preload = 'none';
      a.src = `/api/event-admin/submissions/${s.id}/audio`;
      card.appendChild(a);
    }
    const form = el('form', 'ev-panel-review');
    const ta = el('textarea');
    ta.rows = 2;
    ta.maxLength = 2000;
    ta.placeholder = 'Avaliação para o participante (pronúncia, gramática, pontos fortes, o que melhorar)…';
    ta.value = s.feedback || '';
    const save = el('button', 'ev-panel-btn ev-panel-btn-main', s.reviewed ? 'Atualizar avaliação' : 'Salvar avaliação');
    save.type = 'submit';
    const msg = el('span', 'ev-panel-muted', s.reviewed ? `Avaliado${s.reviewer ? ` por ${s.reviewer}` : ''}` : '');
    form.append(ta, save, msg);
    form.addEventListener('submit', async (e) => {
      e.preventDefault();
      save.disabled = true;
      try {
        await Novera.api(`/api/event-admin/submissions/${s.id}`, { method: 'PATCH', body: { feedback: ta.value } });
        msg.textContent = '✅ Avaliação salva. O participante já vê na atividade.';
        card.classList.add('is-reviewed');
        save.textContent = 'Atualizar avaliação';
        loadSummary();
      } catch (err) { msg.textContent = `⚠️ ${err.message}`; } finally { save.disabled = false; }
    });
    card.appendChild(form);
    return card;
  }

  async function loadSubs() {
    const q = new URLSearchParams();
    if ($('pn-pending').checked) q.set('pending', '1');
    if ($('pn-day').value) q.set('day', $('pn-day').value);
    if ($('pn-person').value) q.set('participant', $('pn-person').value);
    const list = await Novera.api(`/api/event-admin/submissions?${q}`);
    $('pn-subs').replaceChildren(...list.map(subCard));
    $('pn-subs-empty').hidden = list.length > 0;
  }

  // ---------- Liberar acessos (só o login do davi): quem pagou pelo WhatsApp entra no evento ----------
  async function loadApprovals() {
    const box = $('pn-approve');
    box.hidden = !summary?.canApprove;
    if (box.hidden) return;
    const list = await Novera.api('/api/event-admin/approvals');
    $('pn-approve-count').textContent = String(list.length);
    $('pn-approve-empty').hidden = list.length > 0;
    $('pn-approve-list').replaceChildren(...list.map((p) => {
      const li = el('li', 'ev-panel-approve-item');
      const info = el('span', 'ev-panel-approve-info');
      info.append(el('strong', null, p.name), el('span', 'ev-panel-muted', `Inscrição: ${date(p.createdAt)}`));
      const ok = el('button', 'ev-panel-btn ev-panel-btn-main', '✅ Aprovar inscrição');
      ok.type = 'button';
      ok.addEventListener('click', async () => {
        ok.disabled = true;
        try { await Novera.api(`/api/event-admin/approvals/${p.id}`, { method: 'POST' }); await refresh(); } catch (e) { window.alert(e.message); ok.disabled = false; }
      });
      const no = el('button', 'ev-panel-btn ev-panel-btn-danger', 'Recusar');
      no.type = 'button';
      no.addEventListener('click', async () => {
        if (!window.confirm(`Recusar e apagar a inscrição de ${p.name}? Isso não pode ser desfeito.`)) return;
        try { await Novera.api(`/api/event-admin/approvals/${p.id}`, { method: 'DELETE' }); await refresh(); } catch (e) { window.alert(e.message); }
      });
      const actions = el('span', 'ev-panel-actions');
      actions.append(ok, no);
      li.append(info, actions);
      return li;
    }));
  }

  async function refresh() { await loadSummary(); await loadApprovals(); await loadSubs(); }
  ['pn-pending', 'pn-day', 'pn-person'].forEach((id) => $(id).addEventListener('change', loadSubs));
  try { await refresh(); } catch (e) { $('pn-stats').replaceChildren(el('p', 'ev-auth-error', e.message)); }
})();
