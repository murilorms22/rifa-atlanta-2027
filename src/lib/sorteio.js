// Sorteia um inteiro uniforme no intervalo [0, max - 1] usando CSPRNG + rejection sampling (sem viés de módulo)
export function sortearIndiceSeguro(max) {
  if (!Number.isInteger(max) || max <= 0) {
    throw new Error('O limite máximo para sorteio deve ser um inteiro positivo.');
  }
  if (max === 1) return 0;

  const UINT32_RANGE = 0x100000000; // 2^32 = 4.294.967.296
  if (max > UINT32_RANGE) {
    throw new Error('Limite máximo excede o intervalo suportado de 32 bits.');
  }

  const limit = UINT32_RANGE - (UINT32_RANGE % max);
  const buffer = new Uint32Array(1);

  while (true) {
    window.crypto.getRandomValues(buffer);
    const randomValue = buffer[0];
    if (randomValue < limit) {
      return randomValue % max;
    }
  }
}

// Embaralhamento Fisher-Yates usando aleatoriedade criptograficamente segura
export function embaralharOrdemSegura(lista) {
  const copia = [...lista];
  for (let i = copia.length - 1; i > 0; i -= 1) {
    const j = sortearIndiceSeguro(i + 1);
    const temp = copia[i];
    copia[i] = copia[j];
    copia[j] = temp;
  }
  return copia;
}

// Limpa quebras de linha e espaços duplos do nome do comprador
export function limparNomeComprador(nome) {
  return String(nome ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

// Normaliza nome para comparação opcional de "apenas 1 prêmio por nome"
export function normalizarChaveComprador(nome) {
  return limparNomeComprador(nome)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

// Controlador leve de efeitos sonoros via Web Audio API (sem arquivos MP3 externos)
export function createSorteadorAudio() {
  let ctx = null;

  function ensureContext() {
    if (typeof window === 'undefined') return null;
    const AudioCtx = window.AudioContext || window.webkitAudioContext;
    if (!AudioCtx) return null;

    if (!ctx) {
      ctx = new AudioCtx();
    }
    if (ctx.state === 'suspended') {
      ctx.resume().catch(() => {});
    }
    return ctx;
  }

  // "Tick" curto e discreto estilo roleta de caixa quando cada card cruza a linha central
  function playTick() {
    try {
      const audioCtx = ensureContext();
      if (!audioCtx) return;

      const now = audioCtx.currentTime;
      const osc = audioCtx.createOscillator();
      const gain = audioCtx.createGain();

      osc.type = 'triangle';
      osc.frequency.setValueAtTime(920, now);
      osc.frequency.exponentialRampToValueAtTime(340, now + 0.026);

      gain.gain.setValueAtTime(0.055, now);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.028);

      osc.connect(gain);
      gain.connect(audioCtx.destination);

      osc.start(now);
      osc.stop(now + 0.03);
    } catch {
      // Ignora silenciosamente se o navegador bloquear áudio
    }
  }

  // Acorde curto e limpo ao travar no card vencedor
  function playWinnerChord() {
    try {
      const audioCtx = ensureContext();
      if (!audioCtx) return;

      const now = audioCtx.currentTime;
      // Tríade maior com oitava (Sol Maior / Esmeralda: G5, B5, D6, G6)
      const notes = [783.99, 987.77, 1174.66, 1567.98];

      notes.forEach((freq, idx) => {
        const start = now + idx * 0.032;
        const duration = 0.34;

        const osc = audioCtx.createOscillator();
        const gain = audioCtx.createGain();

        osc.type = idx === notes.length - 1 ? 'sine' : 'triangle';
        osc.frequency.setValueAtTime(freq, start);

        gain.gain.setValueAtTime(0.0001, start);
        gain.gain.linearRampToValueAtTime(0.075, start + 0.015);
        gain.gain.exponentialRampToValueAtTime(0.0001, start + duration);

        osc.connect(gain);
        gain.connect(audioCtx.destination);

        osc.start(start);
        osc.stop(start + duration + 0.02);
      });
    } catch {
      // Ignora silenciosamente se o navegador bloquear áudio
    }
  }

  function close() {
    if (ctx) {
      ctx.close().catch(() => {});
      ctx = null;
    }
  }

  return {
    unlock: ensureContext,
    playTick,
    playWinnerChord,
    close,
  };
}
