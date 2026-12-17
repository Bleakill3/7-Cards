const express = require('express');
const http = require('http');
const cors = require('cors');
const path = require('path');
const { Server } = require('socket.io');
const {
  HAND_CATEGORIES,
  createDeck,
  compareScore,
  bestHandFromPool,
  bestOmahaHand,
  handCategoryName
} = require('./poker-engine');

const PORT = process.env.PORT || 3000;
const TARGET_POINTS = 11;
const MAX_PLAYERS = 5;

const app = express();
app.use(cors());
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => res.json({ ok: true, rooms: rooms.size }));

const server = http.createServer(app);
const io = new Server(server, {
  cors: {
    origin: '*',
    methods: ['GET', 'POST']
  }
});

// roomCode -> room state
const rooms = new Map();

function makeRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 5; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return rooms.has(code) ? makeRoomCode() : code;
}

function cleanName(raw) {
  const s = typeof raw === 'string' ? raw.trim().slice(0, 16) : '';
  return s || 'Player';
}

function sanitizeCardIds(ids, hand) {
  if (!Array.isArray(ids)) return [];
  const validSet = new Set(hand.map(c => c.id));
  const out = [];
  for (const id of ids) {
    if (typeof id === 'string' && validSet.has(id) && !out.includes(id)) out.push(id);
  }
  return out;
}

function startNewHand(room) {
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
      p.hand.push(room.deck.pop());
    }
  }
  for (const p of room.players) {
    p.hand.sort((a, b) => b.rank - a.rank || a.suit.localeCompare(b.suit));
  }

  room.phase = 'R1_CALLS';
  room.message = `Hand #${room.handNumber}: Pick your Round 1 hand call. Other players' calls stay hidden until everyone picks!`;
  broadcastRoom(room);
}

function runShowdown(room, roundKey) {
  room.phase = `${roundKey}_SHOWDOWN`;
  room.winningCardIds = new Set();
  room.winnerIds = new Set();
  room.tiedIds = new Set();

  for (const p of room.players) {
    p.evalResult = roundKey === 'R1'
      ? bestHandFromPool(p.hand)
      : roundKey === 'R2'
        ? bestOmahaHand(p.hand, room.board)
        : bestHandFromPool([...p.hand, ...room.board]);
  }

  let bestScore = null;
  let top = [];
  for (const p of room.players) {
    if (!bestScore || compareScore(p.evalResult.score, bestScore) > 0) {
      bestScore = p.evalResult.score;
      top = [p];
    } else if (compareScore(p.evalResult.score, bestScore) === 0) {
      top.push(p);
    }
  }

  const roundTitle = roundKey === 'R1' ? '7-Card' : (roundKey === 'R2' ? 'Omaha' : "Hold'em");

  if (top.length > 1) {
    const names = top.map(p => p.name).join(' & ');
    top.forEach(p => {
      room.tiedIds.add(p.id);
      p.lastStatus = 'Tie · 0 pts';
    });
    room.handRoundWinners[roundKey] = null;
    room.roundResults[roundKey] = {
      roundTitle,
      isTie: true,
      winnerNames: names,
      handName: top[0].evalResult.name
    };
    room.message = `Tie in ${roundTitle}! ${names} both have ${top[0].evalResult.name} — no point awarded.`;
  } else {
    const w = top[0];
    w.points += 1;
    w.lastStatus = '+1 pt';
    room.winnerIds.add(w.id);
    w.evalResult.cards.forEach(c => room.winningCardIds.add(c.id));
    room.handRoundWinners[roundKey] = w.id;

    let sweepNote = '';
    if (roundKey === 'R3') {
      const { R1, R2, R3 } = room.handRoundWinners;
      if (R1 !== null && R1 === R2 && R2 === R3) {
        w.points += 1;
        room.sweepWinnerId = w.id;
        w.lastStatus = 'SWEEP! +4 total';
        sweepNote = ` SWEEP BONUS! ${w.name} won all 3 rounds for 4 points total!`;
      }
    }

    room.roundResults[roundKey] = {
      roundTitle,
      isTie: false,
      winnerNames: w.name,
      handName: w.evalResult.name
    };
    room.message = `${w.name} wins ${roundTitle} (+1 pt) with ${w.evalResult.name}!${sweepNote}`;
  }

  if (roundKey === 'R3') {
    const qualified = room.players.filter(p => p.points >= TARGET_POINTS);
    if (qualified.length > 0) {
      const maxPts = Math.max(...qualified.map(p => p.points));
      room.matchWinners = qualified.filter(p => p.points === maxPts).map(p => p.id);
    }
  }

  broadcastRoom(room);
}

