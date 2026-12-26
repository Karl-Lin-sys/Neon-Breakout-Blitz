import React from 'react';
import { Play, RotateCcw, Home } from 'lucide-react';

interface PauseModalProps {
  score: number;
  stage: number;
  onResume: () => void;
  onRestart: () => void;
  onTitle: () => void;
}

export const PauseModal: React.FC<PauseModalProps> = ({
  score,
  stage,
  onResume,
  onRestart,
  onTitle,
}) => {
  return (
    <div
      className="fixed inset-0 z-30 flex items-center justify-center p-4 bg-[#03050c]/75"
      role="dialog"
      aria-modal="true"
      aria-labelledby="pause-title"
    >
      <div className="arcade-modal-surface w-full max-w-sm rounded-xl p-6 text-center">
        <h2
          id="pause-title"
          className="text-2xl font-display font-bold tracking-[0.18em] text-[#f4f9ff] uppercase mb-5"
        >
          Paused
        </h2>

        <div className="grid grid-cols-2 gap-3 mb-6">
          <div className="p-3 rounded-lg bg-[#050914] border border-white/10">
            <div className="text-[10px] font-mono tracking-widest text-[#8ea2c7] uppercase mb-1">
              Score
            </div>
            <div className="text-xl font-mono font-bold tabular-nums text-[#22e5ff]">
              {score.toLocaleString()}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#050914] border border-white/10">
            <div className="text-[10px] font-mono tracking-widest text-[#8ea2c7] uppercase mb-1">
              Stage
            </div>
            <div className="text-xl font-mono font-bold tabular-nums text-[#ffb020]">
              {stage}
            </div>
          </div>
        </div>

        <div className="flex flex-col gap-2.5">
          <button
            type="button"
            onClick={onResume}
            className="arcade-btn-primary inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg text-sm font-bold tracking-wider uppercase cursor-pointer"
          >
            <Play className="w-4 h-4 fill-current" />
            <span>Resume</span>
          </button>
          <button
            type="button"
            onClick={onRestart}
            className="arcade-btn-secondary inline-flex items-center justify-center gap-2 py-2.5 px-5 rounded-lg text-sm font-semibold cursor-pointer"
          >
            <RotateCcw className="w-4 h-4" />
            <span>Restart</span>
          </button>
          <button
            type="button"
            onClick={onTitle}
            className="inline-flex items-center justify-center gap-2 py-2 px-4 rounded-lg text-xs font-mono tracking-wider text-[#9db6dc] hover:text-white transition-colors cursor-pointer"
          >
            <Home className="w-3.5 h-3.5" />
            <span>Title Screen</span>
          </button>
        </div>
      </div>
    </div>
  );
};
