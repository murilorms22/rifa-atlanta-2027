import React from 'react';
import { RIFA_CONFIG } from '../config/rifa';

export default function PrizesList() {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
      {RIFA_CONFIG.premios.map((premio, idx) => {
        const qty = premio.quantidade || 1;

        return (
          <div
            key={`${premio.descricao}-${idx}`}
            className="p-3 rounded-xl bg-atlanta-950/85 border border-atlanta-700/80 flex items-center gap-3"
          >
            <span className="shrink-0 w-8 h-8 rounded-lg bg-atlanta-400/15 border border-atlanta-400/30 text-atlanta-400 flex items-center justify-center">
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
                  d="M12 8v13m0-13V6a2 2 0 112 2h-2zm0 0V5.5A2.5 2.5 0 109.5 8H12zm-7 4h14M5 12a2 2 0 110-4h14a2 2 0 110 4M5 12v7a2 2 0 002 2h10a2 2 0 002-2v-7"
                />
              </svg>
            </span>

            <div className="min-w-0 flex-1">
              <p className="text-xs sm:text-sm font-bold text-white leading-snug">
                {premio.descricao}
              </p>
              {qty > 1 && (
                <span className="inline-flex items-center mt-1 px-2 py-0.5 rounded-md bg-atlanta-500/20 border border-atlanta-400/40 text-[11px] font-extrabold text-atlanta-300">
                  {qty}x ({premio.observacao || `${qty} prêmios`})
                </span>
              )}
            </div>
          </div>
        );
      })}
    </div>
  );
}