function buildStateForPlayer(room, viewer) {
  const isShowdown = room.phase.endsWith('_SHOWDOWN');
  const allCalled = room.players.length > 0 && room.players.every(p => Boolean(p.r1Call));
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

  const playersView = room.players.map(p => {
    const isMe = p.id === viewer.id;
    const isWinner = isShowdown && room.winnerIds.has(p.id);
    const isTied = isShowdown && room.tiedIds.has(p.id);

    // SECURITY: Never send losing opponents' cards or hidden extra cards to other players!
    let visibleCards = [];
    if (isMe) {
      visibleCards = p.hand.map(c => ({
        ...c,
        isWinner: isWinner && room.winningCardIds.has(c.id),
        hidden: false
      }));
    } else if (isShowdown && (isWinner || isTied)) {
      const winSet = new Set((p.evalResult ? p.evalResult.cards : []).map(c => c.id));
      visibleCards = p.hand.map(c => (winSet.has(c.id)
        ? { ...c, isWinner: isWinner, hidden: false }
        : { id: `hidden_${p.id}_${c.id.slice(-3)}`, hidden: true }
      ));
    } else {
      visibleCards = p.hand.map((_, idx) => ({ id: `back_${p.id}_${idx}`, hidden: true }));
    }

    // Only reveal Round 1 calls once EVERY player has locked in their call (or viewer sees their own)
    const visibleCall = (isMe || allCalled || room.phase === 'R1_SHOWDOWN') ? p.r1Call : '';

    return {
      id: p.id,
      name: p.name,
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
      handName: isShowdown && (isWinner || isTied) && p.evalResult ? p.evalResult.name : ''
    };
  });

  return {
    code: room.code,
    phase: room.phase,
    handNumber: room.handNumber,
    deckCount: room.deck.length,
    discardCount: room.discardPile.length,
    boardType: room.boardType,
    board: revealBoard ? room.board.map(c => ({
      ...c,
      isWinner: isShowdown && room.winningCardIds.has(c.id)
    })) : [],
    message: room.message,
    isHost: viewer.id === room.hostId,
    allCalled,
    viewerBestCategory: viewerBestName,
    targetPoints: TARGET_POINTS,
    roundResults: room.roundResults,
    sweepWinnerName: room.sweepWinnerId ? (room.players.find(p => p.id === room.sweepWinnerId)?.name || '') : '',
    matchWinnerNames: room.matchWinners.map(id => room.players.find(p => p.id === id)?.name || '').filter(Boolean),
    players: playersView,
    categories: HAND_CATEGORIES
  };
}

function broadcastRoom(room) {
  for (const p of room.players) {
    if (p.connected && p.socketId) {
      io.to(p.socketId).emit('room:state', buildStateForPlayer(room, p));
    }
  }
}

