import React, { useEffect, useMemo, useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  RIFA_CONFIG,
  formatCurrencyBRL,
  formatTicketNumber,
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

  // Estado de vendas: Set de números vendidos + Mapa de comprador por número
  const [soldNumbersSet, setSoldNumbersSet] = useState(new Set());
  const [buyersByNumber, setBuyersByNumber] = useState({});
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [saveError, setSaveError] = useState('');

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
      setHasUnsavedChanges(false);
      setSaveSuccess(false);
      setSaveError('');

      if (!cleanSlug) {
        setNotFound(true);
        setLoading(false);
        return;
      }

      try {
        const { data: vendData, error: vendErr } = await supabase
          .from('vendedores')
          .select('slug, nome, equipe, whatsapp, inicio, fim')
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

        const { data: rifasData, error: rifasErr } = await supabase
          .from('rifas_vendidas')
          .select('numero, comprador_nome, vendedor_slug')
          .gte('numero', vendData.inicio)
          .lte('numero', vendData.fim);

        if (rifasErr) throw rifasErr;

        if (!isMounted) return;

        setVendedor(vendData);
        document.title = `Controle de Cotas — ${vendData.nome} | ${RIFA_CONFIG.clube}`;

        const initialSold = new Set();
        const initialBuyers = {};

        (rifasData || []).forEach((row) => {
          const num = Number(row.numero);
          if (num >= vendData.inicio && num <= vendData.fim) {
            initialSold.add(num);
            initialBuyers[num] = row.comprador_nome || row.comprador || '';
          }
        });

        setSoldNumbersSet(initialSold);
        setBuyersByNumber(initialBuyers);

        // Verifica se já existe PIN salvo no sessionStorage para este atleta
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
  }, [cleanSlug]);

  const numbersList = useMemo(() => {
    if (!vendedor) return [];
    const list = [];
    for (let n = vendedor.inicio; n <= vendedor.fim; n += 1) {
      list.push(n);
    }
    return list;
  }, [vendedor]);

  const sortedSoldNumbers = useMemo(() => {
    return Array.from(soldNumbersSet).sort((a, b) => a - b);
  }, [soldNumbersSet]);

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
  }

  function handleToggleNumberSold(num) {
    setSaveSuccess(false);
    setSaveError('');
    setHasUnsavedChanges(true);

    setSoldNumbersSet((prev) => {
      const next = new Set(prev);
      if (next.has(num)) {
        next.delete(num);
      } else {
        next.add(num);
      }
      return next;
    });
  }

  function handleBuyerNameChange(num, value) {
    setSaveSuccess(false);
    setSaveError('');
    setHasUnsavedChanges(true);

    setBuyersByNumber((prev) => ({
      ...prev,
      [num]: value,
    }));
  }

  async function handleSaveSales() {
    if (!vendedor || !authenticatedPin) return;

    setSaving(true);
    setSaveSuccess(false);
    setSaveError('');

    const payloadVendas = sortedSoldNumbers.map((num) => {
      const nomeComprador = String(buyersByNumber[num] || '').trim();
      return {
        numero: num,
        comprador: nomeComprador,
        comprador_nome: nomeComprador,
      };
    });

    try {
      const { error } = await supabase.rpc('salvar_vendas_vendedor', {
        p_slug: cleanSlug,
        p_pin: authenticatedPin,
        p_vendas: payloadVendas,
      });

      if (error) throw error;

      setHasUnsavedChanges(false);
      setSaveSuccess(true);
    } catch (err) {
      console.error('Erro ao salvar vendas:', err);
      setSaveError(
        err?.message ||
          'Erro ao salvar alterações no banco de dados. Verifique seu PIN e tente novamente.'
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="min-h-screen flex flex-col pb-24">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />
          <div className="h-64 rounded-2xl bg-slate-900/80 border border-slate-800 animate-pulse" />
        </main>
      </div>
    );
  }

  if (notFound || !vendedor) {
    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />
          <section className="my-6 bg-slate-900/90 border border-orange-500/40 rounded-2xl p-6 sm:p-8 text-center shadow-2xl">
            <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold text-white">
              Atleta Não Encontrado
            </h2>
            <p className="text-xs sm:text-sm text-slate-300 mt-2">
              O endereço <code className="text-orange-400">/{cleanSlug}/controle</code> não corresponde a nenhum atleta cadastrado.
            </p>
            <div className="mt-6">
              <Link
                to="/"
                className="inline-flex items-center gap-2 px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 text-slate-950 font-extrabold text-sm transition"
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
              className="mt-4 px-4 py-2.5 rounded-xl bg-orange-500 hover:bg-orange-600 text-slate-950 font-extrabold text-xs transition"
            >
              Tentar novamente
            </button>
          </div>
          <Footer />
        </main>
      </div>
    );
  }

  const rangeStartFormatted = formatTicketNumber(vendedor.inicio);
  const rangeEndFormatted = formatTicketNumber(vendedor.fim);
  const totalCotas = vendedor.fim - vendedor.inicio + 1;
  const soldCount = soldNumbersSet.size;
  const availableCount = Math.max(0, totalCotas - soldCount);
  const totalArrecadado = soldCount * RIFA_CONFIG.valorCota;

  // TELA 1: BLOQUEIO POR PIN DE 4 DÍGITOS
  if (!isUnlocked) {
    return (
      <div className="min-h-screen flex flex-col pb-12">
        <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
          <Header />

          <section className="max-w-md mx-auto my-6 bg-slate-900/95 border border-slate-800 rounded-2xl p-6 sm:p-7 shadow-2xl relative overflow-hidden">
            <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-500" />

            <div className="flex items-center gap-3 mb-4">
              <div className="w-12 h-12 rounded-2xl bg-orange-500/15 border border-orange-500/40 text-orange-400 flex items-center justify-center shrink-0">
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
                <span className="inline-block text-[11px] font-extrabold uppercase tracking-wider text-orange-400">
                  Painel de Controle do(a) Atleta
                </span>
                <h2 className="font-display italic uppercase text-2xl font-extrabold text-white leading-tight">
                  {vendedor.nome}
                </h2>
                <p className="text-xs text-slate-400">
                  Faixa {rangeStartFormatted} a {rangeEndFormatted} • Equipe{' '}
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
                  className="w-full px-4 py-3.5 rounded-xl bg-slate-950 border border-slate-700 focus:border-orange-500 focus:outline-none text-center text-2xl font-extrabold tracking-[0.5em] text-white placeholder:text-slate-600 transition"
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
                className="w-full inline-flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-slate-950 font-extrabold text-sm shadow-lg shadow-orange-500/25 transition"
              >
                {verifyingPin ? 'Verificando PIN...' : 'Acessar Painel de Baixa'}
              </button>
            </form>

            <div className="mt-5 pt-4 border-t border-slate-800 text-center">
              <Link
                to={`/${vendedor.slug}`}
                className="inline-flex items-center gap-1.5 text-xs font-bold text-slate-400 hover:text-orange-400 transition"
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

  // TELA 2: GERENCIAMENTO DE VENDAS DO ATLETA
  return (
    <div className="min-h-screen flex flex-col pb-36">
      <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
        <Header />

        {/* Cabeçalho do Painel de Controle */}
        <section className="mb-5 bg-slate-900/95 border-2 border-orange-500/70 rounded-2xl p-4 sm:p-5 shadow-xl relative overflow-hidden">
          <div className="absolute inset-y-0 left-0 w-1.5 bg-gradient-to-b from-orange-400 via-orange-500 to-amber-500" />

          <div className="flex flex-wrap items-center justify-between gap-3 pl-2">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[10px] sm:text-[11px] font-extrabold uppercase tracking-wider bg-orange-500/20 text-orange-300 border border-orange-400/40">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                PAINEL DE BAIXA • EQUIPE {String(vendedor.equipe || '').toUpperCase()}
              </span>
              <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold text-white mt-1">
                Controle de {vendedor.nome}
              </h2>
              <p className="text-xs text-slate-300">
                Faixa exclusiva:{' '}
                <strong className="text-orange-400">
                  {rangeStartFormatted} a {rangeEndFormatted}
                </strong>
              </p>
            </div>

            <div className="flex items-center gap-2 ml-auto">
              <Link
                to={`/${vendedor.slug}`}
                className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-slate-950 hover:bg-slate-800 text-xs font-bold text-orange-400 border border-slate-700 transition"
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
                className="px-3 py-2 rounded-xl bg-slate-950/80 hover:bg-rose-950/60 text-xs font-bold text-slate-400 hover:text-rose-300 border border-slate-800 transition"
              >
                Sair
              </button>
            </div>
          </div>

          {/* Resumo Rápido: 4 Indicadores */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 mt-4 pt-4 border-t border-slate-800 pl-2">
            <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800">
              <span className="block text-[11px] font-medium text-slate-400">
                Total de cotas
              </span>
              <strong className="text-xl font-extrabold text-white">
                {totalCotas}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/90 border border-emerald-500/30">
              <span className="block text-[11px] font-medium text-slate-400">
                Vendidas (Pagas)
              </span>
              <strong className="text-xl font-extrabold text-emerald-400">
                {soldCount}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-slate-950/90 border border-slate-800">
              <span className="block text-[11px] font-medium text-slate-400">
                Disponíveis
              </span>
              <strong className="text-xl font-extrabold text-orange-400">
                {availableCount}
              </strong>
            </div>

            <div className="p-3 rounded-xl bg-gradient-to-br from-orange-500/20 to-slate-950 border border-orange-500/40">
              <span className="block text-[11px] font-medium text-orange-200">
                Valor arrecadado
              </span>
              <strong className="text-xl font-extrabold text-white">
                {formatCurrencyBRL(totalArrecadado)}
              </strong>
            </div>
          </div>
        </section>

        {/* Feedback de salvamento */}
        {saveSuccess && (
          <div className="mb-4 p-4 rounded-2xl bg-emerald-950/80 border border-emerald-500/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 text-xs sm:text-sm font-bold text-emerald-200">
              <span className="w-6 h-6 rounded-full bg-emerald-500 text-slate-950 flex items-center justify-center font-extrabold">
                ✓
              </span>
              <span>
                Alterações salvas com sucesso! Sua página pública já está atualizada.
              </span>
            </div>
            <Link
              to={`/${vendedor.slug}`}
              className="px-3.5 py-1.5 rounded-xl bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-extrabold text-xs transition"
            >
              Ver minha página pública
            </Link>
          </div>
        )}

        {saveError && (
          <div className="mb-4 p-4 rounded-2xl bg-rose-950/80 border border-rose-500/50 text-xs sm:text-sm font-bold text-rose-200">
            {saveError}
          </div>
        )}

        {/* Grade Interativa dos 30 Números */}
        <section className="mb-6 bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Toque nos números para marcar ou desmarcar como Vendido (Pago)
              </h3>
              <p className="text-xs text-slate-400">
                Após marcar os números vendidos, clique em{' '}
                <strong className="text-orange-400">Salvar Alterações</strong> na barra
                inferior.
              </p>
            </div>

            <div className="flex items-center gap-3 text-xs font-semibold">
              <span className="inline-flex items-center gap-1.5 text-slate-300">
                <span className="w-3.5 h-3.5 rounded bg-slate-800 border border-slate-700 inline-block" />
                Disponível
              </span>
              <span className="inline-flex items-center gap-1.5 text-emerald-400">
                <span className="w-3.5 h-3.5 rounded bg-emerald-500 border border-emerald-300 inline-block" />
                Vendido (Pago)
              </span>
            </div>
          </div>

          <div className="grid grid-cols-5 sm:grid-cols-6 md:grid-cols-10 gap-2 sm:gap-2.5">
            {numbersList.map((num) => {
              const isSold = soldNumbersSet.has(num);
              const formatted = formatTicketNumber(num);

              return (
                <button
                  key={num}
                  type="button"
                  onClick={() => handleToggleNumberSold(num)}
                  aria-pressed={isSold}
                  className={
                    isSold
                      ? 'num-btn relative h-12 sm:h-13 rounded-xl font-extrabold text-xs sm:text-sm flex flex-col items-center justify-center select-none border bg-emerald-600 border-emerald-300 text-white shadow-md shadow-emerald-600/25 cursor-pointer'
                      : 'num-btn relative h-12 sm:h-13 rounded-xl font-bold text-xs sm:text-sm flex flex-col items-center justify-center select-none border bg-slate-800/90 border-slate-700 text-slate-200 hover:border-orange-400/70 hover:text-white cursor-pointer'
                  }
                >
                  <span>{formatted}</span>
                  <span className="text-[9px] font-bold uppercase tracking-tight opacity-85">
                    {isSold ? 'Pago' : 'Livre'}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Lista Resumida de Compradores dos Números Vendidos (Opcional) */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-5">
          <div className="flex items-center justify-between gap-2 mb-3">
            <div>
              <h3 className="text-sm sm:text-base font-extrabold text-white">
                Identificação dos Compradores ({soldCount}{' '}
                {soldCount === 1 ? 'número vendido' : 'números vendidos'})
              </h3>
              <p className="text-xs text-slate-400">
                Opcional: anote o nome de quem comprou cada número para seu controle pessoal.
              </p>
            </div>
          </div>

          {sortedSoldNumbers.length === 0 ? (
            <div className="py-8 px-4 text-center rounded-xl bg-slate-950/60 border border-slate-800/80 text-xs sm:text-sm text-slate-400">
              Nenhum número marcado como vendido ainda. Toque nos números da grade acima para
              dar baixa.
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {sortedSoldNumbers.map((num) => {
                const formatted = formatTicketNumber(num);
                return (
                  <div
                    key={num}
                    className="flex items-center gap-2.5 p-2.5 rounded-xl bg-slate-950/90 border border-slate-800"
                  >
                    <span className="px-2.5 py-1.5 rounded-lg bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-extrabold text-xs shrink-0">
                      Nº {formatted}
                    </span>
                    <input
                      type="text"
                      value={buyersByNumber[num] || ''}
                      onChange={(e) => handleBuyerNameChange(num, e.target.value)}
                      placeholder="Nome do comprador (opcional)"
                      className="flex-1 min-w-0 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-800 focus:border-orange-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500"
                    />
                    <button
                      type="button"
                      onClick={() => handleToggleNumberSold(num)}
                      title={`Liberar número ${formatted}`}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-slate-900 transition shrink-0"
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
                          d="M6 18L18 6M6 6l12 12"
                        />
                      </svg>
                    </button>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <Footer />
      </main>

      {/* BARRA FIXA INFERIOR PARA SALVAR ALTERAÇÕES */}
      <div className="fixed bottom-0 inset-x-0 z-30">
        <div className="max-w-4xl mx-auto px-3 pb-3 sm:px-4 sm:pb-4">
          <div className="bg-slate-950/95 backdrop-blur-xl border border-orange-500/50 rounded-2xl p-3.5 sm:p-4 shadow-2xl shadow-black/90 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center justify-between sm:justify-start gap-3">
              <span className="inline-flex items-center gap-2 text-xs sm:text-sm font-bold text-slate-200">
                <span className="px-2.5 py-0.5 rounded-md bg-emerald-500/20 border border-emerald-500/40 text-emerald-300 font-extrabold">
                  {soldCount} / {totalCotas}
                </span>
                <span>vendidos ({formatCurrencyBRL(totalArrecadado)})</span>
              </span>
              {hasUnsavedChanges && (
                <span className="text-[11px] font-extrabold text-amber-400 animate-pulse">
                  • Alterações não salvas
                </span>
              )}
            </div>

            <div className="flex items-center gap-2.5">
              <Link
                to={`/${vendedor.slug}`}
                className="px-3.5 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-200 font-bold text-xs sm:text-sm transition text-center"
              >
                Ver minha página pública
              </Link>

              <button
                type="button"
                onClick={handleSaveSales}
                disabled={saving}
                className="flex-1 sm:flex-initial inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-orange-500 hover:bg-orange-600 disabled:opacity-50 active:scale-95 text-slate-950 font-extrabold text-sm shadow-lg shadow-orange-500/25 transition"
              >
                {saving ? (
                  <span>Salvando...</span>
                ) : (
                  <>
                    <span>Salvar Alterações</span>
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
          </div>
        </div>
      </div>
    </div>
  );
}
