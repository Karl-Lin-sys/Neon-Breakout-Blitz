import type { GameMode, LeaderboardEntry } from './types';

export const LEADERBOARD_STORAGE_KEY = 'prism_breaker_leaderboard_v1';
export const MAX_LEADERBOARD_ENTRIES = 10;

export interface StorageLike {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export const DEFAULT_LEADERBOARD: LeaderboardEntry[] = [
  { id: 'seed-1', initials: 'VEX', score: 28450, stage: 10, mode: 'classic', date: '2026-12-01' },
  { id: 'seed-2', initials: 'KAI', score: 19200, stage: 7, mode: 'classic', date: '2026-12-05' },
  { id: 'seed-3', initials: 'ZOE', score: 14600, stage: 5, mode: 'boss_rush', date: '2026-12-09' },
  { id: 'seed-4', initials: 'NYX', score: 9850, stage: 4, mode: 'classic', date: '2026-12-12' },
  { id: 'seed-5', initials: 'REX', score: 6200, stage: 3, mode: 'classic', date: '2026-12-18' },
];

export function sanitizeInitials(raw: string): string {
  const cleaned = raw.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 3);
  return cleaned.length > 0 ? cleaned : 'ACE';
}

export function sortLeaderboard(entries: LeaderboardEntry[]): LeaderboardEntry[] {
  return [...entries]
    .sort((a, b) => b.score - a.score || b.stage - a.stage)
    .slice(0, MAX_LEADERBOARD_ENTRIES);
}

export function loadLeaderboard(storage?: StorageLike): LeaderboardEntry[] {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));

  try {
    const raw = target.getItem(LEADERBOARD_STORAGE_KEY);
    if (!raw) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));

    const valid = parsed.filter(
      (item): item is LeaderboardEntry =>
        typeof item === 'object' &&
        item !== null &&
        typeof item.id === 'string' &&
        typeof item.initials === 'string' &&
        typeof item.score === 'number' &&
        Number.isFinite(item.score) &&
        typeof item.stage === 'number' &&
        (item.mode === 'classic' || item.mode === 'boss_rush')
    );

    if (valid.length === 0) return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
    return sortLeaderboard(valid);
  } catch {
    return DEFAULT_LEADERBOARD.map((e) => ({ ...e }));
  }
}

export function saveLeaderboard(entries: LeaderboardEntry[], storage?: StorageLike): void {
  const target = storage ?? (typeof window !== 'undefined' ? window.localStorage : undefined);
  if (!target) return;
  try {
    target.setItem(LEADERBOARD_STORAGE_KEY, JSON.stringify(sortLeaderboard(entries)));
  } catch {
    // Ignore storage quota errors in restricted sandboxes
  }
}

export function isHighScore(score: number, entries: LeaderboardEntry[]): boolean {
  if (score <= 0) return false;
  if (entries.length < MAX_LEADERBOARD_ENTRIES) return true;
  const lowest = sortLeaderboard(entries)[entries.length - 1];
  return score > lowest.score;
}

export function insertScore(
  entries: LeaderboardEntry[],
  input: { initials: string; score: number; stage: number; mode: GameMode; date?: string }
): { entries: LeaderboardEntry[]; inserted: LeaderboardEntry } {
  const inserted: LeaderboardEntry = {
    id: `run-${Date.now()}-${Math.floor(Math.random() * 10000)}`,
    initials: sanitizeInitials(input.initials),
    score: Math.max(0, Math.round(input.score)),
    stage: Math.max(1, Math.round(input.stage)),
    mode: input.mode,
    date: input.date ?? new Date().toISOString().slice(0, 10),
  };
  const next = sortLeaderboard([...entries, inserted]);
  return { entries: next, inserted };
}

export function getBestScore(entries: LeaderboardEntry[]): number {
  if (entries.length === 0) return 0;
  return sortLeaderboard(entries)[0].score;
}
