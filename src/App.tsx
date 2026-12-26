import { useEffect, useRef, useState } from 'react';
import { PrismBreakerEngine } from './game/engine';
import type { GameMode, HudSnapshot, LeaderboardEntry } from './game/types';
import { TitleOverlay } from './components/TitleOverlay';
import { HudOverlay } from './components/HudOverlay';
import { PauseModal } from './components/PauseModal';
import { GameOverModal } from './components/GameOverModal';
import { LeaderboardModal } from './components/LeaderboardModal';

const INITIAL_HUD: HudSnapshot = {
  screen: 'title',
  mode: 'classic',
  score: 0,
  bestScore: 0,
  lives: 3,
  maxLives: 5,
  stage: 1,
  combo: 0,
  comboTimer: 0,
  muted: false,
  activePowerUps: [],
  shieldCharges: 0,
  ballStuck: true,
  boss: null,
  stageBanner: null,
  runSummary: null,
};

export default function App() {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<PrismBreakerEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [leaderboard, setLeaderboard] = useState<LeaderboardEntry[]>([]);
  const [showLeaderboard, setShowLeaderboard] = useState(false);

  useEffect(() => {
    const host = hostRef.current;
    const canvas = canvasRef.current;
    if (!host || !canvas) return;

    const engine = new PrismBreakerEngine(host, canvas, {
      onHudUpdate: (snapshot) => setHud(snapshot),
      onLeaderboardUpdate: (entries) => setLeaderboard(entries),
    });
    engineRef.current = engine;

    // Support ?autostart=1 for automated checks & direct arcade launch
    const params = new URLSearchParams(window.location.search);
    if (params.get('autostart') === '1') {
      const modeParam = params.get('mode') === 'boss_rush' ? 'boss_rush' : 'classic';
      engine.startGame(modeParam);
    }

    return () => {
      engine.destroy();
      engineRef.current = null;
    };
  }, []);

  const handleStart = (mode: GameMode) => {
    setShowLeaderboard(false);
    engineRef.current?.startGame(mode);
  };

  const handleTogglePause = () => {
    engineRef.current?.togglePause();
  };

  const handleRestart = () => {
    setShowLeaderboard(false);
    engineRef.current?.restart();
  };

  const handleReturnTitle = () => {
    setShowLeaderboard(false);
    engineRef.current?.returnToTitle();
  };

  const handleToggleMute = () => {
    engineRef.current?.toggleMute();
  };

  const handleSaveInitials = (initials: string) => {
    engineRef.current?.saveScoreToLeaderboard(initials);
  };

  return (
    <div ref={hostRef} className="relative w-screen h-screen overflow-hidden bg-[#05070e]">
      {/* Isolated full-viewport canvas container — React state never tears down the loop */}
      <canvas
        ref={canvasRef}
        data-testid="game-canvas"
        className="block w-full h-full cursor-crosshair"
        aria-label="Prism Breaker arcade playfield"
      />

      {/* Title Screen */}
      {hud.screen === 'title' && !showLeaderboard && (
        <TitleOverlay
          bestScore={hud.bestScore}
          onStart={handleStart}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
        />
      )}

      {/* Active Playing / Paused HUD */}
      {(hud.screen === 'playing' || hud.screen === 'paused') && (
        <HudOverlay
          hud={hud}
          onToggleMute={handleToggleMute}
          onTogglePause={handleTogglePause}
          onRestart={handleRestart}
        />
      )}

      {/* Pause Modal */}
      {hud.screen === 'paused' && (
        <PauseModal
          score={hud.score}
          stage={hud.stage}
          onResume={handleTogglePause}
          onRestart={handleRestart}
          onTitle={handleReturnTitle}
        />
      )}

      {/* Game Over Modal */}
      {hud.screen === 'gameover' && hud.runSummary && !showLeaderboard && (
        <GameOverModal
          summary={hud.runSummary}
          onSaveInitials={handleSaveInitials}
          onPlayAgain={handleRestart}
          onOpenLeaderboard={() => setShowLeaderboard(true)}
          onTitle={handleReturnTitle}
        />
      )}

      {/* Local Leaderboard Modal */}
      {showLeaderboard && (
        <LeaderboardModal
          entries={leaderboard}
          onClose={() => setShowLeaderboard(false)}
        />
      )}
    </div>
  );
}
