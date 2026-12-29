import React, {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  PIN_SORTEADOR,
  PREMIOS_SORTEIO,
  RIFA_CONFIG,
  formatTicketNumber,
  getNumerosAtleta,
} from '../config/rifa';
import {
  createSorteadorAudio,
  embaralharOrdemSegura,
  limparNomeComprador,
  normalizarChaveComprador,
  sortearIndiceSeguro,
} from '../lib/sorteio';
import atlantaLogo from '../images/atlanta-logo.png';

const SORTEADOR_SESSION_KEY = 'rifa_atlanta_sorteador_unlocked';

// Geometria fixa da roleta vertical estilo abertura de caixa do CS2
const VIEWPORT_HEIGHT = 380;
const CARD_HEIGHT = 76;
const CARD_GAP = 10;
const CARD_STEP = CARD_HEIGHT + CARD_GAP; // 86px por slot
const TOTAL_TAPE_CARDS = 36;
const START_CARD_INDEX = 31; // Começa na base da fita e rola de cima para baixo
const WINNER_CARD_INDEX = 4; // Índice exato que trava sob a linha verde central
const SPIN_DURATION_MS = 2000;
const HIGHLIGHT_DURATION_MS = 2000;

function getTranslateYForIndex(index) {
  return VIEWPORT_HEIGHT / 2 - (index * CARD_STEP + CARD_HEIGHT / 2);
}

const START_TRANSLATE_Y = getTranslateYForIndex(START_CARD_INDEX);
const END_TRANSLATE_Y = getTranslateYForIndex(WINNER_CARD_INDEX);

// Monta a fita visual de 36 cards posicionando o vencedor pré-sorteado no WINNER_CARD_INDEX.
// Math.random() é usado APENAS nos cards visuais decorativos de preenchimento da roleta.
function montarFitaRoleta(vencedor, poolVisualFallback) {
  const candidatos =
    Array.isArray(poolVisualFallback) && poolVisualFallback.length > 0
      ? poolVisualFallback
      : [vencedor];

  const fita = new Array(TOTAL_TAPE_CARDS);
  fita[WINNER_CARD_INDEX] = vencedor;

  for (let i = 0; i < TOTAL_TAPE_CARDS; i += 1) {
    if (i === WINNER_CARD_INDEX) continue;

    let escolhido = candidatos[Math.floor(Math.random() * candidatos.length)];

    // Evita repetir visualmente o mesmo número colado ao vencedor quando houver opções
    if (
      candidatos.length > 2 &&
      (i === WINNER_CARD_INDEX - 1 || i === WINNER_CARD_INDEX + 1) &&
      escolhido.numeroInt === vencedor.numeroInt
    ) {
      for (let tentativa = 0; tentativa < 5; tentativa += 1) {
        const outro = candidatos[Math.floor(Math.random() * candidatos.length)];
        if (outro.numeroInt !== vencedor.numeroInt) {
          escolhido = outro;
          break;
        }
      }
    }

    fita[i] = escolhido;
  }

  return fita;
}

