import fs from 'fs';
import path from 'path';
import { describe, expect, it } from 'vitest';

const rulesContent = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
const blueprint = JSON.parse(
  fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8')
) as {
  entities: Record<string, unknown>;
  firestore: Record<string, unknown>;
};

describe('Firestore Security Rules & Blueprint Integrity', () => {
  it('enforces default-deny global safety net and strict rules_version 2', () => {
    expect(rulesContent).toContain("rules_version = '2';");
    expect(rulesContent).toContain('match /{document=**}');
    expect(rulesContent).toContain('allow read, write: if false;');
  });

  it('requires verified email for write operations and email_verified for admin checks', () => {
    expect(rulesContent).toContain('request.auth.token.email_verified == true');
    expect(rulesContent).toContain('function isAdmin()');
    expect(rulesContent).toContain('isVerifiedUser()');
  });

  it('isolates PII and found-item verification secrets in private subcollections', () => {
    expect(rulesContent).toContain('match /private/info');
    expect(rulesContent).toContain('match /private/secrets');
    expect(rulesContent).toContain('allow list: if false;');
    expect(rulesContent).toContain('incoming().role == \'user\'');
  });

  it('prevents blanket list queries and locks completed claims', () => {
    expect(rulesContent).not.toMatch(/allow\s+list\s*:\s*if\s+true\s*;/);
    expect(rulesContent).not.toMatch(/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/);
    expect(rulesContent).toContain("existing().status != 'completed'");
    expect(rulesContent).toContain('incoming().claimantId != incoming().finderId');
  });

  it('covers every collection declared in firebase-blueprint.json', () => {
    const expectedCollections = [
      'match /users/{userId}',
      'match /admins/{userId}',
      'match /lostItems/{itemId}',
      'match /foundItems/{itemId}',
      'match /matches/{matchId}',
      'match /claims/{claimId}',
      'match /notifications/{notificationId}',
      'match /recoveryRecords/{recordId}',
    ];
    for (const block of expectedCollections) {
      expect(rulesContent).toContain(block);
    }
    expect(Object.keys(blueprint.firestore).length).toBeGreaterThanOrEqual(8);
  });
});
