import React from 'react';
import { RIFA_CONFIG } from '../config/rifa';

export default function PrizesList() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {RIFA_CONFIG.premios.map((premio, idx) => {
        const isFirst = idx === 0 || premio.destaque;
        const isTopThree = idx < 3;
        const displayPosicao = premio.posicao || `${idx + 1}º Prêmio`;

        return (
          <div
            key={`${displayPosicao}-${idx}`}
            className={
              isFirst
                ? 'p-3 rounded-xl bg-gradient-to-br from-orange-500/20 to-slate-950/95 border border-orange-500/60 flex items-start gap-2.5 shadow-sm'
                : isTopThree
                ? 'p-3 rounded-xl bg-slate-950/90 border border-orange-500/30 flex items-start gap-2.5'
                : 'p-3 rounded-xl bg-slate-950/75 border border-slate-800 flex items-start gap-2.5'
            }
          >
            <span
              className={`shrink-0 inline-flex items-center justify-center px-2 py-1 rounded-lg text-[11px] font-extrabold ${
                isFirst
                  ? 'bg-orange-500 text-slate-950'
                  : isTopThree
                  ? 'bg-orange-500/15 text-orange-300 border border-orange-500/30'
                  : 'bg-slate-900 text-slate-300 border border-slate-700/80'
              }`}
            >
              {isFirst ? '🏆 ' : ''}
              {displayPosicao}
            </span>
            <p className="text-xs sm:text-sm font-bold text-white leading-snug self-center">
              {premio.descricao}
            </p>
          </div>
        );
      })}
    </div>
  );
}
