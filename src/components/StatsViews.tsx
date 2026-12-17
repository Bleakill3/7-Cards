import { Trash2, Trophy } from 'lucide-react';
import type { MatchRecord, PlayerStats } from '../types/game';

interface LeaderboardViewProps {
  entries: PlayerStats[];
  loading: boolean;
  currentUid: string;
}

export function LeaderboardView({ entries, loading, currentUid }: LeaderboardViewProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Player Leaderboard
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Career standings ranked by matches won and total points scored.
        </p>
      </div>

      {loading ? (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
          Loading standings...
        </div>
      ) : entries.length === 0 ? (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
          No completed matches recorded yet. Finish a match to 11 points to appear on the board.
        </div>
      ) : (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3.5 px-4 font-medium">Rank</th>
                  <th className="py-3.5 px-4 font-medium">Player</th>
                  <th className="py-3.5 px-4 font-medium text-right">Matches Won</th>
                  <th className="py-3.5 px-4 font-medium text-right">Played</th>
                  <th className="py-3.5 px-4 font-medium text-right">Sweeps</th>
                  <th className="py-3.5 px-4 font-medium text-right">Total Points</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {entries.map((row, idx) => {
                  const isMe = row.uid === currentUid;
                  return (
                    <tr key={row.uid} className={isMe ? 'bg-amber-500/5' : ''}>
                      <td className="py-3.5 px-4 font-mono-nums text-slate-400">
                        {idx === 0 ? (
                          <span className="inline-flex items-center gap-1 text-amber-400 font-semibold">
                            <Trophy className="w-3.5 h-3.5" /> 1
                          </span>
                        ) : (
                          idx + 1
                        )}
                      </td>
                      <td className="py-3.5 px-4 font-medium text-white">
                        {row.displayName}
                        {isMe && (
                          <span className="ml-2 text-xs text-amber-400 font-normal">(You)</span>
                        )}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-nums font-semibold text-amber-300">
                        {row.matchesWon}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-nums text-slate-300">
                        {row.matchesPlayed}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-nums text-emerald-400">
                        {row.sweeps}
                      </td>
                      <td className="py-3.5 px-4 text-right font-mono-nums text-slate-200">
                        {row.totalPoints}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

interface HistoryViewProps {
  records: MatchRecord[];
  loading: boolean;
  onDelete: (id: string) => void;
}

export function HistoryView({ records, loading, onDelete }: HistoryViewProps) {
  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
          Match History
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          Private ledger of your completed Seven Cards matches.
        </p>
      </div>

      {loading ? (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
          Loading match records...
        </div>
      ) : records.length === 0 ? (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl p-8 text-center text-sm text-slate-400">
          You haven&apos;t completed any matches yet. Create or join a room to play to 11 points.
        </div>
      ) : (
        <div className="bg-[#131c26] border border-slate-800 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-slate-800 text-xs text-slate-400">
                  <th className="py-3.5 px-4 font-medium">Room</th>
                  <th className="py-3.5 px-4 font-medium">Result</th>
                  <th className="py-3.5 px-4 font-medium">Winner</th>
                  <th className="py-3.5 px-4 font-medium text-right">My Points</th>
                  <th className="py-3.5 px-4 font-medium text-right">Table</th>
                  <th className="py-3.5 px-4 font-medium text-right">Date</th>
                  <th className="py-3.5 px-4 font-medium text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {records.map((rec) => (
                  <tr key={rec.id}>
                    <td className="py-3.5 px-4 font-mono-nums text-amber-300 font-semibold">
                      {rec.roomCode}
                    </td>
                    <td className="py-3.5 px-4">
                      <span className={rec.wonMatch ? 'text-emerald-400 font-semibold' : 'text-slate-300'}>
                        {rec.wonMatch ? 'Victory' : 'Completed'}
                      </span>
                      {rec.swept && (
                        <span className="text-xs text-amber-400 ml-2">· Sweep</span>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-slate-200">{rec.winnerName}</td>
                    <td className="py-3.5 px-4 text-right font-mono-nums text-white font-semibold">
                      {rec.myPoints}
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-nums text-slate-400">
                      {rec.playerCount}p · {rec.handCount}h
                    </td>
                    <td className="py-3.5 px-4 text-right font-mono-nums text-xs text-slate-400">
                      {new Date(rec.createdAtMs).toLocaleDateString()}
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => onDelete(rec.id)}
                        aria-label="Delete match record"
                        className="p-1.5 rounded-md text-slate-400 hover:text-rose-400 hover:bg-slate-800 transition-colors cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

export function RulesView() {
  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-8 space-y-6">
      <div>
        <h2 className="font-display text-2xl sm:text-3xl font-bold text-white">
          How Seven Cards Works
        </h2>
        <p className="text-sm text-slate-400 mt-1">
          A pure skill three-stage poker match with zero betting and first-to-11 point scoring.
        </p>
      </div>

      <div className="bg-[#131c26] border border-slate-800 rounded-xl divide-y divide-slate-800">
        <div className="p-5 space-y-1.5">
          <h3 className="text-base font-semibold text-amber-300">
            01. Round 1 — 7-Card Declaration
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            Every player receives 7 hole cards and secretly selects their hand category (High Card through Royal Flush). Declarations stay hidden until all players lock in. At showdown, only winning cards are revealed; losing hands stay hidden.
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <h3 className="text-base font-semibold text-amber-300">
            02. Round 2 — Discard 3 to Omaha
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            Discard 3 cards from your 7-card hand, leaving 4 hole cards. Once all players submit, a 5-card Omaha board deals. Your hand is evaluated using exact Omaha rules: 2 hole cards + 3 board cards.
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <h3 className="text-base font-semibold text-amber-300">
            03. Round 3 — Discard 2 to Texas Hold&apos;em
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            Discard 2 more cards, leaving 2 hole cards. A fresh 5-card Texas Hold&apos;em community board deals, and the best 5-card hand out of 7 wins the round.
          </p>
        </div>
        <div className="p-5 space-y-1.5">
          <h3 className="text-base font-semibold text-amber-300">
            04. Scoring &amp; Sweep Bonus
          </h3>
          <p className="text-sm text-slate-300 leading-relaxed">
            Each solo round win awards +1 point. Ties award 0 points. If one player wins all 3 rounds in a single hand, they earn a +1 Sweep Bonus for 4 points total. First player to 11 points as sole leader after Round 3 wins the match.
          </p>
        </div>
      </div>
    </div>
  );
}
