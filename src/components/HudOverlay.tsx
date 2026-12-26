import React from 'react';
import { Volume2, VolumeX, Pause, RotateCcw } from 'lucide-react';
import type { HudSnapshot } from '../game/types';
import { POWERUP_META } from '../game/constants';

interface HudOverlayProps {
  hud: HudSnapshot;
  onToggleMute: () => void;
  onTogglePause: () => void;
  onRestart: () => void;
}

export const HudOverlay: React.FC<HudOverlayProps> = ({
  hud,
  onToggleMute,
  onTogglePause,
  onRestart,
}) => {
  const comboMultiplier = hud.combo <= 1 ? 1 : Math.min(8, 1 + Math.floor((hud.combo - 1) / 2));

  return (
    <div className="fixed inset-0 z-10 pointer-events-none flex flex-col justify-between p-2.5 sm:p-4">
      {/* Top Perimeter Wrapper (keeps mobile boss bar pinned right under Score/Lives) */}
      <div className="flex flex-col gap-1.5 w-full">
        {/* Top Perimeter Strip */}
        <div className="flex items-start justify-between gap-2 w-full">
          {/* Top-Left Cluster: Score, Best, Stage, Combo */}
          <div className="flex items-baseline gap-4 sm:gap-6 px-3.5 py-2 rounded-lg bg-[#060b18]/92 border border-[#22e5ff]/30 shadow-[0_8px_24px_rgba(0,0,0,0.45)]">
            <div className="flex flex-col">
              <span className="text-[10px] font-mono tracking-widest text-[#9ab0d6] uppercase leading-none mb-1">
                Score
              </span>
              <span
                data-testid="hud-score"
                className="text-xl sm:text-2xl font-mono font-bold tabular-nums text-[#f4f9ff] leading-none hud-text-shadow"
              >
                {hud.score.toLocaleString()}
              </span>
            </div>

            <div className="hidden sm:flex flex-col">
              <span className="text-[10px] font-mono tracking-widest text-[#9ab0d6] uppercase leading-none mb-1">
                Best
              </span>
              <span className="text-base font-mono font-bold tabular-nums text-[#ffb020] leading-none">
                {hud.bestScore.toLocaleString()}
              </span>
            </div>

            <div className="flex flex-col">
              <span className="text-[10px] font-mono tracking-widest text-[#9ab0d6] uppercase leading-none mb-1">
                Stage
              </span>
              <span
                data-testid="hud-stage"
                className={`text-lg sm:text-xl font-mono font-bold tabular-nums leading-none ${
                  hud.boss ? 'text-[#ff3b7f]' : 'text-[#22e5ff]'
                }`}
              >
                {hud.stage}
              </span>
            </div>

            {hud.combo >= 2 && (
              <div className="flex flex-col">
                <span className="text-[10px] font-mono tracking-widest text-[#ffb020] uppercase leading-none mb-1">
                  Combo
                </span>
                <div className="flex items-center gap-1.5">
                  <span className="text-base sm:text-lg font-mono font-bold tabular-nums text-[#ffb020] leading-none">
                    ×{comboMultiplier}
                  </span>
                  <div className="w-8 h-1.5 rounded-full bg-white/15 overflow-hidden hidden sm:block">
                    <div
                      className="h-full bg-[#ffb020] origin-left"
                      style={{ transform: `scaleX(${Math.max(0, Math.min(1, hud.comboTimer))})` }}
                    />
                  </div>
                </div>
              </div>
            )}
          </div>

          {/* Top-Center: Boss Integrity Bar (only visible during boss encounters) */}
          {hud.boss && (
            <div className="hidden md:flex flex-col items-center flex-1 max-w-md px-3.5 py-2 rounded-lg bg-[#160819]/92 border border-[#ff3b7f]/55 shadow-[0_8px_24px_rgba(0,0,0,0.5)]">
              <div className="w-full flex items-center justify-between gap-2 mb-1">
                <span className="text-[11px] font-display font-bold tracking-widest text-[#ff5b96] uppercase truncate">
                  {hud.boss.name}
                  {hud.boss.phase === 2 ? ' · Phase II' : ''}
                </span>
                <span className="text-[11px] font-mono tabular-nums text-[#ffe0ec]">
                  {hud.boss.isTelegraphing && hud.boss.attackLabel
                    ? hud.boss.attackLabel
                    : `${hud.boss.hp}/${hud.boss.maxHp}`}
                </span>
              </div>
              <div className="relative w-full h-2.5 rounded-full bg-black/75 overflow-hidden border border-[#ff3b7f]/40">
                {/* Delayed ghost damage bar */}
                <div
                  className="absolute inset-y-0 left-0 bg-[#ffb020]/70 transition-[width] duration-150"
                  style={{ width: `${Math.max(0, (hud.boss.ghostHp / hud.boss.maxHp) * 100)}%` }}
                />
                {/* Active HP fill */}
                <div
                  className="absolute inset-y-0 left-0"
                  style={{
                    width: `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%`,
                    background: hud.boss.phase === 2 ? '#ffb020' : '#ff3b7f',
                  }}
                />
              </div>
            </div>
          )}

          {/* Top-Right Cluster: Vitality Core Pips + Utility Icon Buttons */}
          <div className="flex items-center gap-2 sm:gap-3">
            {/* Active Power-Up Timers (Desktop) */}
            {hud.activePowerUps.length > 0 && (
              <div className="hidden lg:flex items-center gap-2.5 px-3 py-2 rounded-lg bg-[#060b18]/92 border border-white/15">
                {hud.activePowerUps.map((pu) => {
                  const meta = POWERUP_META[pu.kind];
                  const pct = Math.max(0, Math.min(1, pu.remaining / pu.duration));
                  return (
                    <div key={pu.kind} className="flex flex-col gap-0.5 min-w-[54px]">
                      <div className="flex items-center justify-between text-[10px] font-mono font-bold leading-none">
                        <span style={{ color: meta.color }}>{meta.label}</span>
                        <span className="text-[#d7e5ff] tabular-nums">
                          {pu.kind === 'shield' ? `×${Math.round(pu.remaining)}` : `${pu.remaining.toFixed(0)}s`}
                        </span>
                      </div>
                      <div className="w-full h-1 rounded-full bg-white/15 overflow-hidden">
                        <div
                          className="h-full origin-left"
                          style={{ backgroundColor: meta.color, transform: `scaleX(${pct})` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Core Vitality Pips (SVG dark silhouette + state fill) */}
            <div
              className="flex items-center gap-1 px-2.5 py-2 rounded-lg bg-[#060b18]/92 border border-[#ff3b7f]/35 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
              aria-label={`Lives: ${hud.lives}`}
            >
              {Array.from({ length: Math.max(3, hud.lives) }).map((_, idx) => {
                const filled = idx < hud.lives;
                return (
                  <svg key={idx} viewBox="0 0 24 24" className="w-4 h-4 sm:w-5 sm:h-5">
                    <path
                      d="M12 2.5L20 9.5L16 20.5H8L4 9.5L12 2.5Z"
                      fill={filled ? '#ff3b7f' : '#130b14'}
                      stroke={filled ? '#ffd1e2' : '#4a2b3d'}
                      strokeWidth="2"
                    />
                    {filled && <path d="M12 5.2L16.5 9.4L12 13L7.5 9.4L12 5.2Z" fill="#fff0f6" opacity="0.7" />}
                  </svg>
                );
              })}
            </div>

            {/* Compact Utility Square Icon Buttons */}
            <div className="flex items-center gap-1 pointer-events-auto">
              <button
                type="button"
                tabIndex={-1}
                aria-label={hud.muted ? 'Unmute audio' : 'Mute audio'}
                onClick={(e) => {
                  e.currentTarget.blur();
                  onToggleMute();
                }}
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#060b18]/92 border border-[#82afff]/35 text-[#e4eeff] hover:text-[#22e5ff] hover:border-[#22e5ff]/70 transition-colors cursor-pointer"
              >
                {hud.muted ? <VolumeX className="w-4 h-4 text-[#ff3b7f]" /> : <Volume2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Pause game"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onTogglePause();
                }}
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#060b18]/92 border border-[#82afff]/35 text-[#e4eeff] hover:text-[#22e5ff] hover:border-[#22e5ff]/70 transition-colors cursor-pointer"
              >
                <Pause className="w-4 h-4" />
              </button>
              <button
                type="button"
                tabIndex={-1}
                aria-label="Restart game"
                onClick={(e) => {
                  e.currentTarget.blur();
                  onRestart();
                }}
                className="w-9 h-9 rounded-lg flex items-center justify-center bg-[#060b18]/92 border border-[#82afff]/35 text-[#e4eeff] hover:text-[#ffb020] hover:border-[#ffb020]/70 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
              </button>
            </div>
          </div>
        </div>

        {/* Compact Mobile Boss Bar pinned cleanly beneath top strip */}
        {hud.boss && (
          <div className="md:hidden w-full px-3 py-1.5 rounded-lg bg-[#160819]/92 border border-[#ff3b7f]/50 self-center max-w-sm">
            <div className="flex items-center justify-between text-[10px] font-mono mb-0.5">
              <span className="font-bold text-[#ff5b96] truncate">{hud.boss.name}</span>
              <span className="tabular-nums text-[#ffe0ec]">{hud.boss.hp}/{hud.boss.maxHp}</span>
            </div>
            <div className="relative w-full h-2 rounded-full bg-black/75 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 bg-[#ffb020]/70"
                style={{ width: `${Math.max(0, (hud.boss.ghostHp / hud.boss.maxHp) * 100)}%` }}
              />
              <div
                className="absolute inset-y-0 left-0"
                style={{
                  width: `${Math.max(0, (hud.boss.hp / hud.boss.maxHp) * 100)}%`,
                  background: hud.boss.phase === 2 ? '#ffb020' : '#ff3b7f',
                }}
              />
            </div>
          </div>
        )}
      </div>

      {/* Open Mid-Arena Stage Banner / Launch Hint (strictly clear of paddle & bricks) */}
      {hud.screen === 'playing' && (hud.stageBanner || hud.ballStuck) && (
        <div className="fixed inset-x-0 top-[62%] -translate-y-1/2 flex flex-col items-center justify-center gap-2 pointer-events-none">
          {hud.stageBanner && (
            <div className="px-6 py-2 rounded-lg bg-[#050814]/88 border border-[#22e5ff]/45 text-lg sm:text-2xl font-display font-bold tracking-[0.22em] text-[#f4f9ff] uppercase hud-text-shadow shadow-[0_12px_36px_rgba(0,0,0,0.65)]">
              {hud.stageBanner}
            </div>
          )}
          {hud.ballStuck && (
            <div className="text-xs sm:text-[13px] font-mono tracking-[0.16em] text-[#bceeff] hud-text-shadow uppercase">
              Press Space or Click to Launch
            </div>
          )}
        </div>
      )}
    </div>
  );
};
