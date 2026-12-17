import { onAuthStateChanged, type User } from 'firebase/auth';
import { LogOut, Plus, ShieldCheck, Users } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { io, type Socket } from 'socket.io-client';
import { GameTable } from './components/GameTable';
import { HistoryView, LeaderboardView, RulesView } from './components/StatsViews';
import {
  auth,
  deleteMatchRecord,
  fetchLeaderboard,
  fetchMatchHistory,
  recordCompletedMatch,
  signInWithGoogle,
  signOutUser,
  syncUserProfileAndStats,
  updatePlayerDisplayName,
} from './lib/firebase';
import { soundFx } from './lib/sound';
import type { MatchRecord, PlayerStats, RoomState, UserProfile } from './types/game';

type ActiveTab = 'lobby' | 'leaderboard' | 'history' | 'rules';

export default function App() {
  const [authReady, setAuthReady] = useState(false);
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [myStats, setMyStats] = useState<PlayerStats | null>(null);
  const [authBusy, setAuthBusy] = useState(false);
  const [authError, setAuthError] = useState('');

  const [activeTab, setActiveTab] = useState<ActiveTab>('lobby');
  const [aliasInput, setAliasInput] = useState('');
  const [aliasSavedNotice, setAliasSavedNotice] = useState('');
  const [joinCode, setJoinCode] = useState('');
  const [roomError, setRoomError] = useState('');
  const [roomBusy, setRoomBusy] = useState(false);

  const [roomState, setRoomState] = useState<RoomState | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);
  const [muted, setMuted] = useState(() => soundFx.isMuted());

  const [leaderboard, setLeaderboard] = useState<PlayerStats[]>([]);
  const [leaderboardLoading, setLeaderboardLoading] = useState(false);
  const [history, setHistory] = useState<MatchRecord[]>([]);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [savedMatchId, setSavedMatchId] = useState<string | null>(null);

  const socketRef = useRef<Socket | null>(null);
  const prevPhaseRef = useRef<string | null>(null);

  useEffect(() => {
    const unsub = onAuthStateChanged(auth, async (user) => {
      setFirebaseUser(user);
      if (user) {
        try {
          const { profile: p, stats: s } = await syncUserProfileAndStats(user);
          setProfile(p);
          setMyStats(s);
          setAliasInput(p.displayName);
          setAuthError('');
        } catch (err) {
          console.error(err);
          setAuthError('Unable to load your player profile. Please try again.');
        }
      } else {
        setProfile(null);
        setMyStats(null);
        setRoomState(null);
        setLeaderboard([]);
        setHistory([]);
      }
      setAuthReady(true);
    });
    return unsub;
  }, []);

  useEffect(() => {
    if (!authReady || !firebaseUser) {
      if (socketRef.current) {
        socketRef.current.disconnect();
        socketRef.current = null;
      }
      setSocketConnected(false);
      return;
    }

    let cancelled = false;
    let activeSocket: Socket | null = null;

    async function connectSocket(user: User) {
      try {
        const token = await user.getIdToken();
        if (cancelled) return;
        const sock = io({
          auth: { token },
          transports: ['websocket', 'polling'],
        });
        activeSocket = sock;
        socketRef.current = sock;

        sock.on('connect', () => {
          setSocketConnected(true);
          setRoomError('');
        });

        sock.on('disconnect', () => {
          setSocketConnected(false);
        });

        sock.on('connect_error', async (err) => {
          setSocketConnected(false);
          if (err.message.includes('token') || err.message.includes('Authentication')) {
            try {
              const freshToken = await user.getIdToken(true);
              sock.auth = { token: freshToken };
            } catch {
              // Ignore token refresh errors
            }
          }
        });

        sock.on('room:state', (nextState: RoomState) => {
          const prevPhase = prevPhaseRef.current;
          prevPhaseRef.current = nextState.phase;
          if (prevPhase !== nextState.phase) {
            if (nextState.phase.endsWith('_SHOWDOWN')) {
              const me = nextState.players.find((p) => p.isMe);
              if (me?.isWinner) soundFx.playShowdownWin();
            } else if (nextState.phase === 'R1_CALLS' || nextState.phase.endsWith('_BOARD')) {
              soundFx.playDeal();
            }
          }
          setRoomState(nextState);
        });

        sock.on('room:left', () => {
          prevPhaseRef.current = null;
          setRoomState(null);
          setSavedMatchId(null);
        });
      } catch {
        setRoomError('Failed to establish authenticated game connection.');
      }
    }

    connectSocket(firebaseUser);

    return () => {
      cancelled = true;
      if (activeSocket) {
        activeSocket.disconnect();
        if (socketRef.current === activeSocket) socketRef.current = null;
      }
    };
  }, [authReady, firebaseUser]);

  // Persist completed match automatically once per matchId
  useEffect(() => {
    if (!firebaseUser || !profile || !roomState?.matchSummary) return;
    const summary = roomState.matchSummary;
    if (savedMatchId === summary.matchId) return;

    let cancelled = false;
    recordCompletedMatch(firebaseUser.uid, profile.displayName, summary)
      .then((updatedStats) => {
        if (cancelled) return;
        setSavedMatchId(summary.matchId);
        if (updatedStats) setMyStats(updatedStats);
      })
      .catch((err) => {
        console.error('Match recording error:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [firebaseUser, profile, roomState?.matchSummary, savedMatchId]);

  const loadLeaderboard = useCallback(async () => {
    if (!firebaseUser) return;
    setLeaderboardLoading(true);
    try {
      const list = await fetchLeaderboard();
      setLeaderboard(list);
    } finally {
      setLeaderboardLoading(false);
    }
  }, [firebaseUser]);

  const loadHistory = useCallback(async () => {
    if (!firebaseUser) return;
    setHistoryLoading(true);
    try {
      const list = await fetchMatchHistory(firebaseUser.uid);
      setHistory(list);
    } finally {
      setHistoryLoading(false);
    }
  }, [firebaseUser]);

  useEffect(() => {
    if (!firebaseUser) return;
    if (activeTab === 'leaderboard') loadLeaderboard();
    else if (activeTab === 'history') loadHistory();
  }, [activeTab, firebaseUser, loadLeaderboard, loadHistory]);

  const handleGoogleSignIn = async () => {
    setAuthBusy(true);
    setAuthError('');
    try {
      await signInWithGoogle();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Sign-in cancelled or failed.';
      setAuthError(message);
    } finally {
      setAuthBusy(false);
    }
  };

  const handleSignOut = async () => {
    if (socketRef.current && roomState) {
      socketRef.current.emit('room:leave');
    }
    await signOutUser();
  };

  const handleSaveAlias = async () => {
    if (!firebaseUser || !aliasInput.trim()) return;
    const saved = await updatePlayerDisplayName(firebaseUser.uid, aliasInput);
    setAliasInput(saved);
    setProfile((prev) => (prev ? { ...prev, displayName: saved } : prev));
    setMyStats((prev) => (prev ? { ...prev, displayName: saved } : prev));
    setAliasSavedNotice('Saved');
    setTimeout(() => setAliasSavedNotice(''), 2000);
  };

  const handleCreateRoom = () => {
    if (!socketRef.current || !socketConnected) {
      setRoomError('Connecting to game server...');
      return;
    }
    setRoomBusy(true);
    setRoomError('');
    const display = aliasInput.trim() || profile?.displayName || 'Player';
    socketRef.current.emit('room:create', { name: display }, (res: { ok: boolean; error?: string }) => {
      setRoomBusy(false);
      if (!res?.ok) {
        setRoomError(res?.error || 'Could not create room.');
      } else {
        setSavedMatchId(null);
        setActiveTab('lobby');
      }
    });
  };

  const handleJoinRoom = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = joinCode.trim().toUpperCase();
    if (cleaned.length !== 5) {
      setRoomError('Enter a 5-character room code.');
      return;
    }
    if (!socketRef.current || !socketConnected) {
      setRoomError('Connecting to game server...');
      return;
    }
    setRoomBusy(true);
    setRoomError('');
    const display = aliasInput.trim() || profile?.displayName || 'Player';
    socketRef.current.emit(
      'room:join',
      { code: cleaned, name: display },
      (res: { ok: boolean; error?: string }) => {
        setRoomBusy(false);
        if (!res?.ok) {
          setRoomError(res?.error || 'Could not join room.');
        } else {
          setSavedMatchId(null);
          setActiveTab('lobby');
        }
      },
    );
  };

  const handleDeleteRecord = async (id: string) => {
    await deleteMatchRecord(id);
    setHistory((prev) => prev.filter((item) => item.id !== id));
  };

  const toggleMute = () => {
    const next = !muted;
    soundFx.setMuted(next);
    setMuted(next);
  };

  return (
    <div className="min-h-screen bg-[#0b1117] text-slate-100 flex flex-col">
      {/* 3-Zone Top Navigation Bar */}
      <header className="border-b border-slate-800/80 bg-[#0b1117]/95 backdrop-blur sticky top-0 z-30">
        <div className="max-w-[1280px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-8">
          <button
            type="button"
            onClick={() => setActiveTab('lobby')}
            className="font-display text-xl font-bold tracking-tight text-white whitespace-nowrap shrink-0 cursor-pointer"
          >
            Seven Cards
          </button>

          {firebaseUser ? (
            <nav className="flex items-center gap-5 sm:gap-7 text-sm font-medium text-slate-400 overflow-x-auto">
              <button
                type="button"
                onClick={() => setActiveTab('lobby')}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                  activeTab === 'lobby'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'hover:text-white'
                }`}
              >
                {roomState ? 'Active Table' : 'Lobby'}
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('leaderboard')}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                  activeTab === 'leaderboard'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'hover:text-white'
                }`}
              >
                Leaderboard
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('history')}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                  activeTab === 'history'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'hover:text-white'
                }`}
              >
                History
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('rules')}
                className={`whitespace-nowrap shrink-0 transition-colors cursor-pointer py-1 ${
                  activeTab === 'rules'
                    ? 'text-amber-400 border-b-2 border-amber-400'
                    : 'hover:text-white'
                }`}
              >
                Rules
              </button>
            </nav>
          ) : (
            <div className="hidden md:flex items-center gap-6 text-sm text-slate-400">
              <span className="whitespace-nowrap shrink-0">7-Card Declaration</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap shrink-0">Omaha</span>
              <span aria-hidden="true">·</span>
              <span className="whitespace-nowrap shrink-0">Texas Hold&apos;em</span>
            </div>
          )}

          <div className="shrink-0">
            {!authReady ? (
              <span className="text-xs text-slate-400">Loading...</span>
            ) : firebaseUser ? (
              <button
                type="button"
                onClick={handleSignOut}
                className="inline-flex items-center gap-2 px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Sign Out</span>
              </button>
            ) : (
              <button
                type="button"
                disabled={authBusy}
                onClick={handleGoogleSignIn}
                className="px-4 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
              >
                {authBusy ? 'Signing In...' : 'Sign In'}
              </button>
            )}
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1">
        {!authReady ? (
          <div className="max-w-md mx-auto px-6 py-24 text-center text-sm text-slate-400">
            Initializing authenticated card room...
          </div>
        ) : !firebaseUser ? (
          /* Unauthenticated Welcome & Sign-In Screen */
          <section className="max-w-[1200px] mx-auto px-4 sm:px-6 py-10 sm:py-16">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-stretch">
              <div className="lg:col-span-7 relative rounded-2xl overflow-hidden border border-[#3b2316] min-h-[360px] flex flex-col justify-end p-6 sm:p-10 bg-[#0b2e22]">
                <img
                  src="/src/assets/images/table_felt_surface_1797506769887.jpg"
                  alt="Seven Cards poker table"
                  referrerPolicy="no-referrer"
                  className="absolute inset-0 w-full h-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#081016] via-[#081016]/70 to-transparent" />
                <div className="relative z-10 space-y-4 max-w-xl">
                  <p className="text-xs font-medium text-amber-300 tracking-wide">
                    2–5 Players · Zero Betting · First to 11 Points
                  </p>
                  <h1 className="font-display text-3xl sm:text-5xl font-bold text-white leading-tight [text-wrap:balance]">
                    Three poker rounds from one seven-card deal.
                  </h1>
                  <p className="text-sm sm:text-base text-slate-200 leading-relaxed">
                    Declare your 7-card hand, discard down to Omaha, and battle on a fresh Texas Hold&apos;em board. Server-authoritative hidden hands keep every showdown sharp.
                  </p>
                </div>
              </div>

              <div className="lg:col-span-5 bg-[#131c26] border border-slate-800 rounded-2xl p-6 sm:p-8 flex flex-col justify-between space-y-6">
                <div className="space-y-4">
                  <div className="inline-flex items-center gap-2 text-xs font-medium text-emerald-400">
                    <ShieldCheck className="w-4 h-4" />
                    <span>Verified Account Session</span>
                  </div>
                  <h2 className="font-display text-2xl font-bold text-white">
                    Sign in to enter the table
                  </h2>
                  <p className="text-sm text-slate-300 leading-relaxed">
                    Authenticate with your Google account to host private 5-character rooms, reclaim your seat on refresh, and track your career match history and leaderboard standing.
                  </p>

                  {authError && (
                    <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                      {authError}
                    </div>
                  )}

                  <button
                    type="button"
                    disabled={authBusy}
                    onClick={handleGoogleSignIn}
                    className="w-full py-3 px-5 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-60 text-slate-950 font-semibold text-sm transition-colors cursor-pointer flex items-center justify-center gap-2.5"
                  >
                    <span>{authBusy ? 'Connecting to Google...' : 'Continue with Google'}</span>
                  </button>
                </div>

                <div className="pt-5 border-t border-slate-800 space-y-2.5 text-xs text-slate-400">
                  <div className="flex justify-between">
                    <span>Round 1</span>
                    <span className="text-slate-200">7-Card Hidden Declaration</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Round 2</span>
                    <span className="text-slate-200">Discard 3 → Omaha (2+3)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Round 3</span>
                    <span className="text-slate-200">Discard 2 → Hold&apos;em (5 of 7)</span>
                  </div>
                  <div className="flex justify-between">
                    <span>Sweep Bonus</span>
                    <span className="text-amber-300 font-medium">Win all 3 rounds = 4 pts</span>
                  </div>
                </div>
              </div>
            </div>
          </section>
        ) : activeTab === 'leaderboard' ? (
          <LeaderboardView
            entries={leaderboard}
            loading={leaderboardLoading}
            currentUid={firebaseUser.uid}
          />
        ) : activeTab === 'history' ? (
          <HistoryView
            records={history}
            loading={historyLoading}
            onDelete={handleDeleteRecord}
          />
        ) : activeTab === 'rules' ? (
          <RulesView />
        ) : roomState ? (
          <GameTable
            room={roomState}
            muted={muted}
            onToggleMute={toggleMute}
            onLeaveRoom={() => socketRef.current?.emit('room:leave')}
            onStartGame={() => socketRef.current?.emit('game:start')}
            onR1Call={(category) => {
              soundFx.playLockIn();
              socketRef.current?.emit('game:r1_call', { category });
            }}
            onRevealR1={() => socketRef.current?.emit('game:reveal_r1')}
            onNextDiscard={(target) => socketRef.current?.emit('game:next_discard', { target })}
            onSubmitDiscard={(cardIds) => {
              soundFx.playLockIn();
              socketRef.current?.emit('game:discard', { cardIds });
            }}
            onRevealRound={(roundKey) => socketRef.current?.emit('game:reveal_round', { roundKey })}
            onNextHand={() => socketRef.current?.emit('game:next_hand')}
            matchSaved={savedMatchId === roomState.matchSummary?.matchId}
          />
        ) : (
          /* Authenticated Lobby */
          <section className="max-w-[1160px] mx-auto px-4 sm:px-6 py-8 sm:py-12">
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Primary Focal Card: Host or Join Room */}
              <div className="lg:col-span-7 bg-[#131c26] border border-slate-800 rounded-2xl p-6 sm:p-8 space-y-6">
                <div className="space-y-1.5">
                  <p className="text-xs font-medium text-slate-400">
                    Signed in as {profile?.email} · {socketConnected ? 'Game Server Ready' : 'Connecting...'}
                  </p>
                  <h1 className="font-display text-3xl font-bold text-white">
                    Play Seven Cards
                  </h1>
                </div>

                {/* Table Alias */}
                <div className="space-y-2">
                  <label htmlFor="table-alias" className="block text-xs font-medium text-slate-300">
                    Table Display Name
                  </label>
                  <div className="flex items-center gap-2.5">
                    <input
                      id="table-alias"
                      type="text"
                      maxLength={24}
                      value={aliasInput}
                      onChange={(e) => setAliasInput(e.target.value)}
                      placeholder="Your name at the table"
                      className="flex-1 bg-[#0b1117] border border-slate-700 rounded-lg px-3.5 py-2.5 text-sm text-white placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                    />
                    <button
                      type="button"
                      onClick={handleSaveAlias}
                      className="px-4 py-2.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0"
                    >
                      {aliasSavedNotice || 'Update Name'}
                    </button>
                  </div>
                </div>

                {roomError && (
                  <div className="p-3 rounded-lg bg-rose-950/60 border border-rose-500/40 text-xs text-rose-200">
                    {roomError}
                  </div>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                  <div className="bg-[#0e1620] border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4">
                    <div className="space-y-1">
                      <h2 className="text-base font-semibold text-white">Host Private Room</h2>
                      <p className="text-xs text-slate-400 leading-relaxed">
                        Generate a 5-character code and invite up to 4 friends.
                      </p>
                    </div>
                    <button
                      type="button"
                      disabled={roomBusy || !socketConnected}
                      onClick={handleCreateRoom}
                      className="w-full py-2.5 px-4 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Plus className="w-4 h-4" />
                      <span>Create Room</span>
                    </button>
                  </div>

                  <form
                    onSubmit={handleJoinRoom}
                    className="bg-[#0e1620] border border-slate-800 rounded-xl p-5 flex flex-col justify-between space-y-4"
                  >
                    <div className="space-y-2">
                      <h2 className="text-base font-semibold text-white">Join Room</h2>
                      <input
                        type="text"
                        maxLength={5}
                        value={joinCode}
                        onChange={(e) => setJoinCode(e.target.value.toUpperCase().replace(/[^A-Z0-9]/g, ''))}
                        placeholder="5-CHAR CODE"
                        aria-label="Room Code"
                        className="w-full bg-[#0b1117] border border-slate-700 rounded-lg px-3.5 py-2 text-sm font-mono-nums tracking-widest uppercase text-amber-300 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                      />
                    </div>
                    <button
                      type="submit"
                      disabled={roomBusy || !socketConnected || joinCode.trim().length !== 5}
                      className="w-full py-2.5 px-4 rounded-lg bg-emerald-500 hover:bg-emerald-400 disabled:bg-slate-700 disabled:text-slate-400 text-slate-950 font-semibold text-sm transition-colors cursor-pointer inline-flex items-center justify-center gap-2 whitespace-nowrap"
                    >
                      <Users className="w-4 h-4" />
                      <span>Join Table</span>
                    </button>
                  </form>
                </div>
              </div>

              {/* Career Summary Panel */}
              <div className="lg:col-span-5 space-y-5">
                <div className="bg-[#131c26] border border-slate-800 rounded-2xl p-6 space-y-5">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-xl font-bold text-white">Career Record</h2>
                    <span className="text-xs text-slate-400">{profile?.displayName}</span>
                  </div>

                  <div className="grid grid-cols-2 gap-4">
                    <div className="bg-[#0e1620] border border-slate-800/80 rounded-xl p-4">
                      <div className="text-xs text-slate-400">Matches Won</div>
                      <div className="font-mono-nums text-2xl font-bold text-amber-400 mt-1">
                        {myStats?.matchesWon ?? 0}
                      </div>
                    </div>
                    <div className="bg-[#0e1620] border border-slate-800/80 rounded-xl p-4">
                      <div className="text-xs text-slate-400">Matches Played</div>
                      <div className="font-mono-nums text-2xl font-bold text-white mt-1">
                        {myStats?.matchesPlayed ?? 0}
                      </div>
                    </div>
                    <div className="bg-[#0e1620] border border-slate-800/80 rounded-xl p-4">
                      <div className="text-xs text-slate-400">3-Round Sweeps</div>
                      <div className="font-mono-nums text-2xl font-bold text-emerald-400 mt-1">
                        {myStats?.sweeps ?? 0}
                      </div>
                    </div>
                    <div className="bg-[#0e1620] border border-slate-800/80 rounded-xl p-4">
                      <div className="text-xs text-slate-400">Total Points</div>
                      <div className="font-mono-nums text-2xl font-bold text-slate-100 mt-1">
                        {myStats?.totalPoints ?? 0}
                      </div>
                    </div>
                  </div>
                </div>

                <div className="bg-[#131c26] border border-slate-800 rounded-2xl p-6 space-y-2.5 text-xs text-slate-300 leading-relaxed">
                  <h3 className="text-sm font-semibold text-white">Table Scoring Summary</h3>
                  <p>1. Round 1 (7-Card): Call your hand category. Calls remain hidden until everyone locks in.</p>
                  <p>2. Discard 3 → Omaha: Must use exact 2 hole cards + 3 board cards.</p>
                  <p>3. Discard 2 → Hold&apos;em: Fresh 5-card board. Best 5 of 7 wins.</p>
                  <p className="text-amber-300 font-medium">
                    +1 pt per solo win · Tie = 0 pts · Win all 3 rounds = 4 pts · First to 11 wins!
                  </p>
                </div>
              </div>
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
