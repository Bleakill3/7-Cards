import { Check, Copy, Crown, LogOut, Trophy, Volume2, VolumeX } from 'lucide-react';
import { useEffect, useState } from 'react';
import type { RoomState } from '../types/game';
import { PlayingCard } from './PlayingCard';

interface GameTableProps {
  room: RoomState;
  muted: boolean;
  onToggleMute: () => void;
  onLeaveRoom: () => void;
  onStartGame: () => void;
  onR1Call: (category: string) => void;
  onRevealR1: () => void;
  onNextDiscard: (target: 'DISCARD_1' | 'DISCARD_2') => void;
  onSubmitDiscard: (cardIds: string[]) => void;
  onRevealRound: (roundKey: 'R2' | 'R3') => void;
  onNextHand: () => void;
  matchSaved: boolean;
}

const PHASE_LABELS: Record<RoomState['phase'], string> = {
  LOBBY: 'Waiting for Players',
  R1_CALLS: 'Round 1 · 7-Card Declaration',
  R1_SHOWDOWN: 'Round 1 · 7-Card Showdown',
  DISCARD_1: 'Discard 3 for Omaha',
  R2_BOARD: 'Round 2 · Omaha Board',
  R2_SHOWDOWN: 'Round 2 · Omaha Showdown',
  DISCARD_2: "Discard 2 for Texas Hold'em",
  R3_BOARD: "Round 3 · Hold'em Board",
  R3_SHOWDOWN: "Round 3 · Hold'em Showdown",
};

