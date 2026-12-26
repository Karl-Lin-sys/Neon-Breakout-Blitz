import React, { useState } from 'react';
import { RotateCcw, Trophy, Home, Check } from 'lucide-react';
import type { RunSummary } from '../game/types';

interface GameOverModalProps {
  summary: RunSummary;
  onSaveInitials: (initials: string) => void;
  onPlayAgain: () => void;
  onOpenLeaderboard: () => void;
  onTitle: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({
  summary,
  onSaveInitials,
  onPlayAgain,
  onOpenLeaderboard,
  onTitle,
}) => {
  const [initials, setInitials] = useState('ACE');

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onSaveInitials(initials);
  };

  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03050c]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="gameover-title"
    >
      <div className="arcade-modal-surface w-full max-w-sm rounded-xl p-6 text-center">
        <div className="text-xs font-mono tracking-[0.2em] uppercase text-[#ff3b7f] mb-1">
          {summary.victory ? 'Run Complete' : 'Core Depleted'}
        </div>
        <h2
          id="gameover-title"
          className="text-2xl font-display font-bold tracking-[0.16em] text-[#f4f9ff] uppercase mb-5"
        >
          {summary.isNewBest ? 'New High Score' : 'Game Over'}
        </h2>

        <div className="grid grid-cols-3 gap-2.5 mb-5">
          <div className="p-2.5 rounded-lg bg-[#050914] border border-white/10">
            <div className="text-[10px] font-mono tracking-wider text-[#8ea2c7] uppercase mb-1">
              Score
            </div>
            <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#22e5ff]">
              {summary.score.toLocaleString()}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#050914] border border-white/10">
            <div className="text-[10px] font-mono tracking-wider text-[#8ea2c7] uppercase mb-1">
              Stage
            </div>
            <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#ffb020]">
              {summary.stage}
            </div>
          </div>
          <div className="p-2.5 rounded-lg bg-[#050914] border border-white/10">
            <div className="text-[10px] font-mono tracking-wider text-[#8ea2c7] uppercase mb-1">
              Bosses
            </div>
            <div className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#ff3b7f]">
              {summary.bossesDefeated}
            </div>
          </div>
        </div>

        {/* Inline High-Score Initials Saver */}
        {summary.qualifiesForBoard && !summary.savedToBoard && (
          <form onSubmit={handleSubmit} className="mb-5 p-3 rounded-lg bg-[#0a1329] border border-[#ffb020]/40">
            <label
              htmlFor="initials-input"
              className="block text-[11px] font-mono tracking-wider text-[#ffb020] uppercase mb-2"
            >
              Top 10 — Enter Initials
            </label>
            <div className="flex items-center gap-2">
              <input
                id="initials-input"
                type="text"
                maxLength={3}
                value={initials}
                onChange={(e) => setInitials(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                className="flex-1 min-w-0 px-3 py-2 rounded-md bg-[#04070f] border border-[#22e5ff]/40 text-center font-mono font-bold tracking-[0.35em] text-[#f4f9ff] uppercase focus:outline-none focus:border-[#22e5ff]"
                placeholder="ACE"
              />
              <button
                type="submit"
                className="arcade-btn-primary px-4 py-2 rounded-md text-xs font-bold tracking-wider uppercase cursor-pointer whitespace-nowrap"
              >
                Save
              </button>
            </div>
          </form>
        )}

        {summary.savedToBoard && (
          <div className="mb-5 inline-flex items-center gap-1.5 text-xs font-mono text-[#5eff78]">
            <Check className="w-4 h-4" />
            <span>Saved to Local Leaderboard</span>
          </div>
        )}

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            data-start="true"
            onClick={onPlayAgain}
            className="arcade-btn-primary inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg text-sm font-bold tracking-wider uppercase cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Play Again</span>
          </button>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={onOpenLeaderboard}
              className="arcade-btn-secondary inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Trophy className="w-3.5 h-3.5 text-[#ffb020]" />
              <span>Leaderboard</span>
            </button>
            <button
              type="button"
              onClick={onTitle}
              className="arcade-btn-secondary inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-lg text-xs font-semibold cursor-pointer"
            >
              <Home className="w-3.5 h-3.5" />
              <span>Title</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
