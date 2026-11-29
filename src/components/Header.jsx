import React from 'react';
import { Link } from 'react-router-dom';
import { RIFA_CONFIG } from '../config/rifa';

export default function Header() {
  return (
    <header className="mb-5">
      <div className="flex items-center justify-between gap-2 mb-3">
        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-bold bg-slate-900/90 text-orange-400 border border-slate-700/80 shadow-sm">
          <span className="w-2 h-2 rounded-full bg-orange-500 animate-pulse" />
          Pelotas • RS
        </span>
      </div>

      <div className="flex items-center gap-3.5 sm:gap-5">
        {/* Escudo Atlanta Voleibol em SVG Vetorial */}
        <Link
          to="/"
          className="shrink-0 drop-shadow-[0_6px_18px_rgba(249,115,22,0.25)] hover:scale-105 transition-transform"
          title="Voltar ao início — Atlanta Voleibol"
        >
          <svg
            className="w-16 h-20 sm:w-20 sm:h-24"
            viewBox="0 0 160 190"
            fill="none"
            xmlns="http://www.w3.org/2000/svg"
            role="img"
            aria-label="Escudo Atlanta Voleibol"
          >
            <path
              d="M16 48 L48 39 C68 35 92 35 112 39 L144 48 L144 82 C144 132 110 164 80 183 C50 164 16 132 16 82 Z"
              fill="#05130a"
              stroke="#e2e8f0"
              strokeWidth="4"
              strokeLinejoin="round"
            />
            <path
              d="M23 53 L137 53 L137 82 C137 127 106 157 80 174 C54 157 23 127 23 82 Z"
              fill="#071a0e"
              stroke="#ffffff"
              strokeWidth="2.5"
            />

            {/* Bola de Vôlei no topo do escudo */}
            <g>
              <circle cx="80" cy="44" r="35" fill="#ffffff" stroke="#05130a" strokeWidth="4" />
              <path d="M52 22 C65 30 72 48 68 68" stroke="#05130a" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M64 12 C78 24 85 44 81 66" stroke="#05130a" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M80 42 C94 30 108 30 115 39" stroke="#05130a" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M77 56 C92 44 108 45 113 55" stroke="#05130a" strokeWidth="3.5" strokeLinecap="round" />
              <path d="M47 45 C58 43 68 48 75 58" stroke="#05130a" strokeWidth="3.5" strokeLinecap="round" />
              <circle cx="80" cy="44" r="35" fill="none" stroke="#e2e8f0" strokeWidth="2" />
            </g>

            {/* Faixa Curva Superior: VOLEIBOL */}
            <path
              d="M18 68 Q80 46 142 68 L136 100 Q80 78 24 100 Z"
              fill="#041008"
              stroke="#ffffff"
              strokeWidth="2.5"
            />
            <text
              x="80"
              y="83"
              textAnchor="middle"
              fill="#ffffff"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontSize="25"
              letterSpacing="1.5"
            >
              VOLEIBOL
            </text>

            {/* Arco de Transição */}
            <path d="M46 95 Q80 84 114 95 Z" fill="#22c55e" />

            {/* Faixa Branca Central: ATLANTA */}
            <path d="M30 98 Q80 88 130 98 L121 122 L39 122 Z" fill="#ffffff" />
            <text
              x="80"
              y="116"
              textAnchor="middle"
              fill="#041008"
              fontFamily="'Barlow Condensed', sans-serif"
              fontWeight="800"
              fontSize="20"
              letterSpacing="2"
            >
              ATLANTA
            </text>

            {/* Listras Horizontais inferiores */}
            <path d="M44 129 L116 129 L112 135 L48 135 Z" fill="#ffffff" />
            <path d="M52 142 L108 142 L103 148 L57 148 Z" fill="#ffffff" />
            <path d="M62 155 L98 155 L92 160 L68 160 Z" fill="#ffffff" />

            {/* Triângulo inferior do escudo */}
            <path d="M71 165 L89 165 L80 172 Z" fill="#22c55e" />
          </svg>
        </Link>

        <div className="min-w-0">
          <Link to="/" className="inline-block group">
            <h1 className="font-display italic uppercase text-3xl sm:text-5xl font-extrabold tracking-wide text-white group-hover:text-orange-400 transition leading-none">
              {RIFA_CONFIG.clube}
            </h1>
          </Link>
          <p className="text-xs sm:text-base font-medium text-slate-300 mt-1.5">
            Rifa Oficial —{' '}
            <span className="text-orange-400 font-bold">{RIFA_CONFIG.campanha}</span>
          </p>
        </div>
      </div>
    </header>
  );
}
