import {
  collection,
  deleteDoc,
  doc,
  getCountFromServer,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';
import { db } from './firebase';
import { handleFirestoreError, OperationType } from './firestoreError';
import { clampStr, FIELD_LIMITS, sanitizeTagList } from './validation';
import type {
  ClaimRecord,
  ClaimStatus,
  FoundItem,
  FoundItemSecrets,
  LostItem,
  MatchRecord,
  NotificationItem,
  NotificationType,
  PlatformStats,
  RecoveryRecord,
  UserProfile,
} from '../types/domain';

function makeDocId(prefix: string): string {
  const rand = Math.random().toString(36).slice(2, 10);
  return `${prefix}_${Date.now()}_${rand}`;
}

export async function fetchPlatformStats(): Promise<PlatformStats> {
  try {
    const [lostSnap, foundSnap, recSnap] = await Promise.all([
      getCountFromServer(query(collection(db, 'lostItems'), where('visibility', '==', 'public'))),
      getCountFromServer(query(collection(db, 'foundItems'), where('visibility', '==', 'public'))),
      getCountFromServer(query(collection(db, 'recoveryRecords'), where('visibility', '==', 'public'))),
    ]);
    return {
      lostCount: lostSnap.data().count,
      foundCount: foundSnap.data().count,
      recoveredCount: recSnap.data().count,
    };
  } catch {
    return { lostCount: 0, foundCount: 0, recoveredCount: 0 };
  }
}

export async function fetchPublicLostItems(maxItems = 50): Promise<LostItem[]> {
  try {
    const q = query(
      collection(db, 'lostItems'),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LostItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lostItems');
  }
}

export async function fetchPublicFoundItems(maxItems = 50): Promise<FoundItem[]> {
  try {
    const q = query(
      collection(db, 'foundItems'),
      where('visibility', '==', 'public'),
      orderBy('createdAt', 'desc'),
      limit(maxItems)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoundItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'foundItems');
  }
}

export async function fetchUserLostItems(uid: string): Promise<LostItem[]> {
  try {
    const q = query(
      collection(db, 'lostItems'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LostItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'lostItems');
  }
}

export async function fetchUserFoundItems(uid: string): Promise<FoundItem[]> {
  try {
    const q = query(
      collection(db, 'foundItems'),
      where('ownerId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(50)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoundItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'foundItems');
  }
}

export async function createLostItemReport(input: {
  ownerId: string;
  ownerName: string;
  itemName: string;
  category: LostItem['category'];
  description: string;
  imageUrl?: string;
  aiVisualSummary?: string;
  aiExtractedTags?: string[];
  dateLost: string;
  timeLost?: string;
  location: string;
  brand?: string;
  colour: string;
  distinctiveFeatures?: string;
  contactPreference: LostItem['contactPreference'];
}): Promise<string> {
  const id = makeDocId('lost');
  const payload: Record<string, unknown> = {
    ownerId: input.ownerId,
    ownerName: clampStr(input.ownerName, FIELD_LIMITS.displayNameMax) || 'Member',
    itemName: clampStr(input.itemName, FIELD_LIMITS.itemNameMax),
    category: input.category,
    description: clampStr(input.description, FIELD_LIMITS.descriptionMax),
    dateLost: input.dateLost,
    location: clampStr(input.location, FIELD_LIMITS.locationMax),
    colour: clampStr(input.colour, FIELD_LIMITS.colourMax),
    contactPreference: input.contactPreference,
    visibility: 'public',
    status: 'open',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.imageUrl) payload.imageUrl = clampStr(input.imageUrl, FIELD_LIMITS.imageUrlMax);
  if (input.aiVisualSummary) payload.aiVisualSummary = clampStr(input.aiVisualSummary, FIELD_LIMITS.aiSummaryMax);
  if (input.aiExtractedTags && input.aiExtractedTags.length > 0) {
    payload.aiExtractedTags = sanitizeTagList(input.aiExtractedTags);
  }
  if (input.timeLost) payload.timeLost = clampStr(input.timeLost, 20);
  if (input.brand) payload.brand = clampStr(input.brand, FIELD_LIMITS.brandMax);
  if (input.distinctiveFeatures) {
    payload.distinctiveFeatures = clampStr(input.distinctiveFeatures, FIELD_LIMITS.distinctiveFeaturesMax);
  }

  try {
    await setDoc(doc(db, 'lostItems', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `lostItems/${id}`);
  }
}

export async function updateLostItemReport(
  itemId: string,
  updates: Partial<
    Pick<
      LostItem,
      | 'itemName'
      | 'category'
      | 'description'
      | 'dateLost'
      | 'timeLost'
      | 'location'
      | 'brand'
      | 'colour'
      | 'distinctiveFeatures'
      | 'contactPreference'
      | 'status'
      | 'visibility'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.itemName !== undefined) payload.itemName = clampStr(updates.itemName, FIELD_LIMITS.itemNameMax);
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.description !== undefined) payload.description = clampStr(updates.description, FIELD_LIMITS.descriptionMax);
  if (updates.dateLost !== undefined) payload.dateLost = updates.dateLost;
  if (updates.timeLost !== undefined) payload.timeLost = clampStr(updates.timeLost, 20);
  if (updates.location !== undefined) payload.location = clampStr(updates.location, FIELD_LIMITS.locationMax);
  if (updates.brand !== undefined) payload.brand = clampStr(updates.brand, FIELD_LIMITS.brandMax);
  if (updates.colour !== undefined) payload.colour = clampStr(updates.colour, FIELD_LIMITS.colourMax);
  if (updates.distinctiveFeatures !== undefined) {
    payload.distinctiveFeatures = clampStr(updates.distinctiveFeatures, FIELD_LIMITS.distinctiveFeaturesMax);
  }
  if (updates.contactPreference !== undefined) payload.contactPreference = updates.contactPreference;
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.visibility !== undefined) payload.visibility = updates.visibility;

  try {
    await updateDoc(doc(db, 'lostItems', itemId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `lostItems/${itemId}`);
  }
}

export async function deleteLostItemReport(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'lostItems', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `lostItems/${itemId}`);
  }
}

export async function createFoundItemReport(input: {
  ownerId: string;
  ownerName: string;
  itemName: string;
  category: FoundItem['category'];
  description: string;
  imageUrl?: string;
  aiVisualSummary?: string;
  aiExtractedTags?: string[];
  dateFound: string;
  location: string;
  brand?: string;
  colour: string;
  publicHints?: string;
  verificationQuestionPrompt?: string;
  secretFeatures: string;
  exactPickupNote?: string;
}): Promise<string> {
  const id = makeDocId('found');
  const publicPayload: Record<string, unknown> = {
    ownerId: input.ownerId,
    ownerName: clampStr(input.ownerName, FIELD_LIMITS.displayNameMax) || 'Finder',
    itemName: clampStr(input.itemName, FIELD_LIMITS.itemNameMax),
    category: input.category,
    description: clampStr(input.description, FIELD_LIMITS.descriptionMax),
    dateFound: input.dateFound,
    location: clampStr(input.location, FIELD_LIMITS.locationMax),
    colour: clampStr(input.colour, FIELD_LIMITS.colourMax),
    visibility: 'public',
    status: 'available',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };

  if (input.imageUrl) publicPayload.imageUrl = clampStr(input.imageUrl, FIELD_LIMITS.imageUrlMax);
  if (input.aiVisualSummary) publicPayload.aiVisualSummary = clampStr(input.aiVisualSummary, FIELD_LIMITS.aiSummaryMax);
  if (input.aiExtractedTags && input.aiExtractedTags.length > 0) {
    publicPayload.aiExtractedTags = sanitizeTagList(input.aiExtractedTags);
  }
  if (input.brand) publicPayload.brand = clampStr(input.brand, FIELD_LIMITS.brandMax);
  if (input.publicHints) publicPayload.publicHints = clampStr(input.publicHints, FIELD_LIMITS.publicHintsMax);
  if (input.verificationQuestionPrompt) {
    publicPayload.verificationQuestionPrompt = clampStr(
      input.verificationQuestionPrompt,
      FIELD_LIMITS.questionPromptMax
    );
  }

  const secretPayload: Record<string, unknown> = {
    ownerId: input.ownerId,
    secretFeatures: clampStr(input.secretFeatures, FIELD_LIMITS.secretFeaturesMax),
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.exactPickupNote) {
    secretPayload.exactPickupNote = clampStr(input.exactPickupNote, FIELD_LIMITS.exactPickupNoteMax);
  }

  try {
    // Write parent found item first so Master Gate exists() on secrets passes cleanly
    await setDoc(doc(db, 'foundItems', id), publicPayload);
    await setDoc(doc(db, 'foundItems', id, 'private', 'secrets'), secretPayload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `foundItems/${id}`);
  }
}

export async function fetchFoundItemSecrets(itemId: string): Promise<FoundItemSecrets | null> {
  try {
    const snap = await getDoc(doc(db, 'foundItems', itemId, 'private', 'secrets'));
    return snap.exists() ? (snap.data() as FoundItemSecrets) : null;
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `foundItems/${itemId}/private/secrets`);
  }
}

export async function updateFoundItemReport(
  itemId: string,
  updates: Partial<
    Pick<
      FoundItem,
      | 'itemName'
      | 'category'
      | 'description'
      | 'dateFound'
      | 'location'
      | 'brand'
      | 'colour'
      | 'publicHints'
      | 'verificationQuestionPrompt'
      | 'status'
      | 'visibility'
    >
  >
): Promise<void> {
  const payload: Record<string, unknown> = { updatedAt: serverTimestamp() };
  if (updates.itemName !== undefined) payload.itemName = clampStr(updates.itemName, FIELD_LIMITS.itemNameMax);
  if (updates.category !== undefined) payload.category = updates.category;
  if (updates.description !== undefined) payload.description = clampStr(updates.description, FIELD_LIMITS.descriptionMax);
  if (updates.dateFound !== undefined) payload.dateFound = updates.dateFound;
  if (updates.location !== undefined) payload.location = clampStr(updates.location, FIELD_LIMITS.locationMax);
  if (updates.brand !== undefined) payload.brand = clampStr(updates.brand, FIELD_LIMITS.brandMax);
  if (updates.colour !== undefined) payload.colour = clampStr(updates.colour, FIELD_LIMITS.colourMax);
  if (updates.publicHints !== undefined) payload.publicHints = clampStr(updates.publicHints, FIELD_LIMITS.publicHintsMax);
  if (updates.verificationQuestionPrompt !== undefined) {
    payload.verificationQuestionPrompt = clampStr(
      updates.verificationQuestionPrompt,
      FIELD_LIMITS.questionPromptMax
    );
  }
  if (updates.status !== undefined) payload.status = updates.status;
  if (updates.visibility !== undefined) payload.visibility = updates.visibility;

  try {
    await updateDoc(doc(db, 'foundItems', itemId), payload);
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `foundItems/${itemId}`);
  }
}

