import { initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocFromServer,
  getDocs,
  getFirestore,
  limit,
  query,
  runTransaction,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  type Timestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';
import type { MatchRecord, MatchSummary, PlayerStats, UserProfile } from '../types/game';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
const googleProvider = new GoogleAuthProvider();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null,
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export function sanitizeDisplayName(raw: string | null | undefined, email?: string | null): string {
  const fallback = email ? email.split('@')[0] : 'Player';
  const cleaned = (raw || fallback).trim().replace(/\s+/g, ' ').slice(0, 24);
  return cleaned || 'Player';
}

export async function signInWithGoogle(): Promise<User> {
  const result = await signInWithPopup(auth, googleProvider);
  return result.user;
}

export async function signOutUser(): Promise<void> {
  await signOut(auth);
}

export async function syncUserProfileAndStats(user: User): Promise<{
  profile: UserProfile;
  stats: PlayerStats;
}> {
  const uid = user.uid;
  const email = (user.email || '').trim().slice(0, 200);
  const safeName = sanitizeDisplayName(user.displayName, email);
  const photoURL = (user.photoURL || '').slice(0, 500);

  const userPath = `users/${uid}`;
  const userRef = doc(db, 'users', uid);
  let profile: UserProfile = {
    uid,
    displayName: safeName,
    email,
    photoURL,
  };

  try {
    const userSnap = await getDoc(userRef);
    if (!userSnap.exists()) {
      await setDoc(userRef, {
        uid,
        displayName: safeName,
        email,
        photoURL,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
    } else {
      const data = userSnap.data();
      profile = {
        uid,
        displayName: sanitizeDisplayName(data.displayName, email),
        email: typeof data.email === 'string' ? data.email : email,
        photoURL: typeof data.photoURL === 'string' ? data.photoURL : photoURL,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, userPath);
  }

  const statsPath = `playerStats/${uid}`;
  const statsRef = doc(db, 'playerStats', uid);
  let stats: PlayerStats = {
    uid,
    displayName: profile.displayName,
    isPublic: true,
    matchesPlayed: 0,
    matchesWon: 0,
    roundsWon: 0,
    sweeps: 0,
    totalPoints: 0,
  };

  try {
    const statsSnap = await getDoc(statsRef);
    if (!statsSnap.exists()) {
      await setDoc(statsRef, {
        ...stats,
        updatedAt: serverTimestamp(),
      });
    } else {
      const d = statsSnap.data();
      stats = {
        uid,
        displayName: typeof d.displayName === 'string' ? d.displayName : profile.displayName,
        isPublic: typeof d.isPublic === 'boolean' ? d.isPublic : true,
        matchesPlayed: typeof d.matchesPlayed === 'number' ? d.matchesPlayed : 0,
        matchesWon: typeof d.matchesWon === 'number' ? d.matchesWon : 0,
        roundsWon: typeof d.roundsWon === 'number' ? d.roundsWon : 0,
        sweeps: typeof d.sweeps === 'number' ? d.sweeps : 0,
        totalPoints: typeof d.totalPoints === 'number' ? d.totalPoints : 0,
      };
    }
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, statsPath);
  }

  return { profile, stats };
}

export async function updatePlayerDisplayName(uid: string, nextName: string): Promise<string> {
  const safeName = sanitizeDisplayName(nextName);
  const userRef = doc(db, 'users', uid);
  const statsRef = doc(db, 'playerStats', uid);

  try {
    await updateDoc(userRef, {
      displayName: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `users/${uid}`);
  }

  try {
    await updateDoc(statsRef, {
      displayName: safeName,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, `playerStats/${uid}`);
  }

  return safeName;
}

export async function fetchLeaderboard(): Promise<PlayerStats[]> {
  const path = 'playerStats';
  try {
    const q = query(collection(db, path), where('isPublic', '==', true), limit(50));
    const snap = await getDocs(q);
    const list: PlayerStats[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      return {
        uid: String(d.uid || docSnap.id),
        displayName: String(d.displayName || 'Player'),
        isPublic: Boolean(d.isPublic),
        matchesPlayed: Number(d.matchesPlayed || 0),
        matchesWon: Number(d.matchesWon || 0),
        roundsWon: Number(d.roundsWon || 0),
        sweeps: Number(d.sweeps || 0),
        totalPoints: Number(d.totalPoints || 0),
      };
    });
    return list.sort((a, b) => b.matchesWon - a.matchesWon || b.totalPoints - a.totalPoints);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function fetchMatchHistory(uid: string): Promise<MatchRecord[]> {
  const path = 'matchHistory';
  try {
    const q = query(collection(db, path), where('ownerId', '==', uid), limit(30));
    const snap = await getDocs(q);
    const records: MatchRecord[] = snap.docs.map((docSnap) => {
      const d = docSnap.data();
      const ts = d.createdAt as Timestamp | undefined;
      return {
        id: docSnap.id,
        ownerId: String(d.ownerId || uid),
        roomCode: String(d.roomCode || '-----'),
        winnerName: String(d.winnerName || 'Winner'),
        myPoints: Number(d.myPoints || 0),
        wonMatch: Boolean(d.wonMatch),
        playerCount: Number(d.playerCount || 2),
        handCount: Number(d.handCount || 1),
        swept: Boolean(d.swept),
        createdAtMs: ts && typeof ts.toMillis === 'function' ? ts.toMillis() : Date.now(),
      };
    });
    return records.sort((a, b) => b.createdAtMs - a.createdAtMs);
  } catch (error) {
    handleFirestoreError(error, OperationType.LIST, path);
  }
}

export async function deleteMatchRecord(matchId: string): Promise<void> {
  const path = `matchHistory/${matchId}`;
  try {
    await deleteDoc(doc(db, 'matchHistory', matchId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

export async function recordCompletedMatch(
  uid: string,
  displayName: string,
  summary: MatchSummary,
): Promise<PlayerStats | null> {
  const safeId = `${summary.matchId}_${uid}`.replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 128);
  const matchRef = doc(db, 'matchHistory', safeId);
  const statsRef = doc(db, 'playerStats', uid);
  const safeDisplayName = sanitizeDisplayName(displayName);
  const safeWinnerName = sanitizeDisplayName(summary.winnerName);
  const safeRoomCode = summary.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 5).padEnd(5, 'X');
  const clampedPoints = Math.max(0, Math.min(50, Math.floor(summary.myPoints)));
  const clampedPlayers = Math.max(2, Math.min(5, Math.floor(summary.playerCount)));
  const clampedHands = Math.max(1, Math.min(200, Math.floor(summary.handCount)));

  try {
    const updatedStats = await runTransaction(db, async (tx) => {
      const existingMatch = await tx.get(matchRef);
      if (existingMatch.exists()) {
        return null;
      }
      const statsSnap = await tx.get(statsRef);
      const current = statsSnap.exists()
        ? statsSnap.data()
        : {
            matchesPlayed: 0,
            matchesWon: 0,
            roundsWon: 0,
            sweeps: 0,
            totalPoints: 0,
          };

      const nextStats: PlayerStats = {
        uid,
        displayName: safeDisplayName,
        isPublic: true,
        matchesPlayed: Math.min(1000000, Number(current.matchesPlayed || 0) + 1),
        matchesWon: Math.min(1000000, Number(current.matchesWon || 0) + (summary.wonMatch ? 1 : 0)),
        roundsWon: Math.min(10000000, Number(current.roundsWon || 0) + Math.max(0, Math.floor(summary.roundsWon))),
        sweeps: Math.min(1000000, Number(current.sweeps || 0) + (summary.swept ? 1 : 0)),
        totalPoints: Math.min(10000000, Number(current.totalPoints || 0) + clampedPoints),
      };

      tx.set(matchRef, {
        ownerId: uid,
        roomCode: safeRoomCode,
        winnerName: safeWinnerName,
        myPoints: clampedPoints,
        wonMatch: Boolean(summary.wonMatch),
        playerCount: clampedPlayers,
        handCount: clampedHands,
        swept: Boolean(summary.swept),
        createdAt: serverTimestamp(),
      });

      tx.set(statsRef, {
        ...nextStats,
        updatedAt: serverTimestamp(),
      });

      return nextStats;
    });
    return updatedStats;
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, `matchHistory/${safeId}`);
  }
}
