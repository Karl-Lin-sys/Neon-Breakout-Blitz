import React from 'react';
import { Trophy, X } from 'lucide-react';
import type { LeaderboardEntry } from '../game/types';

interface LeaderboardModalProps {
  entries: LeaderboardEntry[];
  onClose: () => void;
}

export const LeaderboardModal: React.FC<LeaderboardModalProps> = ({ entries, onClose }) => {
  return (
    <div
      className="fixed inset-0 z-40 flex items-center justify-center p-4 bg-[#03050c]/82"
      role="dialog"
      aria-modal="true"
      aria-labelledby="leaderboard-title"
    >
      <div className="arcade-modal-surface w-full max-w-md rounded-xl p-6">
        <div className="flex items-center justify-between mb-5">
          <div className="flex items-center gap-2.5">
            <Trophy className="w-5 h-5 text-[#ffb020]" />
            <h2
              id="leaderboard-title"
              className="text-xl font-display font-bold tracking-[0.14em] text-[#f4f9ff] uppercase"
            >
              Local Leaderboard
            </h2>
          </div>
          <button
            type="button"
            aria-label="Close leaderboard"
            onClick={onClose}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-[#9db6dc] hover:text-white hover:bg-white/10 transition-colors cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="overflow-hidden rounded-lg border border-white/10 bg-[#050814]">
          <div className="grid grid-cols-[42px_72px_1fr_64px_76px] gap-2 px-3 py-2 text-[10px] font-mono tracking-widest text-[#8ea2c7] uppercase border-b border-white/10">
            <span>#</span>
            <span>Tag</span>
            <span className="text-right">Score</span>
            <span className="text-right">Stage</span>
            <span className="text-right">Mode</span>
          </div>

          <div className="divide-y divide-white/5 max-h-[340px] overflow-y-auto">
            {entries.length === 0 ? (
              <div className="px-4 py-8 text-center text-sm text-[#8ea2c7]">
                No scores recorded yet.
              </div>
            ) : (
              entries.map((entry, idx) => {
                const rankColor =
                  idx === 0
                    ? 'text-[#ffb020]'
                    : idx === 1
                    ? 'text-[#d9e6ff]'
                    : idx === 2
                    ? 'text-[#ff8b52]'
                    : 'text-[#6e84ab]';
                return (
                  <div
                    key={entry.id}
                    className="grid grid-cols-[42px_72px_1fr_64px_76px] gap-2 px-3 py-2.5 items-center text-sm font-mono"
                  >
                    <span className={`font-bold tabular-nums ${rankColor}`}>
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <span className="font-bold tracking-widest text-[#f4f9ff]">
                      {entry.initials}
                    </span>
                    <span className="text-right font-bold tabular-nums text-[#22e5ff]">
                      {entry.score.toLocaleString()}
                    </span>
                    <span className="text-right tabular-nums text-[#c4d5f2]">
                      {entry.stage}
                    </span>
                    <span className="text-right text-[11px] text-[#92a8ce]">
                      {entry.mode === 'boss_rush' ? 'Boss' : 'Classic'}
                    </span>
                  </div>
                );
              })
            )}
          </div>
        </div>

        <button
          type="button"
          onClick={onClose}
          className="arcade-btn-secondary w-full mt-5 py-2.5 rounded-lg text-sm font-semibold cursor-pointer"
        >
          Close
        </button>
      </div>
    </div>
  );
};