export async function deleteFoundItemReport(itemId: string): Promise<void> {
  try {
    await deleteDoc(doc(db, 'foundItems', itemId, 'private', 'secrets')).catch(() => {});
    await deleteDoc(doc(db, 'foundItems', itemId));
  } catch (err) {
    handleFirestoreError(err, OperationType.DELETE, `foundItems/${itemId}`);
  }
}

export async function createNotification(input: {
  recipientId: string;
  actorId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityId?: string;
}): Promise<string> {
  const id = makeDocId('notif');
  const payload: Record<string, unknown> = {
    recipientId: input.recipientId,
    actorId: input.actorId,
    type: input.type,
    title: clampStr(input.title, 150),
    message: clampStr(input.message, 600),
    read: false,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.relatedEntityId) payload.relatedEntityId = clampStr(input.relatedEntityId, 128);

  try {
    await setDoc(doc(db, 'notifications', id), payload);
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `notifications/${id}`);
  }
}

export async function fetchUserMatches(uid: string): Promise<MatchRecord[]> {
  try {
    const [asLostSnap, asFoundSnap] = await Promise.all([
      getDocs(query(collection(db, 'matches'), where('lostOwnerId', '==', uid), limit(40))),
      getDocs(query(collection(db, 'matches'), where('foundOwnerId', '==', uid), limit(40))),
    ]);
    const map = new Map<string, MatchRecord>();
    for (const d of [...asLostSnap.docs, ...asFoundSnap.docs]) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<MatchRecord, 'id'>) });
    }
    return Array.from(map.values()).sort((a, b) => b.overallScore - a.overallScore);
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'matches');
  }
}

