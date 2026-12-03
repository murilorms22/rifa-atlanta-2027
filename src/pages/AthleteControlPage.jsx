import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  RIFA_CONFIG,
  formatCurrencyBRL,
  formatTicketNumber,
  formatarFaixasTexto,
  getFaixasAtleta,
  getNumerosAtleta,
} from '../config/rifa';
import Header from '../components/Header';
import Footer from '../components/Footer';

function getPinSessionKey(slug) {
  return `rifa_atlanta_pin_${slug}`;
}

export default function AthleteControlPage() {
  const { slug } = useParams();
  const cleanSlug = String(slug || '').trim().toLowerCase();

  const [vendedor, setVendedor] = useState(null);
  const [loading, setLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  // Autenticação por PIN
  const [pinInput, setPinInput] = useState('');
  const [authenticatedPin, setAuthenticatedPin] = useState('');
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [verifyingPin, setVerifyingPin] = useState(false);
  const [pinError, setPinError] = useState('');

  // Registros já vendidos salvos no banco: array de { numero, comprador_nome, created_at }
  const [savedSales, setSavedSales] = useState([]);

  // Lote atual em seleção pelo atleta
  const [selectedBatchSet, setSelectedBatchSet] = useState(new Set());
  const [buyerName, setBuyerName] = useState('');
  const [buyerNameTouched, setBuyerNameTouched] = useState(false);

  // Estados de envio e cancelamento
  const [savingBatch, setSavingBatch] = useState(false);
  const [cancelingNumber, setCancelingNumber] = useState(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState('');
  const [feedbackError, setFeedbackError] = useState('');

  const fetchSavedSalesForNumbers = useCallback(async (numerosDoAtleta) => {
    if (!Array.isArray(numerosDoAtleta) || numerosDoAtleta.length === 0) {
      setSavedSales([]);
      return [];
    }

    const numerosSet = new Set(numerosDoAtleta);

    const { data, error } = await supabase
      .from('rifas_vendidas')
      .select('numero, comprador_nome, vendedor_slug, created_at')
      .in('numero', numerosDoAtleta)
      .order('numero', { ascending: true });

    if (error) throw error;

    const validRows = (data || [])
      .map((row) => ({
        numero: Number(row.numero),
        comprador_nome: String(row.comprador_nome || row.comprador || '').trim(),
        created_at: row.created_at || null,
      }))
      .filter((row) => numerosSet.has(row.numero));

    setSavedSales(validRows);
    return validRows;
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadControlData() {
      setLoading(true);
      setNotFound(false);
      setErrorMsg('');
      setIsUnlocked(false);
      setAuthenticatedPin('');
      setPinInput('');
      setPinError('');
      setSelectedBatchSet(new Set());
      setBuyerName('');
      setBuyerNameTouched(false);
      setFeedbackSuccess('');
      setFeedbackError('');

      if (!cleanSlug) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        const { data: vendData, error: vendErr } = await supabase
          .from('vendedores')
          .select('slug, nome, equipe, whatsapp, inicio, fim, faixas')
          .eq('slug', cleanSlug)
          .maybeSingle();

        if (vendErr) throw vendErr;

        if (!vendData) {
          if (isMounted) {
            setNotFound(true);
            document.title = `Controle — Atleta não encontrado | ${RIFA_CONFIG.clube}`;
          }
          return;
        }

        const numerosDoAtleta = getNumerosAtleta(vendData);
        await fetchSavedSalesForNumbers(numerosDoAtleta);

        if (!isMounted) return;

        setVendedor(vendData);
        document.title = `Controle de Cotas — ${vendData.nome} | ${RIFA_CONFIG.clube}`;

        // Verifica se já existe PIN autenticado no sessionStorage para este atleta
        const savedPin = sessionStorage.getItem(getPinSessionKey(cleanSlug));
        if (savedPin) {
          const { data: pinOk, error: rpcErr } = await supabase.rpc(
            'verificar_pin_vendedor',
            {
              p_slug: cleanSlug,
              p_pin: savedPin,
            }
          );

          if (!rpcErr && pinOk === true && isMounted) {
            setAuthenticatedPin(savedPin);
            setIsUnlocked(true);
          } else {
            sessionStorage.removeItem(getPinSessionKey(cleanSlug));
          }
        }
      } catch (err) {
        console.error('Erro ao carregar painel de controle:', err);
        if (isMounted) {
          setErrorMsg(
            'Não foi possível carregar os dados do painel de controle. Verifique sua conexão.'
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadControlData();

    return () => {
      isMounted = false;
    };
  }, [cleanSlug, fetchSavedSalesForNumbers]);

  const numbersList = useMemo(() => {
    return getNumerosAtleta(vendedor);
  }, [vendedor]);

  // Conjunto de números já vendidos (bloqueados na grade)
  const soldNumbersMap = useMemo(() => {
    const map = new Map();
    savedSales.forEach((row) => {
      map.set(row.numero, row.comprador_nome || 'Comprador registrado');
    });
    return map;
  }, [savedSales]);

  // Números selecionados no lote atual ordenados
  const sortedSelectedBatch = useMemo(() => {
    return Array.from(selectedBatchSet).sort((a, b) => a - b);
  }, [selectedBatchSet]);

  // Histórico agrupado por nome do comprador
  const groupedSalesHistory = useMemo(() => {
    const groupsMap = new Map();

    savedSales.forEach((row) => {
      const displayName = row.comprador_nome || 'Sem nome informado';
      const key = displayName.toLowerCase();

      if (!groupsMap.has(key)) {
        groupsMap.set(key, {
          comprador: displayName,
          numeros: [],
        });
      }
      groupsMap.get(key).numeros.push(row.numero);
    });

    const groupsArray = Array.from(groupsMap.values());
    groupsArray.forEach((g) => g.numeros.sort((a, b) => a - b));
    // Ordena grupos pelo primeiro número vendido
    groupsArray.sort((a, b) => (a.numeros[0] || 0) - (b.numeros[0] || 0));
    return groupsArray;
  }, [savedSales]);

  async function handlePinSubmit(e) {
    e.preventDefault();
    const cleanPin = pinInput.trim();
    if (cleanPin.length < 4) {
      setPinError('Digite o PIN de 4 dígitos.');
      return;
    }

    setVerifyingPin(true);
    setPinError('');

    try {
      const { data, error } = await supabase.rpc('verificar_pin_vendedor', {
        p_slug: cleanSlug,
        p_pin: cleanPin,
      });

      if (error) throw error;

      if (data === true) {
        sessionStorage.setItem(getPinSessionKey(cleanSlug), cleanPin);
        setAuthenticatedPin(cleanPin);
        setIsUnlocked(true);
        setPinError('');
      } else {
        setPinError('PIN incorreto para este(a) atleta. Tente novamente.');
      }
    } catch (err) {
      console.error('Erro ao validar PIN:', err);
      setPinError(
        err?.message || 'Não foi possível validar o PIN no momento. Tente novamente.'
      );
    } finally {
      setVerifyingPin(false);
    }
  }

  function handleLogoutPin() {
    sessionStorage.removeItem(getPinSessionKey(cleanSlug));
    setAuthenticatedPin('');
    setPinInput('');
    setIsUnlocked(false);
    setSelectedBatchSet(new Set());
    setBuyerName('');
  }

  function handleToggleBatchNumber(num) {
    // Números já vendidos no banco ficam bloqueados na grade
    if (soldNumbersMap.has(num)) return;

    setFeedbackSuccess('');
    setFeedbackError('');

    setSelectedBatchSet((prev) => {
      const next = new Set(prev);
      if (next.has(num)) {
        next.delete(num);
      } else {
        next.add(num);
      }
      return next;
    });
  }

  async function handleRegisterBatchSale(e) {
    e.preventDefault();
    if (!vendedor || !authenticatedPin) return;

    const trimmedBuyer = buyerName.trim();
    setBuyerNameTouched(true);

    if (sortedSelectedBatch.length === 0) {
      setFeedbackError('Selecione pelo menos 1 número disponível na grade.');
      return;
    }

    if (!trimmedBuyer) {
      setFeedbackError('Informe o nome do comprador para registrar a venda.');
      return;
    }

    setSavingBatch(true);
    setFeedbackSuccess('');
    setFeedbackError('');

    try {
      const { error } = await supabase.rpc('registrar_venda_lote', {
        p_slug: cleanSlug,
        p_pin: authenticatedPin,
        p_numeros: sortedSelectedBatch,
        p_comprador: trimmedBuyer,
      });

      if (error) throw error;

      // Atualiza os dados buscando novamente em rifas_vendidas
      await fetchSavedSalesForNumbers(numbersList);

      // Limpa apenas a seleção atual e o campo nomeComprador
      setSelectedBatchSet(new Set());
      setBuyerName('');
      setBuyerNameTouched(false);
      setFeedbackSuccess(
        'Venda registrada com sucesso! Selecione outros números para lançar um novo comprador.'
      );
    } catch (err) {
      console.error('Erro ao registrar lote de venda:', err);
      setFeedbackError(
        err?.message ||
          'Não foi possível registrar a venda. Verifique sua conexão e tente novamente.'
      );
    } finally {
      setSavingBatch(false);
    }
  }

  async function handleCancelSoldNumber(numero, nomeComprador) {
    if (!vendedor || !authenticatedPin) return;

    const formatted = formatTicketNumber(numero);
    const confirmed = window.confirm(
      `Deseja realmente desfazer a baixa do número ${formatted} (comprador: ${nomeComprador}) e deixá-lo disponível novamente?`
    );
    if (!confirmed) return;

    setCancelingNumber(numero);
    setFeedbackSuccess('');
    setFeedbackError('');

    try {
      const { error } = await supabase.rpc('cancelar_venda_numero', {
        p_slug: cleanSlug,
        p_pin: authenticatedPin,
        p_numero: numero,
      });

      if (error) throw error;

      await fetchSavedSalesForNumbers(numbersList);
      setFeedbackSuccess(
        `Baixa do número ${formatted} cancelada com sucesso. O número voltou a ficar disponível.`
      );
    } catch (err) {
      console.error('Erro ao cancelar venda do número:', err);
      setFeedbackError(
        err?.message || `Não foi possível cancelar a baixa do número ${formatted}.`
      );
    } finally {
      setCancelingNumber(null);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col pb-24">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />
          <div className="h-64 rounded-2xl bg-atlanta-900/80 border border-atlanta-800 animate-pulse" />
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
            <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold text-white">
              Atleta Não Encontrado
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2">
              O endereço <code className="text-atlanta-400">/{cleanSlug}/controle</code>{' '}
              não corresponde a nenhum atleta cadastrado.
            </p>
            <div className="mt-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 text-atlanta-950 font-extrabold text-sm transition"
              >
                Voltar ao Diretório de Atletas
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
              Tentar novamente
            </button>
          </div>
          <Footer />
        </main>
      </div>
    );
  }

  const faixasTexto = formatarFaixasTexto(vendedor);
  const temMultiplasFaixas = getFaixasAtleta(vendedor).length > 1;
  const totalCotas = numbersList.length;
  const soldCount = soldNumbersMap.size;
  const availableCount = Math.max(0, totalCotas - soldCount);
  const totalArrecadado = soldCount * RIFA_CONFIG.valorCota;

  const batchCount = sortedSelectedBatch.length;
  const batchTotalValue = batchCount * RIFA_CONFIG.valorCota;
  const isBuyerNameValid = buyerName.trim().length > 0;

  // TELA 1: BLOQUEIO POR PIN DE 4 DÍGITOS
  if (!isUnlocked) {
    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />

          <section className="max-w-md mx-auto my-6 bg-atlanta-900/95 border border-atlanta-700 rounded-2xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-atlanta-500 via-white/80 to-atlanta-500" />

            <div className="flex items-center gap-3 mb-4">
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
                    d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                  />
                </svg>
              </div>
              <div>
                <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-atlanta-400">
                  Painel de Controle do(a) Atleta
                </span>
                <h2 className="font-display italic uppercase text-2xl font-extrabold text-white leading-tight">
                  {vendedor.nome}
                </h2>
                <p className="text-xs text-slate-400">
                  {temMultiplasFaixas ? 'Faixas' : 'Faixa'} {faixasTexto} • Equipe{' '}
                  {vendedor.equipe}
                </p>
              </div>
            </div>

            <p className="text-xs sm:text-sm text-slate-300 mb-5 leading-relaxed">
              Digite o seu <strong className="text-white">PIN de 4 dígitos</strong> para
              gerenciar e dar baixa nos números pagos da sua cartela.
            </p>

            <form onSubmit={handlePinSubmit} className="space-y-4">
              <div>
                <label
                  htmlFor="athlete-pin-input"
                  className="block text-xs font-bold text-slate-300 mb-1.5"
                >
                  PIN de acesso (4 dígitos)
                </label>
                <input
                  id="athlete-pin-input"
                  type="password"
                  inputMode="numeric"
                  maxLength={4}
                  autoFocus
                  value={pinInput}
                  onChange={(e) => {
                    const digitsOnly = e.target.value.replace(/\D/g, '').slice(0, 4);
                    setPinInput(digitsOnly);
                    if (pinError) setPinError('');
                  }}
                  placeholder="••••"
                  className="w-full px-4 py-3.5 rounded-xl bg-atlanta-950 border border-atlanta-700 focus:border-atlanta-400 focus:outline-none text-center text-2xl font-extrabold tracking-[0.5em] text-white placeholder:text-slate-600 transition"
                />
              </div>

              {pinError && (
                <div className="p-3 rounded-xl bg-rose-950/60 border border-rose-500/40 text-xs font-bold text-rose-200 text-center">
                  {pinError}
                </div>
              )}

              <button
                type="submit"
                disabled={verifyingPin || pinInput.length < 4}
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-500 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-atlanta-950 font-extrabold text-sm shadow-lg shadow-atlanta-400/25 transition"
              >
                {verifyingPin ? 'Verificando PIN...' : 'Acessar Painel de Baixa'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-atlanta-800 text-center">
              <Link
                to={`/${vendedor.slug}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-atlanta-400 transition"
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
                    d="M15 19l-7-7 7-7"
                  />
                </svg>
                <span>Voltar para a página pública de {vendedor.nome}</span>
              </Link>
            </div>
          </section>

          <Footer />
        </main>
      </div>
    );
  }

  // TELA 2: GERENCIAMENTO DE VENDAS POR LOTE DE COMPRADOR
  return (
    <div className="min-h-screen flex flex-col pb-16">
      <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
        <Header />

        {/* Cabeçalho do Painel de Controle + Contadores */}
        <section className="mb-5 bg-atlanta-900/95 border-2 border-atlanta-400/70 rounded-2xl p-4 sm:p-5 shadow-xl relative overflow-hidden">
          <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-atlanta-300 via-atlanta-400 to-atlanta-600" />

          <div className="flex flex-wrap items-center justify-between gap-3 pl-2">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider bg-atlanta-400/20 text-atlanta-300 border border-atlanta-400/40">
                <span className="w-1.5 h-1.5 rounded-full bg-atlanta-400 animate-pulse" />
                PAINEL DE BAIXA • EQUIPE {String(vendedor.equipe || '').toUpperCase()}
              </span>
              <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold text-white mt-1">
                Controle de {vendedor.nome}
              </h2>
              <p className="text-xs text-slate-300">
                {temMultiplasFaixas ? 'Faixas exclusivas:' : 'Faixa exclusiva:'}{' '}
                <strong className="text-atlanta-400">{faixasTexto}</strong>
              </p>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Link
                to={`/${vendedor.slug}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-atlanta-950 hover:bg-atlanta-800 text-xs font-bold text-atlanta-400 border border-atlanta-700 transition"
              >
                <span>Ver minha página pública</span>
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
                    d="M10 6H6a2 2 0 00-2 2v10a2 2 0 002 2h10a2 2 0 002-2v-4M14 4h6m0 0v6m0-6L10 14"
                  />
                </svg>
              </Link>

              <button
                type="button"
                onClick={handleLogoutPin}
                title="Bloquear painel"
                className="px-3 py-2 rounded-xl bg-atlanta-950/80 hover:bg-rose-950/60 text-xs font-bold text-slate-400 hover:text-rose-300 border border-atlanta-800 transition"
              >
                Sair
              </button>
            </div>
          </div>

          {/* Resumo Rápido: 4 Indicadores Dinâmicos */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-atlanta-800 pl-2">
            <div className="p-3 rounded-xl bg-atlanta-950/90 border border-atlanta-800">
              <span className="block text-[11px] font-medium text-slate-400">
                Total de cotas
              </span>
              <strong className="text-xl font-extrabold text-white">
                {totalCotas}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-atlanta-950/90 border border-atlanta-500/40">
              <span className="block text-[11px] font-medium text-slate-400">
                Vendidas (Pagas)
              </span>
              <strong className="text-xl font-extrabold text-atlanta-400">
                {soldCount}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-atlanta-950/90 border border-atlanta-800">
              <span className="block text-[11px] font-medium text-slate-400">
                Disponíveis
              </span>
              <strong className="text-xl font-extrabold text-slate-200">
                {availableCount}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-gradient-to-br from-atlanta-500/25 to-atlanta-950 border border-atlanta-400/50">
              <span className="block text-[11px] font-medium text-atlanta-300">
                Valor arrecadado
              </span>
              <strong className="text-xl font-extrabold text-white">
                {formatCurrencyBRL(totalArrecadado)}
              </strong>
            </div>
          </div>
        </section>

        {/* Notificações de Sucesso ou Erro */}
        {feedbackSuccess && (
          <div className="mb-4 p-4 rounded-2xl bg-atlanta-900/95 border border-atlanta-400/70 flex flex-wrap items-center justify-between gap-3 shadow-lg">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-atlanta-300">
              <span className="w-6 h-6 rounded-full bg-atlanta-400 text-atlanta-950 flex items-center justify-center font-extrabold shrink-0">
                ✓
              </span>
              <span>{feedbackSuccess}</span>
            </div>
            <Link
              to={`/${vendedor.slug}`}
              className="px-3.5 py-1.5 rounded-xl bg-atlanta-400 hover:bg-atlanta-300 text-atlanta-950 font-extrabold text-xs transition"
            >
              Ver minha página pública
            </Link>
          </div>
        )}

        {feedbackError && (
          <div className="mb-4 p-4 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-xs sm:text-sm font-bold text-rose-200">
            {feedbackError}
          </div>
        )}

        {/* 1. GRADE INTERATIVA DE 40 NÚMEROS COM 3 ESTADOS VISUAIS CLAROS */}
        <section className="mb-5 bg-atlanta-900/90 border border-atlanta-700/90 rounded-2xl p-4 sm:p-5 shadow-xl">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-atlanta-800">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Selecione os números pagos do comprador atual
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Toque nos números livres para montar o lote do comprador e informe o nome
                abaixo para registrar.
              </p>
            </div>

            {/* Legenda dos 3 estados */}
            <div className="flex flex-wrap items-center gap-3 text-xs font-semibold shrink-0">
              <span className="inline-flex items-center gap-1.5 text-slate-200">
                <span className="w-3.5 h-3.5 rounded bg-atlanta-800 border border-atlanta-700 inline-block" />
                Disponível ({availableCount - batchCount})
              </span>
              <span className="inline-flex items-center gap-1.5 text-orange-400">
                <span className="w-3.5 h-3.5 rounded bg-orange-500 border border-orange-300 inline-block shadow-sm shadow-orange-500/50" />
                Selecionado ({batchCount})
              </span>
              <span className="inline-flex items-center gap-1.5 text-atlanta-400">
                <span className="w-3.5 h-3.5 rounded bg-atlanta-950 border border-atlanta-700 text-[9px] flex items-center justify-center font-extrabold text-atlanta-400">
                  ✓
                </span>
                Já Vendido ({soldCount})
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-8 md:grid-cols-10 gap-2 sm:gap-2.5">
            {numbersList.map((num) => {
              const isAlreadySold = soldNumbersMap.has(num);
              const isSelectedForBatch = selectedBatchSet.has(num);
              const formatted = formatTicketNumber(num);

              // Estado 3: JÁ VENDIDO (Salvo no banco — bloqueado na grade com ícone de check)
              if (isAlreadySold) {
                const buyer = soldNumbersMap.get(num);
                return (
                  <button
                    key={num}
                    type="button"
                    disabled
                    title={`Vendido para: ${buyer}`}
                    aria-label={`Número ${formatted} já vendido para ${buyer}`}
                    className="num-btn relative h-12 sm:h-13 px-1 rounded-xl font-bold text-xs sm:text-sm tracking-tight whitespace-nowrap flex flex-col items-center justify-center select-none border bg-atlanta-950/90 border-atlanta-800/90 text-atlanta-400/75 cursor-not-allowed opacity-75"
                  >
                    <span>{formatted}</span>
                    <span className="inline-flex items-center gap-0.5 text-[9px] font-extrabold uppercase tracking-tight text-atlanta-400">
                      <svg
                        className="w-2.5 h-2.5"
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M5 13l4 4L19 7"
                        />
                      </svg>
                      <span>Vendido</span>
                    </span>
                  </button>
                );
              }

              // Estado 2: SELECIONADO PARA ESTE REGISTRO (Laranja #f97316)
              if (isSelectedForBatch) {
                return (
                  <button
                    key={num}
                    type="button"
                    onClick={() => handleToggleBatchNumber(num)}
                    aria-pressed="true"
                    aria-label={`Número ${formatted} selecionado para o lote atual`}
                    className="num-btn relative h-12 sm:h-13 px-1 rounded-xl font-extrabold text-xs sm:text-sm tracking-tight whitespace-nowrap flex flex-col items-center justify-center select-none border bg-orange-500 border-orange-300 text-slate-950 shadow-lg shadow-orange-500/35 scale-105 z-10 cursor-pointer"
                  >
                    <span>{formatted}</span>
                    <span className="text-[9px] font-extrabold uppercase tracking-tight">
                      No lote
                    </span>
                  </button>
                );
              }

              // Estado 1: DISPONÍVEL
              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleToggleBatchNumber(num)}
                  aria-pressed="false"
                  aria-label={`Número ${formatted} disponível`}
                  className="num-btn relative h-12 sm:h-13 px-1 rounded-xl font-bold text-xs sm:text-sm tracking-tight whitespace-nowrap flex flex-col items-center justify-center select-none border bg-atlanta-800/90 border-atlanta-700 text-slate-100 hover:bg-atlanta-700/80 hover:border-orange-400/70 hover:text-white cursor-pointer"
                >
                  <span>{formatted}</span>
                  <span className="text-[9px] font-semibold uppercase tracking-tight text-slate-400">
                    Livre
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* 2. FORMULÁRIO ÚNICO POR LOTE DE VENDA (Exibido quando há >= 1 número selecionado) */}
        {batchCount > 0 && (
          <section
            aria-label="Formulário de registro do lote atual"
            className="mb-6 bg-gradient-to-br from-atlanta-900 via-atlanta-950 to-atlanta-900 border-2 border-orange-500/80 rounded-2xl p-4 sm:p-5 shadow-2xl shadow-orange-950/20"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 pb-3.5 mb-4 border-b border-atlanta-800">
              <div>
                <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] font-extrabold uppercase tracking-wider bg-orange-500/20 text-orange-300 border border-orange-400/40">
                  Novo Registro de Venda em Lote
                </span>
                <h3 className="text-base sm:text-lg font-extrabold text-white mt-1">
                  Confirmar Comprador das Cotas Selecionadas
                </h3>
              </div>

              <button
                type="button"
                onClick={() => {
                  setSelectedBatchSet(new Set());
                  setBuyerName('');
                  setBuyerNameTouched(false);
                }}
                className="text-xs font-bold text-slate-400 hover:text-rose-400 underline underline-offset-2 transition"
              >
                Limpar seleção
              </button>
            </div>

            {/* Resumo do lote atual */}
            <div className="p-3.5 rounded-xl bg-atlanta-950/90 border border-atlanta-800 mb-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0">
                <span className="block text-xs font-semibold text-slate-400 mb-1.5">
                  Números selecionados ({batchCount}{' '}
                  {batchCount === 1 ? 'cota' : 'cotas'}):
                </span>
                <div className="flex flex-wrap items-center gap-1.5">
                  {sortedSelectedBatch.map((num) => (
                    <span
                      key={num}
                      className="px-2.5 py-1 rounded-lg bg-orange-500 text-slate-950 font-extrabold text-xs shadow-sm"
                    >
                      {formatTicketNumber(num)}
                    </span>
                  ))}
                </div>
              </div>

              <div className="sm:text-right pt-2.5 sm:pt-0 border-t sm:border-t-0 border-atlanta-800 shrink-0">
                <span className="block text-xs font-medium text-slate-400">
                  Valor deste lote
                </span>
                <strong className="text-xl sm:text-2xl font-extrabold text-orange-400">
                  {formatCurrencyBRL(batchTotalValue)}
                </strong>
              </div>
            </div>

            {/* Formulário com campo único obrigatório */}
            <form onSubmit={handleRegisterBatchSale} className="space-y-3">
              <div>
                <label
                  htmlFor="batch-buyer-name"
                  className="block text-xs sm:text-sm font-bold text-slate-200 mb-1.5"
                >
                  Nome do comprador <span className="text-orange-400">*</span>
                </label>
                <div className="flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="batch-buyer-name"
                    type="text"
                    required
                    value={buyerName}
                    onChange={(e) => {
                      setBuyerName(e.target.value);
                      if (!buyerNameTouched) setBuyerNameTouched(true);
                      if (feedbackError) setFeedbackError('');
                    }}
                    onBlur={() => setBuyerNameTouched(true)}
                    placeholder="Ex.: João da Silva"
                    className="flex-1 px-4 py-3 rounded-xl bg-atlanta-950 border border-atlanta-700 focus:border-orange-500 focus:outline-none text-sm text-white placeholder:text-slate-500 transition"
                  />

                  <button
                    type="submit"
                    disabled={savingBatch || !isBuyerNameValid}
                    className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-slate-950 font-extrabold text-sm shadow-lg shadow-orange-500/25 transition shrink-0"
                  >
                    {savingBatch ? (
                      <span>Registrando venda...</span>
                    ) : (
                      <>
                        <span>Registrar Venda</span>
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
                      </>
                    )}
                  </button>
                </div>

                {buyerNameTouched && !isBuyerNameValid && (
                  <p className="text-xs font-semibold text-orange-400 mt-1.5">
                    O nome do comprador é obrigatório para registrar a baixa dos números.
                  </p>
                )}
              </div>
            </form>
          </section>
        )}

        {/* 3. HISTÓRICO DE VENDAS JÁ REGISTRADAS (Agrupado por Comprador + Opção de Desfazer) */}
        <section
          aria-label="Histórico de vendas já registradas"
          className="bg-atlanta-900/90 border border-atlanta-700/90 rounded-2xl p-4 sm:p-5 shadow-xl"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-atlanta-800">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Vendas Já Registradas ({soldCount}{' '}
                {soldCount === 1 ? 'cota vendida' : 'cotas vendidas'})
              </h3>
              <p className="text-xs text-slate-400 mt-0.5">
                Conferência agrupada por comprador. Para liberar um número marcado por
                engano, clique no botão <strong className="text-slate-300">×</strong> ao
                lado do número.
              </p>
            </div>
          </div>

          {groupedSalesHistory.length === 0 ? (
            <div className="py-10 px-4 text-center rounded-xl bg-atlanta-950/60 border border-atlanta-800 text-xs sm:text-sm text-slate-400">
              Nenhuma venda registrada ainda nesta cartela. Selecione os números na grade
              acima para registrar o primeiro comprador.
            </div>
          ) : (
            <div className="space-y-3">
              {groupedSalesHistory.map((group) => {
                const qtd = group.numeros.length;
                const valorGrupo = formatCurrencyBRL(qtd * RIFA_CONFIG.valorCota);

                return (
                  <div
                    key={group.comprador}
                    className="p-3.5 sm:p-4 rounded-xl bg-atlanta-950/90 border border-atlanta-800 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <strong className="text-sm sm:text-base font-extrabold text-white">
                          {group.comprador}
                        </strong>
                        <span className="px-2 py-0.5 rounded-md bg-atlanta-500/20 border border-atlanta-400/35 text-atlanta-300 text-xs font-extrabold">
                          {qtd} {qtd === 1 ? 'cota' : 'cotas'} ({valorGrupo})
                        </span>
                      </div>
                    </div>

                    {/* Badges dos números do comprador com botão discreto para desfazer baixa */}
                    <div className="flex flex-wrap items-center gap-1.5">
                      {group.numeros.map((num) => {
                        const formatted = formatTicketNumber(num);
                        const isCanceling = cancelingNumber === num;

                        return (
                          <span
                            key={num}
                            className="inline-flex items-center gap-1 pl-2.5 pr-1.5 py-1 rounded-lg bg-atlanta-900 border border-atlanta-700 text-xs font-extrabold text-atlanta-300"
                          >
                            <span>{formatted}</span>
                            <button
                              type="button"
                              disabled={isCanceling}
                              onClick={() =>
                                handleCancelSoldNumber(num, group.comprador)
                              }
                              title={`Desfazer baixa do número ${formatted}`}
                              aria-label={`Desfazer baixa do número ${formatted}`}
                              className="w-4 h-4 rounded hover:bg-rose-500/25 text-slate-400 hover:text-rose-300 flex items-center justify-center transition disabled:opacity-40"
                            >
                              {isCanceling ? '…' : '×'}
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Footer />
      </main>
    </div>
  );
}
