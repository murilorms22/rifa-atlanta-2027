import React from 'react';
import { Link } from 'react-router-dom';
import { RIFA_CONFIG } from '../config/rifa';
import atlantaLogo from '../images/atlanta-logo.png';

export default function Header() {
  return (
    <header className="mb-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-atlanta-900/90 text-atlanta-400 border border-atlanta-700 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-atlanta-400 animate-pulse" />
          Pelotas • RS
        </span>
      </div>

      <div className="flex items-center gap-3.5 sm:gap-5">
        {/* Escudo Oficial do Atlanta Voleibol (/src/images/atlanta-logo.png) */}
        <Link
          to="/"
          className="shrink-0 drop-shadow-[0_6px_18px_rgba(34,197,94,0.28)] hover:scale-105 transition-transform"
          title="Voltar ao início — Atlanta Voleibol"
        >
          <img
            src={atlantaLogo}
            alt="Escudo Oficial Atlanta Voleibol"
            className="w-16 h-20 sm:w-20 sm:h-24 object-contain"
          />
        </Link>

        <div className="min-w-0">
          <Link to="/" className="inline-block group">
            <h1 className="font-display italic uppercase text-3xl sm:text-5xl font-extrabold tracking-wide text-white group-hover:text-atlanta-400 transition leading-none">
              {RIFA_CONFIG.clube}
            </h1>
          </Link>
          <p className="text-xs sm:text-base font-medium text-slate-300 mt-1.5">
            Rifa Oficial —{' '}
            <span className="text-atlanta-400 font-bold">{RIFA_CONFIG.campanha}</span>
          </p>
        </div>
      </div>
    </header>
  );
}