export async function saveMatchSuggestions(input: {
  lostItem: LostItem;
  matches: Array<{
    foundItem: FoundItem;
    overallScore: number;
    confidenceTier: MatchRecord['confidenceTier'];
    scoreBreakdown: MatchRecord['scoreBreakdown'];
    explanation: string;
  }>;
  actorId: string;
}): Promise<void> {
  for (const m of input.matches) {
    const deterministicId = `m_${input.lostItem.id}_${m.foundItem.id}`.slice(0, 120);
    const existingSnap = await getDoc(doc(db, 'matches', deterministicId)).catch(() => null);
    if (existingSnap?.exists()) continue;

    const payload = {
      lostItemId: input.lostItem.id,
      foundItemId: m.foundItem.id,
      lostOwnerId: input.lostItem.ownerId,
      foundOwnerId: m.foundItem.ownerId,
      lostItemName: clampStr(input.lostItem.itemName, 120),
      foundItemName: clampStr(m.foundItem.itemName, 120),
      category: input.lostItem.category,
      overallScore: m.overallScore,
      confidenceTier: m.confidenceTier,
      scoreBreakdown: m.scoreBreakdown,
      explanation: clampStr(m.explanation, 1500),
      source: 'ai_suggested' as const,
      status: 'suggested' as const,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    };

    try {
      await setDoc(doc(db, 'matches', deterministicId), payload);
      await createNotification({
        recipientId: input.lostItem.ownerId,
        actorId: input.actorId,
        type: 'match_found',
        title: `Potential match found for ${input.lostItem.itemName}`,
        message: `AI Detective found a ${m.confidenceTier} potential match (${m.overallScore}%) with "${m.foundItem.itemName}". Review details to submit verification.`,
        relatedEntityId: deterministicId,
      });
    } catch (err) {
      handleFirestoreError(err, OperationType.CREATE, `matches/${deterministicId}`);
    }
  }
}

