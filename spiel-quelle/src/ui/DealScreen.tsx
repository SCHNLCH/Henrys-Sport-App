import { useEffect, useRef, useState } from 'react';
import { AI_DELAY_MS, DEAL_SLOT_ORDER, NO_DEALS_PER_ROUND, ROUNDS_PER_MATCH } from '../game/config';
import { CLUBS } from '../game/data';
import {
  createDeal,
  currentRoundSlot,
  dealOutcome,
  decideDeal,
  decideNoDeal,
  generateDealRounds,
  nextDealRound,
  openCase,
  type DealEvent,
  type DealState,
} from '../game/deal';
import { aiPickCase, aiWantsDeal } from '../game/dealAi';
import { parseCommand } from '../game/parseCommand';
import { SLOT_LABEL, scoreJersey } from '../game/points';
import type { Category, Mode, Outcome, PlayerIdx, Result } from '../game/types';
import { loadGame, saveGame, type Settings } from '../storage';
import { Chat, msg, restoreMsgs, type ChatMsg } from './Chat';
import { CandidateLabel, JerseyView, PartsList, ScoreCard } from './JerseyCard';
import { Setup } from './Setup';
import { Confetti } from './Confetti';
import { SoccerMatch } from './SoccerMatch';
import { sfx, unlockSound } from './sound';

const rng = Math.random;
const ME: PlayerIdx = 0;
const AI: PlayerIdx = 1;
const slotName = (s: DealState) => SLOT_LABEL[currentRoundSlot(s)].replace(' (Verein)', '');

interface Props {
  playerName: string;
  onResult: (mode: Mode, category: Category, outcome: Outcome) => void;
  settings: Settings;
  onSettings: (s: Settings) => void;
}

