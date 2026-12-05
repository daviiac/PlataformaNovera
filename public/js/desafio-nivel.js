/* Teste de nivelamento do Desafio dos 21 dias (dia 11/01 do calendário) — versão de teste.
   Adaptativo, como os testes oficiais: começa no A2, sobe quando o aluno acerta e desce quando erra,
   até achar o equilíbrio. São sempre 21 perguntas e o nível só é validado se o aluno terminar.
   Por enquanto a correção é feita no navegador e o nível validado fica guardado só neste aparelho
   (aparece em destaque acima do calendário). */
(function (root) {
  'use strict';

  const TOTAL = 21;
  const START = 1; // A2
  const FAST_STEPS = 6; // nas primeiras perguntas o nível muda a cada resposta, para chegar rápido perto do real
  const PASS_RATE = 0.6; // acertar 60% num nível (com pelo menos 2 perguntas) confirma o nível

  const LEVELS = [
    { code: 'A1', name: 'Beginner', pt: 'Básico: para quem está começando do zero; entende e usa frases bem simples.' },
    { code: 'A2', name: 'Elementary', pt: 'Iniciante: se comunica em situações comuns e rotineiras.' },
    { code: 'B1', name: 'Intermediate', pt: 'Intermediário: se vira bem em viagens e conversas sobre temas conhecidos.' },
    { code: 'B2', name: 'Upper-Intermediate', pt: 'Intermediário superior: conversa com fluência e entende textos mais complexos.' },
    { code: 'C1', name: 'Advanced', pt: 'Avançado: usa o inglês com flexibilidade e precisão, inclusive no trabalho e nos estudos.' },
  ];

  // [nível, enunciado, alternativas, índice da correta]
  const RAW = [
    ['A1', 'She ___ a teacher.', ['am', 'is', 'are', 'be'], 1],
    ['A1', 'I ___ coffee every morning.', ['drinks', 'drinking', 'drink', 'am drink'], 2],
    ['A1', 'There ___ two apples on the table.', ['is', 'am', 'be', 'are'], 3],
    ['A1', 'My brother ___ 12 years old.', ['has', 'is', 'have', 'are'], 1],
    ['A1', '___ you like pizza?', ['Do', 'Does', 'Are', 'Is'], 0],
    ['A1', 'We ___ from Brazil.', ['is', 'am', 'are', 'be'], 2],
    ['A1', 'I ___ hungry. Can we eat now?', ['am', 'is', 'are', 'be'], 0],
    ['A1', 'She is ___ engineer.', ['a', 'an', 'two', 'many'], 1],
    ['A1', 'Look! He ___ TV right now.', ['watch', 'watches', 'is watching', 'watched'], 2],
    ['A1', "My mother's sister is my ___.", ['aunt', 'uncle', 'cousin', 'niece'], 0],
    ['A1', 'Can you ___ the window, please?', ['opens', 'open', 'opening', 'to open'], 1],
    ['A1', 'They ___ a dog and two cats.', ['has', 'have', 'is', 'are'], 1],

    ['A2', 'Yesterday we ___ to the cinema.', ['go', 'goes', 'went', 'gone'], 2],
    ['A2', 'This book is ___ than that one.', ['more interesting', 'most interesting', 'interestinger', 'as interesting'], 0],
    ['A2', 'I ___ TV when the phone rang.', ['watched', 'am watching', 'watch', 'was watching'], 3],
    ['A2', "There isn't ___ milk in the fridge.", ['some', 'any', 'many', 'a'], 1],
    ['A2', 'Have you ever ___ to London?', ['been', 'be', 'was', 'went'], 0],
    ['A2', 'She ___ English for three years.', ['studies', 'has studied', 'studying', 'is study'], 1],
    ['A2', "We're going ___ the beach tomorrow.", ['at', 'in', 'to', 'on'], 2],
    ['A2', "You ___ wear a seatbelt. It's the law.", ['must', 'might', 'could', 'would'], 0],
    ['A2', "I'm tired ___ I didn't sleep well.", ['so', 'but', 'because', 'although'], 2],
    ['A2', 'If it rains, we ___ at home.', ['stay', 'will stay', 'stayed', 'would stay'], 1],
    ['A2', 'He is the ___ student in the class.', ['taller', 'tallest', 'most tall', 'more tall'], 1],

    ['B1', "I'm not used to ___ up so early.", ['get', 'getting', 'got', 'gets'], 1],
    ['B1', 'If I ___ more time, I would travel more.', ['have', 'had', 'will have', 'would have'], 1],
    ['B1', 'The movie ___ we watched last night was great.', ['who', 'which', 'what', 'whose'], 1],
    ['B1', 'She asked me where I ___.', ['live', 'lived', 'am living', 'will live'], 1],
    ['B1', "I've been waiting here ___ two hours.", ['since', 'for', 'during', 'from'], 1],
    ['B1', 'By the time we arrived, the train ___.', ['left', 'has left', 'had left', 'leaves'], 2],
    ['B1', "You ___ bring anything to the party; we've got everything.", ["don't have to", "mustn't", "haven't", 'not have to'], 0],
    ['B1', 'He suggested ___ a taxi.', ['to take', 'take', 'taking', 'took'], 2],
    ['B1', 'This house ___ in 1950.', ['built', 'was built', 'has built', 'is building'], 1],
    ['B1', 'I wish I ___ speak French.', ['can', 'could', 'will', 'would'], 1],
    ['B1', "I'm looking forward ___ you soon.", ['to see', 'seeing', 'to seeing', 'see'], 2],

    ['B2', 'If I ___ about the problem, I would have helped you.', ['knew', 'have known', 'had known', 'would know'], 2],
    ['B2', 'By this time next year, I ___ my degree.', ['will finish', 'will have finished', 'finish', 'am finishing'], 1],
    ['B2', 'The company decided to ___ the project because of budget cuts.', ['put off', 'put up with', 'put on', 'put across'], 0],
    ['B2', 'Not only ___ late, but he also forgot the documents.', ['he arrived', 'did he arrive', 'he did arrive', 'arrived he'], 1],
    ['B2', 'Her argument was so ___ that everyone in the room agreed with her.', ['compelled', 'compulsive', 'compelling', 'complying'], 2],
    ['B2', "I'd rather you ___ smoke in here.", ["don't", "didn't", "won't", 'not'], 1],
    ['B2', "It's high time we ___ a decision.", ['make', 'made', 'will make', 'are making'], 1],
    ['B2', 'He apologised ___ late to the meeting.', ['to be', 'for being', 'being', 'for be'], 1],
    ['B2', 'The more you practise, ___ you become.', ['the more confident', 'more confident', 'the most confident', 'most confident'], 0],
    ['B2', 'He denied ___ the money.', ['to steal', 'stealing', 'steal', 'stolen'], 1],

    ['C1', 'Hardly ___ the house when it started to rain.', ['I had left', 'had I left', 'I left', 'did I leave'], 1],
    ['C1', 'Had it not been for your help, I ___ the deadline.', ['would miss', 'would have missed', 'will miss', 'had missed'], 1],
    ['C1', 'The new policy has been met with ___ criticism.', ['widespread', 'wide-ranged', 'broadly', 'spreading'], 0],
    ['C1', 'She is said ___ the company in 2010.', ['to found', 'to have founded', 'founding', 'having founded'], 1],
    ['C1', 'Little ___ that his life was about to change.', ['he knew', 'did he know', 'he did know', 'knew he'], 1],
    ['C1', 'The negotiations reached a ___ and were suspended.', ['deadlock', 'deadline', 'headway', 'breakthrough'], 0],
    ['C1', 'Under no circumstances ___ leave the building during the test.', ['you should', 'should you', 'you must', 'must'], 1],
    ['C1', 'His explanation was so ___ that nobody could make sense of it.', ['convoluted', 'concise', 'candid', 'coherent'], 0],
    ['C1', 'It was a ___ decision: there was no time to think.', ['split-second', 'second-split', 'split-seconds', 'splitting-second'], 0],
    ['C1', 'We need to ___ the pros and cons before deciding.', ['weigh up', 'make up', 'take up', 'bring up'], 0],
    ['C1', 'The project, ___ funding was cut, has been abandoned.', ['which', 'whose', 'whom', 'that'], 1],
  ];
  const LEVEL_INDEX = Object.fromEntries(LEVELS.map((l, i) => [l.code, i]));
  const BANK = RAW.map(([code, prompt, options, answer], i) => ({ id: `q${i + 1}`, level: LEVEL_INDEX[code], prompt, options, answer }));

  /** Estado inicial do teste. */
  const initialState = () => ({ level: START, streak: 0, history: [] });

  /**
   * Registra a resposta e decide o nível da próxima pergunta.
   * Começo: sobe/desce a cada resposta. Depois: só sobe com 2 acertos seguidos e só desce com 2 erros seguidos.
   */
  function step(state, question, correct) {
    const history = [...state.history, { id: question.id, level: question.level, correct }];
    let { level, streak } = state;
    if (history.length <= FAST_STEPS) {
      level += correct ? 1 : -1;
      streak = 0;
    } else if (correct) {
      streak = streak > 0 ? streak + 1 : 1;
      if (streak >= 2) { level += 1; streak = 0; }
    } else {
      streak = streak < 0 ? streak - 1 : -1;
      if (streak <= -2) { level -= 1; streak = 0; }
    }
    level = Math.max(0, Math.min(LEVELS.length - 1, level));
    return { level, streak, history };
  }

  /** Próxima pergunta: do nível pedido, sem repetir; se acabarem, do nível mais próximo. */
  function pickQuestion(level, usedIds, rng = Math.random) {
    const used = new Set(usedIds);
    for (let d = 0; d < LEVELS.length; d += 1) {
      for (const lv of d ? [level - d, level + d] : [level]) {
        const pool = BANK.filter((q) => q.level === lv && !used.has(q.id));
        if (pool.length) return pool[Math.floor(rng() * pool.length)];
      }
    }
    return null;
  }

  /**
   * Nível final: o mais alto em que o aluno acertou pelo menos 60% (com 2 perguntas ou mais).
   * Só existe quando as 21 perguntas foram respondidas — teste pela metade não vale.
   */
  function finalLevel(history) {
    if (!Array.isArray(history) || history.length < TOTAL) return null;
    let best = 0;
    LEVELS.forEach((_, lv) => {
      const at = history.filter((h) => h.level === lv);
      if (at.length >= 2 && at.filter((h) => h.correct).length / at.length >= PASS_RATE) best = lv;
    });
    return { ...LEVELS[best], index: best, correct: history.filter((h) => h.correct).length, total: TOTAL };
  }

  const logic = { TOTAL, START, LEVELS, BANK, initialState, step, pickQuestion, finalLevel };
  if (typeof module !== 'undefined' && module.exports) { module.exports = logic; return; }

  // ---------------------------------------------------------------- navegador: janela do teste
  const STORE = 'novera_desafio_nivel';
  const el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  };

  /** Último nível validado neste aparelho (para o destaque acima do calendário). */
  function saved() {
    try {
      const v = JSON.parse(localStorage.getItem(STORE));
      const index = LEVELS.findIndex((l) => l.code === v?.level);
      return index < 0 ? null : { ...LEVELS[index], index, correct: v.correct, total: v.total, at: v.at };
    } catch { return null; }
  }

  function open({ onDone } = {}) {
    let state = initialState();
    let question = null;
    let choice = null;
    let finished = false;

    const dlg = el('dialog', 'ev-lt');
    dlg.setAttribute('aria-labelledby', 'ev-lt-title');
    const head = el('div', 'ev-lt-head');
    const brand = el('div', 'ev-lt-brand');
    brand.append(el('span', 'ev-lt-kicker', 'Novera · English Placement Test'), el('h2', null, 'Teste de nivelamento'));
    brand.lastChild.id = 'ev-lt-title';
    const close = el('button', 'ev-cal-x', '✕');
    close.type = 'button';
    close.setAttribute('aria-label', 'Fechar o teste');
    head.append(brand, close);
    const progress = el('div', 'ev-lt-progress');
    const progressText = el('span', 'ev-lt-progress-text');
    const bar = el('div', 'ev-lt-bar');
    const fill = el('span');
    bar.appendChild(fill);
    progress.append(progressText, bar);
    const body = el('div', 'ev-lt-body');
    dlg.append(head, progress, body);
    document.body.appendChild(dlg);

    const setProgress = (n) => {
      progressText.textContent = n ? `Pergunta ${n} de ${TOTAL}` : `${TOTAL} perguntas`;
      fill.style.setProperty('width', `${Math.round(((n ? n - 1 : 0) / TOTAL) * 100)}%`);
    };

    function intro() {
      setProgress(0);
      body.replaceChildren();
      const list = el('ul', 'ev-lt-rules');
      [
        `São ${TOTAL} perguntas de múltipla escolha, em inglês.`,
        'O teste se adapta a você: acertando, as perguntas ficam mais difíceis; errando, ficam mais fáceis.',
        'Não dá para voltar a uma pergunta já respondida.',
        'O seu nível só é validado se você terminar as 21 perguntas.',
      ].forEach((t) => list.appendChild(el('li', null, t)));
      const go = el('button', 'ev-btn ev-btn-glow', 'Começar o teste →');
      go.type = 'button';
      go.addEventListener('click', next);
      body.append(el('p', 'ev-lt-lead', 'Vamos descobrir o seu nível de inglês, do A1 ao C1.'), list, go);
    }

    function next() {
      if (state.history.length >= TOTAL) return result();
      question = pickQuestion(state.level, state.history.map((h) => h.id));
      choice = null;
      setProgress(state.history.length + 1);
      body.replaceChildren();
      const card = el('div', 'ev-lt-q');
      card.append(el('span', 'ev-lt-qnum', `Question ${state.history.length + 1}`), el('p', 'ev-lt-prompt', question.prompt));
      const opts = el('div', 'ev-lt-opts');
      opts.setAttribute('role', 'radiogroup');
      const confirm = el('button', 'ev-btn ev-btn-glow ev-lt-confirm', 'Confirmar resposta');
      confirm.type = 'button';
      confirm.disabled = true;
      question.options.forEach((text, i) => {
        const b = el('button', 'ev-lt-opt');
        b.type = 'button';
        b.setAttribute('role', 'radio');
        b.setAttribute('aria-checked', 'false');
        b.append(el('span', 'ev-lt-letter', 'ABCD'[i]), el('span', null, text));
        b.addEventListener('click', () => {
          choice = i;
          opts.querySelectorAll('.ev-lt-opt').forEach((o) => o.setAttribute('aria-checked', String(o === b)));
          confirm.disabled = false;
        });
        opts.appendChild(b);
      });
      confirm.addEventListener('click', () => {
        if (choice == null) return;
        state = step(state, question, choice === question.answer);
        next();
      });
      card.append(opts, confirm);
      body.appendChild(card);
    }

    function result() {
      const r = finalLevel(state.history);
      if (!r) return;
      finished = true;
      fill.style.setProperty('width', '100%');
      progressText.textContent = 'Teste concluído';
      try { localStorage.setItem(STORE, JSON.stringify({ level: r.code, correct: r.correct, total: r.total, at: new Date().toISOString() })); } catch { /* sem armazenamento */ }
      body.replaceChildren();
      body.classList.add('is-result');
      // nível em destaque: grande, no centro, com os raios e um brilho em volta
      const card = el('div', 'ev-lt-result');
      card.appendChild(el('span', 'ev-lt-result-label', 'Seu nível de inglês é'));
      const big = el('div', 'ev-lt-level');
      const main = el('span', 'ev-title-main');
      main.appendChild(el('span', 'ev-21', r.code));
      big.appendChild(main);
      if (root.NoveraSplit) root.NoveraSplit.mountZap(main);
      card.append(big, el('strong', 'ev-lt-level-name', r.name));
      // escala A1 → C1 com o nível do aluno aceso
      const scale = el('ol', 'ev-lt-scale');
      scale.setAttribute('aria-label', 'Escala de níveis do A1 ao C1');
      LEVELS.forEach((lv, i) => {
        const li = el('li', i === r.index ? 'is-on' : (i < r.index ? 'is-below' : ''), lv.code);
        if (i === r.index) li.setAttribute('aria-current', 'step');
        scale.appendChild(li);
      });
      const done = el('button', 'ev-btn ev-btn-glow', 'Voltar ao calendário');
      done.type = 'button';
      done.addEventListener('click', () => dlg.close());
      body.append(
        el('span', 'ev-lt-badge', '✅ Nível validado'),
        card,
        scale,
        el('p', 'ev-lt-lead', r.pt),
        el('p', 'ev-lt-score', `Você acertou ${r.correct} de ${r.total} perguntas.`),
        done,
      );
      if (onDone) onDone(r);
    }

    close.addEventListener('click', () => {
      if (!finished && state.history.length
        && !window.confirm('Se sair agora, o teste não será validado e você vai precisar começar de novo. Sair mesmo assim?')) return;
      dlg.close();
    });
    dlg.addEventListener('cancel', (e) => {
      if (!finished && state.history.length) { e.preventDefault(); close.click(); }
    });
    dlg.addEventListener('close', () => dlg.remove());

    intro();
    if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
  }

  root.NoveraLevelTest = { ...logic, open, saved };
}(typeof window !== 'undefined' ? window : globalThis));
