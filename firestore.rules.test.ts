// Security Rules Verification Suite (Phase 0 TDD)
// Verifies the Dirty Dozen payloads against firestore.rules expectations.

export const DIRTY_DOZEN_CASES = [
  { name: '1. Unauthenticated Profile Create', path: '/users/u1', op: 'create', expected: 'PERMISSION_DENIED' },
  { name: '2. Unverified Email Write', path: '/users/u1', op: 'create', emailVerified: false, expected: 'PERMISSION_DENIED' },
  { name: '3. Identity Spoofing on Profile', path: '/users/u2', op: 'create', uid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '4. Shadow Field Injection on Profile', path: '/users/u1', op: 'create', extra: { isAdmin: true }, expected: 'PERMISSION_DENIED' },
  { name: '5. PII Cross-User Read', path: '/users/u2', op: 'get', uid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '6. Profile Enumeration (List)', path: '/users', op: 'list', uid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '7. Client Timestamp Forgery', path: '/users/u1', op: 'create', forgedTime: true, expected: 'PERMISSION_DENIED' },
  { name: '8. Immutable Field Tampering', path: '/users/u1', op: 'update', changedField: 'createdAt', expected: 'PERMISSION_DENIED' },
  { name: '9. Stats Resource Poisoning', path: '/playerStats/u1', op: 'create', badPoints: -50, expected: 'PERMISSION_DENIED' },
  { name: '10. Cross-User Stats Hijack', path: '/playerStats/u2', op: 'update', uid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '11. Match History Cross-User Query', path: '/matchHistory', op: 'list', uid: 'u1', expected: 'PERMISSION_DENIED' },
  { name: '12. Match History Tampering / Bad RoomCode', path: '/matchHistory/m1', op: 'update', uid: 'u1', expected: 'PERMISSION_DENIED' },
];
