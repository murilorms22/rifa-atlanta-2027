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
                ? 'p-3 rounded-xl bg-gradient-to-br from-atlanta-500/25 to-atlanta-950/95 border border-atlanta-400/60 flex items-start gap-2.5 shadow-sm'
                : isTopThree
                ? 'p-3 rounded-xl bg-atlanta-950/90 border border-atlanta-500/35 flex items-start gap-2.5'
                : 'p-3 rounded-xl bg-atlanta-950/80 border border-atlanta-700/80 flex items-start gap-2.5'
            }
          >
            <span
              className={`shrink-0 inline-flex items-center justify-center px-2 py-1 rounded-lg text-[11px] font-extrabold ${
                isFirst
                  ? 'bg-atlanta-400 text-atlanta-950'
                  : isTopThree
                  ? 'bg-atlanta-500/20 text-atlanta-300 border border-atlanta-400/35'
                  : 'bg-atlanta-900 text-slate-200 border border-atlanta-700'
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
