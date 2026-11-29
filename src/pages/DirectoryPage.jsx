import React, { useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '../lib/supabase';
import {
  RIFA_CONFIG,
  formatCurrencyBRL,
  formatTicketNumber,
} from '../config/rifa';
import Header from '../components/Header';
import Footer from '../components/Footer';
import PrizesList from '../components/PrizesList';

function normalizeSearchText(str) {
  return String(str || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase();
}

export default function DirectoryPage() {
  const [vendedores, setVendedores] = useState([]);
  const [soldNumbers, setSoldNumbers] = useState(new Set());
  const [loading, setLoading] = useState(true);
  const [errorMsg, setErrorMsg] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [teamFilter, setTeamFilter] = useState('Todos'); // 'Todos' | 'Masculino' | 'Feminino'
  const [prizesOpenMobile, setPrizesOpenMobile] = useState(false);

  useEffect(() => {
    document.title = `Rifa Oficial — ${RIFA_CONFIG.clube} | ${RIFA_CONFIG.campanha}`;
  }, []);

  useEffect(() => {
    let isMounted = true;

    async function loadDirectoryData() {
      setLoading(true);
      setErrorMsg('');

      try {
        const [vendRes, rifasRes] = await Promise.all([
          supabase
            .from('vendedores')
            .select('slug, nome, equipe, whatsapp, inicio, fim')
            .order('inicio', { ascending: true }),
          supabase.from('rifas_vendidas').select('numero, vendedor_slug'),
        ]);

        if (vendRes.error) throw vendRes.error;
        if (rifasRes.error) throw rifasRes.error;

        if (!isMounted) return;

        setVendedores(vendRes.data || []);
        const soldSet = new Set(
          (rifasRes.data || []).map((row) => Number(row.numero))
        );
        setSoldNumbers(soldSet);
      } catch (err) {
        console.error('Erro ao carregar diretório de atletas:', err);
        if (isMounted) {
          setErrorMsg(
            'Não foi possível carregar a lista de atletas. Verifique sua conexão e tente novamente.'
          );
        }
      } finally {
        if (isMounted) {
          setLoading(false);
        }
      }
    }

    loadDirectoryData();

    return () => {
      isMounted = false;
    };
  }, []);

  const teamCounts = useMemo(() => {
    const counts = {
      Todos: vendedores.length,
      Masculino: 0,
      Feminino: 0,
    };
    vendedores.forEach((v) => {
      if (v.equipe === 'Masculino') counts.Masculino += 1;
      if (v.equipe === 'Feminino') counts.Feminino += 1;
    });
    return counts;
  }, [vendedores]);

  const filteredVendedores = useMemo(() => {
    const normalizedQuery = normalizeSearchText(searchQuery.trim());

    return vendedores.filter((v) => {
      const matchesTeam =
        teamFilter === 'Todos' || v.equipe === teamFilter;
      if (!matchesTeam) return false;

      if (!normalizedQuery) return true;

      const nameNorm = normalizeSearchText(v.nome);
      const slugNorm = normalizeSearchText(v.slug);
      const rangeStr = `${formatTicketNumber(v.inicio)} ${formatTicketNumber(v.fim)}`;

      return (
        nameNorm.includes(normalizedQuery) ||
        slugNorm.includes(normalizedQuery) ||
        rangeStr.includes(normalizedQuery)
      );
    });
  }, [vendedores, teamFilter, searchQuery]);

  return (
    <div className="min-h-screen flex flex-col pb-12">
      <main className="w-full max-w-4xl mx-auto px-4 pt-5 sm:pt-8 flex-1">
        <Header />

        {/* Card Principal: Valor + Prêmios + Filtros + Diretório */}
        <section className="bg-slate-900/90 border border-slate-800 rounded-2xl p-4 sm:p-6 shadow-2xl backdrop-blur-sm relative overflow-hidden">
          <div className="absolute top-0 inset-x-0 h-1 bg-gradient-to-r from-orange-500 via-amber-400 to-emerald-500" />

          {/* Topo: Título do Diretório + Valor por número + Botão de Prêmios */}
          <div className="flex flex-wrap items-center justify-between gap-4 pb-4 border-b border-slate-800">
            <div>
              <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-[11px] font-extrabold uppercase tracking-wider bg-orange-500/15 text-orange-400 border border-orange-500/30 mb-1.5">
                🏐 Diretório Oficial de Atletas
              </span>
              <h2 className="font-display italic uppercase text-2xl sm:text-3xl font-extrabold tracking-wide text-white">
                Escolha o(a) Atleta para Apoiar
              </h2>
              <p className="text-xs sm:text-sm text-slate-300 mt-0.5">
                Equipes Masculina e Feminina • Cada atleta possui uma cartela exclusiva de 30 números.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 ml-auto">
              <div className="flex items-center gap-2 px-3.5 py-2 rounded-xl bg-slate-950/90 border border-slate-800">
                <span className="text-xs text-slate-400 font-medium">Valor por número:</span>
                <strong className="text-base sm:text-lg font-extrabold text-orange-400">
                  {formatCurrencyBRL(RIFA_CONFIG.valorCota)}
                </strong>
              </div>

              <button
                type="button"
                onClick={() => setPrizesOpenMobile((prev) => !prev)}
                aria-expanded={prizesOpenMobile}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl bg-orange-500/15 hover:bg-orange-500/25 text-xs sm:text-sm font-extrabold text-orange-400 border border-orange-500/40 transition"
              >
                <svg
                  className="w-4 h-4 text-orange-400 shrink-0"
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
                  {prizesOpenMobile
                    ? `Ocultar os ${RIFA_CONFIG.premios.length} prêmios`
                    : `Ver os ${RIFA_CONFIG.premios.length} prêmios da rifa`}
                </span>
                <svg
                  className={`w-4 h-4 transition-transform duration-200 ${
                    prizesOpenMobile ? 'rotate-180' : ''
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
          </div>

          {/* Premiação Oficial (Accordion recolhido por padrão para não empurrar a lista) */}
          {prizesOpenMobile && (
            <div className="mt-4 pb-4 border-b border-slate-800">
              <div className="flex items-center justify-between mb-2.5">
                <h3 className="text-xs font-bold text-slate-300 tracking-wide">
                  Premiação Oficial da Rifa ({RIFA_CONFIG.premios.length} prêmios)
                </h3>
                <span className="text-[11px] text-slate-400">
                  Sorteio após a venda das cotas
                </span>
              </div>
              <PrizesList />
            </div>
          )}

          {/* Barra de Busca + Abas de Equipe (Todos, Masculino, Feminino) */}
          <div className="mt-4 flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3">
            {/* Busca por nome */}
            <div className="relative flex-1">
              <svg
                className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none"
                fill="none"
                stroke="currentColor"
                strokeWidth="2.2"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  d="M21 21l-4.35-4.35m1.85-5.15a7 7 0 11-14 0 7 7 0 0114 0z"
                />
              </svg>
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Buscar atleta por nome, apelido ou faixa..."
                className="w-full pl-10 pr-9 py-2.5 rounded-xl bg-slate-950/90 border border-slate-800 focus:border-orange-500 focus:outline-none text-xs sm:text-sm text-white placeholder:text-slate-500 transition"
              />
              {searchQuery && (
                <button
                  type="button"
                  onClick={() => setSearchQuery('')}
                  aria-label="Limpar busca"
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-slate-400 hover:text-white"
                >
                  <svg
                    className="w-4 h-4"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    viewBox="0 0 24 24"
                  >
                    <path strokeLinecap="round" strokeLinejoin="round" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              )}
            </div>

            {/* Abas de filtro por equipe */}
            <div className="grid grid-cols-3 sm:flex items-center bg-slate-950/95 p-1 rounded-xl border border-slate-800 text-xs font-bold shrink-0">
              {['Todos', 'Masculino', 'Feminino'].map((tab) => {
                const isActive = teamFilter === tab;
                return (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTeamFilter(tab)}
                    className={`px-3 py-2 rounded-lg transition text-center flex items-center justify-center gap-1.5 ${
                      isActive
                        ? 'bg-orange-500 text-slate-950 font-extrabold shadow-sm'
                        : 'text-slate-300 hover:text-white'
                    }`}
                  >
                    <span>{tab}</span>
                    <span
                      className={`px-1.5 py-0.2 rounded-full text-[10px] ${
                        isActive
                          ? 'bg-slate-950/20 text-slate-950 font-extrabold'
                          : 'bg-slate-800 text-slate-400'
                      }`}
                    >
                      {teamCounts[tab] ?? 0}
                    </span>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Estados de Carregamento, Erro ou Lista de Cards */}
          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-5">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-28 rounded-2xl bg-slate-950/70 border border-slate-800/80 animate-pulse p-4"
                />
              ))}
            </div>
          ) : errorMsg ? (
            <div className="mt-5 p-6 rounded-2xl bg-rose-950/40 border border-rose-500/40 text-center">
              <p className="text-sm font-bold text-rose-200">{errorMsg}</p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-3 px-4 py-2 rounded-xl bg-orange-500 hover:bg-orange-600 text-slate-950 font-extrabold text-xs transition"
              >
                Tentar novamente
              </button>
            </div>
          ) : filteredVendedores.length === 0 ? (
            <div className="mt-5 py-12 px-4 text-center rounded-2xl bg-slate-950/60 border border-slate-800/80">
              <p className="text-sm text-slate-400 font-medium">
                Nenhum atleta encontrado para o filtro selecionado.
              </p>
              <button
                type="button"
                onClick={() => {
                  setSearchQuery('');
                  setTeamFilter('Todos');
                }}
                className="mt-3 px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-orange-400 text-xs font-bold border border-slate-700 transition"
              >
                Limpar filtros
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 mt-5">
              {filteredVendedores.map((atleta) => {
                const rangeStart = formatTicketNumber(atleta.inicio);
                const rangeEnd = formatTicketNumber(atleta.fim);
                const totalCotas = atleta.fim - atleta.inicio + 1;

                let soldInAthleteRange = 0;
                for (let n = atleta.inicio; n <= atleta.fim; n += 1) {
                  if (soldNumbers.has(n)) soldInAthleteRange += 1;
                }

                const availCount = Math.max(0, totalCotas - soldInAthleteRange);
                const soldPercent = Math.round((soldInAthleteRange / totalCotas) * 100);
                const isFem = atleta.equipe === 'Feminino';

                return (
                  <Link
                    key={atleta.slug}
                    to={`/${atleta.slug}`}
                    className="group relative rounded-2xl bg-slate-950/90 hover:bg-slate-800/90 border border-slate-800 hover:border-orange-500/70 p-4 sm:p-5 transition-all duration-200 shadow-lg hover:shadow-orange-950/25 flex flex-col justify-between gap-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        <div className="w-11 h-11 rounded-xl bg-orange-500/15 border border-orange-500/40 text-orange-400 group-hover:bg-orange-500 group-hover:text-slate-950 transition flex items-center justify-center font-display italic font-extrabold text-xl shrink-0">
                          {atleta.nome.charAt(0).toUpperCase()}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span
                              className={`inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-extrabold uppercase tracking-wider border ${
                                isFem
                                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                  : 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              }`}
                            >
                              {atleta.equipe}
                            </span>
                            <span className="text-[11px] font-semibold text-slate-500">
                              /{atleta.slug}
                            </span>
                          </div>
                          <h3 className="text-base sm:text-lg font-extrabold text-white group-hover:text-orange-300 transition leading-snug truncate mt-0.5">
                            {atleta.nome}
                          </h3>
                        </div>
                      </div>

                      <span className="shrink-0 px-2.5 py-1 rounded-lg bg-slate-900 border border-slate-700 text-xs font-extrabold text-orange-300">
                        {rangeStart} a {rangeEnd}
                      </span>
                    </div>

                    {/* Barra de progresso discreta e quantidade disponível */}
                    <div className="pt-2.5 border-t border-slate-800/90 space-y-2">
                      <div className="w-full h-1.5 bg-slate-900 rounded-full overflow-hidden">
                        <div
                          className="h-full bg-gradient-to-r from-orange-500 to-amber-400 rounded-full transition-all duration-300"
                          style={{ width: `${soldPercent}%` }}
                        />
                      </div>

                      <div className="flex items-center justify-between text-xs">
                        <span className="text-slate-300 font-medium">
                          <strong className="text-emerald-400 font-extrabold">
                            {availCount}
                          </strong>{' '}
                          de {totalCotas} disponíveis
                        </span>
                        <span className="inline-flex items-center gap-1 font-extrabold text-orange-400 group-hover:translate-x-0.5 transition-transform">
                          <span>Escolher números</span>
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
                              d="M9 5l7 7-7 7"
                            />
                          </svg>
                        </span>
                      </div>
                    </div>
                  </Link>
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