export function GameTable({
  room,
  muted,
  onToggleMute,
  onLeaveRoom,
  onStartGame,
  onR1Call,
  onRevealR1,
  onNextDiscard,
  onSubmitDiscard,
  onRevealRound,
  onNextHand,
  matchSaved,
}: GameTableProps) {
  const [selectedDiscardIds, setSelectedDiscardIds] = useState<string[]>([]);
  const [copied, setCopied] = useState(false);

  const me = room.players.find((p) => p.isMe);
  const opponents = room.players.filter((p) => !p.isMe);

  const requiredDiscardCount =
    room.phase === 'DISCARD_1' ? 3 : room.phase === 'DISCARD_2' ? 2 : 0;

  useEffect(() => {
    setSelectedDiscardIds([]);
  }, [room.phase, room.handNumber]);

  const canSelectDiscard =
    requiredDiscardCount > 0 && Boolean(me) && !me?.discardSubmitted;

  const toggleCardSelection = (cardId: string) => {
    if (!canSelectDiscard) return;
    setSelectedDiscardIds((prev) => {
      if (prev.includes(cardId)) return prev.filter((id) => id !== cardId);
      if (prev.length >= requiredDiscardCount) return prev;
      return [...prev, cardId];
    });
  };

  const handleCopyCode = async () => {
    try {
      await navigator.clipboard.writeText(room.code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const matchOver =
    room.phase === 'R3_SHOWDOWN' && room.matchWinnerNames.length === 1;

  const allDiscarded =
    room.players.length > 0 && room.players.every((p) => p.discardSubmitted);

  return (
    <div className="max-w-[1280px] mx-auto px-4 sm:px-6 py-4 space-y-4">
      {/* Table Telemetry Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-[#131c26] border border-slate-800 rounded-xl px-4 py-3">
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <div className="flex items-center gap-2">
            <span className="text-slate-400">Room</span>
            <span className="font-mono-nums font-bold text-amber-400 tracking-widest text-base">
              {room.code}
            </span>
            <button
              type="button"
              onClick={handleCopyCode}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium transition-colors cursor-pointer whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy Code'}</span>
            </button>
          </div>
          <span className="text-slate-600" aria-hidden="true">·</span>
          <span className="text-slate-200 font-medium">{PHASE_LABELS[room.phase]}</span>
          {room.handNumber > 0 && (
            <>
              <span className="text-slate-600" aria-hidden="true">·</span>
              <span className="text-slate-400 font-mono-nums">
                Hand #{room.handNumber} · Deck {room.deckCount} · Discards {room.discardCount}
              </span>
            </>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-label={muted ? 'Unmute game sounds' : 'Mute game sounds'}
            className="p-2 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-300 transition-colors cursor-pointer"
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={onLeaveRoom}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Leave Table</span>
          </button>
        </div>
      </div>

      {/* Main Felt Arena */}
      <div className="relative rounded-2xl overflow-hidden border border-[#3b2316] bg-[#0b2e22] shadow-2xl">
        <img
          src="/src/assets/images/table_felt_surface_1797506769887.jpg"
          alt="Emerald felt poker table"
          referrerPolicy="no-referrer"
          className="absolute inset-0 w-full h-full object-cover opacity-35 pointer-events-none select-none"
        />
        <div className="absolute inset-0 bg-gradient-to-b from-[#071e16]/80 via-[#0a2b20]/65 to-[#061812]/90 pointer-events-none" />

        <div className="relative z-10 p-4 sm:p-6 space-y-6">
          {/* Opponents Zone */}
          {opponents.length > 0 ? (
            <div
              className={`grid gap-3 ${
                opponents.length === 1
                  ? 'grid-cols-1 max-w-md mx-auto'
                  : opponents.length === 2
                    ? 'grid-cols-1 md:grid-cols-2'
                    : opponents.length === 3
                      ? 'grid-cols-1 sm:grid-cols-3'
                      : 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4'
              }`}
            >
              {opponents.map((op) => (
                <div
                  key={op.id}
                  className={`rounded-xl p-3.5 border transition-colors ${
                    op.isWinner
                      ? 'bg-amber-950/55 border-amber-400/80'
                      : op.isTied
                        ? 'bg-slate-900/75 border-sky-400/60'
                        : 'bg-black/40 border-white/10'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2.5">
                    <div className="min-w-0">
                      <div className="flex items-center gap-1.5">
                        <span className="font-semibold text-sm text-white truncate">
                          {op.name}
                        </span>
                        {op.isHost && (
                          <span className="text-[11px] font-medium text-amber-400 shrink-0">
                            Host
                          </span>
                        )}
                      </div>
                      <div className="text-xs text-slate-300/80 flex items-center gap-1.5 mt-0.5">
                        <span>{op.connected ? 'Connected' : 'Reconnecting'}</span>
                        {op.r1Call ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className="text-amber-300 font-medium">{op.r1Call}</span>
                          </>
                        ) : room.phase === 'R1_CALLS' ? (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={op.hasCalled ? 'text-emerald-400' : 'text-slate-400'}>
                              {op.hasCalled ? 'Call locked' : 'Choosing call'}
                            </span>
                          </>
                        ) : null}
                        {(room.phase === 'DISCARD_1' || room.phase === 'DISCARD_2') && (
                          <>
                            <span aria-hidden="true">·</span>
                            <span className={op.discardSubmitted ? 'text-emerald-400' : 'text-slate-400'}>
                              {op.discardSubmitted ? 'Discarded' : 'Selecting'}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="text-right shrink-0">
                      <div className="font-mono-nums text-sm font-bold text-amber-300">
                        {op.points} / {room.targetPoints}
                      </div>
                      {op.lastStatus && (
                        <div className="text-[11px] font-semibold text-emerald-300">
                          {op.lastStatus}
                        </div>
                      )}
                    </div>
                  </div>

                  {op.cards.length > 0 && (
                    <div className="flex flex-wrap gap-1.5 pt-1">
                      {op.cards.map((card, idx) => (
                        <PlayingCard key={card.id} card={card} size="sm" delayMs={idx * 25} />
                      ))}
                    </div>
                  )}

                  {op.handName && (
                    <p className="mt-2 text-xs font-medium text-amber-200">{op.handName}</p>
                  )}
                </div>
              ))}
            </div>
          ) : (
            <div className="text-center py-6 bg-black/30 border border-white/10 rounded-xl max-w-lg mx-auto px-4">
              <p className="text-sm text-slate-200 font-medium">
                Waiting for at least 1 more player to join room{' '}
                <span className="font-mono-nums font-bold text-amber-400">{room.code}</span>
              </p>
              <p className="text-xs text-slate-400 mt-1">
                Share the 5-character code above with 1 to 4 friends so they can take a seat.
              </p>
            </div>
          )}

          {/* Center Battle Zone: Round Ledger + Community Board + Status Prompt */}
          <div className="max-w-3xl mx-auto space-y-4">
            {room.handNumber > 0 && (
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 bg-black/35 border border-white/10 rounded-xl p-3 text-xs">
                {(['R1', 'R2', 'R3'] as const).map((key, idx) => {
                  const res = room.roundResults[key];
                  const label = idx === 0 ? '1. 7-Card' : idx === 1 ? '2. Omaha' : "3. Hold'em";
                  return (
                    <div key={key} className="flex flex-col gap-0.5 px-2 py-1">
                      <span className="text-slate-400 font-medium">{label}</span>
                      {res ? (
                        <span className={res.isTie ? 'text-sky-300 font-medium' : 'text-amber-300 font-semibold'}>
                          {res.isTie ? `Tie: ${res.winnerNames}` : `${res.winnerNames} (+1)`}
                        </span>
                      ) : (
                        <span className="text-slate-500">Pending</span>
                      )}
                      {res && <span className="text-slate-300 truncate">{res.handName}</span>}
                    </div>
                  );
                })}
              </div>
            )}

            {/* Community Board */}
            {room.board.length > 0 && (
              <div className="bg-black/30 border border-emerald-400/20 rounded-xl p-4 flex flex-col items-center gap-3">
                <div className="text-xs font-semibold tracking-wide text-emerald-200/90">
                  {room.boardType === 'omaha'
                    ? 'Omaha Community Board · Use exact 2 hole + 3 board cards'
                    : "Texas Hold'em Community Board · Best 5 of 7 cards"}
                </div>
                <div className="flex flex-wrap justify-center gap-2 sm:gap-3">
                  {room.board.map((card, idx) => (
                    <PlayingCard key={card.id} card={card} size="lg" delayMs={idx * 45} />
                  ))}
                </div>
              </div>
            )}

            {/* Match Winner Banner */}
            {matchOver && (
              <div className="bg-amber-950/75 border border-amber-400 rounded-xl p-5 text-center space-y-2">
                <div className="inline-flex items-center justify-center gap-2 text-amber-300 font-display text-2xl font-bold">
                  <Trophy className="w-6 h-6" />
                  <span>{room.matchWinnerNames[0]} Wins the Match</span>
                </div>
                <p className="text-sm text-amber-100/90">
                  First to {room.targetPoints} points across {room.handNumber} hands.
                  {room.sweepWinnerName ? ` ${room.sweepWinnerName} scored a 3-round sweep!` : ''}
                </p>
                <p className="text-xs text-emerald-300 font-medium">
                  {matchSaved
                    ? 'Match record and career stats saved to your account.'
                    : 'Syncing match record to your account...'}
                </p>
              </div>
            )}

            {/* Live Table Prompt */}
            <div className="text-center px-4 py-2.5 rounded-lg bg-black/45 border border-white/10">
              <p className="text-sm text-slate-100 font-medium">{room.message}</p>
            </div>
          </div>

          {/* Player Hand & Action Dock */}
          {me && (
            <div className="bg-[#0e1620]/90 border border-slate-700/80 rounded-xl p-4 sm:p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  {me.photoURL ? (
                    <img
                      src={me.photoURL}
                      alt={me.name}
                      referrerPolicy="no-referrer"
                      className="w-9 h-9 rounded-lg object-cover border border-slate-600"
                    />
                  ) : (
                    <div className="w-9 h-9 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-bold text-amber-400">
                      {me.name.slice(0, 1).toUpperCase()}
                    </div>
                  )}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-white">{me.name}</span>
                      {me.isHost && (
                        <span className="inline-flex items-center gap-1 text-xs font-medium text-amber-400">
                          <Crown className="w-3.5 h-3.5" /> Host
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-slate-400 flex flex-wrap items-center gap-2">
                      <span className="font-mono-nums text-amber-300 font-semibold">
                        {me.points} / {room.targetPoints} pts
                      </span>
                      {room.viewerBestCategory && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-emerald-300 font-medium">
                            Best hand: {room.viewerBestCategory}
                          </span>
                        </>
                      )}
                      {me.r1Call && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-200">Your call: {me.r1Call}</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>

                {/* Host & Action Controls */}
                <div className="flex flex-wrap items-center gap-2.5">
                  {room.phase === 'LOBBY' && room.isHost && (
                    <button
                      type="button"
                      disabled={room.players.length < 2}
                      onClick={onStartGame}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {room.players.length < 2 ? 'Need 2+ Players to Start' : 'Deal First Hand'}
                    </button>
                  )}

                  {room.phase === 'R1_CALLS' && room.isHost && (
                    <button
                      type="button"
                      disabled={!room.allCalled}
                      onClick={onRevealR1}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      {room.allCalled ? 'Reveal Round 1 Showdown' : 'Waiting for All Calls'}
                    </button>
                  )}

                  {room.phase === 'R1_SHOWDOWN' && room.isHost && (
                    <button
                      type="button"
                      onClick={() => onNextDiscard('DISCARD_1')}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Start Discard 3 for Omaha
                    </button>
                  )}

                  {canSelectDiscard && (
                    <button
                      type="button"
                      disabled={selectedDiscardIds.length !== requiredDiscardCount}
                      onClick={() => onSubmitDiscard(selectedDiscardIds)}
                      className="px-4 py-2.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer disabled:cursor-not-allowed whitespace-nowrap shrink-0"
                    >
                      Submit {requiredDiscardCount} Discards ({selectedDiscardIds.length}/{requiredDiscardCount})
                    </button>
                  )}

                  {(room.phase === 'DISCARD_1' || room.phase === 'DISCARD_2') &&
                    me.discardSubmitted &&
                    !allDiscarded && (
                      <span className="text-xs font-medium text-emerald-400">
                        Discards locked · Waiting for other players
                      </span>
                    )}

                  {room.phase === 'R2_BOARD' && room.isHost && (
                    <button
                      type="button"
                      onClick={() => onRevealRound('R2')}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Reveal Omaha Showdown
                    </button>
                  )}

                  {room.phase === 'R2_SHOWDOWN' && room.isHost && (
                    <button
                      type="button"
                      onClick={() => onNextDiscard('DISCARD_2')}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Start Discard 2 for Hold&apos;em
                    </button>
                  )}

                  {room.phase === 'R3_BOARD' && room.isHost && (
                    <button
                      type="button"
                      onClick={() => onRevealRound('R3')}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      Reveal Hold&apos;em Showdown
                    </button>
                  )}

                  {room.phase === 'R3_SHOWDOWN' && room.isHost && (
                    <button
                      type="button"
                      onClick={onNextHand}
                      className="px-4 py-2.5 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {matchOver ? 'Start New Match' : 'Deal Next Hand'}
                    </button>
                  )}
                </div>
              </div>

              {/* My Cards */}
              {me.cards.length > 0 && (
                <div className="pt-2">
                  {canSelectDiscard && (
                    <p className="text-xs text-amber-300 font-medium mb-3">
                      Select {requiredDiscardCount} cards from your hand to discard ({selectedDiscardIds.length}/{requiredDiscardCount} selected).
                    </p>
                  )}
                  <div className="flex flex-wrap justify-center sm:justify-start gap-2 sm:gap-3">
                    {me.cards.map((card, idx) => (
                      <PlayingCard
                        key={card.id}
                        card={card}
                        size="lg"
                        selectable={canSelectDiscard}
                        selected={selectedDiscardIds.includes(card.id)}
                        onClick={() => toggleCardSelection(card.id)}
                        delayMs={idx * 30}
                      />
                    ))}
                  </div>
                </div>
              )}

              {/* Round 1 Call Picker */}
              {room.phase === 'R1_CALLS' && (
                <div className="pt-3 border-t border-slate-800 space-y-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-xs font-semibold text-slate-300">
                      Declare your Round 1 Hand Category (hidden until everyone locks in)
                    </span>
                    {me.r1Call && (
                      <span className="text-xs font-medium text-emerald-400">
                        Locked: {me.r1Call}
                      </span>
                    )}
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {room.categories.map((cat) => {
                      const active = me.r1Call === cat;
                      return (
                        <button
                          key={cat}
                          type="button"
                          onClick={() => onR1Call(cat)}
                          className={`px-3 py-2 rounded-lg text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap truncate border ${
                            active
                              ? 'bg-amber-500 text-slate-950 border-amber-400'
                              : 'bg-slate-800/80 hover:bg-slate-700 text-slate-200 border-slate-700'
                          }`}
                        >
                          {cat}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
