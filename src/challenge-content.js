'use strict';

/**
 * Desafio dos 21 dias: o conteúdo de cada dia, com temas atuais, em quatro faixas de nível
 * (o nível vem do teste de nivelamento do dia 1):
 *   starter = Básico (A1, para quem nunca estudou) · basic = Iniciante (A2)
 *   mid = Intermediário (B1–B2) · adv = Avançado (C1)
 *
 * Fica só no servidor: o aluno recebe o conteúdo de um dia apenas quando aquele dia está liberado,
 * e as respostas certas dos quizzes nunca saem daqui (a correção é feita no servidor).
 *
 * Blocos que a tela sabe mostrar:
 *   p (parágrafo) · steps (passo a passo) · tip (dica) · listen (áudio lido pela voz do navegador, texto escondido)
 *   reading (texto para ler) · chat (conversa em grupo) · prompt (comando para copiar na IA)
 *   speak (frases para ouvir e repetir) · grammar (quadro de explicação) · board (jogo do dado) · timer (cronômetro)
 * Tarefas (o que o aluno entrega para ganhar o ponto do dia):
 *   quiz (alternativas, corrigidas aqui) + open (respostas escritas) · text (texto com mínimo de palavras)
 *   audio (gravação de voz na própria tela) · dictation (ditado corrigido aqui)
 */

const TIERS = ['starter', 'basic', 'mid', 'adv'];
const TIER_LABELS = { starter: 'A1 · Básico', basic: 'A2 · Iniciante', mid: 'B1–B2 · Intermediário', adv: 'C1 · Avançado' };

/** Faixa de conteúdo para o nível do teste (sem teste: intermediário). */
function tierOf(level) {
  if (level === 'A1') return 'starter';
  if (level === 'A2') return 'basic';
  if (level === 'C1') return 'adv';
  return 'mid';
}

const AI_REVIEW_PROMPT = 'Generate an interactive quiz with 10 questions in English to help me review these topics I found difficult: [list your topics here]. Do not give me the answers yet. When you correct my answers, include the right answer and a short explanation for each question.';

const SHADOWING_STEPS = [
  'Ouça cada frase e leia em pensamento, buscando entender tudo.',
  'Ouça, pause e repita em voz alta. Pode repetir quantas vezes quiser antes de seguir.',
  'Por fim, fale junto com a voz, no mesmo ritmo, sem pausas. Essa técnica se chama "shadowing".',
];

const MARKED_READING = [
  'Copie o texto no caderno ou no bloco de notas.',
  'Marque com cores: verde = entendi bem · amarelo = acho que entendi · vermelho = não entendi.',
  'Pesquise o que ficou em vermelho, leia de novo e responda às perguntas.',
];

const VERBS = ['help', 'leave', 'run', 'play', 'listen', 'show', 'need', 'start', 'work', 'see', 'do', 'have', 'ask', 'try', 'call', 'look', 'want', 'think', 'know', 'go'];
const SUBJECTS = ['I', 'You', 'He / She', 'We', 'You (plural)', 'They'];

const STORY_SCENARIOS = [
  'Um drone de entregas pousa na sua varanda com um pacote que não é seu.',
  'O assistente de IA do seu celular começa a dar conselhos estranhos.',
  'Você ganha uma passagem para a primeira viagem turística ao espaço.',
  'Um robô humanoide bate na sua porta pedindo ajuda.',
];

const story = (minWords) => ({
  blocks: [
    { t: 'p', text: 'Escolha UMA das situações abaixo e transforme em uma história envolvente.' },
    { t: 'steps', items: STORY_SCENARIOS },
    { t: 'timer', seconds: 60, label: 'Brainstorm cronometrado: em 1 minuto, anote todas as palavras em inglês que vierem à cabeça (substantivos, adjetivos, verbos, expressões).' },
    { t: 'p', text: 'Depois escreva a história: o que aconteceu antes? O que está acontecendo agora? O que vai acontecer depois? Use detalhes, emoções e imaginação.' },
  ],
  task: { kind: 'text', prompt: 'Escreva aqui as palavras do brainstorm e, em seguida, a sua história em inglês.', minWords },
});

/** História do nível A1: as mesmas situações, com frases bem curtas e um modelo. */
const STORY_STARTER = {
  blocks: [
    { t: 'p', text: 'Escolha UMA das situações abaixo.' },
    { t: 'steps', items: STORY_SCENARIOS },
    { t: 'tip', text: 'Use frases bem curtas, como no modelo: There is a robot. It is big. It is at my door. I am happy!' },
  ],
  task: { kind: 'text', prompt: 'Escreva pelo menos 4 frases curtas em inglês sobre a situação que você escolheu.', minWords: 20 },
};

