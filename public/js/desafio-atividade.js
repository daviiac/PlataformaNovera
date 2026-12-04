/* Desafio dos 21 dias: mostra a atividade do dia (ou a extra) dentro da própria tela e envia a entrega.
   Tudo acontece aqui: áudio lido em inglês pela voz do navegador, textos, quiz corrigido no servidor,
   ditado, jogo do dado, cronômetro e gravação de voz (o áudio fica salvo para os professores avaliarem). */
(function (root) {
  'use strict';

  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };
  const button = (cls, text, onClick) => {
    const b = el('button', cls, text);
    b.type = 'button';
    if (onClick) b.addEventListener('click', onClick);
    return b;
  };
  const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
  const fmtTime = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

  // ---------------------------------------------------------------- áudios gravados (voz neural Kokoro)
  /* Os textos em inglês do desafio já têm áudio pronto, gerado com a voz neural gratuita Kokoro
     (scripts/tts), com sotaques americano e britânico misturados. O índice liga cada texto (pelo SHA-1)
     ao seu MP3. Texto sem áudio pronto cai na voz do navegador, logo abaixo. */
  const CLIPS = {
    list: null,
    found: new Map(), // texto → { src, accent, gender } ou null
    load() {
      this.list = this.list || fetch('/audio/desafio/manifest.json', { credentials: 'same-origin' })
        .then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
      return this.list;
    },
    async key(text) {
      const buf = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(text));
      return [...new Uint8Array(buf)].map((x) => x.toString(16).padStart(2, '0')).join('').slice(0, 16);
    },
    async find(text) {
      if (this.found.has(text)) return this.found.get(text);
      let clip = null;
      try {
        if (window.crypto?.subtle) {
          const [list, key] = await Promise.all([this.load(), this.key(text)]);
          clip = list[key] || null;
        }
      } catch { clip = null; }
      this.found.set(text, clip);
      return clip;
    },
  };
  const player = typeof Audio !== 'undefined' ? new Audio() : null;
  if (player) player.preload = 'auto';
  const ACCENT = { us: 'Sotaque americano', uk: 'Sotaque britânico' };
  /** Mostra o sotaque do áudio (quando ele existe) dentro de `host`. */
  function accentTag(text, host, { mini = false } = {}) {
    CLIPS.find(text).then((c) => {
      if (!c || !ACCENT[c.accent]) return;
      const tag = el('span', mini ? 'ev-act-accent ev-act-accent-mini' : 'ev-act-accent', mini ? c.accent.toUpperCase() : `🎙️ ${ACCENT[c.accent]}`);
      tag.title = ACCENT[c.accent];
      host.appendChild(tag);
    });
  }

  // ---------------------------------------------------------------- voz em inglês (no próprio navegador)
  /* Reserva para texto sem áudio pronto: fala frase por frase, com a voz mais natural do aparelho (a
     mesma escolha das atividades da plataforma, em act-common.js). Um texto longo numa fala só trava ou
     é cortado no meio em vários navegadores (o Chrome para depois de uns 15 segundos). */
  // Act (act-common.js) é carregado antes deste arquivo; sem ele, usa a voz padrão do navegador.
  const Voice = typeof Act !== 'undefined' ? Act : null;
  const TTS = {
    ok: typeof window !== 'undefined' && 'speechSynthesis' in window,
    run: 0,
    /** Frases do texto; frase muito longa é dividida nas vírgulas. */
    parts(text) {
      const sentences = String(text || '').replace(/\s+/g, ' ').trim().match(/[^.!?…]+(?:[.!?…]+["')\]]*|$)/g) || [];
      const out = [];
      sentences.map((s) => s.trim()).filter(Boolean).forEach((s) => {
        if (s.length <= 180) { out.push(s); return; }
        let cur = '';
        s.split(/(?<=[,;:])\s+/).forEach((piece) => {
          if (cur && (cur + ' ' + piece).length > 180) { out.push(cur); cur = piece; } else cur = cur ? `${cur} ${piece}` : piece;
        });
        if (cur) out.push(cur);
      });
      return out;
    },
    one(text, rate) {
      if (Voice?.speak) return Voice.speak(text, { rate });
      return new Promise((resolve) => {
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'en-US';
        u.rate = rate;
        u.onend = resolve;
        u.onerror = resolve;
        window.speechSynthesis.speak(u);
      });
    },
    async say(text, rate = 0.95) {
      this.stop();
      const id = this.run;
      // áudio pronto: já procurado ao montar a tela, então no clique ele toca na hora (o celular exige isso)
      const clip = CLIPS.found.has(text) ? CLIPS.found.get(text) : await CLIPS.find(text);
      if (id !== this.run) return;
      if (clip && player) {
        // "Devagar": o mesmo áudio mais lento, sem mudar o tom da voz
        const speed = rate >= 0.9 ? 1 : Math.max(0.7, rate);
        if (!player.src.endsWith(clip.src)) player.src = clip.src;
        player.currentTime = 0;
        player.defaultPlaybackRate = speed;
        player.playbackRate = speed;
        player.preservesPitch = true;
        try { await player.play(); return; } catch { /* sem permissão para tocar: tenta a voz do navegador */ }
      }
      if (!this.ok) return;
      for (const part of this.parts(text)) {
        if (id !== this.run) return; // tocou em Parar ou em outro áudio
        try { await this.one(part, rate); } catch { return; }
      }
    },
    stop() {
      this.run += 1;
      if (player && !player.paused) player.pause();
      if (this.ok) window.speechSynthesis.cancel();
    },
  };
  if (TTS.ok) window.speechSynthesis.getVoices(); // carrega a lista de vozes
  const canPlay = Boolean(player) || TTS.ok;

  const noVoice = () => el('p', 'ev-act-tip', '⚠️ Este navegador não tem voz em inglês. Use o Chrome, o Edge ou o Safari atualizados.');

  function listenControls(text, { slow = true } = {}) {
    const row = el('div', 'ev-act-listen-btns');
    if (!canPlay) { row.appendChild(noVoice()); return row; }
    CLIPS.find(text); // já procura o áudio pronto, para tocar na hora do clique
    row.append(
      button('ev-act-btn', '▶ Ouvir', () => TTS.say(text)),
      ...(slow ? [button('ev-act-btn ev-act-btn-soft', '🐢 Devagar', () => TTS.say(text, 0.8))] : []),
      button('ev-act-btn ev-act-btn-soft', '⏹ Parar', () => TTS.stop()),
    );
    accentTag(text, row);
    return row;
  }

  // ---------------------------------------------------------------- blocos de conteúdo
  const reveals = []; // textos escondidos que aparecem depois da entrega

  const BLOCKS = {
    p: (b) => el('p', 'ev-act-p', b.text),
    tip: (b) => el('p', 'ev-act-tip', `💡 ${b.text}`),
    steps(b) {
      const ol = el('ol', 'ev-act-steps');
      b.items.forEach((t) => ol.appendChild(el('li', null, t)));
      return ol;
    },
    listen(b, ctx) {
      const box = el('div', 'ev-act-card ev-act-listen');
      box.append(el('strong', 'ev-act-card-title', `🎧 ${b.title || 'Listening'}`), el('p', 'ev-act-small', 'Ouça sem ler. O texto aparece depois que você enviar as respostas.'), listenControls(b.text));
      const script = el('details', 'ev-act-script');
      script.append(el('summary', null, 'Ver o texto do áudio'), el('p', null, b.text));
      script.hidden = !ctx.submitted;
      reveals.push(script);
      box.appendChild(script);
      return box;
    },
    reading(b) {
      const box = el('article', 'ev-act-card ev-act-reading');
      box.appendChild(el('strong', 'ev-act-card-title', `📖 ${b.title || 'Reading'}`));
      String(b.text).split(/\n+/).forEach((para) => box.appendChild(el('p', null, para)));
      if (canPlay && /[a-z]/i.test(b.text) && !/[ãõçáéíóú]/i.test(b.text)) box.appendChild(listenControls(b.text));
      return box;
    },
    chat(b) {
      const box = el('div', 'ev-act-card ev-act-chat');
      box.appendChild(el('strong', 'ev-act-card-title', `💬 ${b.title || 'Group chat'}`));
      const people = [...new Set(b.messages.map(([who]) => who))];
      b.messages.forEach(([who, text]) => {
        const msg = el('div', `ev-act-msg ev-act-msg-${people.indexOf(who) % 4}`);
        msg.append(el('span', 'ev-act-msg-who', who), el('span', 'ev-act-msg-text', text));
        box.appendChild(msg);
      });
      return box;
    },
    prompt(b) {
      const box = el('div', 'ev-act-card ev-act-prompt');
      const text = el('p', 'ev-act-prompt-text', b.text);
      const copy = button('ev-act-btn ev-act-btn-soft', '📋 Copiar comando', async () => {
        try { await navigator.clipboard.writeText(b.text); copy.textContent = '✅ Copiado!'; } catch { copy.textContent = 'Selecione e copie o texto'; }
        setTimeout(() => { copy.textContent = '📋 Copiar comando'; }, 2000);
      });
      box.append(el('strong', 'ev-act-card-title', '🤖 Comando para a IA'), text, copy);
      return box;
    },
    speak(b) {
      const box = el('div', 'ev-act-card ev-act-speak');
      box.appendChild(el('strong', 'ev-act-card-title', '🗣️ Ouça e repita'));
      if (!canPlay) box.appendChild(noVoice());
      const ol = el('ol', 'ev-act-speak-list');
      b.items.forEach((t) => {
        const li = el('li');
        li.append(el('span', null, t));
        if (canPlay) {
          CLIPS.find(t);
          li.append(button('ev-act-btn ev-act-btn-mini', '▶', () => TTS.say(t)), button('ev-act-btn ev-act-btn-mini ev-act-btn-soft', '🐢', () => TTS.say(t, 0.8)));
          accentTag(t, li, { mini: true });
        }
        ol.appendChild(li);
      });
      box.appendChild(ol);
      return box;
    },
    grammar(b) {
      const box = el('div', 'ev-act-card ev-act-grammar');
      box.appendChild(el('strong', 'ev-act-card-title', `📐 ${b.title}`));
      const table = el('div', 'ev-act-grammar-rows');
      b.rows.forEach(([rule, ex]) => {
        const row = el('div', 'ev-act-grammar-row');
        row.append(el('strong', null, rule), el('span', null, ex));
        table.appendChild(row);
      });
      box.appendChild(table);
      return box;
    },
    timer(b) {
      const box = el('div', 'ev-act-card ev-act-timer');
      const left = el('strong', 'ev-act-timer-num', fmtTime(b.seconds));
      let id = null;
      const start = button('ev-act-btn', '⏱️ Iniciar', () => {
        clearInterval(id);
        let s = b.seconds;
        left.textContent = fmtTime(s);
        box.classList.remove('is-done');
        id = setInterval(() => {
          s -= 1;
          left.textContent = fmtTime(Math.max(0, s));
          if (s <= 0) { clearInterval(id); box.classList.add('is-done'); left.textContent = 'Tempo!'; }
        }, 1000);
      });
      box.append(el('p', 'ev-act-small', b.label), left, start);
      return box;
    },
    board(b) {
      const box = el('div', 'ev-act-card ev-act-board');
      box.appendChild(el('strong', 'ev-act-card-title', '🎲 Tabuleiro dos verbos'));
      const track = el('ol', 'ev-act-track');
      const cells = [el('li', 'ev-act-cell is-start', 'START'), ...b.verbs.map((v) => el('li', 'ev-act-cell', v)), el('li', 'ev-act-cell is-finish', 'FINISH')];
      cells.forEach((c) => track.appendChild(c));
      const die = el('span', 'ev-act-die', '🎲');
      const info = el('p', 'ev-act-board-info', 'Role o dado para andar.');
      let pos = 0;
      let step = 'move';
      const roll = button('ev-act-btn', 'Rolar o dado', () => {
        const n = 1 + Math.floor(Math.random() * 6);
        die.textContent = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'][n - 1];
        die.classList.remove('is-roll'); void die.offsetWidth; die.classList.add('is-roll');
        if (step === 'move') {
          cells[pos].classList.remove('is-here');
          pos = Math.min(cells.length - 1, pos + n);
          cells[pos].classList.add('is-here');
          if (pos === cells.length - 1) { info.textContent = `Tirou ${n}: FINISH! 🏁 Agora revise as frases com uma IA.`; roll.disabled = true; return; }
          info.textContent = `Tirou ${n}: verbo "${b.verbs[pos - 1]}". Role de novo para o sujeito.`;
          step = 'subject';
        } else {
          info.textContent = `Tirou ${n}: sujeito "${b.subjects[n - 1]}". Escreva a frase com "${b.verbs[pos - 1]}" e role de novo para andar.`;
          step = 'move';
        }
      });
      cells[0].classList.add('is-here');
      const controls = el('div', 'ev-act-board-ctl');
      controls.append(die, roll);
      box.append(track, controls, info);
      return box;
    },
  };

  function renderBlocks(blocks, box, ctx) {
    (blocks || []).forEach((b) => { if (BLOCKS[b.t]) box.appendChild(BLOCKS[b.t](b, ctx)); });
  }

  // ---------------------------------------------------------------- gravador de voz
  function pickMime() {
    if (typeof MediaRecorder === 'undefined') return null;
    return ['audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus', 'audio/mp4'].find((t) => MediaRecorder.isTypeSupported(t)) || '';
  }

  function recorder({ maxSeconds = 180, onSend }) {
    const box = el('div', 'ev-act-rec');
    const status = el('p', 'ev-act-rec-status', `Toque em gravar e fale em inglês (até ${fmtTime(maxSeconds)}).`);
    const clock = el('strong', 'ev-act-rec-clock', '0:00');
    const preview = el('audio', 'ev-act-rec-audio');
    preview.controls = true;
    preview.hidden = true;
    const recBtn = button('ev-act-btn ev-act-rec-btn', '🎙️ Gravar');
    const sendBtn = button('ev-act-btn ev-btn-glow', '📤 Enviar gravação');
    sendBtn.hidden = true;
    let media = null;
    let rec = null;
    let chunks = [];
    let blob = null;
    let tick = null;
    let started = 0;

    const stopAll = () => {
      clearInterval(tick);
      if (rec && rec.state !== 'inactive') rec.stop();
      media?.getTracks().forEach((t) => t.stop());
      media = null;
      box.classList.remove('is-rec');
    };

    recBtn.addEventListener('click', async () => {
      if (rec && rec.state === 'recording') { stopAll(); return; }
      const mime = pickMime();
      if (mime === null || !navigator.mediaDevices?.getUserMedia) {
        status.textContent = '⚠️ Este navegador não grava áudio. Use o Chrome, o Edge ou o Safari atualizados.';
        return;
      }
      try {
        // Voz limpa e contínua: o "supressor de ruído" do navegador corta pedaços da fala (som picotado),
        // então fica desligado; o eco e o volume continuam ajustados. Mono, 48 kHz.
        media = await navigator.mediaDevices.getUserMedia({
          audio: { channelCount: 1, sampleRate: 48000, echoCancellation: true, noiseSuppression: false, autoGainControl: true },
        });
      } catch (err) {
        status.textContent = err?.name === 'NotAllowedError'
          ? '⚠️ O microfone foi bloqueado. Libere o microfone para este site (no cadeado da barra de endereço) e tente de novo.'
          : '⚠️ Não encontramos um microfone. Confira se ele está conectado.';
        return;
      }
      chunks = [];
      blob = null;
      preview.hidden = true;
      sendBtn.hidden = true;
      rec = new MediaRecorder(media, { ...(mime ? { mimeType: mime } : {}), audioBitsPerSecond: 96000 }); // 3 min ≈ 2,2 MB (limite do envio: 4 MB)
      rec.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data); };
      rec.onstop = () => {
        blob = new Blob(chunks, { type: (rec.mimeType || mime || 'audio/webm').split(';')[0] });
        if (preview.src) URL.revokeObjectURL(preview.src);
        preview.src = URL.createObjectURL(blob);
        preview.hidden = false;
        sendBtn.hidden = false;
        recBtn.textContent = '🔁 Gravar de novo';
        status.textContent = 'Ouça a gravação. Se gostou, envie; se não, grave de novo.';
      };
      rec.start(1000);
      started = Date.now();
      box.classList.add('is-rec');
      recBtn.textContent = '⏹ Parar';
      status.textContent = '🔴 Gravando… fale com calma.';
      clock.textContent = '0:00';
      tick = setInterval(() => {
        const s = (Date.now() - started) / 1000;
        clock.textContent = fmtTime(s);
        if (s >= maxSeconds) { stopAll(); status.textContent = 'Tempo máximo atingido. Ouça e envie.'; }
      }, 250);
    });

    sendBtn.addEventListener('click', async () => {
      if (!blob) return;
      sendBtn.disabled = true;
      recBtn.disabled = true;
      status.textContent = 'Enviando…';
      try {
        await onSend(blob);
      } catch (err) {
        status.textContent = `⚠️ ${err.message}`;
        sendBtn.disabled = false;
        recBtn.disabled = false;
      }
    });

    box.append(status, el('div', 'ev-act-rec-row'), preview, sendBtn);
    box.querySelector('.ev-act-rec-row').append(recBtn, clock);
    box.stop = stopAll;
    return box;
  }

  async function postAudio(url, blob) {
    const res = await fetch(url, { method: 'POST', credentials: 'same-origin', headers: { 'Content-Type': blob.type || 'audio/webm' }, body: blob });
    let data = null;
    try { data = await res.json(); } catch { /* sem corpo */ }
    if (!res.ok) throw new Error(data?.error || `Erro ${res.status}`);
    return data;
  }

  // ---------------------------------------------------------------- tarefas
  const errorLine = () => el('p', 'ev-auth-error');

  function sentView(sub, { audioUrl } = {}) {
    const box = el('div', 'ev-act-sent');
    const when = sub.at ? new Date(sub.at).toLocaleDateString('pt-BR') : '';
    box.appendChild(el('strong', 'ev-act-sent-title', `✅ Entregue ${when ? `em ${when} ` : ''}· +${String(sub.points).replace('.', ',')} ponto${sub.points === 1 ? '' : 's'}`));
    if (sub.score) {
      const pct = Math.round((sub.score.correct / sub.score.total) * 100);
      box.appendChild(el('p', 'ev-act-score', `Resultado: ${sub.score.correct} de ${sub.score.total} (${pct}%)`));
    }
    if (sub.answer?.text) box.appendChild(el('blockquote', 'ev-act-quote', sub.answer.text));
    (sub.answer?.open || []).forEach((t) => box.appendChild(el('blockquote', 'ev-act-quote', t)));
    if (sub.hasAudio && audioUrl) {
      const a = el('audio', 'ev-act-rec-audio');
      a.controls = true;
      a.preload = 'none';
      a.src = audioUrl;
      box.appendChild(a);
    }
    const reviewable = sub.hasAudio || sub.answer?.text || (sub.answer?.open || []).length;
    if (sub.feedback) {
      const fb = el('div', 'ev-act-feedback');
      fb.append(el('strong', null, '💬 Avaliação do professor'), el('p', null, sub.feedback));
      box.appendChild(fb);
    } else if (reviewable) {
      box.appendChild(el('p', 'ev-act-small', '⏳ Aguardando a avaliação dos professores.'));
    }
    return box;
  }

  /**
   * Monta o formulário da tarefa.
   * api: { submit(body) → resposta JSON, submitAudio(blob) → resposta JSON, done(result) }
   */
  function renderTask(task, api, tier) {
    const box = el('div', 'ev-act-task');
    if (!task) return box;
    const err = errorLine();
    const sendBtn = button('ev-btn ev-btn-glow ev-act-send', '📤 Enviar atividade');
    const send = async (body) => {
      err.textContent = '';
      sendBtn.disabled = true;
      try {
        const result = await api.submit(body);
        api.done(result);
      } catch (e) {
        err.textContent = `⚠️ ${e.message}`;
        sendBtn.disabled = false;
      }
    };

    if (task.kind === 'quiz') {
      box.appendChild(el('strong', 'ev-act-task-title', '✍️ Responda'));
      const groups = task.questions.map((q, i) => {
        const fs = el('fieldset', 'ev-act-q');
        fs.appendChild(el('legend', null, `${i + 1}. ${q.q}`));
        q.options.forEach((opt, j) => {
          const label = el('label', 'ev-act-opt');
          const input = el('input');
          input.type = 'radio';
          input.name = `q${i}`;
          input.value = String(j);
          label.append(input, el('span', null, opt));
          fs.appendChild(label);
        });
        box.appendChild(fs);
        return fs;
      });
      const opens = (task.open || []).map((prompt) => {
        const label = el('label', 'ev-act-open');
        const ta = el('textarea');
        ta.rows = 3;
        ta.maxLength = 2000;
        label.append(el('span', null, prompt), ta);
        box.appendChild(label);
        return ta;
      });
      sendBtn.addEventListener('click', () => {
        const answers = groups.map((fs) => { const c = fs.querySelector('input:checked'); return c ? Number(c.value) : null; });
        if (answers.includes(null)) { err.textContent = '⚠️ Responda a todas as perguntas.'; return; }
        api.onResult = (r) => {
          groups.forEach((fs, i) => {
            fs.classList.add(r.feedback.right[i] ? 'is-right' : 'is-wrong');
            fs.querySelectorAll('.ev-act-opt')[r.feedback.correct[i]]?.classList.add('is-answer');
            fs.querySelectorAll('input').forEach((inp) => { inp.disabled = true; });
          });
        };
        send({ tier, answers, open: opens.map((t) => t.value) });
      });
    } else if (task.kind === 'text') {
      const label = el('label', 'ev-act-open');
      const ta = el('textarea');
      ta.rows = 8;
      ta.maxLength = 6000;
      const count = el('span', 'ev-act-count', `0 / ${task.minWords} palavras`);
      ta.addEventListener('input', () => {
        const n = words(ta.value);
        count.textContent = `${n} / ${task.minWords} palavras`;
        count.classList.toggle('is-ok', n >= task.minWords);
      });
      label.append(el('span', null, `✍️ ${task.prompt}`), ta, count);
      box.appendChild(label);
      sendBtn.addEventListener('click', () => {
        if (words(ta.value) < task.minWords) { err.textContent = `⚠️ Escreva pelo menos ${task.minWords} palavras.`; return; }
        send({ tier, text: ta.value });
      });
    } else if (task.kind === 'dictation') {
      box.appendChild(el('strong', 'ev-act-task-title', '🎧 Ouça cada frase e escreva'));
      if (!canPlay) box.appendChild(noVoice());
      const inputs = task.sentences.map((s, i) => {
        const row = el('div', 'ev-act-dict');
        const input = el('input');
        input.type = 'text';
        input.maxLength = 400;
        input.autocomplete = 'off';
        input.spellcheck = false;
        input.placeholder = `Frase ${i + 1}`;
        CLIPS.find(s);
        row.append(button('ev-act-btn ev-act-btn-mini', '▶', () => TTS.say(s)), button('ev-act-btn ev-act-btn-mini ev-act-btn-soft', '🐢', () => TTS.say(s, 0.75)), input);
        accentTag(s, row, { mini: true });
        box.appendChild(row);
        return { row, input };
      });
      sendBtn.addEventListener('click', () => {
        const typed = inputs.map(({ input }) => input.value.trim());
        if (typed.some((t) => !t)) { err.textContent = '⚠️ Escreva todas as frases.'; return; }
        api.onResult = (r) => inputs.forEach(({ row, input }, i) => {
          input.disabled = true;
          row.appendChild(el('span', 'ev-act-dict-ok', `✔ ${r.feedback.sentences[i]}`));
        });
        send({ tier, sentences: typed });
      });
    } else if (task.kind === 'audio') {
      box.appendChild(el('strong', 'ev-act-task-title', `🎙️ ${task.prompt}`));
      box.appendChild(recorder({
        maxSeconds: task.maxSeconds,
        onSend: async (blob) => api.done(await api.submitAudio(blob)),
      }));
      return box;
    }
    box.append(err, sendBtn);
    return box;
  }

  // ---------------------------------------------------------------- abrir uma atividade
  /**
   * opts: { mode: 'daily' | 'extra', day, dateLabel, me, onChange }
   */
  async function open(opts) {
    const dialog = document.getElementById('cal-act');
    const body = document.getElementById('cal-act-body');
    const kicker = document.getElementById('cal-act-kicker');
    const title = document.getElementById('cal-act-title');
    body.replaceChildren(el('p', 'ev-act-p', 'Carregando…'));
    kicker.textContent = '';
    title.textContent = opts.mode === 'extra' ? `Recuperar Day ${opts.day}` : `Day ${opts.day}`;
    if (!dialog.open) dialog.showModal();
    // modo equipe (administrador/professor): abre qualquer dia, corrige na hora e não salva nada
    const preview = Boolean(opts.preview);
    const kind = opts.mode === 'extra' ? 'extras' : 'days';
    const base = preview ? `/api/event-admin/preview/${kind}/${opts.day}` : `/api/event/p/${kind}/${opts.day}`;
    const tag = preview ? ' · 👀 modo equipe' : '';
    let data;
    try { data = await Novera.api(base); } catch (e) {
      body.replaceChildren(el('p', 'ev-act-tip', `🔒 ${e.message}`));
      return;
    }
    const audioUrl = (sub) => (sub?.hasAudio ? `/api/event/p/audio/${sub.id}` : null);
    /** No modo equipe: mostra a correção e avisa que nada foi salvo. */
    const previewDone = (box, r) => {
      box.querySelectorAll('.ev-act-send, .ev-auth-error').forEach((n) => n.remove());
      const note = el('div', 'ev-act-sent');
      note.appendChild(el('strong', 'ev-act-sent-title', '👀 Modo equipe: nada foi salvo'));
      if (r?.score) note.appendChild(el('p', 'ev-act-score', `Resultado: ${r.score.correct} de ${r.score.total} (${Math.round((r.score.correct / r.score.total) * 100)}%)`));
      note.appendChild(el('p', 'ev-act-small', 'É assim que o aluno vê a correção. A entrega dele vai para o painel do evento.'));
      box.appendChild(note);
    };

    if (opts.mode === 'extra') {
      const x = data.extra;
      kicker.textContent = `⏰ Atividade extra · ${x.skill} · vale 0,5 ponto${tag}`;
      title.textContent = x.title;
      const draw = (sub) => {
        body.replaceChildren(el('p', 'ev-act-intro', `Recupera o Day ${opts.day}${opts.dateLabel ? ` (${opts.dateLabel})` : ''}.`), el('p', 'ev-act-p', x.text));
        if (sub) { body.appendChild(sentView(sub, { audioUrl: audioUrl(sub) })); return; }
        const task = x.kind === 'audio' ? { kind: 'audio', prompt: 'Grave a sua resposta em inglês.', maxSeconds: x.maxSeconds } : { kind: 'text', prompt: 'Escreva a sua resposta em inglês.', minWords: x.minWords };
        const api = preview ? {
          submit: async () => ({ preview: true }),
          submitAudio: async () => ({ preview: true }),
          done: (r) => previewDone(body.querySelector('.ev-act-task'), r),
        } : {
          submit: (b) => Novera.api(base, { method: 'POST', body: b }),
          submitAudio: (blob) => postAudio(`${base}/audio`, blob),
          done: async () => { const fresh = await Novera.api(base); draw(fresh.submission); opts.onChange?.(); },
        };
        body.appendChild(renderTask(task, api, null));
      };
      draw(data.submission);
      return;
    }

    const c = data.content;
    kicker.textContent = `Day ${opts.day}${opts.dateLabel ? ` · ${opts.dateLabel}` : ''} · ${c.skill} · vale 1 ponto${tag}`;
    const tierLabels = opts.me?.tierLabels || data.tierLabels;
    title.textContent = c.title;
    let tier = data.submission?.tier || data.tier;
    reveals.length = 0;

    const draw = (sub, result) => {
      TTS.stop();
      body.replaceChildren();
      body.appendChild(el('p', 'ev-act-intro', c.intro));
      // abas de nível (vem marcada a faixa do teste de nivelamento; depois da entrega fica a faixa usada)
      const tabs = el('div', 'ev-act-tabs');
      Object.entries(tierLabels).forEach(([key, label]) => {
        const t = button(`ev-act-tab${key === tier ? ' is-on' : ''}`, label, () => { if (!sub) { tier = key; draw(null); } });
        if (sub && key !== tier) t.disabled = true;
        if (key === data.tier && !preview) t.appendChild(el('em', null, ' · seu nível'));
        tabs.appendChild(t);
      });
      body.appendChild(tabs);
      const content = c.tiers[tier];
      const ctx = { submitted: Boolean(sub) };
      renderBlocks(content.blocks, body, ctx);
      if (sub) {
        if (result?.feedback && content.task?.kind === 'quiz') body.appendChild(el('p', 'ev-act-small', 'As respostas certas estão marcadas acima.'));
        body.appendChild(sentView(sub, { audioUrl: audioUrl(sub) }));
        return;
      }
      const api = {
        submit: (b) => Novera.api(base, { method: 'POST', body: b }),
        submitAudio: (blob) => (preview ? Promise.resolve({ preview: true }) : postAudio(`${base}/audio?tier=${encodeURIComponent(tier)}`, blob)),
        done: async (r) => {
          if (api.onResult && r?.feedback) api.onResult(r);
          reveals.forEach((d) => { d.hidden = false; });
          if (preview) { previewDone(body.querySelector('.ev-act-task'), r); return; }
          const fresh = await Novera.api(base);
          const taskBox = body.querySelector('.ev-act-task');
          if (r?.feedback) {
            // mantém as marcações de certo/errado na tela e acrescenta o resumo da entrega
            taskBox.querySelectorAll('.ev-act-send, .ev-auth-error').forEach((n) => n.remove());
            taskBox.appendChild(sentView(fresh.submission, { audioUrl: audioUrl(fresh.submission) }));
          } else {
            draw(fresh.submission, r);
          }
          opts.onChange?.();
        },
      };
      body.appendChild(renderTask(content.task, api, tier));
    };
    draw(data.submission);
  }

  function close() {
    TTS.stop();
    document.querySelectorAll('.ev-act-rec').forEach((r) => r.stop?.());
  }

  root.NoveraActivity = { open, close, TTS };
}(typeof window !== 'undefined' ? window : globalThis));