export async function fetchUserClaims(uid: string): Promise<ClaimRecord[]> {
  try {
    const [asClaimant, asFinder] = await Promise.all([
      getDocs(query(collection(db, 'claims'), where('claimantId', '==', uid), limit(40))),
      getDocs(query(collection(db, 'claims'), where('finderId', '==', uid), limit(40))),
    ]);
    const map = new Map<string, ClaimRecord>();
    for (const d of [...asClaimant.docs, ...asFinder.docs]) {
      map.set(d.id, { id: d.id, ...(d.data() as Omit<ClaimRecord, 'id'>) });
    }
    return Array.from(map.values());
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'claims');
  }
}

export async function submitOwnershipClaim(input: {
  matchId?: string;
  lostItem: LostItem;
  foundItem: FoundItem;
  claimantId: string;
  claimantName: string;
  verificationQuestions: string[];
  claimantAnswers: string;
}): Promise<string> {
  if (input.claimantId === input.foundItem.ownerId) {
    throw new Error('You cannot submit an ownership claim on your own found-item listing.');
  }

  const id = makeDocId('claim');
  const payload: Record<string, unknown> = {
    lostItemId: input.lostItem.id,
    foundItemId: input.foundItem.id,
    itemName: clampStr(input.foundItem.itemName, 120),
    claimantId: input.claimantId,
    claimantName: clampStr(input.claimantName, 80) || 'Claimant',
    finderId: input.foundItem.ownerId,
    finderName: clampStr(input.foundItem.ownerName, 80) || 'Finder',
    verificationQuestions: input.verificationQuestions.slice(0, 5).map((q) => clampStr(q, 300)),
    claimantAnswers: clampStr(input.claimantAnswers, FIELD_LIMITS.claimAnswersMax),
    status: 'pending' as ClaimStatus,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  };
  if (input.matchId) payload.matchId = clampStr(input.matchId, 128);

  try {
    await setDoc(doc(db, 'claims', id), payload);
    if (input.matchId) {
      await updateDoc(doc(db, 'matches', input.matchId), {
        status: 'claim_requested',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    await createNotification({
      recipientId: input.foundItem.ownerId,
      actorId: input.claimantId,
      type: 'verification_requested',
      title: `Ownership verification requested for ${input.foundItem.itemName}`,
      message: `${input.claimantName} submitted verification answers for your found item. Please review and approve or reject.`,
      relatedEntityId: id,
    });
    return id;
  } catch (err) {
    handleFirestoreError(err, OperationType.CREATE, `claims/${id}`);
  }
}

export async function reviewClaimDecision(input: {
  claim: ClaimRecord;
  actorId: string;
  decision: 'approved' | 'rejected';
  finderDecisionNote: string;
  aiComparisonSummary?: string;
}): Promise<void> {
  const payload: Record<string, unknown> = {
    status: input.decision,
    finderDecisionNote: clampStr(input.finderDecisionNote, FIELD_LIMITS.noteMax),
    updatedAt: serverTimestamp(),
  };
  if (input.aiComparisonSummary) {
    payload.aiComparisonSummary = clampStr(input.aiComparisonSummary, 1500);
  }

  try {
    await updateDoc(doc(db, 'claims', input.claim.id), payload);
    await createNotification({
      recipientId: input.claim.claimantId,
      actorId: input.actorId,
      type: input.decision === 'approved' ? 'claim_approved' : 'claim_rejected',
      title:
        input.decision === 'approved'
          ? `Claim approved for ${input.claim.itemName}`
          : `Claim declined for ${input.claim.itemName}`,
      message:
        input.decision === 'approved'
          ? `The finder approved your ownership verification! Confirm handoff in Claim Requests once you recover the item.`
          : `The finder could not confirm ownership from your answers. Note: ${input.finderDecisionNote || 'No note added.'}`,
      relatedEntityId: input.claim.id,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `claims/${input.claim.id}`);
  }
}

export async function disputeRejectedClaim(input: {
  claim: ClaimRecord;
  actorId: string;
  disputeReason: string;
}): Promise<void> {
  try {
    await updateDoc(doc(db, 'claims', input.claim.id), {
      status: 'disputed',
      disputeReason: clampStr(input.disputeReason, FIELD_LIMITS.noteMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `claims/${input.claim.id}`);
  }
}

export async function completeRecoveryHandoff(input: {
  claim: ClaimRecord;
  actorId: string;
  category: string;
  location: string;
}): Promise<void> {
  const recId = makeDocId('rec');
  try {
    await updateDoc(doc(db, 'claims', input.claim.id), {
      status: 'completed',
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'recoveryRecords', recId), {
      claimId: input.claim.id,
      lostItemId: input.claim.lostItemId,
      foundItemId: input.claim.foundItemId,
      itemName: clampStr(input.claim.itemName, 120),
      category: input.category || 'Other',
      claimantId: input.claim.claimantId,
      finderId: input.claim.finderId,
      location: clampStr(input.location, 200),
      visibility: 'public',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await updateDoc(doc(db, 'lostItems', input.claim.lostItemId), {
      status: 'recovered',
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    await updateDoc(doc(db, 'foundItems', input.claim.foundItemId), {
      status: 'recovered',
      updatedAt: serverTimestamp(),
    }).catch(() => {});

    if (input.claim.matchId) {
      await updateDoc(doc(db, 'matches', input.claim.matchId), {
        status: 'verified',
        updatedAt: serverTimestamp(),
      }).catch(() => {});
    }

    const otherParty =
      input.actorId === input.claim.claimantId ? input.claim.finderId : input.claim.claimantId;

    await createNotification({
      recipientId: otherParty,
      actorId: input.actorId,
      type: 'recovery_completed',
      title: `Item recovery completed: ${input.claim.itemName}`,
      message: `Recovery handoff has been logged and both listings have been marked as recovered.`,
      relatedEntityId: recId,
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `claims/${input.claim.id}`);
  }
}

export async function fetchUserNotifications(uid: string): Promise<NotificationItem[]> {
  try {
    const q = query(
      collection(db, 'notifications'),
      where('recipientId', '==', uid),
      orderBy('createdAt', 'desc'),
      limit(40)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<NotificationItem, 'id'>) }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'notifications');
  }
}

export async function markNotificationRead(notificationId: string): Promise<void> {
  try {
    await updateDoc(doc(db, 'notifications', notificationId), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `notifications/${notificationId}`);
  }
}

export async function markAllNotificationsRead(notifications: NotificationItem[]): Promise<void> {
  const unread = notifications.filter((n) => !n.read).slice(0, 20);
  if (unread.length === 0) return;
  const batch = writeBatch(db);
  for (const n of unread) {
    batch.update(doc(db, 'notifications', n.id), {
      read: true,
      updatedAt: serverTimestamp(),
    });
  }
  try {
    await batch.commit();
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, 'notifications');
  }
}

// -----------------------------------------------------------------------------
// Admin Queries & Actions
// -----------------------------------------------------------------------------
export async function fetchAdminOverviewData(): Promise<{
  lostItems: LostItem[];
  foundItems: FoundItem[];
  claims: ClaimRecord[];
  users: UserProfile[];
  recoveries: RecoveryRecord[];
}> {
  try {
    const [lostSnap, foundSnap, claimSnap, userSnap, recSnap] = await Promise.all([
      getDocs(query(collection(db, 'lostItems'), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'foundItems'), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'claims'), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'users'), orderBy('createdAt', 'desc'), limit(60))),
      getDocs(query(collection(db, 'recoveryRecords'), orderBy('createdAt', 'desc'), limit(60))),
    ]);

    return {
      lostItems: lostSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<LostItem, 'id'>) })),
      foundItems: foundSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<FoundItem, 'id'>) })),
      claims: claimSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ClaimRecord, 'id'>) })),
      users: userSnap.docs.map((d) => d.data() as UserProfile),
      recoveries: recSnap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<RecoveryRecord, 'id'>) })),
    };
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, 'admin-overview');
  }
}