function escapeCsvField(val) {
  const str = String(val ?? '').replace(/"/g, '""');
  return `"${str}"`;
}

export default function SorteadorPage() {
  // 1. Estado de desbloqueio por PIN (persistido apenas em sessionStorage)
  const [isUnlocked, setIsUnlocked] = useState(() => {
    try {
      return sessionStorage.getItem(SORTEADOR_SESSION_KEY) === 'true';
    } catch {
      return false;
    }
  });
  const [pinInput, setPinInput] = useState('');
  const [pinError, setPinError] = useState('');

  // 2. Estado de carregamento dos bilhetes elegíveis do Supabase
  const [tickets, setTickets] = useState([]);
  const [loadingTickets, setLoadingTickets] = useState(false);
  const [loadError, setLoadError] = useState('');

  // 3. Configurações pré-sorteio
  const [configOpen, setConfigOpen] = useState(false);
  const [prizesText, setPrizesText] = useState(() => PREMIOS_SORTEIO.join('\n'));
  const [readingOrder, setReadingOrder] = useState('direta'); // 'direta' (1º ao 23º) | 'invertida' (23º ao 1º)
  const [onlyOnePerName, setOnlyOnePerName] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [startError, setStartError] = useState('');

  // 4. Fluxo do sorteador: 'setup' | 'running' | 'finished'
  const [stage, setStage] = useState('setup');
  const [isPaused, setIsPaused] = useState(false);
  const [roundView, setRoundView] = useState(null);
  const [revealedWinners, setRevealedWinners] = useState([]);

  // 5. Feedback da tela final
  const [copiedWhatsApp, setCopiedWhatsApp] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);

  // Refs para áudio, DOM da fita e motor temporizado sem closures obsoletas
  const audioRef = useRef(null);
  const soundEnabledRef = useRef(soundEnabled);
  const tapeRef = useRef(null);

  const engineRef = useRef({
    spinCounter: 0,
    prizesQueue: [],
    availablePool: [],
    allTickets: [],
    onlyOnePerName: false,
    currentIndex: 0,
    phase: 'idle', // 'idle' | 'spinning' | 'highlight'
    isPaused: false,
    phaseStartedAt: 0,
    phaseRemainingMs: 0,
    frozenY: START_TRANSLATE_Y,
    currentWinner: null,
    timeoutId: null,
    rafId: null,
    startRafId: null,
    lastCenterCardIdx: START_CARD_INDEX,
    lastTickAt: 0,
  });

  useEffect(() => {
    soundEnabledRef.current = soundEnabled;
  }, [soundEnabled]);

  useEffect(() => {
    document.title = `Sorteador Oficial — ${RIFA_CONFIG.clube}`;
    audioRef.current = createSorteadorAudio();

    return () => {
      const eng = engineRef.current;
      if (eng.timeoutId) clearTimeout(eng.timeoutId);
      if (eng.rafId) cancelAnimationFrame(eng.rafId);
      if (eng.startRafId) cancelAnimationFrame(eng.startRafId);
      if (audioRef.current) audioRef.current.close();
    };
  }, []);

  // Paginação completa de rifas_vendidas + cruzamento com vendedores (disparado SOMENTE após PIN)
  const carregarDadosSorteio = useCallback(async () => {
    setLoadingTickets(true);
    setLoadError('');
    setStartError('');

    try {
      const allSales = [];
      let offset = 0;

      while (true) {
        const { data, error } = await supabase
          .from('rifas_vendidas')
          .select('numero, vendedor_slug, comprador_nome')
          .order('numero', { ascending: true })
          .range(offset, offset + 999);

        if (error) throw error;
        if (!data || data.length === 0) break;

        allSales.push(...data);

        if (data.length < 1000) break;
        offset += 1000;
      }

      const { data: vendedoresData, error: vendError } = await supabase
        .from('vendedores')
        .select('slug, nome, equipe, inicio, fim, faixas');

      if (vendError) throw vendError;

      const vendedorPorSlug = new Map();
      const vendedorPorNumero = new Map();

      (vendedoresData || []).forEach((v) => {
        const slugNorm = String(v.slug || '').trim().toLowerCase();
        const info = {
          slug: slugNorm,
          nome: limparNomeComprador(v.nome) || slugNorm,
          equipe: limparNomeComprador(v.equipe),
        };

        if (slugNorm) {
          vendedorPorSlug.set(slugNorm, info);
        }

        const numerosAtleta = getNumerosAtleta(v);
        numerosAtleta.forEach((n) => {
          vendedorPorNumero.set(n, info);
        });
      });

      const bilhetesMap = new Map();

      allSales.forEach((row) => {
        const numInt = Number(row.numero);
        if (!Number.isInteger(numInt) || numInt <= 0) return;

        const slugLimpo = String(row.vendedor_slug || '').trim().toLowerCase();
        const vendedorInfo =
          vendedorPorSlug.get(slugLimpo) ||
          vendedorPorNumero.get(numInt) ||
          null;

        const compradorLimpo =
          limparNomeComprador(row.comprador_nome) || 'Comprador registrado';
        const atletaNome =
          vendedorInfo?.nome || slugLimpo || RIFA_CONFIG.clube;

        bilhetesMap.set(numInt, {
          numeroInt: numInt,
          numero: formatTicketNumber(numInt),
          comprador_nome: compradorLimpo,
          comprador_chave: normalizarChaveComprador(compradorLimpo),
          vendedor_slug: slugLimpo,
          atleta_nome: atletaNome,
          equipe: vendedorInfo?.equipe || '',
        });
      });

      const listaOrdenada = Array.from(bilhetesMap.values()).sort(
        (a, b) => a.numeroInt - b.numeroInt
      );

      setTickets(listaOrdenada);
    } catch (err) {
      console.error('Erro ao carregar bilhetes para o sorteio:', err);
      setLoadError(
        'Não foi possível carregar os bilhetes elegíveis do banco de dados. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setLoadingTickets(false);
    }
  }, []);

  useEffect(() => {
    if (!isUnlocked) return;
    carregarDadosSorteio();
  }, [isUnlocked, carregarDadosSorteio]);

  // Prêmios extraídos do textarea (ignorando linhas vazias)
  const parsedPrizes = useMemo(() => {
    return prizesText
      .split(/\r?\n/)
      .map((line) => line.replace(/\s+/g, ' ').trim())
      .filter((line) => line.length > 0);
  }, [prizesText]);

  // Lista na ordem efetiva de leitura escolhida pelo operador
  const effectivePrizes = useMemo(() => {
    if (readingOrder === 'invertida') {
      return [...parsedPrizes].reverse();
    }
    return parsedPrizes;
  }, [parsedPrizes, readingOrder]);

  // Contagem de compradores únicos (para validação de transparência)
  const uniqueBuyersCount = useMemo(() => {
    const set = new Set();
    tickets.forEach((t) => {
      if (t.comprador_chave) set.add(t.comprador_chave);
    });
    return set.size;
  }, [tickets]);

  function handlePinSubmit(e) {
    e.preventDefault();
    const typed = pinInput.trim();

    if (typed.length < 4) {
      setPinError('Digite os 4 dígitos do PIN.');
      return;
    }

    if (typed === PIN_SORTEADOR) {
      try {
        sessionStorage.setItem(SORTEADOR_SESSION_KEY, 'true');
      } catch {
        // Prossegue em memória caso sessionStorage esteja restrito
      }
      setPinError('');
      setIsUnlocked(true);
    } else {
      setPinError('PIN incorreto. Verifique o código de acesso.');
    }
  }

  function handleShufflePrizes() {
    if (parsedPrizes.length <= 1) return;
    const embaralhados = embaralharOrdemSegura(parsedPrizes);
    setPrizesText(embaralhados.join('\n'));
  }

  function handleRestoreOfficialPrizes() {
    setPrizesText(PREMIOS_SORTEIO.join('\n'));
  }

  // Loop rAF que acompanha a posição real da fita CSS e dispara os "ticks" ao cruzar o centro
  const iniciarMonitorDeTicks = useCallback(() => {
    const eng = engineRef.current;
    if (eng.rafId) {
      cancelAnimationFrame(eng.rafId);
      eng.rafId = null;
    }

    function monitorarFrame(now) {
      if (eng.isPaused || eng.phase !== 'spinning') return;

      const tapeEl = tapeRef.current;
      if (tapeEl) {
        const transformStr = window.getComputedStyle(tapeEl).transform;
        if (transformStr && transformStr !== 'none') {
          const currentY = new DOMMatrixReadOnly(transformStr).m42;
          const rawIndex =
            (VIEWPORT_HEIGHT / 2 - currentY - CARD_HEIGHT / 2) / CARD_STEP;
          const centerIdx = Math.max(
            0,
            Math.min(TOTAL_TAPE_CARDS - 1, Math.round(rawIndex))
          );

          if (centerIdx !== eng.lastCenterCardIdx) {
            eng.lastCenterCardIdx = centerIdx;
            if (soundEnabledRef.current && now - eng.lastTickAt >= 34) {
              eng.lastTickAt = now;
              audioRef.current?.playTick();
            }
          }
        }
      }

      eng.rafId = requestAnimationFrame(monitorarFrame);
    }

    eng.rafId = requestAnimationFrame(monitorarFrame);
  }, []);

  const limparTimersMotor = useCallback(() => {
    const eng = engineRef.current;
    if (eng.timeoutId) {
      clearTimeout(eng.timeoutId);
      eng.timeoutId = null;
    }
    if (eng.rafId) {
      cancelAnimationFrame(eng.rafId);
      eng.rafId = null;
    }
    if (eng.startRafId) {
      cancelAnimationFrame(eng.startRafId);
      eng.startRafId = null;
    }
  }, []);

  // Declaração mútua das etapas automáticas: Rodada -> Destaque (2s) -> Próxima ou Tela Final
  const iniciarRodada = useCallback(
    (roundIndex) => {
      const eng = engineRef.current;
      limparTimersMotor();

      if (roundIndex >= eng.prizesQueue.length || eng.availablePool.length === 0) {
        eng.phase = 'idle';
        setStage('finished');
        return;
      }

      // 1. Sorteia o vencedor de forma criptograficamente segura (sem viés de módulo)
      const winnerPoolIndex = sortearIndiceSeguro(eng.availablePool.length);
      const winnerTicket = eng.availablePool[winnerPoolIndex];

      // 2. Monta a fita visual antes de remover do pool (usando o pool elegível para preencher cards)
      const fonteVisual =
        eng.availablePool.length >= 10 ? eng.availablePool : eng.allTickets;
      const fita = montarFitaRoleta(winnerTicket, fonteVisual);

      // 3. Remove o número vencedor (e todos os números do mesmo comprador, se ativado)
      if (eng.onlyOnePerName) {
        eng.availablePool = eng.availablePool.filter(
          (item) =>
            item.numeroInt !== winnerTicket.numeroInt &&
            item.comprador_chave !== winnerTicket.comprador_chave
        );
      } else {
        eng.availablePool = eng.availablePool.filter(
          (item) => item.numeroInt !== winnerTicket.numeroInt
        );
      }

      eng.spinCounter += 1;
      eng.currentIndex = roundIndex;
      eng.currentWinner = winnerTicket;
      eng.phase = 'spinning';
      eng.phaseStartedAt = performance.now();
      eng.phaseRemainingMs = SPIN_DURATION_MS;
      eng.frozenY = START_TRANSLATE_Y;
      eng.lastCenterCardIdx = START_CARD_INDEX;

      setRoundView({
        spinId: eng.spinCounter,
        index: roundIndex,
        total: eng.prizesQueue.length,
        premio: eng.prizesQueue[roundIndex],
        tape: fita,
        winner: winnerTicket,
        phase: 'spinning',
      });
    },
    [limparTimersMotor]
  );

  const avancarAposDestaque = useCallback(
    (roundIndex) => {
      const eng = engineRef.current;
      limparTimersMotor();

      const nextIndex = roundIndex + 1;
      if (nextIndex < eng.prizesQueue.length && eng.availablePool.length > 0) {
        iniciarRodada(nextIndex);
      } else {
        eng.phase = 'idle';
        setStage('finished');
      }
    },
    [iniciarRodada, limparTimersMotor]
  );

  const entrarFaseDestaque = useCallback(
    (roundIndex) => {
      const eng = engineRef.current;
      limparTimersMotor();

      const tapeEl = tapeRef.current;
      if (tapeEl) {
        tapeEl.style.transition = 'none';
        tapeEl.style.transform = `translateY(${END_TRANSLATE_Y}px)`;
      }

      eng.phase = 'highlight';
      eng.phaseStartedAt = performance.now();
      eng.phaseRemainingMs = HIGHLIGHT_DURATION_MS;

      if (soundEnabledRef.current) {
        audioRef.current?.playWinnerChord();
      }

      const winner = eng.currentWinner;
      const premioAtual = eng.prizesQueue[roundIndex];

      if (winner) {
        setRevealedWinners((prev) => {
          if (prev.some((item) => item.ordem === roundIndex + 1)) {
            return prev;
          }
          return [
            ...prev,
            {
              ordem: roundIndex + 1,
              premio: premioAtual,
              numero: winner.numero,
              numeroInt: winner.numeroInt,
              comprador_nome: winner.comprador_nome,
              atleta_nome: winner.atleta_nome,
              equipe: winner.equipe,
            },
          ];
        });
      }

      setRoundView((prev) =>
        prev ? { ...prev, phase: 'highlight' } : prev
      );

      eng.timeoutId = setTimeout(() => {
        avancarAposDestaque(roundIndex);
      }, HIGHLIGHT_DURATION_MS);
    },
    [avancarAposDestaque, limparTimersMotor]
  );

  // Dispara a transição vertical de 2000ms sempre que um novo spinId entra em tela
  useLayoutEffect(() => {
    if (stage !== 'running' || !roundView?.spinId) return undefined;

    const eng = engineRef.current;
    const tapeEl = tapeRef.current;
    if (!tapeEl) return undefined;

    // Posiciona instantaneamente no topo lógico da rolagem antes da pintura
    tapeEl.style.transition = 'none';
    tapeEl.style.transform = `translateY(${START_TRANSLATE_Y}px)`;
    void tapeEl.getBoundingClientRect();

    if (!eng.isPaused) {
      eng.startRafId = requestAnimationFrame(() => {
        eng.startRafId = null;
        if (eng.isPaused || !tapeRef.current) return;

        eng.phaseStartedAt = performance.now();
        eng.phaseRemainingMs = SPIN_DURATION_MS;
        tapeRef.current.style.transition = `transform ${SPIN_DURATION_MS}ms cubic-bezier(0.12, 0.85, 0.18, 1)`;
        tapeRef.current.style.transform = `translateY(${END_TRANSLATE_Y}px)`;

        iniciarMonitorDeTicks();

        eng.timeoutId = setTimeout(() => {
          entrarFaseDestaque(eng.currentIndex);
        }, SPIN_DURATION_MS);
      });
    }

    return () => {
      limparTimersMotor();
    };
  }, [
    stage,
    roundView?.spinId,
    entrarFaseDestaque,
    iniciarMonitorDeTicks,
    limparTimersMotor,
  ]);

  function handleStartSorteio() {
    setStartError('');

    if (effectivePrizes.length === 0) {
      setStartError('Informe pelo menos 1 prêmio na lista para iniciar o sorteio.');
      setConfigOpen(true);
      return;
    }

    if (tickets.length === 0) {
      setStartError('Nenhum bilhete elegível foi encontrado para realizar o sorteio.');
      return;
    }

    if (!onlyOnePerName && tickets.length < effectivePrizes.length) {
      setStartError(
        `Existem apenas ${tickets.length} bilhetes carregados para ${effectivePrizes.length} prêmios.`
      );
      return;
    }

    if (onlyOnePerName && uniqueBuyersCount < effectivePrizes.length) {
      setStartError(
        `Com "Permitir apenas 1 prêmio por nome" marcado, há apenas ${uniqueBuyersCount} compradores únicos para ${effectivePrizes.length} prêmios.`
      );
      return;
    }

    if (soundEnabled) {
      audioRef.current?.unlock();
    }

    const eng = engineRef.current;
    limparTimersMotor();
    eng.prizesQueue = [...effectivePrizes];
    eng.availablePool = [...tickets];
    eng.allTickets = [...tickets];
    eng.onlyOnePerName = onlyOnePerName;
    eng.isPaused = false;

    setIsPaused(false);
    setRevealedWinners([]);
    setCopiedWhatsApp(false);
    setConfirmResetOpen(false);
    setStage('running');

    iniciarRodada(0);
  }

  function handleTogglePause() {
    const eng = engineRef.current;
    if (stage !== 'running') return;

    if (!eng.isPaused) {
      // PAUSAR
      eng.isPaused = true;
      setIsPaused(true);
      limparTimersMotor();

      const elapsed = performance.now() - eng.phaseStartedAt;
      eng.phaseRemainingMs = Math.max(100, eng.phaseRemainingMs - elapsed);

      if (eng.phase === 'spinning' && tapeRef.current) {
        const transformStr = window.getComputedStyle(tapeRef.current).transform;
        const currentY =
          transformStr && transformStr !== 'none'
            ? new DOMMatrixReadOnly(transformStr).m42
            : END_TRANSLATE_Y;

        tapeRef.current.style.transition = 'none';
        tapeRef.current.style.transform = `translateY(${currentY}px)`;
        eng.frozenY = currentY;
      }
    } else {
      // RETOMAR
      if (soundEnabledRef.current) {
        audioRef.current?.unlock();
      }

      eng.isPaused = false;
      setIsPaused(false);
      eng.phaseStartedAt = performance.now();

      if (eng.phase === 'spinning' && tapeRef.current) {
        void tapeRef.current.getBoundingClientRect();
        const remaining = Math.round(eng.phaseRemainingMs);
        tapeRef.current.style.transition = `transform ${remaining}ms cubic-bezier(0.05, 0.78, 0.18, 1)`;
        tapeRef.current.style.transform = `translateY(${END_TRANSLATE_Y}px)`;

        iniciarMonitorDeTicks();

        eng.timeoutId = setTimeout(() => {
          entrarFaseDestaque(eng.currentIndex);
        }, remaining);
      } else if (eng.phase === 'highlight') {
        eng.timeoutId = setTimeout(() => {
          avancarAposDestaque(eng.currentIndex);
        }, Math.round(eng.phaseRemainingMs));
      }
    }
  }

  function handleToggleSound() {
    setSoundEnabled((prev) => {
      const next = !prev;
      if (next) {
        audioRef.current?.unlock();
      }
      return next;
    });
  }

  function buildWhatsAppSummaryText() {
    const linhas = [
      `🏐 *RESULTADO OFICIAL — RIFA ${RIFA_CONFIG.clube.toUpperCase()}*`,
      `_${RIFA_CONFIG.campanha}_`,
      `🎟️ Bilhetes elegíveis no sorteio: *${tickets.length.toLocaleString('pt-BR')}*`,
      '',
    ];

    revealedWinners.forEach((w) => {
      linhas.push(`*${w.ordem}. ${w.premio}*`);
      linhas.push(
        `✅ Nº *${w.numero}* — ${w.comprador_nome} _(via ${w.atleta_nome})_`
      );
      linhas.push('');
    });

    linhas.push(`Obrigado a todos que apoiaram o ${RIFA_CONFIG.clube}! 💚🖤`);
    return linhas.join('\n');
  }

  async function handleCopyWhatsApp() {
    const texto = buildWhatsAppSummaryText();

    try {
      if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(texto);
      } else {
        const tempArea = document.createElement('textarea');
        tempArea.value = texto;
        tempArea.style.position = 'fixed';
        tempArea.style.opacity = '0';
        document.body.appendChild(tempArea);
        tempArea.select();
        document.execCommand('copy');
        document.body.removeChild(tempArea);
      }
      setCopiedWhatsApp(true);
      setTimeout(() => setCopiedWhatsApp(false), 2600);
    } catch (err) {
      console.error('Erro ao copiar lista:', err);
    }
  }

  function handleDownloadCSV() {
    const header = ['#', 'Prêmio', 'Número', 'Comprador', 'Atleta']
      .map(escapeCsvField)
      .join(',');

    const rows = revealedWinners.map((w) =>
      [w.ordem, w.premio, w.numero, w.comprador_nome, w.atleta_nome]
        .map(escapeCsvField)
        .join(',')
    );

    // BOM UTF-8 (\uFEFF) garante acentuação perfeita no Excel em Windows
    const csvContent = `\uFEFF${[header, ...rows].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', 'ganhadores-rifa-atlanta-voleibol.csv');
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }

  function handleConfirmReset() {
    limparTimersMotor();
    const eng = engineRef.current;
    eng.phase = 'idle';
    eng.isPaused = false;

    setConfirmResetOpen(false);
    setIsPaused(false);
    setRoundView(null);
    setRevealedWinners([]);
    setCopiedWhatsApp(false);
    setStage('setup');
  }

  // ============================================================================
  // TELA 1: BLOQUEIO POR PIN (Nenhuma consulta do sorteio é disparada antes daqui)
  // ============================================================================
  if (!isUnlocked) {
    return (
      <div className="min-h-screen flex flex-col items-center justify-center px-4 py-10">
        <main className="w-full max-w-md">
          <section className="bg-atlanta-900/95 border border-atlanta-700 rounded-2xl p-6 sm:p-8 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-atlanta-500 via-white/80 to-atlanta-500" />

            <div className="flex flex-col items-center text-center mb-6">
              <div className="drop-shadow-[0_6px_20px_rgba(34,197,94,0.32)] mb-3">
                <img
                  src={atlantaLogo}
                  alt={`Escudo Oficial ${RIFA_CONFIG.clube}`}
                  className="w-20 h-24 object-contain mx-auto"
                />
              </div>

              <span className="inline-flex items-center gap-1.5 px-3 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-atlanta-400/15 text-atlanta-400 border border-atlanta-400/35 mb-2">
                <span className="w-1.5 h-1.5 rounded-full bg-atlanta-400 animate-pulse" />
                Acesso Restrito • Sorteador Oficial
              </span>

              <h1 className="font-display italic uppercase text-3xl sm:text-4xl font-extrabold tracking-wide text-white leading-none">
                {RIFA_CONFIG.clube}
              </h1>
              <p className="text-xs sm:text-sm text-slate-300 mt-1.5">
                Informe o PIN de 4 dígitos para abrir o painel de sorteio.
              </p>
            </div>

            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="sorteador-pin-input"
                  className="sr-only"
                >
                  PIN de 4 dígitos
                </label>
                <input
                  id="sorteador-pin-input"
                  type="password"
                  inputMode="numeric"
                  autoComplete="off"
                  maxLength={4}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    const onlyDigits = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setPinInput(onlyDigits);
                    if (pinError) setPinError('');
                  }}
                  placeholder="••••"
                  className="w-full px-4 py-3.5 rounded-xl bg-atlanta-950 border border-atlanta-700 focus:border-atlanta-400 focus:outline-none text-center text-2xl font-extrabold tracking-[0.55em] text-white placeholder:text-slate-600 transition"
                />
              </div>

              {pinError && (
                <p
                  role="alert"
                  className="text-xs font-bold text-rose-300 bg-rose-950/60 border border-rose-500/40 rounded-xl py-2.5 px-3 text-center"
                >
                  {pinError}
                </p>
              )}

              <button
                type="submit"
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 active:scale-95 text-atlanta-950 font-extrabold text-sm shadow-lg shadow-atlanta-400/25 transition"
              >
                <span>Desbloquear Sorteador</span>
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.5"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M9 5l7 7-7 7"
                  />
                </svg>
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-atlanta-800/80 text-center">
              <Link
                to="/"
                className="text-xs font-bold text-slate-400 hover:text-atlanta-400 transition"
              >
                ← Voltar à página inicial da rifa
              </Link>
            </div>
          </section>
        </main>
      </div>
    );
  }

  // ============================================================================
  // TELA 2: PREPARAÇÃO E CONFIGURAÇÃO DO SORTEIO (Stage === 'setup')
  // ============================================================================
  if (stage === 'setup') {
    const firstPrizePreview = effectivePrizes[0] || '—';
    const lastPrizePreview =
      effectivePrizes.length > 0
        ? effectivePrizes[effectivePrizes.length - 1]
        : '—';

    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          {/* Cabeçalho institucional */}
          <header className="mb-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 sm:gap-5">
              <Link
                to="/"
                className="shrink-0 drop-shadow-[0_6px_18px_rgba(34,197,94,0.28)] hover:scale-105 transition-transform"
                title={`Voltar ao início — ${RIFA_CONFIG.clube}`}
              >
                <img
                  src={atlantaLogo}
                  alt={`Escudo Oficial ${RIFA_CONFIG.clube}`}
                  className="w-16 h-20 sm:w-20 sm:h-24 object-contain"
                />
              </Link>

              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-atlanta-900/90 text-atlanta-400 border border-atlanta-700 mb-1.5">
                  <span className="w-1.5 h-1.5 rounded-full bg-atlanta-400 animate-pulse" />
                  Sorteador Oficial • Somente Leitura
                </span>
                <h1 className="font-display italic uppercase text-3xl sm:text-5xl font-extrabold tracking-wide text-white leading-none">
                  {RIFA_CONFIG.clube}
                </h1>
                <p className="text-xs sm:text-base font-medium text-slate-300 mt-1">
                  Rifa Oficial —{' '}
                  <span className="text-atlanta-400 font-bold">
                    {RIFA_CONFIG.campanha}
                  </span>
                </p>
              </div>
            </div>

            {/* Toggle discreto de Som */}
            <button
              type="button"
              onClick={handleToggleSound}
              aria-pressed={soundEnabled}
              className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-extrabold border transition ${
                soundEnabled
                  ? 'bg-atlanta-900/95 text-atlanta-300 border-atlanta-500/60 hover:border-atlanta-400'
                  : 'bg-atlanta-950/90 text-slate-400 border-atlanta-800 hover:text-slate-200'
              }`}
            >
              {soundEnabled ? (
                <svg
                  className="w-4 h-4 text-atlanta-400"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M15.536 8.464a5 5 0 010 7.072M18.364 5.636a9 9 0 010 12.728M11 5L6 9H2v6h4l5 4V5z"
                  />
                </svg>
              ) : (
                <svg
                  className="w-4 h-4 text-slate-500"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                  />
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                  />
                </svg>
              )}
              <span>Som: {soundEnabled ? 'Ligado' : 'Desligado'}</span>
            </button>
          </header>

          {/* Card Principal de Transparência e Início */}
          <section className="bg-atlanta-900/95 border border-atlanta-700/90 rounded-2xl p-5 sm:p-7 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-atlanta-500 via-white/80 to-atlanta-500" />

            {/* Status de carregamento dos bilhetes elegíveis */}
            <div className="p-4 sm:p-5 rounded-2xl bg-atlanta-950/95 border border-atlanta-700/80 mb-5">
              {loadingTickets ? (
                <div className="flex items-center gap-3">
                  <span className="w-5 h-5 rounded-full border-2 border-atlanta-400 border-t-transparent animate-spin shrink-0" />
                  <div>
                    <p className="text-sm font-extrabold text-white">
                      Carregando todos os bilhetes vendidos no banco...
                    </p>
                    <p className="text-xs text-slate-400 mt-0.5">
                      Consultando páginas de registros e cruzando atletas responsáveis.
                    </p>
                  </div>
                </div>
              ) : loadError ? (
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <p className="text-xs sm:text-sm font-bold text-rose-300">
                    {loadError}
                  </p>
                  <button
                    type="button"
                    onClick={carregarDadosSorteio}
                    className="px-4 py-2 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 text-atlanta-950 font-extrabold text-xs transition"
                  >
                    Tentar novamente
                  </button>
                </div>
              ) : (
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3.5">
                    <div className="w-12 h-12 rounded-2xl bg-atlanta-400/15 border border-atlanta-400/40 text-atlanta-400 flex items-center justify-center shrink-0">
                      <svg
                        className="w-6 h-6"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="2.2"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M9 12l2 2 4-4m5.618-4.016A11.955 11.955 0 0112 2.944a11.955 11.955 0 01-8.618 3.04A12.02 12.02 0 003 9c0 5.591 3.824 10.29 9 11.622 5.176-1.332 9-6.03 9-11.622 0-1.042-.133-2.052-.382-3.016z"
                        />
                      </svg>
                    </div>
                    <div>
                      <span className="block text-[11px] font-extrabold uppercase tracking-wider text-atlanta-400">
                        Base Auditada Pronta para Transmissão
                      </span>
                      <p className="text-lg sm:text-2xl font-extrabold text-white leading-tight mt-0.5">
                        {tickets.length.toLocaleString('pt-BR')}{' '}
                        {tickets.length === 1
                          ? 'bilhete elegível carregado'
                          : 'bilhetes elegíveis carregados'}
                      </p>
                      <p className="text-xs text-slate-400 mt-0.5">
                        {effectivePrizes.length}{' '}
                        {effectivePrizes.length === 1
                          ? 'prêmio na fila'
                          : 'prêmios na fila'}{' '}
                        • {uniqueBuyersCount.toLocaleString('pt-BR')} compradores
                        identificados
                      </p>
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={carregarDadosSorteio}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-atlanta-900 hover:bg-atlanta-800 text-xs font-bold text-slate-300 hover:text-white border border-atlanta-700 transition"
                    title="Recarregar registros vendidos do Supabase"
                  >
                    <svg
                      className="w-3.5 h-3.5 text-atlanta-400"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.3"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                      />
                    </svg>
                    <span>Atualizar base</span>
                  </button>
                </div>
              )}
            </div>

            {/* Opção de elegibilidade por nome */}
            <div className="mb-5 p-3.5 sm:p-4 rounded-xl bg-atlanta-950/75 border border-atlanta-800 flex items-start gap-3">
              <input
                id="only-one-per-name"
                type="checkbox"
                checked={onlyOnePerName}
                onChange={(e) => {
                  setOnlyOnePerName(e.target.checked);
                  if (startError) setStartError('');
                }}
                className="mt-0.5 w-4 h-4 rounded border-atlanta-600 bg-atlanta-950 text-atlanta-500 focus:ring-atlanta-400 focus:ring-offset-0 cursor-pointer accent-emerald-500"
              />
              <label
                htmlFor="only-one-per-name"
                className="cursor-pointer select-none text-xs sm:text-sm"
              >
                <span className="font-extrabold text-white block">
                  Permitir apenas 1 prêmio por nome
                </span>
                <span className="text-xs text-slate-400 block mt-0.5">
                  Desmarcado por padrão: cada bilhete sorteado sai do globo, mas quem
                  comprou múltiplas cotas continua concorrendo com seus demais números.
                </span>
              </label>
            </div>

            {/* Painel recolhível: Configurar prêmios */}
            <div className="mb-6 rounded-2xl bg-atlanta-950/85 border border-atlanta-700/80 overflow-hidden">
              <button
                type="button"
                onClick={() => setConfigOpen((prev) => !prev)}
                aria-expanded={configOpen}
                className="w-full px-4 py-3.5 flex items-center justify-between gap-3 text-left hover:bg-atlanta-900/60 transition"
              >
                <div className="flex items-center gap-2.5">
                  <svg
                    className="w-4 h-4 text-atlanta-400 shrink-0"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      d="M12 6V4m0 2a2 2 0 100 4m0-4a2 2 0 110 4m-6 8a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4m6 6v10m6-2a2 2 0 100-4m0 4a2 2 0 110-4m0 4v2m0-6V4"
                    />
                  </svg>
                  <span className="text-xs sm:text-sm font-extrabold text-white">
                    Configurar prêmios
                  </span>
                  <span className="px-2 py-0.5 rounded-md bg-atlanta-800 border border-atlanta-700 text-[11px] font-bold text-atlanta-300">
                    {effectivePrizes.length} itens
                  </span>
                </div>

                <svg
                  className={`w-4 h-4 text-slate-400 transition-transform duration-200 ${
                    configOpen ? 'rotate-180' : ''
                  }`}
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M19 9l-7 7-7-7"
                  />
                </svg>
              </button>

              {configOpen && (
                <div className="p-4 pt-3 border-t border-atlanta-800 space-y-4">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label
                      htmlFor="prizes-textarea"
                      className="text-xs font-bold text-slate-300"
                    >
                      Lista de prêmios (1 prêmio por linha):
                    </label>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleShufflePrizes}
                        className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-atlanta-800 hover:bg-atlanta-700 text-xs font-extrabold text-atlanta-300 border border-atlanta-600 transition"
                      >
                        <svg
                          className="w-3.5 h-3.5"
                          fill="none"
                          stroke="currentColor"
                          strokeWidth="2.2"
                          viewBox="0 0 24 24"
                        >
                          <path
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            d="M16 3h5v5M4 20L21 3M21 16v5h-5M15 15l6 6M4 4l5 5"
                          />
                        </svg>
                        <span>Embaralhar ordem</span>
                      </button>

                      <button
                        type="button"
                        onClick={handleRestoreOfficialPrizes}
                        className="px-2.5 py-1.5 rounded-lg bg-atlanta-950 hover:bg-atlanta-900 text-xs font-semibold text-slate-400 hover:text-white border border-atlanta-800 transition"
                      >
                        Restaurar oficial
                      </button>
                    </div>
                  </div>

                  <textarea
                    id="prizes-textarea"
                    rows={9}
                    value={prizesText}
                    onChange={(e) => {
                      setPrizesText(e.target.value);
                      if (startError) setStartError('');
                    }}
                    className="w-full p-3.5 rounded-xl bg-atlanta-950 border border-atlanta-700 focus:border-atlanta-400 focus:outline-none text-xs sm:text-sm text-slate-100 font-medium leading-relaxed custom-scroll"
                  />

                  {/* Seletor de leitura: 1º ao 23º ou 23º ao 1º invertido */}
                  <div className="space-y-2">
                    <span className="block text-xs font-bold text-slate-300">
                      Ordem de leitura do sorteio:
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      <button
                        type="button"
                        onClick={() => setReadingOrder('direta')}
                        className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-bold transition ${
                          readingOrder === 'direta'
                            ? 'bg-atlanta-500/20 border-atlanta-400 text-white'
                            : 'bg-atlanta-950 border-atlanta-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="block font-extrabold text-atlanta-300">
                          1º ao {effectivePrizes.length || 23}º (na ordem acima)
                        </span>
                        <span className="block text-[11px] text-slate-400 mt-0.5 truncate">
                          Inicia em: {parsedPrizes[0] || '—'}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setReadingOrder('invertida')}
                        className={`px-3.5 py-2.5 rounded-xl border text-left text-xs font-bold transition ${
                          readingOrder === 'invertida'
                            ? 'bg-atlanta-500/20 border-atlanta-400 text-white'
                            : 'bg-atlanta-950 border-atlanta-800 text-slate-400 hover:text-slate-200'
                        }`}
                      >
                        <span className="block font-extrabold text-atlanta-300">
                          {effectivePrizes.length || 23}º ao 1º (invertido)
                        </span>
                        <span className="block text-[11px] text-slate-400 mt-0.5 truncate">
                          Inicia em:{' '}
                          {parsedPrizes[parsedPrizes.length - 1] || '—'}
                        </span>
                      </button>
                    </div>

                    <p className="text-[11px] text-slate-400 pt-1">
                      1º prêmio sorteado:{' '}
                      <strong className="text-slate-200">{firstPrizePreview}</strong> •
                      Último prêmio:{' '}
                      <strong className="text-atlanta-300">{lastPrizePreview}</strong>
                    </p>
                  </div>
                </div>
              )}
            </div>

            {startError && (
              <div
                role="alert"
                className="mb-4 p-3.5 rounded-xl bg-rose-950/70 border border-rose-500/50 text-xs sm:text-sm font-bold text-rose-200 text-center"
              >
                {startError}
              </div>
            )}

            {/* Botão Principal: Iniciar Sorteio */}
            <button
              type="button"
              onClick={handleStartSorteio}
              disabled={loadingTickets || !!loadError || tickets.length === 0}
              className="w-full py-4 px-6 rounded-2xl bg-gradient-to-r from-atlanta-500 via-atlanta-400 to-atlanta-500 hover:from-atlanta-400 hover:to-atlanta-300 disabled:opacity-45 disabled:cursor-not-allowed active:scale-[0.99] text-atlanta-950 font-display italic uppercase text-2xl sm:text-3xl font-extrabold tracking-wider shadow-xl shadow-atlanta-400/25 transition flex items-center justify-center gap-3"
            >
              <span>Iniciar Sorteio</span>
              <svg
                className="w-7 h-7"
                fill="currentColor"
                viewBox="0 0 24 24"
              >
                <path d="M8 5v14l11-7z" />
              </svg>
            </button>

            <p className="text-center text-[11px] text-slate-400 mt-3">
              Fluxo automático contínuo (4s por prêmio • aleatoriedade criptográfica{' '}
              <code className="text-atlanta-400">crypto.getRandomValues</code> sem
              gravação no banco).
            </p>
          </section>
        </main>
      </div>
    );
  }

  // ============================================================================
  // TELA 3: SORTEIO AUTOMÁTICO EM EXECUÇÃO (Stage === 'running')
  // ============================================================================
  if (stage === 'running' && roundView) {
    const isHighlight = roundView.phase === 'highlight';
    const progressPercent = Math.round(
      ((roundView.index + (isHighlight ? 1 : 0.35)) / roundView.total) * 100
    );
    const reversedRevealed = [...revealedWinners].reverse();

    return (
      <div className="min-h-screen flex flex-col pb-8">
        <main className="w-full max-w-6xl mx-auto px-3 sm:px-5 pt-3 sm:pt-5 flex-1 flex flex-col">
          {/* Barra superior enxuta: Marca do Clube + Controles discretos no canto */}
          <div className="flex items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <img
                src={atlantaLogo}
                alt={RIFA_CONFIG.clube}
                className="w-9 h-11 sm:w-11 sm:h-14 object-contain drop-shadow-[0_4px_12px_rgba(34,197,94,0.3)] shrink-0"
              />
              <div className="min-w-0">
                <span className="font-display italic uppercase text-lg sm:text-2xl font-extrabold tracking-wide text-white leading-none block">
                  {RIFA_CONFIG.clube}
                </span>
                <span className="text-[11px] font-bold text-atlanta-400 block truncate">
                  Sorteio Oficial • {tickets.length.toLocaleString('pt-BR')} bilhetes
                </span>
              </div>
            </div>

            {/* Controles discretos de gravação no canto: Pausar/Retomar e Silenciar */}
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={handleTogglePause}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-extrabold border transition ${
                  isPaused
                    ? 'bg-amber-400 text-atlanta-950 border-amber-300 shadow-md shadow-amber-400/20'
                    : 'bg-atlanta-900/90 hover:bg-atlanta-800 text-slate-200 border-atlanta-700'
                }`}
              >
                {isPaused ? (
                  <>
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                    <span>Retomar</span>
                  </>
                ) : (
                  <>
                    <svg className="w-3.5 h-3.5" fill="currentColor" viewBox="0 0 24 24">
                      <path d="M6 19h4V5H6v14zm8-14v14h4V5h-4z" />
                    </svg>
                    <span>Pausar</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleToggleSound}
                aria-pressed={!soundEnabled}
                title={soundEnabled ? 'Silenciar efeitos sonoros' : 'Ativar efeitos sonoros'}
                className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold border transition ${
                  soundEnabled
                    ? 'bg-atlanta-900/90 hover:bg-atlanta-800 text-slate-300 border-atlanta-700'
                    : 'bg-rose-950/70 text-rose-200 border-rose-500/40'
                }`}
              >
                {soundEnabled ? (
                  <>
                    <svg
                      className="w-3.5 h-3.5 text-atlanta-400"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M15.536 8.464a5 5 0 010 7.072M11 5L6 9H2v6h4l5 4V5z"
                      />
                    </svg>
                    <span className="hidden sm:inline">Silenciar</span>
                  </>
                ) : (
                  <>
                    <svg
                      className="w-3.5 h-3.5 text-rose-300"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.2"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M5.586 15H4a1 1 0 01-1-1v-4a1 1 0 011-1h1.586l4.707-4.707C10.923 3.663 12 4.109 12 5v14c0 .891-1.077 1.337-1.707.707L5.586 15z"
                      />
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M17 14l2-2m0 0l2-2m-2 2l-2-2m2 2l2 2"
                      />
                    </svg>
                    <span className="hidden sm:inline">Mudo</span>
                  </>
                )}
              </button>
            </div>
          </div>

          {/* Palco Principal: Roleta Vertical (Esquerda/Topo) + Lista Acumulada (Direita/Base) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start flex-1">
            {/* COLUNA DA ROLETA VERTICAL ESTILO CS2 */}
            <section className="lg:col-span-7 bg-atlanta-900/95 border border-atlanta-700/90 rounded-2xl p-4 sm:p-6 shadow-2xl relative overflow-hidden">
              {/* Barra de progresso contínua no topo do card */}
              <div className="absolute top-0 inset-x-0 h-1 bg-atlanta-950">
                <div
                  className="h-full bg-gradient-to-r from-atlanta-500 via-atlanta-300 to-atlanta-400 transition-all duration-500"
                  style={{ width: `${progressPercent}%` }}
                />
              </div>

              {/* Topo fixo: Badge Prêmio X de 23 + Nome do prêmio em destaque grande sem salto de layout */}
              <div className="text-center pb-4 mb-4 border-b border-atlanta-800/90">
                <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-atlanta-950 border border-atlanta-500/50 text-xs sm:text-sm font-extrabold text-atlanta-300 shadow-sm">
                  <span
                    className={`w-2 h-2 rounded-full ${
                      isPaused
                        ? 'bg-amber-400'
                        : isHighlight
                        ? 'bg-atlanta-300'
                        : 'bg-atlanta-400 animate-ping'
                    }`}
                  />
                  <span>
                    Prêmio {roundView.index + 1} de {roundView.total}
                  </span>
                  {isPaused && (
                    <span className="ml-1 px-1.5 py-0.5 rounded bg-amber-400/20 text-amber-300 text-[10px] uppercase">
                      Pausado
                    </span>
                  )}
                </div>

                <div className="min-h-[84px] sm:min-h-[96px] flex items-center justify-center px-2 mt-2">
                  <h2
                    style={{ textWrap: 'balance' }}
                    className="font-display italic uppercase text-2xl sm:text-3xl md:text-4xl font-extrabold tracking-wide text-white leading-tight break-words"
                  >
                    {roundView.premio}
                  </h2>
                </div>
              </div>

              {/* Viewport da Roleta Vertical (380px fixos) */}
              <div
                style={{ height: `${VIEWPORT_HEIGHT}px` }}
                className={`relative mx-auto max-w-lg rounded-2xl bg-atlanta-950 overflow-hidden select-none transition-all duration-300 ${
                  isHighlight
                    ? 'border-2 border-atlanta-400 shadow-[0_0_38px_rgba(34,197,94,0.28)]'
                    : 'border-2 border-atlanta-800 shadow-inner'
                }`}
              >
                {/* Máscara em degradê escuro no topo */}
                <div
                  className="pointer-events-none absolute top-0 inset-x-0 h-28 z-20"
                  style={{
                    background:
                      'linear-gradient(to bottom, #040d07 8%, rgba(4, 13, 7, 0.82) 48%, rgba(4, 13, 7, 0) 100%)',
                  }}
                />

                {/* Máscara em degradê escuro na base */}
                <div
                  className="pointer-events-none absolute bottom-0 inset-x-0 h-28 z-20"
                  style={{
                    background:
                      'linear-gradient(to top, #040d07 8%, rgba(4, 13, 7, 0.82) 48%, rgba(4, 13, 7, 0) 100%)',
                  }}
                />

                {/* Linha indicadora central destacada em verde + ponteiros laterais estilo CS2 */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-x-0 top-1/2 -translate-y-1/2 z-10 flex items-center"
                >
                  <div className="w-full h-[2px] bg-gradient-to-r from-atlanta-400 via-atlanta-300 to-atlanta-400 shadow-[0_0_14px_rgba(74,222,128,0.95)]" />
                </div>

                {/* Marcadores triangulares laterais (z-30 para emoldurar o card vencedor) */}
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 z-30 flex items-center"
                >
                  <div className="w-2.5 h-7 rounded-r-md bg-atlanta-400 shadow-[0_0_14px_rgba(34,197,94,0.95)]" />
                </div>
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 z-30 flex items-center"
                >
                  <div className="w-2.5 h-7 rounded-l-md bg-atlanta-400 shadow-[0_0_14px_rgba(34,197,94,0.95)]" />
                </div>

                {/* Fita vertical com 36 cards rolando de cima para baixo */}
                <div
                  ref={tapeRef}
                  className="sorteador-motion absolute inset-x-3 sm:inset-x-5 top-0 will-change-transform"
                  style={{
                    transform: `translateY(${START_TRANSLATE_Y}px)`,
                  }}
                >
                  {roundView.tape.map((item, idx) => {
                    const isWinnerSlot = idx === WINNER_CARD_INDEX;
                    const highlightWinner = isHighlight && isWinnerSlot;
                    const dimNonWinner = isHighlight && !isWinnerSlot;

                    return (
                      <div
                        key={`${roundView.spinId}-${idx}-${item.numero}`}
                        style={{
                          height: `${CARD_HEIGHT}px`,
                          marginBottom: `${CARD_GAP}px`,
                          transform: highlightWinner ? 'scale(1.06)' : 'scale(1)',
                        }}
                        className={`sorteador-motion relative rounded-xl px-3.5 sm:px-4 flex items-center gap-3.5 transition-all duration-300 ${
                          highlightWinner
                            ? 'z-30 bg-gradient-to-r from-atlanta-800 via-atlanta-700 to-atlanta-800 border-2 border-atlanta-300 shadow-[0_0_30px_rgba(34,197,94,0.6)]'
                            : 'z-0 bg-atlanta-900/95 border border-atlanta-700/80'
                        } ${dimNonWinner ? 'opacity-35' : 'opacity-100'}`}
                      >
                        {/* Filete lateral esquerdo estilo raridade CS2 */}
                        <div
                          className={`w-1.5 h-11 rounded-full shrink-0 ${
                            highlightWinner
                              ? 'bg-atlanta-300 shadow-[0_0_10px_#4ade80]'
                              : 'bg-atlanta-500/70'
                          }`}
                        />

                        {/* Número em 4 dígitos em destaque */}
                        <div
                          className={`px-3 py-1.5 rounded-lg font-display italic text-2xl sm:text-3xl font-extrabold tracking-wider tabular-nums shrink-0 border ${
                            highlightWinner
                              ? 'bg-atlanta-400 text-atlanta-950 border-white/80 shadow-md'
                              : 'bg-atlanta-950 text-atlanta-300 border-atlanta-700'
                          }`}
                        >
                          {item.numero}
                        </div>

                        {/* Nome do comprador + nome do atleta menor */}
                        <div className="min-w-0 flex-1">
                          <p
                            className={`text-sm sm:text-base font-extrabold truncate leading-tight ${
                              highlightWinner ? 'text-white' : 'text-slate-100'
                            }`}
                          >
                            {item.comprador_nome}
                          </p>
                          <p
                            className={`text-[11px] sm:text-xs font-semibold truncate mt-0.5 ${
                              highlightWinner
                                ? 'text-atlanta-300'
                                : 'text-slate-400'
                            }`}
                          >
                            via {item.atleta_nome}
                          </p>
                        </div>

                        {highlightWinner && (
                          <span className="shrink-0 px-2.5 py-1 rounded-full bg-atlanta-400/20 border border-atlanta-300/60 text-[10px] font-extrabold uppercase tracking-wider text-atlanta-300">
                            Vencedor
                          </span>
                        )}
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Faixa inferior de resumo do vencedor (altura estável para não deslocar o vídeo) */}
              <div className="mt-4 min-h-[60px] flex items-center justify-center">
                {isHighlight && roundView.winner ? (
                  <div className="w-full max-w-lg px-4 py-3 rounded-xl bg-gradient-to-r from-atlanta-800/90 via-atlanta-900 to-atlanta-800/90 border border-atlanta-400/80 shadow-lg shadow-atlanta-500/15 text-center">
                    <p className="text-sm sm:text-base font-extrabold text-white tracking-wide truncate">
                      <span className="text-atlanta-300">
                        #{roundView.winner.numero}
                      </span>{' '}
                      <span className="text-atlanta-500 mx-1">•</span>{' '}
                      <span>{roundView.winner.comprador_nome}</span>{' '}
                      <span className="text-atlanta-500 mx-1">•</span>{' '}
                      <span className="text-slate-300 font-bold">
                        via {roundView.winner.atleta_nome}
                      </span>
                    </p>
                  </div>
                ) : (
                  <div className="w-full max-w-lg px-4 py-3 rounded-xl bg-atlanta-950/70 border border-atlanta-800/80 text-center">
                    <p className="text-xs sm:text-sm font-bold text-slate-400">
                      {isPaused
                        ? 'Sorteio pausado — clique em Retomar para continuar'
                        : 'Rolando bilhetes elegíveis...'}
                    </p>
                  </div>
                )}
              </div>
            </section>

            {/* COLUNA LATERAL (DESKTOP) / COMPACTA INFERIOR (MOBILE): VENCEDORES JÁ REVELADOS */}
            <aside className="lg:col-span-5 bg-atlanta-900/90 border border-atlanta-700/90 rounded-2xl p-4 sm:p-5 shadow-xl flex flex-col">
              <div className="flex items-center justify-between gap-2 pb-3 mb-3 border-b border-atlanta-800">
                <h3 className="text-xs sm:text-sm font-extrabold uppercase tracking-wider text-white">
                  Ganhadores Revelados
                </h3>
                <span className="px-2.5 py-0.5 rounded-full bg-atlanta-400/15 border border-atlanta-400/40 text-xs font-extrabold text-atlanta-300">
                  {revealedWinners.length} / {roundView.total}
                </span>
              </div>

              {reversedRevealed.length === 0 ? (
                <div className="py-10 px-4 text-center rounded-xl bg-atlanta-950/60 border border-atlanta-800/80">
                  <p className="text-xs text-slate-400 font-medium">
                    O 1º ganhador aparecerá aqui assim que a roleta travar.
                  </p>
                </div>
              ) : (
                <div className="space-y-2 max-h-[260px] lg:max-h-[505px] overflow-y-auto custom-scroll pr-1">
                  {reversedRevealed.map((w, idx) => {
                    const isLatest = idx === 0;
                    return (
                      <div
                        key={w.ordem}
                        className={`p-3 rounded-xl border transition ${
                          isLatest
                            ? 'bg-atlanta-800/75 border-atlanta-400/75 shadow-md'
                            : 'bg-atlanta-950/85 border-atlanta-800/90'
                        }`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="inline-flex items-center px-2 py-0.5 rounded-md bg-atlanta-900 border border-atlanta-700 text-[10px] font-extrabold text-atlanta-300 shrink-0">
                            #{w.ordem}
                          </span>
                          <p className="text-xs font-bold text-slate-200 flex-1 leading-snug">
                            {w.premio}
                          </p>
                        </div>

                        <div className="mt-1.5 pt-1.5 border-t border-atlanta-800/70 flex items-center justify-between gap-2 text-xs">
                          <span className="font-extrabold text-white truncate">
                            <span className="text-atlanta-400 mr-1.5">
                              #{w.numero}
                            </span>
                            {w.comprador_nome}
                          </span>
                          <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                            via {w.atleta_nome}
                          </span>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          </div>
        </main>
      </div>
    );
  }

  // ============================================================================
  // TELA 4: RESULTADO FINAL COMPLETO DOS GANHADORES (Stage === 'finished')
  // ============================================================================
  return (
    <div className="min-h-screen flex flex-col pb-14">
      <main className="w-full max-w-5xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
        <section className="bg-atlanta-900/95 border border-atlanta-700/90 rounded-2xl p-5 sm:p-7 shadow-2xl relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1.5 bg-gradient-to-r from-atlanta-500 via-white/85 to-atlanta-500" />

          {/* Cabeçalho pronto para print */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-5 border-b border-atlanta-700/80">
            <div className="flex items-center gap-4">
              <img
                src={atlantaLogo}
                alt={`Escudo Oficial ${RIFA_CONFIG.clube}`}
                className="w-16 h-20 sm:w-20 sm:h-24 object-contain drop-shadow-[0_6px_18px_rgba(34,197,94,0.3)] shrink-0"
              />
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-atlanta-400/20 text-atlanta-300 border border-atlanta-400/40 mb-1">
                  🏆 Resultado Oficial Consolidado
                </span>
                <h1 className="font-display italic uppercase text-3xl sm:text-4xl font-extrabold tracking-wide text-white leading-none">
                  Ganhadores — {RIFA_CONFIG.clube}
                </h1>
                <p className="text-xs sm:text-sm text-slate-300 mt-1">
                  {RIFA_CONFIG.campanha} •{' '}
                  <strong className="text-atlanta-400">
                    {revealedWinners.length}{' '}
                    {revealedWinners.length === 1
                      ? 'prêmio sorteado'
                      : 'prêmios sorteados'}
                  </strong>{' '}
                  entre {tickets.length.toLocaleString('pt-BR')} bilhetes elegíveis
                </p>
              </div>
            </div>

            {/* Três botões de ação exigidos */}
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleCopyWhatsApp}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-300 active:scale-95 text-atlanta-950 font-extrabold text-xs sm:text-sm shadow-lg shadow-atlanta-400/25 transition"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.4"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M8 5H6a2 2 0 00-2 2v12a2 2 0 002 2h10a2 2 0 002-2v-1M8 5a2 2 0 002 2h2a2 2 0 002-2M8 5a2 2 0 012-2h2a2 2 0 012 2m0 0h2a2 2 0 012 2v3m2 4H10m0 0l3-3m-3 3l3 3"
                  />
                </svg>
                <span>
                  {copiedWhatsApp
                    ? 'Lista copiada!'
                    : 'Copiar lista (WhatsApp)'}
                </span>
              </button>

              <button
                type="button"
                onClick={handleDownloadCSV}
                className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-atlanta-950 hover:bg-atlanta-800 text-atlanta-300 font-extrabold text-xs sm:text-sm border border-atlanta-600 transition"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.3"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2M7 10l5 5m0 0l5-5m-5 5V4"
                  />
                </svg>
                <span>Baixar CSV dos ganhadores</span>
              </button>

              <button
                type="button"
                onClick={() => setConfirmResetOpen(true)}
                className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-xl bg-atlanta-950/80 hover:bg-rose-950/70 text-slate-300 hover:text-rose-200 font-bold text-xs sm:text-sm border border-atlanta-800 hover:border-rose-500/40 transition"
              >
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M4 4v5h.582m15.356 2A8.001 8.001 0 004.582 9m0 0H9m11 11v-5h-.581m0 0a8.003 8.003 0 01-15.357-2m15.357 2H15"
                  />
                </svg>
                <span>Reiniciar sorteador</span>
              </button>
            </div>
          </div>

          {/* Tabela completa em desktop (#, Prêmio, Número, Comprador, Atleta) */}
          <div className="hidden md:block mt-5 overflow-x-auto rounded-2xl border border-atlanta-800 bg-atlanta-950/90">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-atlanta-800 bg-atlanta-900/80 text-[11px] font-extrabold uppercase tracking-wider text-atlanta-300">
                  <th className="py-3 px-4 w-14">#</th>
                  <th className="py-3 px-4">Prêmio</th>
                  <th className="py-3 px-4 w-28">Número</th>
                  <th className="py-3 px-4">Comprador</th>
                  <th className="py-3 px-4">Atleta</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-atlanta-800/70 text-sm">
                {revealedWinners.map((w) => (
                  <tr
                    key={w.ordem}
                    className="hover:bg-atlanta-900/50 transition-colors"
                  >
                    <td className="py-3 px-4 font-extrabold text-slate-400 tabular-nums">
                      {w.ordem}
                    </td>
                    <td className="py-3 px-4 font-bold text-white leading-snug">
                      {w.premio}
                    </td>
                    <td className="py-3 px-4">
                      <span className="inline-flex items-center px-2.5 py-1 rounded-lg bg-atlanta-400/15 border border-atlanta-400/40 font-display italic text-lg font-extrabold tracking-wider text-atlanta-300 tabular-nums">
                        {w.numero}
                      </span>
                    </td>
                    <td className="py-3 px-4 font-extrabold text-slate-100">
                      {w.comprador_nome}
                    </td>
                    <td className="py-3 px-4 text-xs font-bold text-slate-300">
                      {w.atleta_nome}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* Lista estruturada compacta para print mobile */}
          <div className="md:hidden mt-5 space-y-2.5">
            {revealedWinners.map((w) => (
              <div
                key={w.ordem}
                className="p-3.5 rounded-xl bg-atlanta-950/90 border border-atlanta-800"
              >
                <div className="flex items-start justify-between gap-2.5">
                  <div className="flex items-start gap-2 min-w-0">
                    <span className="px-2 py-0.5 rounded-md bg-atlanta-900 border border-atlanta-700 text-xs font-extrabold text-atlanta-300 shrink-0">
                      #{w.ordem}
                    </span>
                    <p className="text-xs font-bold text-white leading-snug">
                      {w.premio}
                    </p>
                  </div>

                  <span className="px-2.5 py-0.5 rounded-lg bg-atlanta-400/15 border border-atlanta-400/40 font-display italic text-lg font-extrabold tracking-wider text-atlanta-300 shrink-0 tabular-nums">
                    {w.numero}
                  </span>
                </div>

                <div className="mt-2 pt-2 border-t border-atlanta-800/80 flex items-center justify-between gap-2 text-xs">
                  <span className="font-extrabold text-slate-100 truncate">
                    {w.comprador_nome}
                  </span>
                  <span className="text-[11px] font-semibold text-slate-400 shrink-0">
                    Atleta: <strong className="text-slate-200">{w.atleta_nome}</strong>
                  </span>
                </div>
              </div>
            ))}
          </div>
        </section>
      </main>

      {/* Modal de confirmação antes de zerar/reiniciar o sorteador */}
      {confirmResetOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="reset-modal-title"
        >
          <div
            onClick={() => setConfirmResetOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm"
          />
          <div className="relative z-10 w-full max-w-md bg-atlanta-900 border border-atlanta-700 rounded-2xl p-6 shadow-2xl">
            <h2
              id="reset-modal-title"
              className="font-display italic uppercase text-2xl font-extrabold text-white"
            >
              Reiniciar Sorteador?
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 leading-relaxed">
              Esta ação vai limpar a lista atual de ganhadores da tela e voltar
              para a configuração inicial do sorteio. Certifique-se de ter
              copiado ou baixado o CSV antes de zerar.
            </p>
            <div className="mt-5 flex items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-4 py-2.5 rounded-xl bg-atlanta-950 hover:bg-atlanta-800 text-xs font-bold text-slate-300 border border-atlanta-700 transition"
              >
                Cancelar
              </button>
              <button
                type="button"
                onClick={handleConfirmReset}
                className="px-4 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-xs font-extrabold text-white shadow-lg transition"
              >
                Sim, zerar e reiniciar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
