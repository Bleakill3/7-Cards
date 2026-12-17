export type GamePhase =
  | 'LOBBY'
  | 'R1_CALLS'
  | 'R1_SHOWDOWN'
  | 'DISCARD_1'
  | 'R2_BOARD'
  | 'R2_SHOWDOWN'
  | 'DISCARD_2'
  | 'R3_BOARD'
  | 'R3_SHOWDOWN';

export interface VisibleCard {
  id: string;
  hidden: boolean;
  rank?: number;
  suit?: 's' | 'h' | 'd' | 'c';
  sym?: string;
  color?: 'black' | 'red';
  label?: string;
  isWinner?: boolean;
}

export interface RoundResultSummary {
  roundTitle: string;
  isTie: boolean;
  winnerNames: string;
  handName: string;
}

export interface PlayerView {
  id: string;
  name: string;
  photoURL: string;
  isMe: boolean;
  isHost: boolean;
  connected: boolean;
  points: number;
  cardCount: number;
  cards: VisibleCard[];
  hasCalled: boolean;
  r1Call: string;
  discardSubmitted: boolean;
  isWinner: boolean;
  isTied: boolean;
  lastStatus: string;
  handName: string;
}

export interface MatchSummary {
  matchId: string;
  roomCode: string;
  winnerName: string;
  winnerUid: string;
  playerCount: number;
  handCount: number;
  myPoints: number;
  wonMatch: boolean;
  roundsWon: number;
  swept: boolean;
}

export interface RoomState {
  code: string;
  phase: GamePhase;
  handNumber: number;
  deckCount: number;
  discardCount: number;
  boardType: '' | 'omaha' | 'holdem';
  board: VisibleCard[];
  message: string;
  isHost: boolean;
  allCalled: boolean;
  viewerBestCategory: string;
  targetPoints: number;
  roundResults: {
    R1: RoundResultSummary | null;
    R2: RoundResultSummary | null;
    R3: RoundResultSummary | null;
  };
  sweepWinnerName: string;
  matchWinnerNames: string[];
  matchSummary: MatchSummary | null;
  players: PlayerView[];
  categories: readonly string[];
}

export interface UserProfile {
  uid: string;
  displayName: string;
  email: string;
  photoURL?: string;
}

export interface PlayerStats {
  uid: string;
  displayName: string;
  isPublic: boolean;
  matchesPlayed: number;
  matchesWon: number;
  roundsWon: number;
  sweeps: number;
  totalPoints: number;
}

export interface MatchRecord {
  id: string;
  ownerId: string;
  roomCode: string;
  winnerName: string;
  myPoints: number;
  wonMatch: boolean;
  playerCount: number;
  handCount: number;
  swept: boolean;
  createdAtMs: number;
}
