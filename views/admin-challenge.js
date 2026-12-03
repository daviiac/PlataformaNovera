/* Painel Admin: Desafio dos 21 dias (liga/desliga a tela dividida, período e regras). */
(async () => {
  const { api, toast } = Novera;
  const user = await Novera.currentUser();
  if (user?.role !== 'admin') return;

  const $ = (id) => document.getElementById(id);
  const sw = $('ch-enabled');
  const msg = $('ch-msg');
  const setMsg = (type, text) => { msg.className = type ? `alert alert-${type}` : 'alert'; msg.textContent = text; };

  const STATUS = {
    agora: ['on', '● Aparecendo agora na tela inicial.'],
    desligado: ['off', 'Desligado: a tela inicial está como sempre, só com a plataforma.'],
    'sem-periodo': ['warn', 'Defina o início e o fim para o desafio aparecer.'],
    antes: ['warn', 'Ligado, mas o período ainda não começou: aparece a partir da data de início.'],
    encerrado: ['warn', 'Ligado, mas o período já terminou: não aparece mais na tela inicial.'],
  };

  function paint(cfg, { form = true } = {}) {
    sw.checked = cfg.enabled;
    sw.setAttribute('aria-checked', String(cfg.enabled));
    $('ch-enabled-label').textContent = cfg.enabled ? 'Ligado' : 'Desligado';
    const [kind, text] = STATUS[cfg.status] || ['off', ''];
    const st = $('ch-status');
    st.className = `ch-status ch-${kind}`;
    st.textContent = text;
    if (form) {
      $('ch-start').value = cfg.startDate || '';
      $('ch-end').value = cfg.endDate || '';
      $('ch-event').value = cfg.eventDate || '';
      $('ch-rules').value = (cfg.rules || []).join('\n');
    }
  }

  paint(await api('/api/admin/challenge'));

  // Liga/desliga na hora: só muda o "ligado" (período e regras guardados não mudam).
  sw.addEventListener('change', async () => {
    const enabled = sw.checked;
    setMsg('', '');
    sw.disabled = true;
    try {
      const cfg = await api('/api/admin/challenge', { method: 'PATCH', body: { enabled } });
      paint(cfg, { form: false });
      toast(enabled ? '🚀 Desafio ligado.' : 'Desafio desligado. As regras ficaram guardadas.');
    } catch (err) {
      sw.checked = !enabled;
      setMsg('error', err.message);
    } finally {
      sw.disabled = false;
    }
  });

  $('ch-form').addEventListener('submit', async (e) => {
    e.preventDefault();
    setMsg('', '');
    const body = { startDate: $('ch-start').value || null, endDate: $('ch-end').value || null, eventDate: $('ch-event').value, rules: $('ch-rules').value };
    try {
      paint(await api('/api/admin/challenge', { method: 'PUT', body }));
      setMsg('success', 'Período e regras salvos.');
    } catch (err) {
      setMsg('error', err.message);
    }
  });
})();
