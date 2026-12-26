import React from 'react';
import { Trophy, Play, Skull } from 'lucide-react';
import type { GameMode } from '../game/types';

interface TitleOverlayProps {
  bestScore: number;
  onStart: (mode: GameMode) => void;
  onOpenLeaderboard: () => void;
}

export const TitleOverlay: React.FC<TitleOverlayProps> = ({
  bestScore,
  onStart,
  onOpenLeaderboard,
}) => {
  return (
    <div className="fixed inset-0 z-20 flex flex-col items-center justify-between px-4 py-8 sm:py-12 pointer-events-none">
      {/* Subtle top calm negative-space band */}
      <div className="h-4 sm:h-8" />

      {/* Center Lockup with clean dark backing scrim (no backdrop-blur over canvas) */}
      <div className="pointer-events-auto flex flex-col items-center text-center max-w-lg w-full px-6 py-8 rounded-xl bg-[#050814]/85 border border-[#22e5ff]/25 shadow-[0_24px_80px_rgba(0,0,0,0.82)]">
        {/* Bespoke inline SVG title emblem */}
        <svg
          viewBox="0 0 420 120"
          className="w-full max-w-[360px] h-auto mb-3"
          role="img"
          aria-label="Prism Breaker"
        >
          <defs>
            <filter id="neon-glow" x="-15%" y="-30%" width="130%" height="160%">
              <feGaussianBlur stdDeviation="4" result="blur" />
              <feMerge>
                <feMergeNode in="blur" />
                <feMergeNode in="SourceGraphic" />
              </feMerge>
            </filter>
          </defs>
          {/* Decorative fractured prism crest */}
          <polygon
            points="210,8 232,26 210,36 188,26"
            fill="#0d2238"
            stroke="#22e5ff"
            strokeWidth="2"
            filter="url(#neon-glow)"
          />
          <polygon points="210,12 222,25 210,31" fill="#22e5ff" opacity="0.85" />
          <polygon points="172,26 184,22 180,31" fill="#ff3b7f" />
          <polygon points="248,26 236,22 240,31" fill="#ffb020" />

          {/* Main title wordmark */}
          <text
            x="210"
            y="78"
            textAnchor="middle"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="48"
            letterSpacing="6"
            fill="#f4f9ff"
            stroke="#04101a"
            strokeWidth="4"
            paintOrder="stroke fill"
          >
            PRISM
          </text>
          <text
            x="210"
            y="110"
            textAnchor="middle"
            fontFamily="Chakra Petch, sans-serif"
            fontWeight="700"
            fontSize="30"
            letterSpacing="9"
            fill="#22e5ff"
            filter="url(#neon-glow)"
          >
            BREAKER
          </text>
        </svg>

        {bestScore > 0 && (
          <div className="mb-6 flex items-center gap-2 text-xs font-mono tracking-wider text-[#9db6dc] tabular-nums">
            <span>HIGH SCORE</span>
            <span aria-hidden="true">·</span>
            <span className="text-[#ffb020] font-bold">{bestScore.toLocaleString()}</span>
          </div>
        )}

        {/* Primary & Secondary Actions (<= 3 menu actions) */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3 w-full">
          <button
            type="button"
            data-start="true"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart('classic');
            }}
            className="arcade-btn-primary inline-flex items-center justify-center gap-2 px-7 py-3 rounded-lg text-sm font-bold tracking-wider uppercase whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Start Game</span>
          </button>

          <button
            type="button"
            onClick={(e) => {
              e.currentTarget.blur();
              onStart('boss_rush');
            }}
            className="arcade-btn-secondary inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg text-sm font-semibold tracking-wide whitespace-nowrap cursor-pointer focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#22e5ff]"
          >
            <Skull className="w-4 h-4 text-[#ff3b7f]" />
            <span>Boss Rush</span>
          </button>
        </div>

        <button
          type="button"
          onClick={(e) => {
            e.currentTarget.blur();
            onOpenLeaderboard();
          }}
          className="mt-4 inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-mono tracking-wider text-[#9db6dc] hover:text-[#22e5ff] transition-colors cursor-pointer focus-visible:outline-2 focus-visible:outline-[#22e5ff] rounded"
        >
          <Trophy className="w-3.5 h-3.5 text-[#ffb020]" />
          <span>Leaderboard</span>
        </button>
      </div>

      {/* Single flat, borderless control-hint line in bottom safe margin */}
      <p className="text-xs sm:text-[13px] font-mono tracking-wide text-[#a8bddf] hud-text-shadow text-center">
        Mouse / A·D / ←·→ Move · Space Launch &amp; Laser · P Pause · M Mute
      </p>
    </div>
  );
};