io.on('connection', socket => {
  let activeRoomCode = null;
  let activePlayerId = null;

  socket.on('room:create', ({ name }, cb) => {
    const code = makeRoomCode();
    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    const player = {
      id: playerId,
      socketId: socket.id,
      name: cleanName(name),
      connected: true,
      points: 0,
      hand: [],
      r1Call: '',
      discardSubmitted: false,
      evalResult: null,
      lastStatus: ''
    };
    const room = {
      code,
      hostId: playerId,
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
      players: [player]
    };
    rooms.set(code, room);
    activeRoomCode = code;
    activePlayerId = playerId;
    socket.join(code);
    if (typeof cb === 'function') cb({ ok: true, code, playerId });
    broadcastRoom(room);
  });

  socket.on('room:join', ({ code, name }, cb) => {
    const normalized = typeof code === 'string' ? code.trim().toUpperCase() : '';
    const room = rooms.get(normalized);
    if (!room) {
      if (typeof cb === 'function') cb({ ok: false, error: 'Room not found. Check the 5-character code.' });
      return;
    }

    const nm = cleanName(name);
    // Allow reconnecting if a disconnected player has the same name
    const existing = room.players.find(p => !p.connected && p.name.toLowerCase() === nm.toLowerCase());
    if (existing) {
      existing.socketId = socket.id;
      existing.connected = true;
      activeRoomCode = normalized;
      activePlayerId = existing.id;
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

    const playerId = `p_${Math.random().toString(36).slice(2, 10)}`;
    room.players.push({
      id: playerId,
      socketId: socket.id,
      name: nm,
      connected: true,
      points: 0,
      hand: [],
      r1Call: '',
      discardSubmitted: false,
      evalResult: null,
      lastStatus: ''
    });
    activeRoomCode = normalized;
    activePlayerId = playerId;
    socket.join(normalized);
    if (typeof cb === 'function') cb({ ok: true, code: normalized, playerId });
    broadcastRoom(room);
  });

  socket.on('game:start', () => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    if (room.players.length < 2) return;
    room.players.forEach(p => { p.points = 0; });
    room.handNumber = 0;
    startNewHand(room);
  });

  socket.on('game:r1_call', ({ category }) => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.phase !== 'R1_CALLS') return;
    if (!HAND_CATEGORIES.includes(category)) return;
    const p = room.players.find(pl => pl.id === activePlayerId);
    if (!p) return;
    p.r1Call = category;

    if (room.players.every(pl => Boolean(pl.r1Call))) {
      room.message = 'All players called their hand! Host can reveal Round 1 showdown.';
    }
    broadcastRoom(room);
  });

  socket.on('game:reveal_r1', () => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId || room.phase !== 'R1_CALLS') return;
    if (!room.players.every(pl => Boolean(pl.r1Call))) return;
    runShowdown(room, 'R1');
  });

  socket.on('game:next_discard', ({ target }) => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    if (target === 'DISCARD_1' && room.phase === 'R1_SHOWDOWN') {
      room.phase = 'DISCARD_1';
      room.winningCardIds = new Set();
      room.winnerIds = new Set();
      room.tiedIds = new Set();
      room.players.forEach(p => { p.discardSubmitted = false; p.lastStatus = ''; p.evalResult = null; });
      room.message = 'Discard 3 cards (leaving 4 for Omaha). Once everyone submits, the full 5-card board deals!';
      broadcastRoom(room);
    } else if (target === 'DISCARD_2' && room.phase === 'R2_SHOWDOWN') {
      room.phase = 'DISCARD_2';
      room.winningCardIds = new Set();
      room.winnerIds = new Set();
      room.tiedIds = new Set();
      room.players.forEach(p => { p.discardSubmitted = false; p.lastStatus = ''; p.evalResult = null; });
      room.message = "Discard 2 cards (leaving 2 for Texas Hold'em). Once everyone submits, the fresh 5-card board deals!";
      broadcastRoom(room);
    }
  });

  socket.on('game:discard', ({ cardIds }) => {
    const room = rooms.get(activeRoomCode);
    if (!room || (room.phase !== 'DISCARD_1' && room.phase !== 'DISCARD_2')) return;
    const p = room.players.find(pl => pl.id === activePlayerId);
    if (!p || p.discardSubmitted) return;

    const need = room.phase === 'DISCARD_1' ? 3 : 2;
    const validIds = sanitizeCardIds(cardIds, p.hand);
    if (validIds.length !== need) return;

    const dropSet = new Set(validIds);
    const dropped = p.hand.filter(c => dropSet.has(c.id));
    p.hand = p.hand.filter(c => !dropSet.has(c.id));
    room.discardPile.push(...dropped);
    p.discardSubmitted = true;

    if (room.players.every(pl => pl.discardSubmitted)) {
      if (room.phase === 'DISCARD_1') {
        room.board = Array.from({ length: 5 }, () => room.deck.pop());
        room.boardType = 'omaha';
        room.phase = 'R2_BOARD';
        room.message = 'Full 5-card Omaha board dealt! Must use exact 2 hole + 3 board cards.';
      } else {
        room.board = Array.from({ length: 5 }, () => room.deck.pop());
        room.boardType = 'holdem';
        room.phase = 'R3_BOARD';
        room.message = "Full fresh 5-card Texas Hold'em board dealt! Best 5 of 7 wins.";
      }
    }
    broadcastRoom(room);
  });

  socket.on('game:reveal_round', ({ roundKey }) => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId) return;
    if (roundKey === 'R2' && room.phase === 'R2_BOARD') runShowdown(room, 'R2');
    else if (roundKey === 'R3' && room.phase === 'R3_BOARD') runShowdown(room, 'R3');
  });

  socket.on('game:next_hand', () => {
    const room = rooms.get(activeRoomCode);
    if (!room || room.hostId !== activePlayerId || room.phase !== 'R3_SHOWDOWN') return;
    if (room.matchWinners.length === 1) {
      room.players.forEach(p => { p.points = 0; });
      room.handNumber = 0;
    }
    startNewHand(room);
  });

  socket.on('disconnect', () => {
    if (!activeRoomCode || !activePlayerId) return;
    const room = rooms.get(activeRoomCode);
    if (!room) return;
    const p = room.players.find(pl => pl.id === activePlayerId);
    if (p) {
      p.connected = false;
      p.socketId = null;
    }
    if (room.players.every(pl => !pl.connected)) {
      setTimeout(() => {
        const check = rooms.get(activeRoomCode);
        if (check && check.players.every(pl => !pl.connected)) rooms.delete(activeRoomCode);
      }, 60 * 60 * 1000);
      return;
    }
    if (room.hostId === activePlayerId) {
      const nextHost = room.players.find(pl => pl.connected);
      if (nextHost) room.hostId = nextHost.id;
    }
    broadcastRoom(room);
  });
});

server.listen(PORT, () => {
  console.log(`Seven Cards Online running at http://localhost:${PORT}`);
});
