// Security Rules Verification Checklist for Horizon Scolaire
// Validates the 12 adversarial payloads described in security_spec.md.
// Note: Execute with @firebase/rules-unit-testing against the Firestore Emulator when running locally.

export const securityTestCases = [
  { id: 1, name: 'Block non-admin self-promotion to admin on /users/{uid} create', expected: 'PERMISSION_DENIED' },
  { id: 2, name: 'Block unverified email spoofing bootstrapped admin', expected: 'PERMISSION_DENIED' },
  { id: 3, name: 'Block shadow field injection on /students/{studentId} create', expected: 'PERMISSION_DENIED' },
  { id: 4, name: 'Block oversized (>128 char) document ID on /grades/{id}', expected: 'PERMISSION_DENIED' },
  { id: 5, name: 'Block score exceeding maxScore on /grades/{id}', expected: 'PERMISSION_DENIED' },
  { id: 6, name: 'Block parent reading invoice belonging to another parentEmail', expected: 'PERMISSION_DENIED' },
  { id: 7, name: 'Block parent mutating invoice total amount field', expected: 'PERMISSION_DENIED' },
  { id: 8, name: 'Block parent deleting completed payment receipt', expected: 'PERMISSION_DENIED' },
  { id: 9, name: 'Block teacher creating pre-approved work log', expected: 'PERMISSION_DENIED' },
  { id: 10, name: 'Block teacher updating own hourlyRate in /teachers/{id}', expected: 'PERMISSION_DENIED' },
  { id: 11, name: 'Block client-forged createdAt timestamp on /notifications/{id}', expected: 'PERMISSION_DENIED' },
  { id: 12, name: 'Block unbounded acknowledgedBy array (>50 items) on /memos/{id}', expected: 'PERMISSION_DENIED' },
] as const;
