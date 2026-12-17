import 'dotenv/config';
import crypto from 'crypto';
import fs from 'fs';
import http from 'http';
import path from 'path';
import cors from 'cors';
import express from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth } from 'firebase-admin/auth';
import { Server } from 'socket.io';
import type { Socket } from 'socket.io';
import {
  HAND_CATEGORIES,
  bestHandFromPool,
  bestOmahaHand,
  compareScore,
  createDeck,
  handCategoryName,
  type Card,
  type HandEvalResult,
} from './server/pokerEngine.ts';
import type { GamePhase, MatchSummary, RoomState, RoundResultSummary } from './src/types/game.ts';

interface VerifiedUser {
  uid: string;
  email: string;
  name: string;
  photoURL: string;
}

interface RoomPlayer {
  id: string;
  socketId: string | null;
  name: string;
  photoURL: string;
  connected: boolean;
  points: number;
  roundsWonMatch: number;
  sweepsMatch: number;
  hand: Card[];
  r1Call: string;
  discardSubmitted: boolean;
  evalResult: HandEvalResult | null;
  lastStatus: string;
}

interface Room {
  code: string;
  matchId: string;
  hostId: string;
  phase: GamePhase;
  handNumber: number;
  deck: Card[];
  discardPile: Card[];
  board: Card[];
  boardType: '' | 'omaha' | 'holdem';
  roundResults: {
    R1: RoundResultSummary | null;
    R2: RoundResultSummary | null;
    R3: RoundResultSummary | null;
  };
  handRoundWinners: {
    R1: string | null;
    R2: string | null;
    R3: string | null;
  };
  sweepWinnerId: string | null;
  winningCardIds: Set<string>;
  winnerIds: Set<string>;
  tiedIds: Set<string>;
  matchWinners: string[];
  message: string;
  players: RoomPlayer[];
}

const PORT = Number(process.env.PORT) || 3000;
const TARGET_POINTS = 11;
const MAX_PLAYERS = 5;

const firebaseConfigPath = path.resolve(process.cwd(), 'firebase-applet-config.json');
if (!fs.existsSync(firebaseConfigPath)) {
  throw new Error('Missing firebase-applet-config.json. Provision Firebase before starting the server.');
}
const firebaseConfig = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf8')) as { projectId?: string };
if (!firebaseConfig.projectId || firebaseConfig.projectId === 'remixed-project-id') {
  throw new Error('Invalid Firebase projectId in firebase-applet-config.json.');
}

const adminApp = getApps().length ? getApp() : initializeApp({ projectId: firebaseConfig.projectId });
const adminAuth = getAuth(adminApp);

const allowedOrigins = new Set<string>();
if (process.env.APP_URL) {
  try {
    allowedOrigins.add(new URL(process.env.APP_URL).origin);
  } catch {
    // Ignore malformed APP_URL
  }
}

function isOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  if (allowedOrigins.has(origin)) return true;
  if (origin.startsWith('http://localhost:') || origin.startsWith('http://127.0.0.1:')) return true;
  if (origin.startsWith('https://ais-dev-') || origin.startsWith('https://ais-pre-')) return true;
  return false;
}

const app = express();
app.set('trust proxy', 1);
app.use(express.json());
app.use(
  cors({
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) callback(null, true);
      else callback(new Error('Origin not allowed by CORS'));
    },
    credentials: true,
  }),
);

const rooms = new Map<string, Room>();

app.get('/api/health', (_req, res) => {
  res.json({ ok: true, rooms: rooms.size });
});

app.get('/api/me', async (req, res) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Missing Authorization Bearer token' });
    return;
  }
  const token = authHeader.slice(7).trim();
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      res.status(403).json({ error: 'Verified email required' });
      return;
    }
    res.json({
      uid: decoded.uid,
      email: decoded.email || '',
      name: decoded.name || 'Player',
      photoURL: decoded.picture || '',
    });
  } catch {
    res.status(401).json({ error: 'Invalid or expired authentication token' });
  }
});

const httpServer = http.createServer(app);
const io = new Server(httpServer, {
  cors: {
    origin: (origin, callback) => {
      if (isOriginAllowed(origin)) callback(null, true);
      else callback(new Error('Origin not allowed by CORS'));
    },
    methods: ['GET', 'POST'],
    credentials: true,
  },
});

