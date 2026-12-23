// Alle [ANNAHME]-Punkte aus SPEC.md als Konstanten. Hier ändern, nicht im Code verstreut.

/** [ANNAHME] Runden pro Partie (je Runde ein Objekt bzw. ein Slot) */
export const ROUNDS_PER_MATCH = 5;

/** Deal: Reihenfolge der Spiele (Skizze: "Spiel 1/5 Farben auswählen"). [ANNAHME] Rest der Reihenfolge */
export const DEAL_SLOT_ORDER = ['farben', 'wappen', 'trikotsponsor', 'ausruester', 'trikotart'] as const;

/** Deal: gemeinsame Koffer pro Spiel (Skizze: 4). Muss >= 2 * (1 + NO_DEALS_PER_ROUND) sein */
export const DEAL_CASES_PER_ROUND = 4;

/** Deal: Bestätigt: pro Spiel ein No Deal, danach muss man annehmen */
export const NO_DEALS_PER_ROUND = 1;

/** [ANNAHME] Points: Budget pro Spieler für die ganze Partie */
export const POINTS_BUDGET = 20;

/** [ANNAHME] Points: Kandidaten pro Slot (Trikotart hat nur 2: Heim und Auswärts) */
export const CANDIDATES_PER_SLOT = 3;

/** Mindestgebot */
export const MIN_BID = 1;

/**
 * [ANNAHME, nicht in SPEC] Hat nur noch ein Spieler den Slot frei, kann er den
 * Kandidaten ohne Gegenbieter zu diesem Preis nehmen (oder passen).
 */
export const LONE_BIDDER_PRICE = 1;

/** [ANNAHME: pro Kombi] Punkte je echter Kombination */
export const COMBO_POINTS = { heim: 2, auswaerts: 1 } as const;

/** Streak-Ziel im Profil */
export const STREAK_GOAL = 100;

export type Difficulty = 'leicht' | 'normal' | 'schwer';
/** KI-Schwierigkeit */
export const AI_DIFFICULTY: Difficulty = 'normal';

/** Deal-KI: Wahrscheinlichkeit für "Deal", solange sie noch nicht weiß, was passt */
export const AI_DEAL_BLIND_CHANCE: Record<Difficulty, number> = { leicht: 0.8, normal: 0.6, schwer: 0.5 };

/** Points-KI: Zufallslimit für normale Bauteile und Limit für passende Bauteile */
export const AI_BID_LIMITS: Record<Difficulty, { random: [number, number]; matching: [number, number] }> = {
  leicht: { random: [1, 3], matching: [3, 5] },
  normal: { random: [1, 4], matching: [4, 7] },
  schwer: { random: [1, 4], matching: [5, 9] },
};

/** Wartezeit, bevor die KI handelt (nur UI) */
export const AI_DELAY_MS = 900;

/** Finale: Fußballspiel mit den gebauten Trikots */
export const SOCCER_PLAYERS_PER_TEAM = 11;
/** Wer zuerst so viele Tore hat, gewinnt das Finale (bestätigt: 5) */
export const SOCCER_GOALS_TO_WIN = 5;
/** Extrapunkt für den Sieger des Finales (bestätigt: 1) */
export const SOCCER_BONUS_POINTS = 1;
/** [ANNAHME] Zeitlimit in Sekunden, damit das Finale nicht ewig dauert */
export const SOCCER_TIME_LIMIT_S = 300;
/** [ANNAHME] Läuft die Zeit ab, bekommt wer führt den Extrapunkt (bei Gleichstand niemand) */
export const SOCCER_BONUS_ON_TIMEOUT_TO_LEADER = true;
/** KI-Stärke im Finale (gemessen: ein ungenau spielendes Testskript gewinnt leicht fast immer, normal meistens, schwer untrainiert 2 von 10 und mit trainierter Mannschaft 10 von 10) */
export const SOCCER_AI_SKILL: Record<Difficulty, number> = { leicht: 0.55, normal: 0.65, schwer: 0.73 };