/** Dia → conteúdo. Dias sem entrada: 1 (teste de nivelamento), 6 e 13 (encontros) e 21. */
const DAYS = {
  2: {
    skill: 'Listening', title: 'Flying cars: closer than you think?',
    intro: 'Carros voadores e táxis aéreos elétricos estão em teste no mundo todo. Ouça o áudio (sem ler!) e responda.',
    tiers: {
      starter: {
        blocks: [
          { t: 'listen', title: 'My car', text: 'Hello! My name is Tom. I have a car. My car is small and red. It is electric. It is very quiet. Look! A flying car! It is in the sky. It is big and white. Wow!' },
          { t: 'tip', text: 'Ouça quantas vezes quiser, na velocidade lenta. Palavras úteis: small = pequeno · red = vermelho · big = grande · white = branco · sky = céu.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What colour is Tom’s car?', options: ['Red', 'Blue', 'Black'], a: 0 },
            { q: 'Is Tom’s car big or small?', options: ['Big', 'Small', 'Very big'], a: 1 },
            { q: 'Where is the flying car?', options: ['In the sky', 'In the street', 'In the house'], a: 0 },
          ],
          open: ['Escreva em inglês a cor do seu carro favorito. Ex.: My favourite car is blue.'],
        },
      },
      basic: {
        blocks: [
          { t: 'listen', title: 'Flying cars', text: 'Do you want a flying car? Many people do! Some companies are testing small electric aircraft that can carry people over cities. Elon Musk also talked about a flying car from Tesla. These vehicles are quiet and use batteries, not gas. They take off and land like helicopters. Today, they are very expensive, and cities need new rules for them. Maybe in ten years you can take an air taxi to work. Would you try it?' },
          { t: 'tip', text: 'Ouça duas vezes antes de responder. Se precisar, use a velocidade lenta.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What do these vehicles use?', options: ['Gas', 'Batteries', 'Wind'], a: 1 },
            { q: 'How do they take off and land?', options: ['Like a plane, on a long road', 'Like a helicopter', 'Like a rocket'], a: 1 },
            { q: 'What is a problem today?', options: ['They are very expensive', 'They are too slow', 'Nobody wants them'], a: 0 },
          ],
          open: ['Would you try an air taxi? Why or why not? (2 frases em inglês)'],
        },
      },
      mid: {
        blocks: [
          { t: 'listen', title: 'Air taxis', text: 'Flying cars used to be science fiction, but that is changing fast. Several companies are building electric vertical take-off and landing aircraft, known as eVTOLs. They work a bit like big drones with seats. Elon Musk has also said Tesla is working on a flying car, although he has not shown it to the public yet. Supporters say air taxis could cut a one-hour drive to ten minutes. However, there are serious challenges: the batteries are heavy, the vehicles must be extremely safe, and cities need places to land. At first, a ride will probably cost much more than a normal taxi.' },
          { t: 'tip', text: 'Ouça uma vez só para entender a ideia geral; na segunda, preste atenção nos detalhes.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What are eVTOLs compared to?', options: ['Big drones with seats', 'Small trains', 'Electric bicycles'], a: 0 },
            { q: 'What has Elon Musk done, according to the audio?', options: ['He sold the first flying car', 'He said Tesla is working on one', 'He banned flying cars'], a: 1 },
            { q: 'Which is NOT a challenge mentioned?', options: ['Heavy batteries', 'Places to land', 'Lack of pilots'], a: 2 },
          ],
          open: ['Would you pay more for a ten-minute air taxi ride? Explain.', 'Write two new words you heard and what they mean.'],
        },
      },
      adv: {
        blocks: [
          { t: 'listen', title: 'The flying car debate', text: 'For decades, the flying car has been the ultimate symbol of a future that never quite arrived. Today, however, dozens of start-ups and aerospace giants are racing to certify electric air taxis, and Elon Musk has hinted that Tesla could unveil its own flying vehicle. Advocates argue that these aircraft could ease congestion and cut emissions, since they run on electricity rather than jet fuel. Critics are less enthusiastic. They point out that certification is painfully slow, that a network of rooftop landing pads, or vertiports, would be expensive to build, and that early services may end up as a luxury for the wealthy rather than a solution for ordinary commuters. Noise, privacy and air traffic control are further concerns that regulators have yet to resolve.' },
          { t: 'tip', text: 'Listen once for gist and once for detail. Take notes on the arguments for and against.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'Why do advocates say air taxis could help the environment?', options: ['They fly very slowly', 'They run on electricity', 'They carry many passengers'], a: 1 },
            { q: 'What is a "vertiport"?', options: ['A landing pad for air taxis', 'A type of battery', 'A traffic law'], a: 0 },
            { q: 'What is the critics’ concern about early services?', options: ['They will be free', 'They may only serve the wealthy', 'They will replace buses'], a: 1 },
          ],
          open: ['Do you think flying cars will solve traffic or create new problems? Give two arguments.', 'Which arguments in the audio do you find most convincing, and why?'],
        },
      },
    },
  },

  3: {
    skill: 'Speaking', title: 'My AI assistant & my goals for 2027',
    intro: 'Hoje é dia de soltar a voz. A gravação fica salva aqui na plataforma para os professores ouvirem.',
    tiers: {
      starter: {
        blocks: [
          { t: 'steps', items: SHADOWING_STEPS },
          { t: 'speak', items: [
            'Hello, my name is Ana.',
            'I am from Brazil.',
            'I like music and movies.',
            'I use my phone every day.',
            'My goal for 2027 is to speak English.',
          ] },
          { t: 'tip', text: 'Não se preocupe com erros: repetir em voz alta já é um grande passo! Troque "Ana" pelo seu nome.' },
        ],
        task: { kind: 'audio', prompt: 'Grave você repetindo as 5 frases (com o seu nome). Fale devagar, sem pressa.', maxSeconds: 90 },
      },
      basic: {
        blocks: [
          { t: 'steps', items: SHADOWING_STEPS },
          { t: 'speak', items: [
            'I ask my AI assistant to plan my day.',
            'It reminds me to drink water.',
            'I use it to translate new words.',
            'Sometimes it makes mistakes, so I check the answers.',
            'My goal for 2027 is to speak English with confidence.',
          ] },
        ],
        task: { kind: 'audio', prompt: 'Grave você lendo as 5 frases no ritmo da voz (shadowing). Depois, diga uma meta sua para 2027.', maxSeconds: 120 },
      },
      mid: {
        blocks: [
          { t: 'p', text: 'Use uma IA no modo de voz (por exemplo, o Gemini ou o ChatGPT no celular) e converse por pelo menos 10 minutos sobre o tema: My goals for 2027.' },
          { t: 'steps', items: [
            'Mantenha o diálogo: faça perguntas e responda ao que a IA perguntar.',
            'Foque na fluidez: não se preocupe em ser perfeito, priorize falar com naturalidade.',
            'No fim, pense: quais palavras novas apareceram? Quais foram minhas dificuldades?',
          ] },
          { t: 'prompt', text: 'Let’s have a conversation in English about my goals for 2027. Ask me one question at a time and keep the conversation going. Correct my biggest mistakes at the end.' },
        ],
        task: { kind: 'audio', prompt: 'Grave de 1 a 2 minutos em inglês: suas metas para 2027, 3 palavras novas da conversa e sua maior dificuldade.', maxSeconds: 150 },
      },
      adv: {
        blocks: [
          { t: 'p', text: 'Use a voice-mode AI (Gemini, ChatGPT or similar) and talk for at least 10 minutes about: My goals for 2027 — and the role AI will play in them.' },
          { t: 'steps', items: [
            'Keep it interactive: challenge the AI, ask follow-up questions, disagree politely.',
            'Prioritise fluency and speed over perfection.',
            'Afterwards, reflect: which words or phrases were new or hard to use? Where did you hesitate?',
          ] },
          { t: 'prompt', text: 'Act as a curious interviewer. Interview me in English about my goals for 2027 and how I plan to use AI to reach them. Ask challenging follow-up questions, one at a time. At the end, list the three most important mistakes I made.' },
        ],
        task: { kind: 'audio', prompt: 'Record 2 minutes: summarise your goals for 2027, the role of AI in them, and the language points you struggled with.', maxSeconds: 180 },
      },
    },
  },

  4: {
    skill: 'Reading', title: 'Robots at home',
    intro: 'Robôs humanoides que dobram roupa e lavam louça já estão em teste. Leia, marque o que entendeu e responda.',
    tiers: {
      starter: {
        blocks: [
          { t: 'reading', title: 'My robot', text: 'This is Rob. Rob is a robot. He is small and white. He has two arms. Rob lives in my house. In the morning, Rob makes coffee. In the afternoon, he cleans the kitchen. Rob is my friend!' },
          { t: 'tip', text: 'Leia devagar, quantas vezes quiser. Palavras novas: robot = robô · arms = braços · morning = manhã · afternoon = tarde · kitchen = cozinha · friend = amigo.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What is Rob?', options: ['A robot', 'A dog', 'A boy'], a: 0 },
            { q: 'What colour is Rob?', options: ['Black', 'White', 'Green'], a: 1 },
            { q: 'What does Rob make in the morning?', options: ['Coffee', 'Cake', 'Pizza'], a: 0 },
          ],
          open: ['Escreva 3 palavras do texto que você aprendeu e o significado.'],
        },
      },
      basic: {
        blocks: [
          { t: 'steps', items: MARKED_READING },
          { t: 'reading', title: 'Meet Max, the home robot', text: 'Max is a robot. He lives with the Silva family. Max is tall and grey, and he has two arms and two legs. Every morning, he makes coffee and opens the windows. In the afternoon, he cleans the kitchen and folds the clothes. Max can talk, but he speaks slowly. The children love him because he plays games with them. But Max has a problem: he is very expensive, and his battery only lasts four hours. Every night, Max sleeps next to his charger.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What does Max do every morning?', options: ['He cleans the kitchen', 'He makes coffee', 'He plays games'], a: 1 },
            { q: 'Why do the children love Max?', options: ['He plays games with them', 'He is cheap', 'He speaks fast'], a: 0 },
            { q: 'What is Max’s problem?', options: ['He cannot talk', 'His battery is short', 'He has no arms'], a: 1 },
          ],
          open: ['Escreva 3 palavras novas do texto e o significado.'],
        },
      },
      mid: {
        blocks: [
          { t: 'steps', items: MARKED_READING },
          { t: 'reading', title: 'The robot that folds your laundry', text: 'Several tech companies are now testing humanoid robots designed to help at home. These machines can load the dishwasher, fold laundry and even water the plants. Most of them learn by watching videos of people doing housework, and some are controlled remotely by a human operator when they get stuck. Early buyers say the robots are impressive but slow: folding a basket of clothes can take almost an hour. Privacy is another worry, because the robots use cameras to move around the house. Even so, many experts believe that home robots will become as common as robot vacuum cleaners within the next decade.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'How do most of these robots learn?', options: ['By reading manuals', 'By watching videos of people', 'By talking to other robots'], a: 1 },
            { q: 'What happens when a robot gets stuck?', options: ['A human operator can control it', 'It turns off forever', 'It calls the police'], a: 0 },
            { q: 'Why is privacy a worry?', options: ['The robots are noisy', 'The robots use cameras', 'The robots are expensive'], a: 1 },
          ],
          open: ['Would you have a robot like this at home? Why or why not?'],
        },
      },
      adv: {
        blocks: [
          { t: 'steps', items: [
            'Copy the text into your notebook or notes app.',
            'Use colours: green = understood well · yellow = not completely sure · red = did not understand.',
            'Research the red parts, reread the text and answer the questions.',
          ] },
          { t: 'reading', title: 'Should we welcome humanoids into our homes?', text: 'The promise is seductive: a tireless humanoid that cooks, cleans and looks after elderly relatives. Backed by billions in investment, companies are rushing to bring such robots to market, and early demonstrations have gone viral. Yet behind the polished videos lies a more complicated reality. Many prototypes still depend on remote human "teleoperators", raising questions about who exactly is watching through the robot’s cameras. Others struggle with tasks a child finds trivial, such as picking up a sock without knocking over a glass. Ethicists also warn that outsourcing care to machines could deepen loneliness among older people, even as it eases the burden on overstretched families. The technology may well mature, but whether it should be invited into our most private spaces is a question society has barely begun to debate.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What does "teleoperators" refer to in the text?', options: ['Humans controlling robots remotely', 'Robot repair shops', 'TV presenters'], a: 0 },
            { q: 'Why does the author mention picking up a sock?', options: ['To show robots are cheap', 'To show simple tasks are still hard for robots', 'To describe a viral video'], a: 1 },
            { q: 'What is the ethicists’ concern?', options: ['Robots will be too slow', 'Care by machines could increase loneliness', 'Robots will replace teachers'], a: 1 },
          ],
          open: ['Summarise the author’s position in two or three sentences, then say whether you agree.'],
        },
      },
    },
  },

  5: {
    skill: 'Writing', title: 'A street in 2035',
    intro: 'Já pensou como seria descrever uma cena do futuro em inglês? Imagine uma rua da sua cidade em 2035: drones entregando comida, carros autônomos, robôs, telões… Descreva tudo o que você "vê".',
    tiers: {
      starter: {
        blocks: [
          { t: 'p', text: 'Escreva frases bem curtas sobre o que você "vê". Pode seguir o modelo e trocar as palavras.' },
          { t: 'tip', text: 'Modelo: There is a drone. There are two robots. The street is clean. The people are happy. Palavras úteis: car = carro · robot = robô · screen = telão · street = rua · clean = limpa · quiet = silenciosa.' },
        ],
        task: { kind: 'text', prompt: 'Escreva pelo menos 4 frases curtas em inglês sobre a rua em 2035.', minWords: 15 },
      },
      basic: {
        blocks: [
          { t: 'p', text: 'Fale do ambiente, das pessoas, das ações e dos objetos. Use frases simples.' },
          { t: 'tip', text: 'Palavras úteis: drone, robot, screen, street, flying, delivering, walking, there is / there are, quiet, busy, clean.' },
        ],
        task: { kind: 'text', prompt: 'Descreva a rua em 2035 com pelo menos 5 frases em inglês.', minWords: 40 },
      },
      mid: {
        blocks: [
          { t: 'p', text: 'Seja o mais detalhado possível: o ambiente, as ações, as emoções das pessoas, os sons, os objetos. Pode usar tradutor e IA para palavras soltas, mas tente usar o vocabulário que você já tem.' },
        ],
        task: { kind: 'text', prompt: 'Descreva a cena em pelo menos um parágrafo em inglês.', minWords: 80 },
      },
      adv: {
        blocks: [
          { t: 'p', text: 'Describe the scene in rich detail — setting, actions, emotions, sounds — and add a twist: something unexpected happens on this street. Use a variety of tenses and descriptive vocabulary.' },
        ],
        task: { kind: 'text', prompt: 'Write your description in English (at least two paragraphs).', minWords: 150 },
      },
    },
  },

  7: {
    skill: 'Vocabulary', title: 'My perfect Sunday',
    intro: 'Domingo é dia de descansar… e de aprender o vocabulário do tempo livre! Leia, responda e conte como seria o seu domingo perfeito.',
    tiers: {
      starter: {
        blocks: [
          { t: 'reading', title: 'Sunday', text: 'On Sunday, I wake up late. I eat bread and drink coffee. In the afternoon, I watch a movie with my family. At night, I listen to music. I love Sundays!' },
          { t: 'tip', text: 'Palavras novas: wake up = acordar · late = tarde · bread = pão · movie = filme · family = família · night = noite.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'When does the person wake up?', options: ['Early', 'Late', 'At night'], a: 1 },
            { q: 'What do they drink?', options: ['Coffee', 'Juice', 'Water'], a: 0 },
            { q: 'What do they do at night?', options: ['Watch a movie', 'Listen to music', 'Play football'], a: 1 },
          ],
          open: ['Escreva 2 frases em inglês sobre o seu domingo. Ex.: On Sunday, I sleep a lot.'],
        },
      },
      basic: {
        blocks: [
          { t: 'reading', title: 'A lazy Sunday', text: 'Last Sunday was perfect. I slept until ten o’clock and had pancakes for breakfast. Then I called my best friend and we went to the park by bike. We sat under a tree, ate ice cream and talked for hours. In the evening, I watched two episodes of my favourite series and went to bed early. No alarm, no emails, no stress!' },
          { t: 'tip', text: 'Expressões do tempo livre: sleep until = dormir até · go by bike = ir de bicicleta · hang out = sair com amigos · go to bed early = dormir cedo.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What did the person have for breakfast?', options: ['Bread', 'Pancakes', 'Eggs'], a: 1 },
            { q: 'How did they go to the park?', options: ['By car', 'By bus', 'By bike'], a: 2 },
            { q: 'What did they do in the evening?', options: ['Watched a series', 'Went to a party', 'Worked'], a: 0 },
          ],
          open: ['Conte em inglês, em 3 frases, o que você fez no último domingo.'],
        },
      },
      mid: {
        blocks: [
          { t: 'p', text: 'Imagine o seu domingo perfeito em 2035: onde você está, com quem, o que faz de manhã, à tarde e à noite, e como a tecnologia ajuda (ou atrapalha) o seu descanso.' },
          { t: 'tip', text: 'Use estas expressões: sleep in · chill out · binge-watch · hang out with · get some fresh air · switch off my phone.' },
        ],
        task: { kind: 'text', prompt: 'Descreva o seu domingo perfeito em 2035, em inglês, usando pelo menos 3 expressões da dica.', minWords: 70 },
      },
      adv: {
        blocks: [
          { t: 'p', text: 'In an always-online world, is rest becoming a luxury? Describe your ideal digital-free Sunday and argue whether people should "switch off" one day a week.' },
          { t: 'tip', text: 'Useful vocabulary: unwind · recharge · digital detox · FOMO (fear of missing out) · to be glued to a screen · work-life balance.' },
        ],
        task: { kind: 'text', prompt: 'Write your description and your opinion in English (at least two paragraphs).', minWords: 120 },
      },
    },
  },

  8: {
    skill: 'Speaking', title: 'A message to a beginner',
    intro: 'Grave um áudio em inglês aqui mesmo na plataforma. Os professores vão ouvir e avaliar.',
    tiers: {
      starter: {
        blocks: [
          { t: 'p', text: 'Grave um áudio curtinho se apresentando em inglês. Ouça o modelo, repita e depois troque pelas suas informações.' },
          { t: 'speak', items: [
            'Hi! My name is Lucas.',
            'I am twenty years old.',
            'I live in a big city.',
            'English is difficult, but I like it.',
            'I study English with music.',
          ] },
        ],
        task: { kind: 'audio', prompt: 'Grave de 30 segundos a 1 minuto: seu nome, sua idade, sua cidade e o que você acha do inglês.', maxSeconds: 90 },
      },
      basic: {
        blocks: [
          { t: 'p', text: 'Fale de 1 a 3 minutos sobre as suas maiores dificuldades no inglês. Pode escrever um roteiro antes e misturar frases em português e em inglês.' },
          { t: 'steps', items: ['Sua opinião geral sobre o idioma.', 'As partes mais difíceis para você.', 'Uma coisa que está ajudando você a aprender (um app, uma música, uma série…).'] },
        ],
        task: { kind: 'audio', prompt: 'Grave de 1 a 3 minutos.', maxSeconds: 180 },
      },
      mid: {
        blocks: [
          { t: 'p', text: 'Grave uma mensagem para quem está começando a aprender inglês hoje. Se for difícil falar sem roteiro, escreva antes e leia.' },
          { t: 'steps', items: ['Sua opinião sobre o idioma.', 'Avisos: erros comuns e as partes mais difíceis.', 'Dicas: estratégias e ferramentas que funcionaram (inclusive IA, apps e redes sociais).'] },
        ],
        task: { kind: 'audio', prompt: 'Grave de 1 a 3 minutos em inglês.', maxSeconds: 180 },
      },
      adv: {
        blocks: [
          { t: 'p', text: 'Record a message for someone who is starting to learn English today. Show your language awareness, fluency and ability to communicate spontaneously.' },
          { t: 'steps', items: ['Your overall view of the language.', 'Warnings: common mistakes and the hardest parts.', 'Tips: strategies and tools that really worked, including how to use AI wisely.'] },
        ],
        task: { kind: 'audio', prompt: 'Record 1 to 3 minutes in English.', maxSeconds: 180 },
      },
    },
  },

  9: {
    skill: 'Grammar', title: 'Talking about tech',
    intro: 'Leia a explicação, veja os exemplos e responda ao quiz. A correção aparece na hora.',
    tiers: {
      starter: {
        blocks: [
          { t: 'grammar', title: 'Verb to be (ser / estar)', rows: [
            ['I am', 'I am Brazilian. · I am happy.'],
            ['You / We / They are', 'You are my friend. · They are at school.'],
            ['He / She / It is', 'She is a teacher. · It is a robot.'],
            ['Negativa: not', 'I am not tired. · He is not (isn’t) at home.'],
          ] },
          { t: 'tip', text: 'Em português, "ser" e "estar" são verbos diferentes. Em inglês, os dois são o mesmo verbo: to be.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'I ___ a student.', options: ['am', 'is', 'are'], a: 0 },
            { q: 'She ___ my sister.', options: ['am', 'is', 'are'], a: 1 },
            { q: 'We ___ from Brazil.', options: ['am', 'is', 'are'], a: 2 },
            { q: 'The robot ___ small.', options: ['is', 'are', 'am'], a: 0 },
            { q: 'They ___ happy today.', options: ['is', 'am', 'are'], a: 2 },
            { q: 'He ___ not at home.', options: ['are', 'is', 'am'], a: 1 },
          ],
        },
      },
      basic: {
        blocks: [
          { t: 'grammar', title: 'Present simple × present continuous', rows: [
            ['Present simple: rotina, fatos', 'I check my phone every morning. · She uses an AI app.'],
            ['Present continuous: agora, neste momento', 'I am watching a video now. · They are playing online.'],
            ['Verbo to be', 'I am · you are · he/she/it is · we/they are'],
          ] },
          { t: 'tip', text: 'Palavras como every day, usually, always pedem o present simple. Now, right now, at the moment pedem o present continuous.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'My brother ___ video games every weekend.', options: ['play', 'plays', 'is playing'], a: 1 },
            { q: 'Look! The drone ___ over our house right now.', options: ['flies', 'fly', 'is flying'], a: 2 },
            { q: 'I ___ a student.', options: ['am', 'is', 'are'], a: 0 },
            { q: 'We usually ___ voice messages.', options: ['send', 'sends', 'are sending'], a: 0 },
            { q: 'She ___ to a podcast at the moment.', options: ['listens', 'is listening', 'listen'], a: 1 },
            { q: 'My phone ___ very fast.', options: ['are', 'am', 'is'], a: 2 },
          ],
        },
      },
      mid: {
        blocks: [
          { t: 'grammar', title: 'Future forms: will, going to, present continuous', rows: [
            ['will: previsões e decisões na hora', 'AI will change many jobs. · I’ll answer the message now.'],
            ['going to: planos e evidências', 'I’m going to learn to code this year. · Look at the sky, it’s going to rain.'],
            ['present continuous: compromissos marcados', 'I’m meeting my team on Zoom tomorrow at 9.'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'I think robots ___ do most housework in 2040.', options: ['will', 'are doing', 'do'], a: 0 },
            { q: 'I’ve already bought the course. I ___ study programming.', options: ['will', 'am going to', 'study'], a: 1 },
            { q: 'We ___ the new game tonight at 8 — it’s in my calendar.', options: ['are playing', 'will play', 'play'], a: 0 },
            { q: '"The battery is at 1%." "OK, I ___ charge it."', options: ['am going to', '’ll', 'am charging'], a: 1 },
            { q: 'Look at that queue! The tickets ___ sell out.', options: ['are going to', 'will be', 'are selling'], a: 0 },
            { q: 'Experts say flying taxis ___ cheaper in the future.', options: ['are becoming', 'will become', 'become'], a: 1 },
          ],
        },
      },
      adv: {
        blocks: [
          { t: 'grammar', title: 'Advanced passives', rows: [
            ['Present continuous passive', 'AI is being used to diagnose diseases.'],
            ['Present perfect passive', 'Millions of jobs have been transformed by automation.'],
            ['Passive with modals', 'Deepfakes must be labelled clearly.'],
            ['Impersonal passive', 'It is believed that robotaxis will spread quickly. · Musk is said to be planning a flying car.'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'New safety rules ___ by regulators at the moment.', options: ['are being written', 'are written', 'have written'], a: 0 },
            { q: 'Over a billion photos ___ with AI tools since last year.', options: ['have been edited', 'were editing', 'are editing'], a: 0 },
            { q: 'It ___ that the company will launch the product soon.', options: ['is expected', 'expects', 'is expecting'], a: 0 },
            { q: 'Personal data ___ without permission.', options: ['should not share', 'should not be shared', 'should not been shared'], a: 1 },
            { q: 'The CEO ___ to be considering a new factory.', options: ['says', 'is said', 'said'], a: 1 },
            { q: 'By 2030, most cars ___ by software updates.', options: ['will have been improved', 'will improve', 'have been improved'], a: 0 },
          ],
        },
      },
    },
  },

  10: {
    skill: 'Music', title: 'Learn with your favourite song',
    intro: 'Hoje você junta audição, leitura, fala e escrita usando uma música de que você gosta (de preferência um lançamento recente, com a letra bem pronunciada).',
    all: {
      blocks: [
        { t: 'steps', items: [
          'Escuta focada: ouça sem letra e sem tradução, prestando atenção na pronúncia, nos acentos das palavras e no ritmo.',
          'Estudo da letra: abra a letra em inglês, marque com uma cor as palavras que você conhece e com outra as que não conhece. Pesquise as desconhecidas.',
          'Pronúncia: ouça lendo em pensamento, depois cante junto lendo em voz alta. Se precisar, diminua a velocidade do vídeo e vá acelerando.',
          'Desafio: cante sem olhar a letra.',
          'Escrita: conte em inglês a história da música.',
        ] },
        { t: 'tip', text: 'Ouvir uma música sem objetivo não ensina inglês: a escuta precisa ser focada.' },
      ],
    },
    tiers: {
      starter: {
        blocks: [{ t: 'tip', text: 'Nível A1: escolha uma música lenta e bem conhecida. Não precisa entender tudo: foque nas palavras que se repetem no refrão.' }],
        task: { kind: 'text', prompt: 'Escreva o nome da música e do artista e 5 palavras novas que você aprendeu, com o significado.', minWords: 12 },
      },
      basic: { task: { kind: 'text', prompt: 'Escreva o nome da música e do artista, 5 palavras novas e, em pelo menos 3 frases em inglês, a história da música.', minWords: 30 } },
      mid: { task: { kind: 'text', prompt: 'Escreva o nome da música e do artista, 5 palavras novas e a história da música em inglês.', minWords: 60 } },
      adv: { task: { kind: 'text', prompt: 'Write the song title and artist, five new words or expressions, and the story behind the lyrics in English.', minWords: 100 } },
    },
  },

  11: {
    skill: 'Game', title: 'Verb board game',
    intro: 'Vamos jogar! Use o dado virtual aqui da tela.',
    all: {
      blocks: [
        { t: 'board', verbs: VERBS, subjects: SUBJECTS },
        { t: 'steps', items: [
          'Role o dado: o número diz quantas casas você anda no tabuleiro (cada casa tem um verbo).',
          'Role de novo: o número diz o sujeito (1 = I, 2 = You, 3 = He/She, 4 = We, 5 = You plural, 6 = They).',
          'Escreva uma frase com aquele verbo e aquele sujeito, no tempo verbal da sua faixa.',
          'Jogue até chegar ao FINISH. Depois, peça para uma IA corrigir as suas frases.',
        ] },
      ],
    },
    tiers: {
      starter: { blocks: [{ t: 'tip', text: 'Nível A1: frases bem curtas no presente. Com he/she, coloque -s no verbo. Ex.: I play. · She plays. · They work.' }], task: { kind: 'text', prompt: 'Escreva pelo menos 6 frases curtas do jogo.', minWords: 18 } },
      basic: { blocks: [{ t: 'tip', text: 'Tempo verbal: present simple. Bônus: fale de tecnologia ou redes sociais (ex.: She watches videos on her phone).' }], task: { kind: 'text', prompt: 'Escreva pelo menos 6 frases do jogo.', minWords: 30 } },
      mid: { blocks: [{ t: 'tip', text: 'Tempo verbal: past simple. Bônus: conte o que aconteceu no seu fim de semana.' }], task: { kind: 'text', prompt: 'Escreva pelo menos 6 frases do jogo.', minWords: 40 } },
      adv: { blocks: [{ t: 'tip', text: 'Tense: present perfect or second conditional. Make each sentence about technology or current events.' }], task: { kind: 'text', prompt: 'Write at least 6 sentences from the game.', minWords: 50 } },
    },
  },

  12: {
    skill: 'Listening + Writing', title: 'Dictation',
    intro: 'Ditado! Ouça cada frase e escreva exatamente o que entendeu. Depois de enviar, você vê a frase certa e a sua nota.',
    tiers: {
      starter: { task: { kind: 'dictation', sentences: [
        'I have a phone.',
        'My name is Ana.',
        'The cat is black.',
        'I like music.',
        'We are friends.',
      ] } },
      basic: { task: { kind: 'dictation', sentences: [
        'I watch videos on my phone every day.',
        'My sister uses an app to learn English.',
        'The new game is very popular.',
        'We send voice messages to our friends.',
        'It is hot today, so I drink a lot of water.',
      ] } },
      mid: { task: { kind: 'dictation', sentences: [
        'Many people work from home three days a week.',
        'Electric cars are becoming cheaper every year.',
        'She posted a video that got a million views.',
        'I asked an AI tool to help me plan my trip.',
        'The concert tickets sold out in five minutes.',
      ] } },
      adv: { task: { kind: 'dictation', sentences: [
        'Streaming platforms have completely changed the way we listen to music.',
        'Experts warn that deepfake videos are becoming harder to detect.',
        'If cities invested more in public transport, traffic would improve.',
        'The company announced that its robotaxis would soon operate in more cities.',
        'Despite the heat wave, thousands of fans attended the festival.',
      ] } },
    },
  },

  14: {
    skill: 'Writing', title: 'Solve the problem',
    intro: 'Hoje é dia de resolver um problema em inglês. Escreva uma mensagem ou e-mail completo.',
    tiers: {
      starter: {
        blocks: [
          { t: 'reading', title: 'Situação', text: 'Você comprou um fone de ouvido pela internet e ele chegou quebrado. Escreva uma mensagem curta para a loja pedindo um novo.' },
          { t: 'tip', text: 'Modelo: Hello! My name is Ana. I bought headphones. They are broken. I want new headphones, please. Thank you! (bought = comprei · broken = quebrado)' },
        ],
        task: { kind: 'text', prompt: 'Escreva sua mensagem em inglês (pode seguir o modelo e trocar as palavras).', minWords: 15 },
      },
      basic: {
        blocks: [{ t: 'reading', title: 'Situação', text: 'Você comprou fones de ouvido bluetooth numa loja online. Eles chegaram com a caixa amassada e só um lado funciona. Escreva uma mensagem para a loja: explique o problema, diga quando comprou e peça a troca ou o dinheiro de volta.' }],
        task: { kind: 'text', prompt: 'Escreva sua mensagem em inglês.', minWords: 50 },
      },
      mid: {
        blocks: [{ t: 'reading', title: 'Situação', text: 'Você pediu uma corrida por aplicativo até o aeroporto. O motorista fez um caminho muito mais longo, você quase perdeu o voo e o app cobrou o dobro do valor estimado. Escreva um e-mail para o suporte: descreva o que aconteceu, mostre por que a cobrança está errada e proponha uma solução (reembolso parcial ou créditos).' }],
        task: { kind: 'text', prompt: 'Escreva seu e-mail em inglês.', minWords: 90 },
      },
      adv: {
        blocks: [{ t: 'reading', title: 'Situation', text: 'Your city council has decided to ban smartphones in all public schools, including during breaks, starting next term. Write a long social media post or an open letter to the community and the council. Take a clear position (for or against), use evidence and examples, address the opposing view, and propose a realistic alternative. Your goal is to persuade.' }],
        task: { kind: 'text', prompt: 'Write your post or letter in English.', minWords: 150 },
      },
    },
  },

  15: {
    skill: 'Review', title: 'Your AI tutor',
    intro: 'Pausa estratégica: olhe para trás e use a IA como professora particular para atacar os seus "calcanhares de Aquiles" desta maratona.',
    all: {
      blocks: [
        { t: 'steps', items: [
          'Revise o que você fez nos dias anteriores. Quais tópicos geraram mais dúvidas (um tempo verbal, um vocabulário, uma estrutura)?',
          'Liste de 3 a 5 tópicos em que você quer se aprofundar.',
          'Cole a lista na IA usando o comando abaixo e faça o quiz.',
          'Preste atenção nas explicações de cada resposta e, se quiser, procure vídeos sobre os pontos mais difíceis.',
        ] },
        { t: 'prompt', text: AI_REVIEW_PROMPT },
      ],
      task: { kind: 'text', prompt: 'Escreva os tópicos que você escolheu, quantas perguntas acertou no quiz da IA e o que aprendeu com as explicações.', minWords: 30 },
    },
  },

  16: {
    skill: 'Reading', title: 'The group chat',
    intro: 'Hoje você lê uma conversa de grupo, do jeito que a gente escreve no celular. Entenda o contexto e responda.',
    tiers: {
      starter: {
        blocks: [{ t: 'chat', title: 'Pizza tonight? 🍕', messages: [
          ['Ana', 'Hi! Pizza tonight?'],
          ['Leo', 'Yes! What time?'],
          ['Ana', 'At 8 pm.'],
          ['Bia', 'I can go too!'],
          ['Leo', 'Great! See you!'],
        ] }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What do they want to eat?', options: ['Pizza', 'Sushi', 'Cake'], a: 0 },
            { q: 'What time?', options: ['At 6 pm', 'At 8 pm', 'At 10 pm'], a: 1 },
            { q: 'Can Bia go?', options: ['Yes', 'No', 'Maybe'], a: 0 },
          ],
          open: ['Escreva uma resposta curta para o grupo em inglês. Ex.: Yes! I love pizza!'],
        },
      },
      basic: {
        blocks: [{ t: 'chat', title: 'Weekend plans 🎶', messages: [
          ['Ana', 'Hi guys! The festival tickets are on sale now!'],
          ['Leo', 'Really? How much are they?'],
          ['Ana', '80 dollars. I want to buy two.'],
          ['Bia', 'I can’t go on Saturday. I work in the morning.'],
          ['Leo', 'What about Sunday?'],
          ['Bia', 'Sunday is perfect!'],
          ['Ana', 'Great! I’m buying three tickets for Sunday now.'],
          ['Leo', 'Thanks, Ana! I’ll send you the money today.'],
        ] }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'How much is one ticket?', options: ['$18', '$80', '$8'], a: 1 },
            { q: 'Why can’t Bia go on Saturday?', options: ['She is sick', 'She works in the morning', 'She has no money'], a: 1 },
            { q: 'How many tickets does Ana buy?', options: ['Two', 'Three', 'Four'], a: 1 },
          ],
          open: ['Escreva uma resposta para o grupo, em inglês, como se você também fosse ao festival.'],
        },
      },
      mid: {
        blocks: [{ t: 'chat', title: 'Concert drama 😬', messages: [
          ['Rafa', 'guys I found tickets for the concert for half price!!'],
          ['Julia', 'wait where?'],
          ['Rafa', 'some guy on Instagram, he just wants a Pix first'],
          ['Theo', 'ngl that sounds like a scam'],
          ['Julia', 'yeah tbh the official site sold out in minutes'],
          ['Rafa', 'but he has lots of followers…'],
          ['Theo', 'followers can be bought lol. ask him for a video call or pay with the official resale app'],
          ['Rafa', 'ok ok you’re right, I’ll check the official resale first 🙏'],
        ] }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What does "ngl" mean?', options: ['Not gonna lie', 'Never give less', 'No good luck'], a: 0 },
            { q: 'Why does Theo think it is a scam?', options: ['The price is too high', 'The seller wants payment first and the tickets are cheap', 'The concert was cancelled'], a: 1 },
            { q: 'What does Rafa decide to do?', options: ['Pay the seller now', 'Check the official resale first', 'Forget the concert'], a: 1 },
          ],
          open: ['Escreva a próxima mensagem do grupo em inglês, dando um conselho para o Rafa.'],
        },
      },
      adv: {
        blocks: [{ t: 'chat', title: 'Is it real? 🤖', messages: [
          ['Mia', 'Have you seen the video of the president dancing at the airport? 😂'],
          ['Sam', 'Hold on, that’s a deepfake. Look at the hands — they glitch every few seconds.'],
          ['Mia', 'No way, it’s got two million views and the news shared it.'],
          ['Kai', 'Doesn’t mean a thing. Half the accounts sharing it popped up last week. Classic engagement bait.'],
          ['Sam', 'Exactly. Reverse-search the first frame — it’s lifted from a 2019 clip.'],
          ['Mia', 'Ugh, you’re right. I almost forwarded it to my family group. Lesson learned.'],
          ['Kai', 'Happens to the best of us. Rule of thumb: if it makes you furious or ecstatic, double-check before you share.'],
        ] }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What clue does Sam use first to spot the fake?', options: ['The audio', 'The glitching hands', 'The date'], a: 1 },
            { q: 'What does "engagement bait" mean here?', options: ['Content made to get clicks and shares', 'A fishing technique', 'A paid advertisement'], a: 0 },
            { q: 'What is Kai’s rule of thumb?', options: ['Never use social media', 'Double-check content that triggers strong emotions', 'Only trust videos with many views'], a: 1 },
          ],
          open: ['Write the next message in the chat: share a tip for spotting fake content online.'],
        },
      },
    },
  },

  17: {
    skill: 'Writing', title: 'Story time',
    intro: 'Hoje você vira escritor: transforme uma situação atual em uma narrativa.',
    tiers: { starter: STORY_STARTER, basic: story(60), mid: story(100), adv: story(150) },
  },

  18: {
    skill: 'Reading', title: 'The day the internet stopped',
    intro: 'Leia um conto curto. Sublinhe as palavras novas e tente entender o contexto geral, mesmo sem saber todas as palavras.',
    tiers: {
      starter: {
        blocks: [
          { t: 'reading', title: 'No internet', text: 'Today there is no internet. Lucas has no messages. He is bored. He goes to the kitchen. His grandmother is there. They make a cake. It is a chocolate cake. Lucas is happy!' },
          { t: 'tip', text: 'Palavras novas: today = hoje · bored = entediado · grandmother = avó · cake = bolo · happy = feliz.' },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'Is there internet today?', options: ['Yes', 'No', 'A little'], a: 1 },
            { q: 'Who is in the kitchen?', options: ['His grandmother', 'His friend', 'His dog'], a: 0 },
            { q: 'What do they make?', options: ['A pizza', 'A cake', 'Coffee'], a: 1 },
          ],
          open: ['Escreva 3 palavras novas do texto e o significado.'],
        },
      },
      basic: {
        blocks: [{ t: 'reading', title: 'No Wi-Fi', text: 'On Monday morning, the internet stopped. Lucas woke up and looked at his phone. No messages. No videos. No music. "What can I do now?" he asked. He went to the kitchen. His grandmother was there with a big book of recipes. "Let’s make a cake," she said. They made a chocolate cake together. Then Lucas went outside. His neighbours were in the street, talking and laughing. Some children were playing football. At six o’clock, the internet came back. Lucas looked at his phone, then he put it in his pocket. "Tomorrow," he said, "I want another day like this."' }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What did Lucas make with his grandmother?', options: ['A pizza', 'A chocolate cake', 'A sandwich'], a: 1 },
            { q: 'What were the neighbours doing?', options: ['Watching TV', 'Talking and laughing', 'Sleeping'], a: 1 },
            { q: 'How did Lucas feel at the end?', options: ['He liked the day', 'He was angry', 'He was bored'], a: 0 },
          ],
          open: ['Escreva 5 palavras novas do conto e o significado.'],
        },
      },
      mid: {
        blocks: [{ t: 'reading', title: 'Offline', text: 'When the nationwide outage began at 7:42 a.m., nobody panicked at first. People restarted their routers, switched their phones off and on, and complained to anyone nearby. By lunchtime, though, the city felt strange. Card machines didn’t work, so cafés accepted only cash. Delivery apps were frozen. In Marina’s office, the team gave up on their laptops and sat around a whiteboard, solving problems with markers and coffee. To everyone’s surprise, they finished the project plan in two hours, something that usually took two weeks of emails. On the way home, Marina noticed people asking for directions and actually looking at each other on the bus. When the connection returned that evening, her phone exploded with notifications. She read a few, then switched on "do not disturb" and went for a walk.' }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'Why did cafés accept only cash?', options: ['Card machines didn’t work', 'Cash was cheaper', 'The government asked them to'], a: 0 },
            { q: 'What surprised Marina’s team?', options: ['Their laptops worked offline', 'They finished the plan much faster', 'The coffee was free'], a: 1 },
            { q: 'What did Marina do when the connection returned?', options: ['She answered all her messages', 'She turned on "do not disturb" and went for a walk', 'She went back to the office'], a: 1 },
          ],
          open: ['Escreva 5 palavras novas e conte, em inglês, o que você faria num dia sem internet.'],
        },
      },
      adv: {
        blocks: [{ t: 'reading', title: 'Signal lost', text: 'The outage lasted fourteen hours, which was, as one commentator later put it, “long enough to break a country and short enough to forget about it.” Hospitals switched to paper records, airports grounded flights, and an entire generation discovered that it no longer knew a single phone number by heart. Yet the stories that circulated afterwards were less about chaos than about rediscovery. A teenager in Porto Alegre taught her grandfather to play chess using a board that had gathered dust for a decade; a group of strangers stranded at a bus station organised an impromptu choir. Sociologists were quick to warn against romanticising the blackout — small businesses lost a day’s income, and vulnerable people were left without vital services. Still, the episode raised an uncomfortable question that lingered long after the routers blinked back to life: had we built a world that worked beautifully, provided nothing ever went wrong?' }],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'What did the commentator mean by "long enough to break a country and short enough to forget about it"?', options: ['The outage was serious but quickly forgotten', 'The outage never happened', 'The country was permanently damaged'], a: 0 },
            { q: 'Why do sociologists warn against "romanticising" the blackout?', options: ['Because nobody enjoyed it', 'Because it caused real losses for some people', 'Because it was too short'], a: 1 },
            { q: 'What is the "uncomfortable question" about?', options: ['Whether chess is still popular', 'How fragile our connected world is', 'Who caused the outage'], a: 1 },
          ],
          open: ['Explain the final question of the story in your own words and give your opinion.'],
        },
      },
    },
  },

  19: {
    skill: 'Grammar', title: 'Compare, imagine, connect',
    intro: 'Leia a explicação e responda ao quiz. A correção aparece na hora.',
    tiers: {
      starter: {
        blocks: [
          { t: 'grammar', title: 'A / an e o plural', rows: [
            ['a + som de consoante', 'a phone · a robot · a car'],
            ['an + som de vogal', 'an app · an apple · an hour'],
            ['Plural: + s', 'one phone → two phones · one car → three cars'],
            ['Plurais diferentes', 'one person → two people · one child → two children'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'I have ___ new phone.', options: ['a', 'an', 'two'], a: 0 },
            { q: 'She uses ___ app to study.', options: ['a', 'an', 'two'], a: 1 },
            { q: 'I have two ___.', options: ['cat', 'cats', 'a cat'], a: 1 },
            { q: 'There are three ___ in the car.', options: ['person', 'people', 'a person'], a: 1 },
            { q: 'It is ___ old computer.', options: ['a', 'an', 'two'], a: 1 },
            { q: 'We have four ___.', options: ['robot', 'a robot', 'robots'], a: 2 },
          ],
        },
      },
      basic: {
        blocks: [
          { t: 'grammar', title: 'Comparatives & superlatives', rows: [
            ['Adjetivo curto: + er / the + est', 'fast → faster → the fastest · cheap → cheaper → the cheapest'],
            ['Adjetivo longo: more / the most', 'expensive → more expensive → the most expensive'],
            ['Irregulares', 'good → better → the best · bad → worse → the worst'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'My new phone is ___ than my old phone.', options: ['fast', 'faster', 'the fastest'], a: 1 },
            { q: 'This is ___ game of the year!', options: ['the best', 'better', 'good'], a: 0 },
            { q: 'Electric cars are ___ than they were ten years ago.', options: ['cheap', 'more cheap', 'cheaper'], a: 2 },
            { q: 'For me, English is ___ than math.', options: ['more interesting', 'interestinger', 'the most interesting'], a: 0 },
            { q: 'Today’s weather is ___ than yesterday’s.', options: ['bad', 'worse', 'the worst'], a: 1 },
            { q: 'That is ___ expensive phone in the store.', options: ['the most', 'more', 'most'], a: 0 },
          ],
        },
      },
      mid: {
        blocks: [
          { t: 'grammar', title: 'Conditionals: zero, first and second', rows: [
            ['Zero: verdades gerais', 'If you charge a phone all night, the battery gets hot.'],
            ['First: possibilidade real no futuro', 'If it rains tomorrow, we’ll watch a series at home.'],
            ['Second: situação imaginária', 'If I had a flying car, I would fly to work.'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'If you heat ice, it ___.', options: ['melts', 'will melt', 'would melt'], a: 0 },
            { q: 'If I finish early, I ___ you a message.', options: ['send', 'will send', 'would send'], a: 1 },
            { q: 'If I ___ a million dollars, I would travel to space.', options: ['have', 'had', 'will have'], a: 1 },
            { q: 'If she studies every day, she ___ the test.', options: ['would pass', 'will pass', 'passed'], a: 1 },
            { q: 'If robots did the housework, we ___ more free time.', options: ['will have', 'have', 'would have'], a: 2 },
            { q: 'If I were you, I ___ that link.', options: ['wouldn’t click', 'won’t click', 'don’t click'], a: 0 },
          ],
        },
      },
      adv: {
        blocks: [
          { t: 'grammar', title: 'Avoiding repetition', rows: [
            ['one / ones', 'I don’t want the old model, I want the new one.'],
            ['do so / do the same', 'Many cities banned scooters, and ours may do so too.'],
            ['so / not', '"Will prices fall?" "I hope so." · "Is it a deepfake?" "I think not."'],
            ['ellipsis', 'She can code in Python, and so can I. · I wanted to go, but I couldn’t.'],
          ] },
        ],
        task: {
          kind: 'quiz',
          questions: [
            { q: 'These earbuds are broken. Can I exchange them for new ___?', options: ['one', 'ones', 'them'], a: 1 },
            { q: '"Is the event sold out?" "I’m afraid ___."', options: ['so', 'it', 'yes'], a: 0 },
            { q: 'Several companies cut prices, and others are expected to ___.', options: ['do so', 'make so', 'do it so'], a: 0 },
            { q: 'He can’t speak French, and neither ___ I.', options: ['do', 'can', 'am'], a: 1 },
            { q: '"Will robots replace teachers?" "I hope ___."', options: ['not', 'no', 'don’t'], a: 0 },
            { q: 'I meant to reply to your message, but I forgot ___.', options: ['to', 'it to', 'to do'], a: 0 },
          ],
        },
      },
    },
  },

  20: {
    skill: 'Review', title: 'My 21-day journey',
    intro: 'Parabéns, você chegou ao fim! Hoje você conta a sua trajetória como se fossem 3 slides de uma apresentação. Pode escrever em português ou em inglês (em inglês vale mais aprendizado!).',
    all: {
      blocks: [
        { t: 'steps', items: [
          'Slide 1 · Estudos e competências: o que você mais desenvolveu? Listening? Perdeu a vergonha de falar? Mais vocabulário?',
          'Slide 2 · Desafios e superações: quais foram as maiores dificuldades (tempo, um tópico de gramática, desânimo) e como você contornou?',
          'Slide 3 · A milha extra e conexões: o que você fez além das atividades (músicas, séries, celular em inglês)? Quem inspirou você no desafio?',
        ] },
      ],
      task: { kind: 'text', prompt: 'Escreva os seus 3 slides (Slide 1, Slide 2 e Slide 3).', minWords: 60 },
    },
  },
};

/**
 * Atividades extras para recuperar dias perdidos (0,5 ponto cada): uma por dia perdido.
 * O dia perdido escolhe a atividade da lista (em rodízio), então dias diferentes trazem temas diferentes.
 */
const EXTRAS = [
  { kind: 'audio', skill: 'Speaking', title: 'Reality show audition', maxSeconds: 180,
    text: 'Imagine um reality show sobre idiomas: pessoas de vários países convivem sem poder usar a língua materna e quem aprender mais ganha um milhão de reais. Para entrar na casa, você precisa convencer a produção. Grave um áudio em inglês dizendo por que você merece a vaga: sua constância nos estudos, sua personalidade e sua vontade de aprender.' },
  { kind: 'audio', skill: 'Speaking', title: 'Would you ride a robotaxi?', maxSeconds: 150,
    text: 'Táxis sem motorista já circulam em algumas cidades do mundo. Grave um áudio em inglês: você entraria em um? Por quê? O que te deixaria seguro ou com medo?' },
  { kind: 'text', skill: 'Writing', title: 'Review your favourite app', minWords: { starter: 20, basic: 40, mid: 70, adv: 120 },
    text: 'Escreva em inglês uma avaliação (review) de um aplicativo que você usa todos os dias: para que serve, o que tem de bom, o que poderia melhorar e quantas estrelas você daria.' },
  { kind: 'audio', skill: 'Speaking', title: 'Explain a viral trend', maxSeconds: 150,
    text: 'Escolha uma trend que viralizou nas redes e grave um áudio em inglês explicando para os seus avós o que é, como funciona e por que todo mundo está fazendo.' },
  { kind: 'text', skill: 'Writing', title: 'Breaking news: flying cars arrive', minWords: { starter: 20, basic: 40, mid: 80, adv: 130 },
    text: 'Escreva em inglês uma notícia curta: "Os primeiros carros voadores chegaram à sua cidade". Conte o que aconteceu, onde, como as pessoas reagiram e o que muda no dia a dia.' },
  { kind: 'audio', skill: 'Speaking', title: 'My dream job in 2035', maxSeconds: 150,
    text: 'Muitas profissões novas vão existir em 2035. Grave um áudio em inglês sobre o trabalho dos seus sonhos daqui a 10 anos e como o inglês e a tecnologia fazem parte dele.' },
  { kind: 'text', skill: 'Writing', title: 'AI in schools: helpful or harmful?', minWords: { starter: 20, basic: 40, mid: 80, adv: 140 },
    text: 'Escreva em inglês a sua opinião: alunos deveriam usar IA (como o ChatGPT) para estudar e fazer trabalhos? Dê argumentos e um exemplo.' },
  { kind: 'audio', skill: 'Speaking', title: 'Healthy phone habits', maxSeconds: 150,
    text: 'Grave um áudio em inglês com 3 dicas para usar o celular de um jeito mais saudável (sono, foco, redes sociais) e conte qual delas você mais precisa.' },
];

/** Atividade extra que recupera o dia perdido n. */
function extraFor(missedDay) {
  const item = EXTRAS[(Number(missedDay) - 2 + EXTRAS.length * 10) % EXTRAS.length];
  return { ...item };
}

/** Dias que têm atividade valendo ponto (o dia 1 é o teste de nivelamento). */
const TASK_DAYS = [1, ...Object.keys(DAYS).map(Number)].sort((a, b) => a - b);

/**
 * Sala do Google Meet de cada conversa extra (Day 5 = 15/01, Day 9 = 19/01, Day 13 = 23/01, Day 17 = 27/01).
 * Fica só no servidor: o participante recebe o link apenas no próprio dia (em /me).
 */
const TALK_LINKS = {
  5: 'https://meet.google.com/fqe-dayh-nws',
  9: 'https://meet.google.com/cfe-wjeh-kon',
  13: 'https://meet.google.com/sqe-frph-csx',
  17: 'https://meet.google.com/urz-fnap-vqg',
};

/**
 * Atividades surpresa (Day 7 = 17/01, Day 14 = 24/01, Day 18 = 28/01), na ordem do material da equipe.
 * Ficam só no servidor: o participante recebe o texto apenas no próprio dia (em /me); a equipe vê antes.
 * Cada bloco: texto = parágrafo; { steps } = lista numerada; { notice } = aviso em destaque. **trecho** = negrito.
 */
// aviso no fim das três surpresas: os pontos só contam com o envio no grupo do WhatsApp do evento
const SURPRISE_NOTICE = {
  notice: '**Atenção:** os pontos das atividades surpresa só serão contabilizados se elas forem enviadas no grupo do WhatsApp do Desafio dos 21 dias.',
};
const SURPRISES = {
  7: {
    number: 1,
    title: 'Hobby',
    blocks: [
      'Todo idioma começa a ganhar vida quando se conecta com aquilo que a gente ama. Portanto, escolha algo que você ame fazer, pode ser desenhar, cozinhar, correr, tocar um instrumento, ler, fotografar, meditar… o que faz o seu coração vibrar.',
      'Hoje o desafio será dividido em duas partes:',
      {
        steps: [
          '**Tente fazer seu hobby escolhido em inglês.** Exemplo: cozinhar uma lasanha, mas narrando o que estou fazendo em inglês; assistir a um filme em inglês, meditar com um guia conduzindo a meditação em inglês e etc.',
          'Cada hobby tem seu próprio universo de palavras e expressões que o tornam único. Se você gosta de cozinhar, vai precisar de utensílios, ingredientes e técnicas específicas da cozinha. Se adora música, vai falar de notas, instrumentos, estilos e, caso prefira esportes, termos de movimento e estratégia entram no jogo. Então, após praticar a atividade, **pesquise e escreva 15 palavras ou expressões** ligadas ao seu hobby em inglês.',
        ],
      },
      'Envie no grupo do WhatsApp seu hobby escolhido e as palavras/expressões que você aprendeu.',
      SURPRISE_NOTICE,
    ],
  },
  14: {
    number: 2,
    title: 'Tradução',
    blocks: [
      'Quais histórias marcaram sua infância? Você já teve medo do bicho papão, homem do saco ou sempre amava ler as revistinhas da turma da Mônica?',
      'Pois então… os estrangeiros estão perdendo muito por não conhecer essas histórias, vamos ajudá-los.',
      'Escolha uma história clássica que marcou sua infância e que você possa encontrar facilmente online. Sua missão é traduzi-la para o inglês.',
      'Calma, se você é nível iniciante, não precisa traduzir a história inteira. Escolha um trecho com pelo menos 200 palavras para passar para o inglês.',
      'Depois de fazer sua tradução, utilize uma ferramenta de inteligência artificial (como ChatGPT, Gemini, etc.) para corrigi-la. Cole sua tradução e peça para a IA apontar erros gramaticais, de vocabulário e que faça sugestões de estilo.',
      'Envie no grupo do WhatsApp a foto da sua história/tradução para que valha o ponto de atividade surpresa.',
      SURPRISE_NOTICE,
    ],
  },
  18: {
    number: 3,
    title: 'Música',
    blocks: [
      'Ouça suas músicas preferidas, prestando atenção na letra e tente cantar junto. Depois, compartilhe no grupo do WhatsApp quais são seus **5 artistas favoritos**! Mas só vale falantes nativos do inglês. Queremos saber o que você gosta de escutar no dia a dia.',
      SURPRISE_NOTICE,
    ],
  },
};

/** Junta as partes "all" e da faixa: blocos de "all" primeiro, tarefa da faixa (ou de "all"). */
function tierContent(day, tier) {
  const d = DAYS[day];
  if (!d) return null;
  const all = d.all || {};
  const own = d.tiers?.[tier] || {};
  return { blocks: [...(all.blocks || []), ...(own.blocks || [])], task: own.task || all.task || null };
}

/** Tarefa sem as respostas certas (é isso que vai para o navegador). */
function publicTask(task) {
  if (!task) return null;
  if (task.kind === 'quiz') return { ...task, questions: task.questions.map(({ q, options }) => ({ q, options })) };
  return { ...task };
}

/** Conteúdo de um dia para o navegador: as três faixas, sem as respostas. */
function publicDay(day) {
  const d = DAYS[day];
  if (!d) return null;
  const tiers = {};
  for (const tier of TIERS) {
    const c = tierContent(day, tier);
    tiers[tier] = { blocks: c.blocks, task: publicTask(c.task) };
  }
  return { day, skill: d.skill, title: d.title, intro: d.intro, tiers };
}

const words = (s) => String(s || '').trim().split(/\s+/).filter(Boolean).length;
const norm = (s) => String(s || '').toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '')
  .replace(/[’']/g, '').replace(/[^a-z0-9\s]/g, ' ').split(/\s+/).filter(Boolean);

/** Distância entre listas de palavras (para dar nota ao ditado). */
function wordDistance(a, b) {
  const prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    let diag = prev[0];
    prev[0] = i;
    for (let j = 1; j <= b.length; j += 1) {
      const tmp = prev[j];
      prev[j] = Math.min(prev[j] + 1, prev[j - 1] + 1, diag + (a[i - 1] === b[j - 1] ? 0 : 1));
      diag = tmp;
    }
  }
  return prev[b.length];
}

/**
 * Confere a entrega de uma tarefa. Devolve { error } ou { answer, score, feedback }:
 *  - answer: o que fica guardado (respostas e textos do aluno);
 *  - score: acertos/total (quiz e ditado), para o aluno e os professores verem;
 *  - feedback: correção que o aluno vê depois de enviar.
 */
function checkSubmission(task, body, tier) {
  const text = (v, max = 6000) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
  if (task.kind === 'quiz') {
    const picks = Array.isArray(body.answers) ? body.answers : [];
    if (picks.length !== task.questions.length || picks.some((p, i) => !Number.isInteger(p) || p < 0 || p >= task.questions[i].options.length)) {
      return { error: 'Responda a todas as perguntas.' };
    }
    const open = (task.open || []).map((_, i) => text(body.open?.[i], 2000));
    if (open.some((o) => words(o) < 2)) return { error: 'Responda também às perguntas escritas.' };
    const right = task.questions.map((q, i) => picks[i] === q.a);
    return {
      answer: { picks, open },
      score: { correct: right.filter(Boolean).length, total: right.length },
      feedback: { right, correct: task.questions.map((q) => q.a) },
    };
  }
  if (task.kind === 'dictation') {
    const typed = task.sentences.map((_, i) => text(body.sentences?.[i], 400));
    if (typed.some((t) => !t)) return { error: 'Escreva todas as frases do ditado.' };
    let total = 0;
    let errors = 0;
    task.sentences.forEach((s, i) => {
      const want = norm(s);
      total += want.length;
      errors += Math.min(want.length, wordDistance(norm(typed[i]), want));
    });
    return {
      answer: { sentences: typed },
      score: { correct: total - errors, total },
      feedback: { sentences: task.sentences },
    };
  }
  if (task.kind === 'text') {
    const value = text(body.text);
    const min = typeof task.minWords === 'object' ? task.minWords[tier] : task.minWords;
    if (words(value) < (min || 1)) return { error: `Escreva pelo menos ${min} palavras (agora: ${words(value)}).` };
    return { answer: { text: value }, score: null, feedback: null };
  }
  if (task.kind === 'audio') return { answer: {}, score: null, feedback: null, needsAudio: true };
  return { error: 'Tarefa inválida.' };
}

module.exports = {
  TIERS, TIER_LABELS, tierOf, DAYS, EXTRAS, TASK_DAYS, TALK_LINKS, SURPRISES, extraFor, tierContent, publicDay, publicTask, checkSubmission, words,
};
