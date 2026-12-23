import { useEffect, useRef, useState } from 'react';
import {
  chooseLeftover,
  createAuction,
  currentCandidate,
  currentSlot,
  leftovers,
  minNextBid,
  participants,
  pass,
  placeBid,
  pointsOutcome,
  type AuctionEvent,
  type AuctionState,
} from '../game/auction';
import { AI_DELAY_MS, LONE_BIDDER_PRICE, POINTS_BUDGET } from '../game/config';
import { CLUBS } from '../game/data';
import { parseCommand } from '../game/parseCommand';
import { generateSlots, SLOT_LABEL, SLOT_ORDER, scoreJersey } from '../game/points';
import { aiAuctionAction, aiChooseLeftover, aiLimit } from '../game/pointsAi';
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

interface Props {
  playerName: string;
  onResult: (mode: Mode, category: Category, outcome: Outcome) => void;
  settings: Settings;
  onSettings: (s: Settings) => void;
}

export function PointsScreen({ playerName, onResult, settings, onSettings }: Props) {
  const [saved] = useState(() => loadGame<{ game: AuctionState; messages: ChatMsg[] }>('points'));
  const [game, setGame] = useState<AuctionState | null>(saved?.game ?? null);
  const [messages, setMessages] = useState<ChatMsg[]>(() => restoreMsgs(saved?.messages ?? []));
  const recorded = useRef(false);
  const [finale, setFinale] = useState<null | 'playing' | { bonus: [number, number]; score: [number, number] }>(null);
  const aiLimitRef = useRef<{ key: string; limit: number }>({ key: '', limit: 0 });
  const names = [playerName, 'KI'];
  const say = (...m: ChatMsg[]) => setMessages((x) => [...x, ...m].slice(-60));

  const describe = (e: AuctionEvent): ChatMsg | null => {
    const who = 'player' in e && e.player === ME ? 'me' : 'ai';
    switch (e.type) {
      case 'bid':
        return msg(who, `Ich biete ${e.amount}`);
      case 'pass':
        return msg(who, 'Kannst du haben');
      case 'won':
        return msg('system', `${names[e.player]} bekommt ${e.candidate.label} für ${e.price} €.`);
      case 'unsold':
        return msg('system', `Niemand will ${e.candidate.label}.`);
      case 'free':
        return msg('system', `${names[e.player]} bekommt ${e.candidate.label} gratis.`);
    }
  };

  const announce = (s: AuctionState): ChatMsg[] => {
    const c = currentCandidate(s);
    if (s.phase === 'over') return [msg('system', 'Alle Bauteile verteilt. Hier ist das Ergebnis!')];
    if (s.phase === 'leftover')
      return s.leftoverQueue[0] === ME ? [msg('system', `Dein Slot „${SLOT_LABEL[currentSlot(s).slot]}“ ist leer: Wähle ein Bauteil gratis.`)] : [];
    if (!c) return [];
    const lone = participants(s).length === 1;
    const lines = [`${SLOT_LABEL[c.slot]}: ${c.label}`];
    if (lone && s.turn === ME) lines.push(`Nur du bietest noch. Nehmen für ${LONE_BIDDER_PRICE} € oder passen?`);
    else if (s.turn === ME) lines.push(s.highBy === null ? 'Dein Gebot?' : `KI bietet ${s.highest}. Mehr bieten oder „Kannst du haben“?`);
    return [msg('system', lines.join(' · '))];
  };

  const apply = (s: AuctionState, r: Result<AuctionState>, echo = true) => {
    if (!r.ok) {
      sfx.error();
      return say(msg('error', r.error));
    }
    const n = r.state;
    for (const e of n.events.slice(s.events.length)) (e.type === 'bid' ? sfx.coin : e.type === 'won' || e.type === 'free' ? sfx.deal : sfx.tap)();
    const out = n.events.slice(s.events.length).map(describe).filter((x): x is ChatMsg => !!x);
    if (!echo && out[0]?.from === 'me') out.shift();
    const changedCand =
      n.phase !== s.phase || n.slotIndex !== s.slotIndex || n.candIndex !== s.candIndex || n.turn === ME;
    if (changedCand) out.push(...announce(n));
    say(...out);
    setGame(n);
  };

  const start = () => {
    unlockSound();
    sfx.deal();
    recorded.current = false;
    setFinale(null);
    const g = createAuction(generateSlots(CLUBS, rng));
    setGame(g);
    setMessages([
      msg('system', `Neue Partie gegen die KI. Ihr habt je ${POINTS_BUDGET} € für die ganze Partie.`),
      msg('system', 'Ersteigere Wappen, Sponsor, Ausrüster, Farben und Trikotart. Punkte gibt es nur für echte Kombinationen.'),
      ...announce(g),
    ]);
  };

  // Partie sichern: Neuladen kostet nichts mehr. Nach dem Endergebnis ist sie erledigt.
  useEffect(() => {
    saveGame('points', game && !(finale && finale !== 'playing') ? { game, messages } : null);
  }, [game, messages, finale]);

  // KI-Zug
  useEffect(() => {
    if (!game) return;
    if (game.phase === 'leftover' && game.leftoverQueue[0] === AI) {
      const t = setTimeout(() => apply(game, chooseLeftover(game, AI, aiChooseLeftover(game, AI, CLUBS))), AI_DELAY_MS);
      return () => clearTimeout(t);
    }
    if (game.phase !== 'bidding' || game.turn !== AI) return;
    const key = `${game.slotIndex}:${game.candIndex}`;
    if (aiLimitRef.current.key !== key) aiLimitRef.current = { key, limit: aiLimit(game, AI, CLUBS, rng, settings.difficulty) };
    const t = setTimeout(() => {
      const a = aiAuctionAction(game, AI, aiLimitRef.current.limit, CLUBS, rng);
      apply(game, a.type === 'bid' ? placeBid(game, AI, a.amount) : pass(game, AI));
    }, AI_DELAY_MS);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [game]);

  useEffect(() => {
    // erst nach dem Finale eintragen, weil der Extrapunkt das Ergebnis drehen kann
    if (game?.phase === 'over' && finale && finale !== 'playing' && !recorded.current) {
      recorded.current = true;
      const pts: [number, number] = [
        scoreJersey(game.jerseys[0], CLUBS).total + finale.bonus[0],
        scoreJersey(game.jerseys[1], CLUBS).total + finale.bonus[1],
      ];
      const outcome = pointsOutcome(pts, game.budget);
      if (outcome !== 'draw') (outcome === 'win' ? sfx.win : sfx.lose)();
      onResult('points', 'jersey', outcome);
    }
  }, [game, finale, onResult]);

  if (!game)
    return (
      <Setup
        title="Points"
        intro="Ersteigere Bauteile und bau dein eigenes Trikot. Punkte gibt es nur, wenn es die Kombi in der Bundesliga 2026/27 wirklich gibt."
        rules={[
          `${POINTS_BUDGET} € für die ganze Partie, gut einteilen`,
          'Biete abwechselnd. Wer passt, überlässt das Teil dem Gegner',
          'Heimtrikot bringt doppelt so viele Punkte',
        ]}
        art="coins"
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
            <ScoreCard name={playerName} team="me" j={game.jerseys[0]} extra={`${game.budget[0]} € übrig`} />
            <ScoreCard name="KI" team="ai" j={game.jerseys[1]} extra={`${game.budget[1]} € übrig`} />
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
    const outcome = pointsOutcome(pts, game.budget);
    return (
      <div className="game">
        <div className="result">
          {outcome === 'win' && <Confetti />}
          <h1 className={`display verdict ${outcome}`}>
            {outcome === 'win' ? 'Gewonnen!' : outcome === 'loss' ? 'Verloren' : 'Unentschieden'}
          </h1>
          <div className="duo">
            <ScoreCard name={playerName} team="me" winner={outcome === 'win'} j={game.jerseys[0]} bonus={finale.bonus[0]} goals={finale.score[0]} extra={`${game.budget[0]} € übrig`} />
            <ScoreCard name="KI" team="ai" winner={outcome === 'loss'} j={game.jerseys[1]} bonus={finale.bonus[1]} goals={finale.score[1]} extra={`${game.budget[1]} € übrig`} />
          </div>
          {pts[0] === pts[1] && <p className="muted small">Gleichstand: Es zählt, wer mehr Budget übrig hat.</p>}
          <p className="muted small">Dein Profil wurde aktualisiert.</p>
          <button className="btn primary big" onClick={() => setGame(null)}>
            Nochmal spielen
          </button>
        </div>
      </div>
    );
  }

  const slot = currentSlot(game);
  const cand = currentCandidate(game);
  const parts = participants(game);
  const lone = parts.length === 1;
  const myBidTurn = game.phase === 'bidding' && game.turn === ME;
  const myLeftover = game.phase === 'leftover' && game.leftoverQueue[0] === ME;
  const need = minNextBid(game);

  const onSend = (text: string) => {
    say(msg('me', text));
    if (myLeftover) {
      const n = parseInt(text, 10);
      const opts = leftovers(game);
      if (n >= 1 && n <= opts.length) return apply(game, chooseLeftover(game, ME, opts[n - 1].id), false);
      return say(msg('error', `Wähle 1 bis ${opts.length} oder tippe auf ein Bauteil.`));
    }
    if (!myBidTurn) return say(msg('error', 'Warte kurz, die KI ist dran.'));
    const cmd = parseCommand(text, 'points');
    if (cmd.type === 'bid') return apply(game, placeBid(game, ME, cmd.amount), false);
    if (cmd.type === 'pass') return apply(game, pass(game, ME), false);
    say(msg('error', 'Biete z. B. „Ich biete 5“ oder sag „Kannst du haben“.'));
  };

  const quick = myLeftover ? (
    <div className="leftover">
      <span className="hintline">Such dir eins gratis aus</span>
      {leftovers(game).map((c) => (
        <button key={c.id} className="btn ghost" onClick={() => apply(game, chooseLeftover(game, ME, c.id))}>
          <CandidateLabel c={c} />
        </button>
      ))}
    </div>
  ) : myBidTurn && lone ? (
    <>
      <button className="btn primary" onClick={() => apply(game, placeBid(game, ME, LONE_BIDDER_PRICE))}>
        Nehmen für {LONE_BIDDER_PRICE} €
      </button>
      <button className="btn ghost" onClick={() => apply(game, pass(game, ME))}>
        Passe
      </button>
    </>
  ) : myBidTurn ? (
    <>
      <div className="coins">
        {[need, need + 1, need + 2].map((b) => (
          <button key={b} className="coin" disabled={b > game.budget[ME]} onClick={() => apply(game, placeBid(game, ME, b))} aria-label={`${b} € bieten`}>
            {b}
          </button>
        ))}
      </div>
      <button className="btn ghost" onClick={() => apply(game, pass(game, ME))}>
        Kannst du haben
      </button>
    </>
  ) : (
    <span className="hintline ai">KI überlegt<span className="dots" /></span>
  );

  const active = game.phase === 'bidding' ? game.turn : game.leftoverQueue[0];
  return (
    <div className="game">
      <header className="duo">
        {[ME, AI].map((p) => (
          <div key={p} className={`player ${p === ME ? 'me' : 'ai'}${active === p ? ' onturn' : ''}`}>
            <strong className="pname">{names[p]}</strong>
            <JerseyView j={game.jerseys[p]} team={p === ME ? 'me' : 'ai'} />
            <span key={game.budget[p]} className="wallet">
              <i className="minicoin" aria-hidden="true" />
              {game.budget[p]} €
            </span>
          </div>
        ))}
      </header>

      <div className="roundbar">
        <span className="display">Spiel {game.slotIndex + 1}/{game.slots.length}</span>
        <span className="slotname">{SLOT_LABEL[slot.slot].replace(' (Verein)', '')}</span>
        <span className="pips" aria-hidden="true">
          {game.slots.map((_, i) => (
            <i key={i} className={i < game.slotIndex ? 'done' : i === game.slotIndex ? 'now' : ''} />
          ))}
        </span>
      </div>

      <section className="auction">
        {cand && (
          <div key={cand.id} className="lot">
            <span className="lotlabel">
              {lone ? `Nur ${names[parts[0]]} bietet noch` : `Teil ${game.candIndex + 1} von ${slot.candidates.length}`}
            </span>
            <span className="lotname">
              <CandidateLabel c={cand} />
            </span>
            {!lone && (
              <span key={game.highest} className={`highbid ${game.highBy === null ? '' : game.highBy === ME ? 'me' : 'ai'}`}>
                {game.highBy === null ? 'Noch kein Gebot' : `${game.highest} € von ${names[game.highBy]}`}
              </span>
            )}
          </div>
        )}
        <ul className="candlist">
          {slot.candidates.map((c, i) => {
            const owner = game.ownerOf[c.id];
            const isCur = cand?.id === c.id;
            const done = owner === undefined && (i < game.candIndex || game.phase === 'leftover');
            return (
              <li key={c.id} className={`${isCur ? 'current' : ''} ${owner === ME ? 'me' : owner === AI ? 'ai' : ''}`}>
                <CandidateLabel c={c} />
                <span className="small">
                  {owner !== undefined ? names[owner] : isCur ? 'jetzt' : done ? 'unverkauft' : 'gleich'}
                </span>
              </li>
            );
          })}
        </ul>
      </section>

      <Chat
        messages={messages}
        onSend={onSend}
        placeholder={myLeftover ? 'Nummer des Teils' : 'z. B. Ich biete 5'}
        quick={quick}
      />

      <details className="partsbox">
        <summary>Dein Trikot bisher</summary>
        <PartsList j={game.jerseys[ME]} order={SLOT_ORDER} />
      </details>
    </div>
  );
}