export async function adminRemoveListing(
  type: 'lost' | 'found',
  itemId: string,
  reason: string
): Promise<void> {
  const col = type === 'lost' ? 'lostItems' : 'foundItems';
  try {
    await updateDoc(doc(db, col, itemId), {
      status: 'removed',
      visibility: 'private',
      flaggedReason: clampStr(reason, 500) || 'Removed by administrator',
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `${col}/${itemId}`);
  }
}

export async function adminToggleUserStatus(
  userId: string,
  nextStatus: 'active' | 'suspended'
): Promise<void> {
  try {
    await updateDoc(doc(db, 'users', userId), {
      accountStatus: nextStatus,
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `users/${userId}`);
  }
}

export async function adminResolveDispute(
  claimId: string,
  resolutionStatus: 'approved' | 'rejected',
  adminNote: string
): Promise<void> {
  try {
    await updateDoc(doc(db, 'claims', claimId), {
      status: resolutionStatus,
      adminResolutionNote: clampStr(adminNote, FIELD_LIMITS.noteMax),
      updatedAt: serverTimestamp(),
    });
  } catch (err) {
    handleFirestoreError(err, OperationType.UPDATE, `claims/${claimId}`);
  }
}

// Explicit admin-triggered starter listing seed (<= 4 docs, never runs automatically on mount)
export async function seedStarterShowcaseListings(adminUid: string, adminName: string): Promise<number> {
  const today = new Date().toISOString().slice(0, 10);
  const samples = [
    {
      id: 'sample_found_backpack',
      itemName: 'Slate Navy Canvas Commuter Backpack',
      category: 'Bags' as const,
      description:
        'Found near the Central Station North Concourse seating bench. Slate-navy waxed canvas body with dark brown leather top flap, twin brass buckles, and front zip pocket.',
      imageUrl: '/src/assets/images/sample_commuter_backpack_1796895007846.jpg',
      aiVisualSummary:
        'Slate-navy canvas backpack with dark brown leather trim, brass buckle straps, side water-bottle pocket, and stitched front brand patch.',
      aiExtractedTags: ['backpack', 'navy', 'canvas', 'leather', 'brass buckles', 'commuter'],
      dateFound: today,
      location: 'Central Station North Concourse',
      brand: 'Kingsley & Co.',
      colour: 'Navy Blue',
      publicHints: 'Contains personal work/study items inside main compartment.',
      verificationQuestionPrompt: 'What metal water bottle color and notebook sticker are inside the side/main pockets?',
      secretFeatures: 'Matte black stainless bottle in right side pocket; hardcover dot-grid notebook with red ribbon bookmark inside.',
    },
    {
      id: 'sample_found_headphones',
      itemName: 'Matte Charcoal Over-Ear Wireless Headphones',
      category: 'Electronics' as const,
      description:
        'Left on a quiet study table on the 2nd floor of Civic Public Library. Matte charcoal earcups with brushed silver aluminum swivel hinges and cushioned headband.',
      imageUrl: '/src/assets/images/sample_wireless_headphones_1796895009499.jpg',
      aiVisualSummary:
        'Over-ear matte dark charcoal wireless headphones featuring brushed aluminum hinges, perforated outer speaker grilles, and soft leatherette ear pads.',
      aiExtractedTags: ['headphones', 'wireless', 'charcoal', 'black', 'silver hinges', 'electronics'],
      dateFound: today,
      location: 'Civic Public Library, 2nd Floor',
      brand: 'Sony / Studio Series',
      colour: 'Charcoal Black',
      publicHints: 'Powered off with a small LED indicator near the power button.',
      verificationQuestionPrompt: 'Which side has a minor scuff mark and what is the Bluetooth pairing name?',
      secretFeatures: 'Fine 1cm hairline scratch on the left brushed-silver hinge; Bluetooth name appears as "Alex-Studio-NC".',
    },
    {
      id: 'sample_found_watch',
      itemName: 'Brushed Steel Watch with Midnight Blue Dial',
      category: 'Jewellery' as const,
      description:
        'Discovered in the locker room bench area at Harbor Fitness Club. Brushed stainless steel case, minimalist midnight-blue dial, silver baton hands, and cognac leather strap.',
      imageUrl: '/src/assets/images/sample_steel_chronograph_1796895092080.jpg',
      aiVisualSummary:
        'Round brushed stainless steel analog wristwatch with deep navy sunburst dial, minimalist baton indices, and stitched brown cognac leather strap.',
      aiExtractedTags: ['wristwatch', 'steel', 'navy dial', 'cognac leather', 'minimalist'],
      dateFound: today,
      location: 'Harbor Fitness Club',
      brand: 'Minimalist',
      colour: 'Silver & Navy',
      publicHints: 'Leather strap shows light daily creasing near the fourth buckle hole.',
      verificationQuestionPrompt: 'Is there an engraving or date etched on the stainless caseback?',
      secretFeatures: 'Caseback has laser-etched initials "M.R. 2024" above the water-resistance stamp.',
    },
  ];

  let created = 0;
  for (const s of samples) {
    const existing = await getDoc(doc(db, 'foundItems', s.id));
    if (existing.exists()) continue;

    await setDoc(doc(db, 'foundItems', s.id), {
      ownerId: adminUid,
      ownerName: clampStr(adminName, 80) || 'Platform Steward',
      itemName: s.itemName,
      category: s.category,
      description: s.description,
      imageUrl: s.imageUrl,
      aiVisualSummary: s.aiVisualSummary,
      aiExtractedTags: s.aiExtractedTags,
      dateFound: s.dateFound,
      location: s.location,
      brand: s.brand,
      colour: s.colour,
      publicHints: s.publicHints,
      verificationQuestionPrompt: s.verificationQuestionPrompt,
      visibility: 'public',
      status: 'available',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, 'foundItems', s.id, 'private', 'secrets'), {
      ownerId: adminUid,
      secretFeatures: s.secretFeatures,
      exactPickupNote: 'Front Desk Security Locker #4 (bring photo ID).',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    created += 1;
  }

  return created;
}
