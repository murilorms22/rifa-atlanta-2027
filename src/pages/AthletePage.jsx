import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  RIFA_CONFIG,
  cleanPhoneForWhatsApp,
  formatCurrencyBRL,
  formatTicketNumber,
  formatarFaixasTexto,
  getFaixasAtleta,
  getNumerosAtleta,
  getTotalPremios,
} from '../config/rifa';
import Header from '../components/Header';
import Footer from '../components/Footer';
import PrizesList from '../components/PrizesList';

export default function AthletePage() {
  const { slug } = useParams();
  const cleanSlug = String(slug || '').trim().toLowerCase();

  const [vendedor, setVendedor] = useState(null);
  const [soldSet, setSoldSet] = useState(new Set());
  const [selectedSet, setSelectedSet] = useState(new Set());
  const [filter, setFilter] = useState('todos'); // 'todos' | 'disponiveis' | 'vendidos'
  const [prizesExpandedMobile, setPrizesExpandedMobile] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  useEffect(() => {
    let isMounted = true;

    async function loadAthleteRaffle() {
      setLoading(true);
      setNotFound(false);
      setErrorMsg('');
      setSelectedSet(new Set());
      setFilter('todos');
      setModalOpen(false);

      if (!cleanSlug) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        // Busca correspondência exata pelo slug na tabela vendedores
        const { data: vendData, error: vendErr } = await supabase
          .from('vendedores')
          .select('slug, nome, equipe, whatsapp, inicio, fim, faixas')
          .eq('slug', cleanSlug)
          .maybeSingle();

        if (vendErr) throw vendErr;

        if (!vendData) {
          if (isMounted) {
            setVendedor(null);
            setNotFound(true);
            document.title = `Atleta não encontrado — ${RIFA_CONFIG.clube}`;
          }
          return;
        }

        const numerosDoAtleta = getNumerosAtleta(vendData);
        const numerosAtletaSet = new Set(numerosDoAtleta);

        // Busca rifas vendidas considerando todas as faixas do atleta
        let rifasData = [];
        if (numerosDoAtleta.length > 0) {
          const { data, error: rifasErr } = await supabase
            .from('rifas_vendidas')
            .select('numero, vendedor_slug')
            .in('numero', numerosDoAtleta);

          if (rifasErr) throw rifasErr;
          rifasData = data || [];
        }

        if (!isMounted) return;

        setVendedor(vendData);
        const soldNumbers = new Set(
          rifasData
            .map((r) => Number(r.numero))
            .filter((n) => numerosAtletaSet.has(n))
        );
        setSoldSet(soldNumbers);

        const rangeStr = formatarFaixasTexto(vendData);
        document.title = `Rifa Oficial — ${vendData.nome} (${rangeStr}) | ${RIFA_CONFIG.clube}`;
      } catch (err) {
        console.error('Erro ao carregar página do atleta:', err);
        if (isMounted) {
          setErrorMsg(
            'Não foi possível carregar os números deste atleta no momento. Tente novamente.'
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadAthleteRaffle();

    return () => {
      isMounted = false;
    };
  }, [cleanSlug]);

  // Fecha o modal com a tecla ESC
  useEffect(() => {
    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        setModalOpen(false);
      }
    }
    if (modalOpen) {
      document.addEventListener('keydown', handleKeyDown);
      document.body.classList.add('overflow-hidden');
    } else {
      document.body.classList.remove('overflow-hidden');
    }
    return () => {
      document.removeEventListener('keydown', handleKeyDown);
      document.body.classList.remove('overflow-hidden');
    };
  }, [modalOpen]);

  const numbersList = useMemo(() => {
    return getNumerosAtleta(vendedor);
  }, [vendedor]);

  const visibleNumbers = useMemo(() => {
    return numbersList.filter((num) => {
      const isSold = soldSet.has(num);
      if (filter === 'disponiveis' && isSold) return false;
      if (filter === 'vendidos' && !isSold) return false;
      return true;
    });
  }, [numbersList, soldSet, filter]);

  const sortedSelected = useMemo(() => {
    return Array.from(selectedSet).sort((a, b) => a - b);
  }, [selectedSet]);

  function toggleNumberSelection(num) {
    if (soldSet.has(num)) return;
    setSelectedSet((prev) => {
      const next = new Set(prev);
      if (next.has(num)) {
        next.delete(num);
      } else {
        next.add(num);
      }
      return next;
    });
  }

  function buildWhatsAppUrl() {
    if (!vendedor || sortedSelected.length === 0) return '#';

    const formattedNums = sortedSelected.map(formatTicketNumber).join(', ');
    const count = sortedSelected.length;
    const cotasLabel = count === 1 ? '1 cota' : `${count} cotas`;
    const totalFormatted = formatCurrencyBRL(count * RIFA_CONFIG.valorCota);

    const message = [
      `*RIFA ${RIFA_CONFIG.clube.toUpperCase()}*`,
      `_${RIFA_CONFIG.campanha}!_`,
      '',
      `Olá, *${vendedor.nome}*! Gostaria de comprar os seguintes números da sua rifa:`,
      `- *Números:* ${formattedNums} (${cotasLabel})`,
      `- *Valor Total:* ${totalFormatted}`,
      '',
      'Poderia me enviar sua chave Pix para eu realizar o pagamento?',
    ].join('\n');

    const phoneDigits = cleanPhoneForWhatsApp(vendedor.whatsapp);
    return `https://wa.me/${phoneDigits}?text=${encodeURIComponent(message)}`;
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col pb-24">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />
          <div className="space-y-4">
            <div className="h-28 rounded-2xl bg-atlanta-900/80 border border-atlanta-800 animate-pulse" />
            <div className="h-32 rounded-2xl bg-atlanta-900/80 border border-atlanta-800 animate-pulse" />
            <div className="h-36 rounded-2xl bg-atlanta-900/80 border border-atlanta-800 animate-pulse" />
            <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2 sm:gap-2.5">
              {Array.from({ length: 40 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-12 rounded-xl bg-atlanta-900/80 border border-atlanta-800 animate-pulse"
                />
              ))}
            </div>
          </div>
        </main>
      </div>
    );
  }

  if (notFound || !vendedor) {
    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />

          <section className="my-6 bg-atlanta-900/90 border border-atlanta-500/40 rounded-2xl p-6 sm:p-8 text-center shadow-2xl">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-atlanta-400/15 border border-atlanta-400/40 text-atlanta-400 flex items-center justify-center font-extrabold text-2xl mb-4">
              !
            </div>
            <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold text-white tracking-wide">
              Atleta Não Encontrado
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2 max-w-md mx-auto">
              Não encontramos nenhum atleta cadastrado com o endereço{' '}
              <code className="px-2 py-0.5 rounded bg-atlanta-950 text-atlanta-400 font-bold">
                /{cleanSlug}
              </code>
              . Verifique o link enviado ou escolha o(a) atleta no diretório oficial.
            </p>
            <div className="mt-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 text-atlanta-950 font-extrabold text-sm shadow-lg shadow-atlanta-400/25 transition"
              >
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
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
                <span>Voltar ao Diretório de Atletas</span>
              </Link>
            </div>
          </section>

          <Footer />
        </main>
      </div>
    );
  }

  if (errorMsg) {
    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />
          <div className="my-6 p-6 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-center">
            <p className="text-sm font-bold text-rose-200">{errorMsg}</p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-4 px-4 py-2.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 text-atlanta-950 font-extrabold text-xs transition"
            >
              Recarregar página
            </button>
          </div>
          <Footer />
        </main>
      </div>
    );
  }

  const totalCotas = numbersList.length;
  const soldCount = soldSet.size;
  const selectedCount = selectedSet.size;
  const availableCount = Math.max(0, totalCotas - soldCount);
  const soldPercent =
    totalCotas > 0 ? Math.round((soldCount / totalCotas) * 100) : 0;
  const faixasTexto = formatarFaixasTexto(vendedor);
  const temMultiplasFaixas = getFaixasAtleta(vendedor).length > 1;
  const artigoAtleta =
    vendedor.equipe === 'Feminino' ? 'à atleta' : 'ao atleta';

  return (
    <div className="min-h-screen flex flex-col pb-36">
      <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
        <Header />

        {/* 1. FAIXA DE IDENTIFICAÇÃO EM DESTAQUE NO TOPO DA PÁGINA (Apenas informativo) */}
        <section
          aria-label="Identificação do atleta responsável"
          className="mb-4 bg-gradient-to-r from-atlanta-900 via-atlanta-900/95 to-atlanta-950 border-2 border-atlanta-400/75 rounded-2xl p-4 sm:p-5 shadow-xl shadow-atlanta-950/40 relative overflow-hidden"
        >
          <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-atlanta-300 via-atlanta-400 to-atlanta-600" />

          <div className="flex items-start sm:items-center gap-3.5 pl-2">
            <div className="w-12 h-12 rounded-2xl bg-atlanta-400/15 border border-atlanta-400/40 text-atlanta-400 flex items-center justify-center shrink-0 shadow-inner">
              <svg
                className="w-6 h-6"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.1"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"
                />
              </svg>
            </div>

            <div className="min-w-0">
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider bg-atlanta-400/20 text-atlanta-300 border border-atlanta-400/40">
                <span className="w-1.5 h-1.5 rounded-full bg-atlanta-400" />
                COTAS OFICIAIS • EQUIPE {String(vendedor.equipe || '').toUpperCase()}
              </span>

              <h2 className="text-sm sm:text-lg font-bold text-white mt-1.5 leading-snug">
                Você está comprando os números referentes {artigoAtleta}{' '}
                <span className="text-atlanta-400 font-extrabold underline decoration-atlanta-400/60 underline-offset-4">
                  {vendedor.nome}
                </span>
              </h2>

              <p className="text-xs text-slate-300 mt-1">
                Números exclusivos {temMultiplasFaixas ? 'das faixas' : 'da faixa'}{' '}
                <strong className="text-atlanta-300 font-bold">
                  {faixasTexto}
                </strong>{' '}
                • {RIFA_CONFIG.clube} ({RIFA_CONFIG.cidade})
              </p>
            </div>
          </div>
        </section>

        {/* 2. BLOCO INFORMATIVO DA CAMPANHA: DESCRIÇÃO BREVE, VALOR E DATA/HORÁRIO DO SORTEIO */}
        <section
          aria-label="Informações da campanha e do sorteio"
          className="mb-4 bg-atlanta-900/90 border border-atlanta-700/90 rounded-2xl p-4 sm:p-5 shadow-xl backdrop-blur-sm"
        >
          <p className="text-sm text-slate-300 leading-relaxed">
            {RIFA_CONFIG.descricaoBreve}
          </p>

          {/* Linha de informações rápidas (3 badges/chips responsivos) */}
          <div className="mt-3.5 pt-3.5 border-t border-atlanta-800/90 grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Chip 1: Valor da cota */}
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-atlanta-950/90 border border-atlanta-700/80">
              <div className="w-8 h-8 rounded-lg bg-atlanta-400/15 border border-atlanta-400/35 text-atlanta-400 flex items-center justify-center shrink-0">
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
                    d="M15 5v2m0 4v2m0 4v2M5 5a2 2 0 00-2 2v3a2 2 0 110 4v3a2 2 0 002 2h14a2 2 0 002-2v-3a2 2 0 110-4V7a2 2 0 00-2-2H5z"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-400">
                  Valor da cota
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-white">
                  {formatCurrencyBRL(RIFA_CONFIG.valorCota)} / número
                </strong>
              </div>
            </div>

            {/* Chip 2: Data do resultado */}
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-atlanta-950/90 border border-atlanta-700/80">
              <div className="w-8 h-8 rounded-lg bg-atlanta-400/15 border border-atlanta-400/35 text-atlanta-400 flex items-center justify-center shrink-0">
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
                    d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-400">
                  Data do resultado
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-white">
                  {RIFA_CONFIG.dataResultado}
                </strong>
              </div>
            </div>

            {/* Chip 3: Horário */}
            <div className="flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl bg-atlanta-950/90 border border-atlanta-700/80">
              <div className="w-8 h-8 rounded-lg bg-atlanta-400/15 border border-atlanta-400/35 text-atlanta-400 flex items-center justify-center shrink-0">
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
                    d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
              </div>
              <div className="min-w-0">
                <span className="block text-[11px] font-medium text-slate-400">
                  Horário do sorteio
                </span>
                <strong className="text-xs sm:text-sm font-extrabold text-white">
                  {RIFA_CONFIG.horarioResultado}
                </strong>
              </div>
            </div>
          </div>
        </section>

        {/* 3. CARD DE PRÊMIOS EXPANSÍVEIS + PROGRESSO INDIVIDUAL DAS 40 COTAS */}
        <section className="mb-5 bg-atlanta-900/90 border border-atlanta-700/90 rounded-2xl p-4 sm:p-5 shadow-2xl backdrop-blur-sm relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-atlanta-500 via-white/80 to-atlanta-500" />

          <div className="flex flex-wrap items-center justify-between gap-3 pb-3.5 border-b border-atlanta-700/80">
            <div>
              <h3 className="text-xs sm:text-sm font-extrabold text-white">
                Premiação Oficial & Progresso da Cartela
              </h3>
              <p className="text-[11px] text-slate-400">
                Concorra a todos os {getTotalPremios()} prêmios com qualquer número
              </p>
            </div>

            <button
              type="button"
              onClick={() => setPrizesExpandedMobile((prev) => !prev)}
              aria-expanded={prizesExpandedMobile}
              className="ml-auto inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-atlanta-950/90 hover:bg-atlanta-950 text-xs sm:text-sm font-extrabold text-atlanta-400 border border-atlanta-700 hover:border-atlanta-400/60 transition"
            >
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
                  d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"
                />
              </svg>
              <span>
                {prizesExpandedMobile
                  ? `Ocultar os ${getTotalPremios()} prêmios`
                  : `Ver os ${getTotalPremios()} prêmios da rifa`}
              </span>
              <svg
                className={`w-4 h-4 transition-transform duration-200 ${
                  prizesExpandedMobile ? 'rotate-180' : ''
                }`}
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
              >
                <path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" />
              </svg>
            </button>
          </div>

          {/* Barra de Progresso Individual das 40 cotas */}
          <div className="pt-3.5">
            <div className="flex items-center justify-between text-xs sm:text-sm mb-1.5">
              <span className="font-semibold text-slate-200">
                Restam{' '}
                <strong className="text-atlanta-400 font-extrabold">
                  {availableCount}
                </strong>{' '}
                de <span>{totalCotas}</span> números disponíveis
              </span>
              <span className="font-bold text-atlanta-300/90">
                {soldPercent}% vendidos
              </span>
            </div>
            <div className="w-full h-2.5 bg-atlanta-950 rounded-full overflow-hidden border border-atlanta-700/80">
              <div
                className="h-full bg-gradient-to-r from-atlanta-500 to-atlanta-300 rounded-full transition-all duration-500"
                style={{ width: `${soldPercent}%` }}
              />
            </div>
          </div>

          {/* Lista de Prêmios (Inicia recolhida para não empurrar a grade de números) */}
          {prizesExpandedMobile && (
            <div className="mt-4 pt-3.5 border-t border-atlanta-700/80">
              <div className="flex items-center justify-between mb-2.5">
                <h4 className="text-xs font-bold text-slate-300 tracking-wide">
                  Premiação Oficial da Rifa ({getTotalPremios()} prêmios)
                </h4>
                <span className="text-[11px] text-slate-400">
                  Sorteio em {RIFA_CONFIG.dataResultado} às {RIFA_CONFIG.horarioResultado}
                </span>
              </div>
              <PrizesList />
            </div>
          )}
        </section>

        {/* 4. FILTROS RÁPIDOS E LEGENDA */}
        <section aria-label="Legenda e Filtros" className="mb-4">
          <div className="bg-atlanta-900/80 border border-atlanta-700/80 rounded-2xl p-3 sm:p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-around sm:justify-start gap-4 text-xs font-semibold text-slate-200">
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-md bg-atlanta-800 border border-atlanta-700 inline-block" />
                <span>
                  Disponível (<strong>{availableCount}</strong>)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="w-4 h-4 rounded-md bg-atlanta-400 border border-white/60 shadow-sm shadow-atlanta-400/50 inline-block" />
                <span>
                  Selecionado (<strong>{selectedCount}</strong>)
                </span>
              </div>
              <div className="flex items-center gap-2">
                <span className="px-1 h-4 rounded-md bg-atlanta-950/90 border border-atlanta-900 text-[8px] text-slate-600 line-through flex items-center justify-center font-bold">
                  0000
                </span>
                <span className="text-slate-400">
                  Vendido (<strong>{soldCount}</strong>)
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 sm:flex items-center bg-atlanta-950/95 p-1 rounded-xl border border-atlanta-700/80 text-xs font-bold">
              {[
                { id: 'todos', label: 'Todos' },
                { id: 'disponiveis', label: 'Disponíveis' },
                { id: 'vendidos', label: 'Vendidos' },
              ].map((item) => {
                const isActive = filter === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setFilter(item.id)}
                    className={`px-3 py-1.5 rounded-lg transition text-center ${
                      isActive
                        ? 'bg-atlanta-500 text-white font-extrabold shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    {item.label}
                  </button>
                );
              })}
            </div>
          </div>
        </section>

        {/* 5. GRADE DE NÚMEROS (40 NÚMEROS DO ATLETA FORMATADOS COM 4 DÍGITOS) */}
        <section aria-label="Catálogo de números da rifa do atleta">
          {visibleNumbers.length === 0 ? (
            <div className="text-center py-12 px-4 bg-atlanta-900/50 border border-atlanta-800 rounded-2xl my-4">
              <p className="text-slate-400 text-sm font-medium">
                Nenhum número encontrado neste filtro.
              </p>
              <button
                type="button"
                onClick={() => setFilter('todos')}
                className="mt-3 px-4 py-2 rounded-xl bg-atlanta-800 hover:bg-atlanta-700 text-atlanta-300 text-xs font-bold border border-atlanta-700 transition"
              >
                Mostrar todos os números
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2 sm:gap-2.5">
              {visibleNumbers.map((num) => {
                const isSold = soldSet.has(num);
                const isSelected = selectedSet.has(num);
                const formatted = formatTicketNumber(num);

                if (isSold) {
                  return (
                    <button
                      key={num}
                      type="button"
                      disabled
                      aria-label={`Número ${formatted} vendido`}
                      className="num-btn relative h-12 sm:h-13 px-1 rounded-xl font-bold text-xs sm:text-sm tracking-tight whitespace-nowrap flex items-center justify-center select-none border bg-atlanta-950/75 border-atlanta-900 text-slate-600 line-through cursor-not-allowed opacity-55"
                    >
                      {formatted}
                    </button>
                  );
                }

                if (isSelected) {
                  return (
                    <button
                      key={num}
                      type="button"
                      onClick={() => toggleNumberSelection(num)}
                      aria-pressed="true"
                      aria-label={`Número ${formatted} selecionado`}
                      className="num-btn num-selected relative h-12 sm:h-13 px-1 rounded-xl font-extrabold text-xs sm:text-sm tracking-tight whitespace-nowrap flex items-center justify-center select-none border bg-atlanta-500 border-white/70 text-white cursor-pointer"
                    >
                      {formatted}
                    </button>
                  );
                }

                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => toggleNumberSelection(num)}
                    aria-pressed="false"
                    aria-label={`Número ${formatted} disponível`}
                    className="num-btn relative h-12 sm:h-13 px-1 rounded-xl font-bold text-xs sm:text-sm tracking-tight whitespace-nowrap flex items-center justify-center select-none border bg-atlanta-800/90 border-atlanta-700/90 text-slate-100 hover:bg-atlanta-700/80 hover:border-atlanta-400/70 hover:text-white cursor-pointer"
                  >
                    {formatted}
                  </button>
                );
              })}
            </div>
          )}
        </section>

        <Footer />
      </main>

      {/* BARRA INFERIOR FLUTUANTE (STICKY CHECKOUT BAR) */}
      <div
        className={`fixed bottom-0 inset-x-0 z-30 transform transition-all duration-300 ease-out ${
          selectedCount > 0
            ? 'translate-y-0 opacity-100 pointer-events-auto'
            : 'translate-y-full opacity-0 pointer-events-none'
        }`}
        aria-live="polite"
      >
        <div className="max-w-4xl mx-auto px-3 pb-3 sm:px-4 sm:pb-4">
          <div className="bg-atlanta-950/95 backdrop-blur-xl border border-atlanta-400/50 rounded-2xl p-3.5 sm:p-4 shadow-2xl shadow-black/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex-1 min-w-0">
              <div className="flex items-center justify-between sm:justify-start gap-3">
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-atlanta-300">
                  <span className="px-2 py-0.5 rounded-md bg-atlanta-500 text-white font-extrabold">
                    {selectedCount}
                  </span>
                  <span>
                    {selectedCount === 1 ? 'cota selecionada' : 'cotas selecionadas'}
                  </span>
                </span>
                <button
                  type="button"
                  onClick={() => setSelectedSet(new Set())}
                  className="text-xs font-semibold text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
                >
                  Limpar seleção
                </button>
              </div>

              <div className="mt-1.5 flex items-center gap-1.5 overflow-x-auto custom-scroll py-0.5">
                <span className="text-xs text-slate-400 shrink-0">Números:</span>
                <div className="flex items-center gap-1 text-xs font-bold text-slate-100">
                  {sortedSelected.map((n) => (
                    <span
                      key={n}
                      className="px-2 py-0.5 rounded-md bg-atlanta-800 border border-atlanta-700 text-atlanta-300 font-bold text-xs whitespace-nowrap"
                    >
                      {formatTicketNumber(n)}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex items-center justify-between sm:justify-end gap-3 pt-2.5 sm:pt-0 border-t sm:border-t-0 border-atlanta-800">
              <div className="text-left sm:text-right">
                <span className="block text-[11px] font-medium text-slate-400">
                  Valor Total
                </span>
                <strong className="text-lg sm:text-xl font-extrabold text-white">
                  {formatCurrencyBRL(selectedCount * RIFA_CONFIG.valorCota)}
                </strong>
              </div>

              <button
                type="button"
                onClick={() => setModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 active:scale-95 text-atlanta-950 font-extrabold text-sm shadow-lg shadow-atlanta-400/25 transition"
              >
                <span>Confirmar Números</span>
                <svg
                  className="w-4 h-4"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.8"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M5 13l4 4L19 7"
                  />
                </svg>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MODAL DE CONFIRMAÇÃO WHATSAPP */}
      {modalOpen && (
        <div
          className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="modal-title"
        >
          <div
            onClick={() => setModalOpen(false)}
            className="fixed inset-0 bg-black/80 backdrop-blur-sm transition-opacity"
          />

          <div className="relative z-10 w-full max-w-lg bg-atlanta-900 border-t sm:border border-atlanta-700 rounded-t-3xl sm:rounded-2xl p-5 sm:p-6 shadow-2xl max-h-[92vh] overflow-y-auto">
            <div className="flex items-start justify-between gap-3 pb-4 border-b border-atlanta-700/80">
              <div>
                <span className="inline-flex items-center gap-1.5 text-xs font-bold text-atlanta-400 mb-1">
                  🏐 Quase lá! Revise sua reserva
                </span>
                <h2
                  id="modal-title"
                  className="font-display italic uppercase text-2xl font-extrabold tracking-wide text-white"
                >
                  Confirmar Números da Rifa
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-xl bg-atlanta-950/80 text-slate-400 hover:text-white border border-atlanta-700 transition"
                aria-label="Fechar modal"
              >
                <svg
                  className="w-5 h-5"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2.2"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    d="M6 18L18 6M6 6l12 12"
                  />
                </svg>
              </button>
            </div>

            <div className="my-4 bg-atlanta-950/90 border border-atlanta-700/80 rounded-2xl p-4">
              <div className="flex items-center justify-between gap-2 pb-2.5 mb-2.5 border-b border-atlanta-800 text-xs font-semibold">
                <span className="text-slate-400">Atleta responsável:</span>
                <span className="inline-flex items-center gap-1.5 text-atlanta-400 font-extrabold">
                  <span>{vendedor.nome}</span>
                  <span className="text-[11px] text-slate-400 font-medium">
                    ({faixasTexto})
                  </span>
                </span>
              </div>

              <div className="flex items-center justify-between text-xs font-semibold text-slate-400 mb-2">
                <span>
                  Números escolhidos ({selectedCount}{' '}
                  {selectedCount === 1 ? 'cota' : 'cotas'})
                </span>
                <span>{formatCurrencyBRL(RIFA_CONFIG.valorCota)} / cota</span>
              </div>

              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto custom-scroll py-1">
                {sortedSelected.map((n) => (
                  <span
                    key={n}
                    className="px-2.5 py-1 rounded-lg bg-atlanta-500 text-white font-extrabold text-xs shadow-sm"
                  >
                    {formatTicketNumber(n)}
                  </span>
                ))}
              </div>

              <div className="mt-3 pt-3 border-t border-atlanta-800 flex items-center justify-between">
                <span className="text-sm font-semibold text-slate-300">
                  Valor total a pagar:
                </span>
                <strong className="text-2xl font-extrabold text-atlanta-400">
                  {formatCurrencyBRL(selectedCount * RIFA_CONFIG.valorCota)}
                </strong>
              </div>
            </div>

            <div className="mb-5">
              <h3 className="text-xs font-bold text-slate-300 mb-2.5">
                Como funciona a confirmação:
              </h3>
              <ol className="space-y-2.5 text-xs sm:text-sm text-slate-200">
                <li className="flex items-start gap-3 bg-atlanta-950/60 p-3 rounded-xl border border-atlanta-700/60">
                  <span className="w-6 h-6 rounded-full bg-atlanta-400/20 border border-atlanta-400/40 text-atlanta-400 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    1
                  </span>
                  <span>
                    Seu pedido será enviado diretamente para o WhatsApp de{' '}
                    <strong className="text-atlanta-400">{vendedor.nome}</strong> (
                    <strong className="text-white">{RIFA_CONFIG.clube}</strong>) com a
                    mensagem já preenchida.
                  </span>
                </li>
                <li className="flex items-start gap-3 bg-atlanta-950/60 p-3 rounded-xl border border-atlanta-700/60">
                  <span className="w-6 h-6 rounded-full bg-atlanta-400/20 border border-atlanta-400/40 text-atlanta-400 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    2
                  </span>
                  <span>
                    Você receberá a <strong className="text-white">chave Pix</strong> no
                    chat para realizar o pagamento.
                  </span>
                </li>
                <li className="flex items-start gap-3 bg-atlanta-950/60 p-3 rounded-xl border border-atlanta-700/60">
                  <span className="w-6 h-6 rounded-full bg-atlanta-400/20 border border-atlanta-400/40 text-atlanta-400 font-extrabold text-xs flex items-center justify-center shrink-0 mt-0.5">
                    3
                  </span>
                  <span>
                    Após validar o comprovante,{' '}
                    <strong className="text-white">{vendedor.nome}</strong> dará baixa
                    nos seus números!
                  </span>
                </li>
              </ol>
            </div>

            <div className="flex flex-col sm:flex-row-reverse gap-2.5">
              <a
                href={buildWhatsAppUrl()}
                target="_blank"
                rel="noopener noreferrer"
                className="w-full sm:flex-1 inline-flex items-center justify-center gap-2.5 px-5 py-3.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 active:scale-95 text-atlanta-950 font-extrabold text-sm sm:text-base shadow-lg shadow-atlanta-400/25 transition text-center"
              >
                <svg className="w-5 h-5 fill-current shrink-0" viewBox="0 0 24 24">
                  <path d="M12.031 6.172c-3.181 0-5.767 2.586-5.768 5.766-.001 1.298.38 2.27 1.019 3.287l-.582 2.128 2.182-.573c.978.58 1.911.928 3.145.929 3.178 0 5.767-2.587 5.768-5.766.001-3.187-2.575-5.77-5.764-5.771zm3.392 8.244c-.144.405-.837.774-1.17.824-.299.045-.677.063-1.092-.069-.252-.08-.575-.187-.988-.365-1.739-.751-2.874-2.502-2.961-2.617-.087-.116-.708-.94-.708-1.793s.448-1.273.607-1.446c.159-.173.346-.217.462-.217l.332.006c.106.005.249-.04.39.298.144.347.491 1.2.534 1.287.043.087.072.188.014.304-.058.116-.087.188-.173.289l-.26.304c-.087.086-.177.18-.076.354.101.174.449.741.964 1.201.662.591 1.221.774 1.394.86s.274.072.376-.043c.101-.116.433-.506.549-.68.116-.173.231-.145.39-.087s1.011.477 1.184.564.289.13.332.202c.045.072.045.419-.1.824zm-3.423-14.416c-6.627 0-12 5.373-12 12 0 2.126.556 4.122 1.534 5.854l-1.534 5.603 5.743-1.506c1.693.924 3.634 1.449 5.7 1.449 6.627 0 12-5.373 12-12s-5.373-12-12.443-12z" />
                </svg>
                <span>Ir para o WhatsApp</span>
              </a>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="w-full sm:w-auto px-4 py-3.5 rounded-xl bg-atlanta-800 hover:bg-atlanta-700 text-slate-200 font-bold text-sm transition"
              >
                Voltar e alterar
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