io.use(async (socket, next) => {
  const token = socket.handshake.auth?.token;
  if (typeof token !== 'string' || !token) {
    next(new Error('Authentication required'));
    return;
  }
  try {
    const decoded = await adminAuth.verifyIdToken(token);
    if (!decoded.email_verified) {
      next(new Error('Verified email required'));
      return;
    }
    const user: VerifiedUser = {
      uid: decoded.uid,
      email: decoded.email || '',
      name: typeof decoded.name === 'string' && decoded.name.trim() ? decoded.name.trim().slice(0, 24) : 'Player',
      photoURL: typeof decoded.picture === 'string' ? decoded.picture.slice(0, 500) : '',
    };
    socket.data.user = user;
    next();
  } catch {
    next(new Error('Invalid authentication token'));
  }
});

function makeRoomCode(): string {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[crypto.randomInt(0, chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function makeMatchId(): string {
  return `m_${Date.now().toString(36)}_${crypto.randomBytes(4).toString('hex')}`;
}

function cleanName(raw: unknown, fallback = 'Player'): string {
  const s = typeof raw === 'string' ? raw.trim().slice(0, 24) : '';
  return s || fallback;
}

function sanitizeCardIds(ids: unknown, hand: Card[]): string[] {
  if (!Array.isArray(ids)) return [];
  const validSet = new Set(hand.map((c) => c.id));
  const out: string[] = [];
  for (const id of ids) {
    if (typeof id === 'string' && validSet.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function startNewHand(room: Room): void {
  room.handNumber += 1;
  room.deck = createDeck();
  room.discardPile = [];
  room.board = [];
  room.boardType = '';
  room.roundResults = { R1: null, R2: null, R3: null };
  room.handRoundWinners = { R1: null, R2: null, R3: null };
  room.sweepWinnerId = null;
  room.winningCardIds = new Set();
  room.winnerIds = new Set();
  room.tiedIds = new Set();
  room.matchWinners = [];

  for (const p of room.players) {
    p.hand = [];
    p.r1Call = '';
    p.discardSubmitted = false;
    p.evalResult = null;
    p.lastStatus = '';
  }

  for (let r = 0; r < 7; r++) {
    for (const p of room.players) {
      const card = room.deck.pop();
      if (card) p.hand.push(card);
    }
  }
  for (const p of room.players) {
    p.hand.sort((a, b) => b.rank - a.rank || a.suit.localeCompare(b.suit));
  }

  room.phase = 'R1_CALLS';
  room.message = `Hand #${room.handNumber}: Pick your Round 1 hand call. Other players' calls stay hidden until everyone picks!`;
  broadcastRoom(room);
}

function runShowdown(room: Room, roundKey: 'R1' | 'R2' | 'R3'): void {
  room.phase = `${roundKey}_SHOWDOWN`;
  room.winningCardIds = new Set();
  room.winnerIds = new Set();
  room.tiedIds = new Set();

  for (const p of room.players) {
    p.evalResult =
      roundKey === 'R1'
        ? bestHandFromPool(p.hand)
        : roundKey === 'R2'
          ? bestOmahaHand(p.hand, room.board)
          : bestHandFromPool([...p.hand, ...room.board]);
  }

  let bestScore: number[] | null = null;
  let top: RoomPlayer[] = [];
  for (const p of room.players) {
    if (!p.evalResult) continue;
    if (!bestScore || compareScore(p.evalResult.score, bestScore) > 0) {
      bestScore = p.evalResult.score;
      top = [p];
    } else if (compareScore(p.evalResult.score, bestScore) === 0) {
      top.push(p);
    }
  }

  const roundTitle = roundKey === 'R1' ? '7-Card' : roundKey === 'R2' ? 'Omaha' : "Hold'em";

  if (top.length > 1) {
    const names = top.map((p) => p.name).join(' & ');
    top.forEach((p) => {
      room.tiedIds.add(p.id);
      p.lastStatus = 'Tie · 0 pts';
    });
    room.handRoundWinners[roundKey] = null;
    room.roundResults[roundKey] = {
      roundTitle,
      isTie: true,
      winnerNames: names,
      handName: top[0].evalResult?.name || 'Tie',
    };
    room.message = `Tie in ${roundTitle}! ${names} both have ${top[0].evalResult?.name || 'the same hand'} — no point awarded.`;
  } else if (top.length === 1 && top[0].evalResult) {
    const w = top[0];
    const evalResult = top[0].evalResult;
    w.points += 1;
    w.roundsWonMatch += 1;
    w.lastStatus = '+1 pt';
    room.winnerIds.add(w.id);
    evalResult.cards.forEach((c) => room.winningCardIds.add(c.id));
    room.handRoundWinners[roundKey] = w.id;

    let sweepNote = '';
    if (roundKey === 'R3') {
      const { R1, R2, R3 } = room.handRoundWinners;
      if (R1 !== null && R1 === R2 && R2 === R3) {
        w.points += 1;
        w.sweepsMatch += 1;
        room.sweepWinnerId = w.id;
        w.lastStatus = 'SWEEP! +4 total';
        sweepNote = ` SWEEP BONUS! ${w.name} won all 3 rounds for 4 points total!`;
      }
    }

    room.roundResults[roundKey] = {
      roundTitle,
      isTie: false,
      winnerNames: w.name,
      handName: evalResult.name,
    };
    room.message = `${w.name} wins ${roundTitle} (+1 pt) with ${evalResult.name}!${sweepNote}`;
  }

  if (roundKey === 'R3') {
    const qualified = room.players.filter((p) => p.points >= TARGET_POINTS);
    if (qualified.length > 0) {
      const maxPts = Math.max(...qualified.map((p) => p.points));
      room.matchWinners = qualified.filter((p) => p.points === maxPts).map((p) => p.id);
    }
  }

  broadcastRoom(room);
}

function buildStateForPlayer(room: Room, viewer: RoomPlayer): RoomState {
  const isShowdown = room.phase.endsWith('_SHOWDOWN');
  const allCalled = room.players.length > 0 && room.players.every((p) => Boolean(p.r1Call));
  const revealBoard = room.board.length > 0;

  let viewerBestName = '';
  if (viewer.hand.length >= 5 && (room.phase === 'R1_CALLS' || room.phase === 'R1_SHOWDOWN' || room.phase === 'DISCARD_1')) {
    viewerBestName = handCategoryName(bestHandFromPool(viewer.hand));
  } else if (room.boardType === 'omaha' && room.board.length === 5 && viewer.hand.length === 4) {
    const ev = bestOmahaHand(viewer.hand, room.board);
    viewerBestName = ev ? ev.name : '';
  } else if (room.boardType === 'holdem' && room.board.length === 5 && viewer.hand.length === 2) {
    const ev = bestHandFromPool([...viewer.hand, ...room.board]);
    viewerBestName = ev ? ev.name : '';
  }

  const playersView = room.players.map((p) => {
    const isMe = p.id === viewer.id;
    const isWinner = isShowdown && room.winnerIds.has(p.id);
    const isTied = isShowdown && room.tiedIds.has(p.id);

    let visibleCards = [];
    if (isMe) {
      visibleCards = p.hand.map((c) => ({
        ...c,
        isWinner: isWinner && room.winningCardIds.has(c.id),
        hidden: false,
      }));
    } else if (isShowdown && (isWinner || isTied)) {
      const winSet = new Set((p.evalResult ? p.evalResult.cards : []).map((c) => c.id));
      visibleCards = p.hand.map((c) =>
        winSet.has(c.id)
          ? { ...c, isWinner, hidden: false }
          : { id: `hidden_${p.id}_${c.id.slice(-3)}`, hidden: true },
      );
    } else {
      visibleCards = p.hand.map((_, idx) => ({ id: `back_${p.id}_${idx}`, hidden: true }));
    }

    const visibleCall = isMe || allCalled || room.phase === 'R1_SHOWDOWN' ? p.r1Call : '';

    return {
      id: p.id,
      name: p.name,
      photoURL: p.photoURL,
      isMe,
      isHost: p.id === room.hostId,
      connected: p.connected,
      points: p.points,
      cardCount: p.hand.length,
      cards: visibleCards,
      hasCalled: Boolean(p.r1Call),
      r1Call: visibleCall,
      discardSubmitted: p.discardSubmitted,
      isWinner,
      isTied,
      lastStatus: isShowdown && (isWinner || isTied) ? p.lastStatus : '',
      handName: isShowdown && (isWinner || isTied) && p.evalResult ? p.evalResult.name : '',
    };
  });

  let matchSummary: MatchSummary | null = null;
  if (room.phase === 'R3_SHOWDOWN' && room.matchWinners.length === 1) {
    const winnerId = room.matchWinners[0];
    const winner = room.players.find((p) => p.id === winnerId);
    if (winner) {
      matchSummary = {
        matchId: room.matchId,
        roomCode: room.code,
        winnerName: winner.name,
        winnerUid: winner.id,
        playerCount: room.players.length,
        handCount: room.handNumber,
        myPoints: viewer.points,
        wonMatch: viewer.id === winner.id,
        roundsWon: viewer.roundsWonMatch,
        swept: viewer.sweepsMatch > 0,
      };
    }
  }

  return {
    code: room.code,
    phase: room.phase,
    handNumber: room.handNumber,
    deckCount: room.deck.length,
    discardCount: room.discardPile.length,
    boardType: room.boardType,
    board: revealBoard
      ? room.board.map((c) => ({
          ...c,
          hidden: false,
          isWinner: isShowdown && room.winningCardIds.has(c.id),
        }))
      : [],
    message: room.message,
    isHost: viewer.id === room.hostId,
    allCalled,
    viewerBestCategory: viewerBestName,
    targetPoints: TARGET_POINTS,
    roundResults: room.roundResults,
    sweepWinnerName: room.sweepWinnerId ? room.players.find((p) => p.id === room.sweepWinnerId)?.name || '' : '',
    matchWinnerNames: room.matchWinners
      .map((id) => room.players.find((p) => p.id === id)?.name || '')
      .filter(Boolean),
    matchSummary,
    players: playersView,
    categories: HAND_CATEGORIES,
  };
}

function broadcastRoom(room: Room): void {
  for (const p of room.players) {
    if (p.connected && p.socketId) {
      io.to(p.socketId).emit('room:state', buildStateForPlayer(room, p));
    }
  }
}

function findRoomForUser(uid: string): { room: Room; player: RoomPlayer } | null {
  for (const room of rooms.values()) {
    const player = room.players.find((p) => p.id === uid);
    if (player) return { room, player };
  }
  return null;
}

io.on('connection', (socket: Socket) => {
  const user = socket.data.user as VerifiedUser;
  let activeRoomCode: string | null = null;
  const activePlayerId = user.uid;

  // Auto-rejoin active room seat if user refreshed
  const existingSeat = findRoomForUser(activePlayerId);
  if (existingSeat) {
    const { room, player } = existingSeat;
    player.socketId = socket.id;
    player.connected = true;
    activeRoomCode = room.code;
    socket.join(room.code);
    broadcastRoom(room);
  }

  socket.on('room:create', (payload: { name?: string } | undefined, cb?: (res: unknown) => void) => {
    // Leave any old room first if in lobby/finished
    const prev = findRoomForUser(activePlayerId);
    if (prev && prev.room.phase === 'LOBBY') {
      prev.room.players = prev.room.players.filter((p) => p.id !== activePlayerId);
      if (prev.room.players.length === 0) rooms.delete(prev.room.code);
      else {
        if (prev.room.hostId === activePlayerId) prev.room.hostId = prev.room.players[0].id;
        broadcastRoom(prev.room);
      }
    } else if (prev) {
      if (typeof cb === 'function') cb({ ok: false, error: 'You are already seated in an active match.' });
      return;
    }

    const code = makeRoomCode();
    const player: RoomPlayer = {
      id: activePlayerId,
      socketId: socket.id,
      name: cleanName(payload?.name, user.name),
      photoURL: user.photoURL,
      connected: true,
      points: 0,
      roundsWonMatch: 0,
      sweepsMatch: 0,
      hand: [],
      r1Call: '',
      discardSubmitted: false,
      evalResult: null,
      lastStatus: '',
    };

    const room: Room = {
      code,
      matchId: makeMatchId(),
      hostId: activePlayerId,
      phase: 'LOBBY',
      handNumber: 0,
      deck: [],
      discardPile: [],
      board: [],
      boardType: '',
      roundResults: { R1: null, R2: null, R3: null },
      handRoundWinners: { R1: null, R2: null, R3: null },
      sweepWinnerId: null,
      winningCardIds: new Set(),
      winnerIds: new Set(),
      tiedIds: new Set(),
      matchWinners: [],
      message: 'Share this room code with friends (2–5 players).',
      players: [player],
    };

    rooms.set(code, room);
    activeRoomCode = code;
    socket.join(code);
    if (typeof cb === 'function') cb({ ok: true, code, playerId: activePlayerId });
    broadcastRoom(room);
  });

  socket.on('room:join', (payload: { code?: string; name?: string } | undefined, cb?: (res: unknown) => void) => {
    const normalized = typeof payload?.code === 'string' ? payload.code.trim().toUpperCase() : '';
    const room = rooms.get(normalized);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Room not found. Check the 5-character code.' });
      return;
    }

    const nm = cleanName(payload?.name, user.name);
    const existing = room.players.find((p) => p.id === activePlayerId);
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      existing.name = nm;
      activeRoomCode = normalized;
      socket.join(normalized);
      if (typeof cb === 'function') cb({ ok: true, code: normalized, playerId: existing.id });
      broadcastRoom(room);
      return;
    }

    if (room.phase !== 'LOBBY') {
      if (typeof cb === 'function') cb({ ok: false, error: 'Game already in progress.' });
      return;
    }
    if (room.players.length >= MAX_PLAYERS) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Room is full (max 5 players).' });
      return;
    }

    room.players.push({
      id: activePlayerId,
      socketId: socket.id,
      name: nm,
      photoURL: user.photoURL,
      connected: true,
      points: 0,
      roundsWonMatch: 0,
      sweepsMatch: 0,
      hand: [],
      r1Call: '',
      discardSubmitted: false,
      evalResult: null,
      lastStatus: '',
    });

    activeRoomCode = normalized;
    socket.join(normalized);
    if (typeof cb === 'function') cb({ ok: true, code: normalized, playerId: activePlayerId });
    broadcastRoom(room);
  });

  socket.on('room:leave', () => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room) {
      activeRoomCode = null;
      socket.emit('room:left');
      return;
    }
    socket.leave(activeRoomCode);
    room.players = room.players.filter((p) => p.id !== activePlayerId);
    if (room.players.length === 0) {
      rooms.delete(activeRoomCode);
    } else {
      if (room.hostId === activePlayerId) {
        const nextHost = room.players.find((p) => p.connected) || room.players[0];
        if (nextHost) room.hostId = nextHost.id;
      }
      broadcastRoom(room);
    }
    activeRoomCode = null;
    socket.emit('room:left');
  });

  socket.on('game:start', () => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    if (room.players.length < 2) return;
    room.matchId = makeMatchId();
    room.players.forEach((p) => {
      p.points = 0;
      p.roundsWonMatch = 0;
      p.sweepsMatch = 0;
    });
    room.handNumber = 0;
    startNewHand(room);
  });

  socket.on('game:r1_call', (payload: { category?: string } | undefined) => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.phase !== 'R1_CALLS') return;
    const category = payload?.category;
    if (typeof category !== 'string' || !HAND_CATEGORIES.includes(category)) return;
    const p = room.players.find((pl) => pl.id === activePlayerId);
    if (!p) return;
    p.r1Call = category;

    if (room.players.every((pl) => Boolean(pl.r1Call))) {
      room.message = 'All players called their hand! Host can reveal Round 1 showdown.';
    }
    broadcastRoom(room);
  });

  socket.on('game:reveal_r1', () => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId || room.phase !== 'R1_CALLS') return;
    if (!room.players.every((pl) => Boolean(pl.r1Call))) return;
    runShowdown(room, 'R1');
  });

  socket.on('game:next_discard', (payload: { target?: string } | undefined) => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    const target = payload?.target;
    if (target === 'DISCARD_1' && room.phase === 'R1_SHOWDOWN') {
      room.phase = 'DISCARD_1';
      room.winningCardIds = new Set();
      room.winnerIds = new Set();
      room.tiedIds = new Set();
      room.players.forEach((p) => {
        p.discardSubmitted = false;
        p.lastStatus = '';
        p.evalResult = null;
      });
      room.message = 'Discard 3 cards (leaving 4 for Omaha). Once everyone submits, the full 5-card board deals!';
      broadcastRoom(room);
    } else if (target === 'DISCARD_2' && room.phase === 'R2_SHOWDOWN') {
      room.phase = 'DISCARD_2';
      room.winningCardIds = new Set();
      room.winnerIds = new Set();
      room.tiedIds = new Set();
      room.players.forEach((p) => {
        p.discardSubmitted = false;
        p.lastStatus = '';
        p.evalResult = null;
      });
      room.message = "Discard 2 cards (leaving 2 for Texas Hold'em). Once everyone submits, the fresh 5-card board deals!";
      broadcastRoom(room);
    }
  });

  socket.on('game:discard', (payload: { cardIds?: string[] } | undefined) => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || (room.phase !== 'DISCARD_1' && room.phase !== 'DISCARD_2')) return;
    const p = room.players.find((pl) => pl.id === activePlayerId);
    if (!p || p.discardSubmitted) return;

    const need = room.phase === 'DISCARD_1' ? 3 : 2;
    const validIds = sanitizeCardIds(payload?.cardIds, p.hand);
    if (validIds.length !== need) return;

    const dropSet = new Set(validIds);
    const dropped = p.hand.filter((c) => dropSet.has(c.id));
    p.hand = p.hand.filter((c) => !dropSet.has(c.id));
    room.discardPile.push(...dropped);
    p.discardSubmitted = true;

    if (room.players.every((pl) => pl.discardSubmitted)) {
      if (room.phase === 'DISCARD_1') {
        room.board = Array.from({ length: 5 }, () => room.deck.pop()).filter((c): c is Card => Boolean(c));
        room.boardType = 'omaha';
        room.phase = 'R2_BOARD';
        room.message = 'Full 5-card Omaha board dealt! Must use exact 2 hole + 3 board cards.';
      } else {
        room.board = Array.from({ length: 5 }, () => room.deck.pop()).filter((c): c is Card => Boolean(c));
        room.boardType = 'holdem';
        room.phase = 'R3_BOARD';
        room.message = "Full fresh 5-card Texas Hold'em board dealt! Best 5 of 7 wins.";
      }
    }
    broadcastRoom(room);
  });

  socket.on('game:reveal_round', (payload: { roundKey?: string } | undefined) => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    const roundKey = payload?.roundKey;
    if (roundKey === 'R2' && room.phase === 'R2_BOARD') runShowdown(room, 'R2');
    else if (roundKey === 'R3' && room.phase === 'R3_BOARD') runShowdown(room, 'R3');
  });

  socket.on('game:next_hand', () => {
    if (!activeRoomCode) return;
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId || room.phase !== 'R3_SHOWDOWN') return;
    if (room.matchWinners.length === 1) {
      room.matchId = makeMatchId();
      room.players.forEach((p) => {
        p.points = 0;
        p.roundsWonMatch = 0;
        p.sweepsMatch = 0;
      });
      room.handNumber = 0;
    }
    startNewHand(room);
  });

  socket.on('disconnect', () => {
    if (!activeRoomCode) return;
    const roomCode = activeRoomCode;
    const room = rooms.get(roomCode);
    if (!room) return;
    const p = room.players.find((pl) => pl.id === activePlayerId);
    if (p) {
      p.connected = false;
      p.socketId = null;
    }
    if (room.players.every((pl) => !pl.connected)) {
      setTimeout(() => {
        const check = rooms.get(roomCode);
        if (check && check.players.every((pl) => !pl.connected)) rooms.delete(roomCode);
      }, 60 * 60 * 1000);
      return;
    }
    if (room.hostId === activePlayerId) {
      const nextHost = room.players.find((pl) => pl.connected);
      if (nextHost) room.hostId = nextHost.id;
    }
    broadcastRoom(room);
  });
});

async function startServer() {
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Seven Cards Online running at http://localhost:${PORT}`);
  });
}

startServer();