export function DealScreen({ playerName, onResult, settings, onSettings }: Props) {
  const [saved] = useState(() => loadGame<{ game: DealState; messages: ChatMsg[] }>('deal'));
  const [game, setGame] = useState<DealState | null>(saved?.game ?? null);
  const [messages, setMessages] = useState<ChatMsg[]>(() => restoreMsgs(saved?.messages ?? []));
  const recorded = useRef(false);
  const [finale, setFinale] = useState<null | 'playing' | { bonus: [number, number]; score: [number, number] }>(null);
  const names = [playerName, 'KI'];
  const say = (...m: ChatMsg[]) => setMessages((x) => [...x, ...m].slice(-60));

  const describe = (e: DealEvent): ChatMsg[] => {
    const who = e.player === ME ? 'me' : 'ai';
    switch (e.type) {
      case 'open':
        return [
          msg(who, `Koffer ${e.caseNo}`),
          msg('system', `Koffer ${e.caseNo}: ${e.candidate.label}`),
        ];
      case 'deal':
        return [msg(e.forced ? 'system' : who, e.forced ? `${names[e.player]} muss nehmen (Tausch verbraucht).` : 'Nehme ich!')];
      case 'nodeal':
        return [msg(who, 'Tauschen!')];
    }
  };

  const apply = (s: DealState, r: Result<DealState>, echo = true) => {
    if (!r.ok) {
      sfx.error();
      return say(msg('error', r.error));
    }
    for (const e of r.state.events.slice(s.events.length)) sfx[e.type]();
    const out = r.state.events.slice(s.events.length).flatMap(describe);
    // eigene getippte Nachricht steht schon im Chat
    if (!echo && out[0]?.from === 'me') out.shift();
    const n = r.state;
    if (n.phase === 'decide' && n.turn === ME) out.push(msg('system', 'Nehmen oder tauschen?'));
    if (n.phase === 'pick' && n.turn === ME)
      out.push(msg('system', `Du bist dran: Welchen Koffer öffnest du?${n.noDealsLeft[ME] === 0 ? ' (Den musst du nehmen.)' : ''}`));
    if (n.phase === 'roundover') out.push(msg('system', `Spiel ${n.roundIndex + 1} fertig.`));
    say(...out);
    setGame(n);
  };

  const start = () => {
    unlockSound();
    sfx.deal();
    recorded.current = false;
    setFinale(null);
    const g = createDeal(generateDealRounds(CLUBS, rng));
    setGame(g);
    setMessages([
      msg('system', `Neue Partie gegen die KI: ${ROUNDS_PER_MATCH} Spiele, in jedem kommt ein Teil auf dein Trikot.`),
      msg('system', `Pro Spiel darfst du ${NO_DEALS_PER_ROUND}× tauschen. Danach musst du den nächsten Koffer nehmen.`),
      msg('system', `Spiel 1/${ROUNDS_PER_MATCH}: ${slotName(g)}. Du fängst an: Welchen Koffer öffnest du?`),
    ]);
  };

  const next = (g: DealState) => {
    const n = nextDealRound(g);
    setGame(n);
    if (n.phase !== 'over')
      say(
        msg(
          'system',
          `Spiel ${n.roundIndex + 1}/${ROUNDS_PER_MATCH}: ${slotName(n)}. ${n.turn === ME ? 'Du fängst an.' : 'Die KI fängt an.'}`,
        ),
      );
  };

  // Partie sichern: Neuladen kostet nichts mehr. Nach dem Endergebnis ist sie erledigt.
  useEffect(() => {
    saveGame('deal', game && !(finale && finale !== 'playing') ? { game, messages } : null);
  }, [game, messages, finale]);

  // KI-Zug
  useEffect(() => {
    if (!game || game.turn !== AI || (game.phase !== 'pick' && game.phase !== 'decide')) return;
    const t = setTimeout(() => {
      if (game.phase === 'pick') apply(game, openCase(game, AI, aiPickCase(game, rng)));
      else apply(game, aiWantsDeal(game, AI, CLUBS, rng, settings.difficulty) ? decideDeal(game, AI) : decideNoDeal(game, AI));
    }, AI_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  // Ergebnis einmal ins Profil
  useEffect(() => {
    // erst nach dem Finale eintragen, weil der Extrapunkt das Ergebnis drehen kann
    if (game?.phase === 'over' && finale && finale !== 'playing' && !recorded.current) {
      recorded.current = true;
      const pts: [number, number] = [
        scoreJersey(game.jerseys[0], CLUBS).total + finale.bonus[0],
        scoreJersey(game.jerseys[1], CLUBS).total + finale.bonus[1],
      ];
      const outcome = dealOutcome(pts, game.noDealsUsedTotal);
      if (outcome !== 'draw') (outcome === 'win' ? sfx.win : sfx.lose)();
      onResult('deal', 'jersey', outcome);
    }
  }, [game, finale, onResult]);

  if (!game)
    return (
      <Setup
        title="Trikot-Koffer"
        intro="Öffne Koffer und bau dein Trikot. Punkte gibt es, wenn die Teile zum selben Verein gehören."
        rules={[
          '5 Spiele: Farben, Wappen, Sponsor, Ausrüster, Trikotart',
          'Nehmen: Der Inhalt kommt auf dein Trikot',
          `Tauschen: neuen Koffer öffnen, ${NO_DEALS_PER_ROUND}× pro Spiel`,
        ]}
        art="case"
        difficulty={settings.difficulty}
        onDifficulty={(difficulty) => onSettings({ ...settings, difficulty })}
        onStart={start}
      />
    );

  if (game.phase === 'over' && finale === 'playing')
    return (
      <SoccerMatch
        myName={playerName}
        myJersey={game.jerseys[0]}
        aiJersey={game.jerseys[1]}
        difficulty={settings.difficulty}
        sound={settings.sound}
        onSound={() => onSettings({ ...settings, sound: !settings.sound })}
        onDone={(bonus, score) => setFinale({ bonus, score })}
      />
    );

  if (game.phase === 'over' && finale === null) {
    const base: [number, number] = [scoreJersey(game.jerseys[0], CLUBS).total, scoreJersey(game.jerseys[1], CLUBS).total];
    return (
      <div className="game">
        <div className="result">
          <h1 className="display verdict">Trikots fertig</h1>
          <p className="lead">Stand nach Punkten: <b className="me">{base[0]}</b> : <b className="ai">{base[1]}</b>. Jetzt spielen die Trikots gegeneinander!</p>
          <div className="duo">
            <ScoreCard name={playerName} team="me" j={game.jerseys[0]} extra={`${game.noDealsUsedTotal[0]}× getauscht`} />
            <ScoreCard name="KI" team="ai" j={game.jerseys[1]} extra={`${game.noDealsUsedTotal[1]}× getauscht`} />
          </div>
          <button className="btn primary big" onClick={() => setFinale('playing')}>
            Finale spielen: 11 gegen 11
          </button>
        </div>
      </div>
    );
  }

  if (game.phase === 'over' && finale && finale !== 'playing') {
    const pts: [number, number] = [
      scoreJersey(game.jerseys[0], CLUBS).total + finale.bonus[0],
      scoreJersey(game.jerseys[1], CLUBS).total + finale.bonus[1],
    ];
    const outcome = dealOutcome(pts, game.noDealsUsedTotal);
    return (
      <div className="game">
        <div className="result">
          {outcome === 'win' && <Confetti />}
          <h1 className={`display verdict ${outcome}`}>
            {outcome === 'win' ? 'Gewonnen!' : outcome === 'loss' ? 'Verloren' : 'Unentschieden'}
          </h1>
          <div className="duo">
            <ScoreCard name={playerName} team="me" winner={outcome === 'win'} j={game.jerseys[0]} bonus={finale.bonus[0]} goals={finale.score[0]} extra={`${game.noDealsUsedTotal[0]}× getauscht`} />
            <ScoreCard name="KI" team="ai" winner={outcome === 'loss'} j={game.jerseys[1]} bonus={finale.bonus[1]} goals={finale.score[1]} extra={`${game.noDealsUsedTotal[1]}× getauscht`} />
          </div>
          {pts[0] === pts[1] && <p className="muted small">Gleichstand: Es zählt, wer weniger getauscht hat.</p>}
          <p className="muted small">Dein Profil wurde aktualisiert.</p>
          <button className="btn primary big" onClick={() => setGame(null)}>
            Nochmal spielen
          </button>
        </div>
      </div>
    );
  }

  const myTurn = game.turn === ME && (game.phase === 'pick' || game.phase === 'decide');
  const open = game.openCase !== null ? game.cases[game.openCase] : null;

  const onSend = (text: string) => {
    say(msg('me', text));
    if (game.phase === 'roundover') return say(msg('error', 'Tippe auf „Nächstes Spiel“.'));
    if (game.turn !== ME) return say(msg('error', 'Warte kurz, die KI ist dran.'));
    const cmd = parseCommand(text, 'deal');
    if (cmd.type === 'case') return apply(game, openCase(game, ME, cmd.number), false);
    if (cmd.type === 'deal') return apply(game, decideDeal(game, ME), false);
    if (cmd.type === 'nodeal') return apply(game, decideNoDeal(game, ME), false);
    say(msg('error', game.phase === 'pick' ? 'Sag z. B. „Koffer 2“.' : 'Sag „Nehmen“ oder „Tauschen“.'));
  };

  const quick =
    game.phase === 'roundover' ? (
      <button className="btn primary wide" onClick={() => next(game)}>
        {game.roundIndex + 1 < game.rounds.length ? 'Nächstes Spiel' : 'Ergebnis zeigen'}
      </button>
    ) : myTurn && game.phase === 'decide' ? (
      <>
        <button className="btn deal" onClick={() => apply(game, decideDeal(game, ME))}>
          Nehmen
        </button>
        <button className="btn nodeal" onClick={() => apply(game, decideNoDeal(game, ME))} disabled={game.noDealsLeft[ME] <= 0}>
          Tauschen
        </button>
      </>
    ) : myTurn ? (
      <span className="hintline">
        {game.noDealsLeft[ME] > 0 ? 'Tippe auf einen goldenen Koffer' : 'Tausch verbraucht: Der nächste Koffer gilt'}
      </span>
    ) : (
      <span className="hintline ai">KI überlegt<span className="dots" /></span>
    );

  return (
    <div className="game">
      <header className="duo">
        {[ME, AI].map((p) => (
          <div key={p} className={`player ${p === ME ? 'me' : 'ai'}${game.turn === p && game.phase !== 'roundover' ? ' onturn' : ''}`}>
            <strong className="pname">{names[p]}</strong>
            <JerseyView j={game.jerseys[p]} team={p === ME ? 'me' : 'ai'} />
            <span className={`token${game.noDealsLeft[p] > 0 ? '' : ' used'}`}>
              {game.noDealsLeft[p] > 0 ? `Tausch ×${game.noDealsLeft[p]}` : 'Tausch weg'}
            </span>
          </div>
        ))}
      </header>

      <div className="roundbar">
        <span className="display">Spiel {game.roundIndex + 1}/{ROUNDS_PER_MATCH}</span>
        <span className="slotname">{slotName(game)}</span>
        <span className="pips" aria-hidden="true">
          {game.rounds.map((_, i) => (
            <i key={i} className={i < game.roundIndex ? 'done' : i === game.roundIndex ? 'now' : ''} />
          ))}
        </span>
      </div>

      <section className="cases" aria-label="Koffer">
        {game.cases.map((c, i) => {
          const canPick = myTurn && game.phase === 'pick' && c.status === 'closed';
          const owner = c.openedBy === ME ? 'me' : c.openedBy === AI ? 'ai' : '';
          return (
            <button
              key={i}
              className={`case ${c.status} ${owner}${canPick ? ' pickable' : ''}`}
              disabled={!canPick}
              onClick={() => apply(game, openCase(game, ME, i + 1))}
              aria-label={`Koffer ${i + 1}${c.status === 'closed' ? '' : `: ${c.candidate.label}`}`}
            >
              <span className="case-lid" />
              <span className="case-face">
                <span className="num">{i + 1}</span>
                {c.status !== 'closed' && (
                  <span className="content">
                    <CandidateLabel c={c.candidate} />
                  </span>
                )}
                {(c.status === 'deal' || c.status === 'nodeal') && (
                  <span className="stamp">{c.status === 'deal' ? 'Genommen' : 'Getauscht'}</span>
                )}
              </span>
            </button>
          );
        })}
      </section>

      {open && (
        <div key={game.openCase} className={`offer ${game.turn === ME ? 'me' : 'ai'}`}>
          <span className="offerwho">{game.turn === ME ? 'Im Koffer für dich' : 'Im Koffer der KI'}</span>
          <span className="offerbig">
            <CandidateLabel c={open.candidate} />
          </span>
        </div>
      )}

      <Chat
        messages={messages}
        onSend={onSend}
        placeholder={game.phase === 'decide' ? 'Nehmen oder Tauschen' : 'z. B. Koffer 2'}
        quick={quick}
      />

      <details className="partsbox">
        <summary>Dein Trikot bisher</summary>
        <PartsList j={game.jerseys[ME]} order={DEAL_SLOT_ORDER} />
      </details>
    </div>
  );
}
