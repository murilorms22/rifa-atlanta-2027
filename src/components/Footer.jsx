import React from 'react';
import { Link } from 'react-router-dom';

export default function Footer({ athleteSlug }) {
  return (
    <footer className="mt-10 pt-6 border-t border-slate-800/90 text-center space-y-2">
      <p className="text-xs sm:text-sm font-extrabold tracking-wide text-emerald-400">
        Cada número aproxima o <span className="text-orange-400">Atlanta Voleibol</span> do Estadual em Santa Maria!
      </p>
      <p className="text-xs text-slate-400">
        Pelotas/RS — Obrigado por jogar junto com as nossas equipes Masculina e Feminina.
      </p>

      {athleteSlug && (
        <div className="pt-2">
          <Link
            to={`/${athleteSlug}/controle`}
            className="inline-flex items-center gap-1.5 text-[11px] font-semibold text-slate-500 hover:text-orange-400 transition underline underline-offset-4"
          >
            <svg
              className="w-3.5 h-3.5"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              viewBox="0 0 24 24"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
              />
            </svg>
            <span>Área do atleta (Controle)</span>
          </Link>
        </div>
      )}
    </footer>
  );
}
