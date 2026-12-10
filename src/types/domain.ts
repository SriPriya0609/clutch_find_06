export type ItemCategory =
  | 'Electronics'
  | 'Bags'
  | 'Documents'
  | 'Jewellery'
  | 'Clothing'
  | 'Accessories'
  | 'Books'
  | 'Other';

export const ITEM_CATEGORIES: ItemCategory[] = [
  'Electronics',
  'Bags',
  'Documents',
  'Jewellery',
  'Clothing',
  'Accessories',
  'Books',
  'Other',
];

export type ContactPreference = 'in_app' | 'email' | 'phone';
export type LostItemStatus = 'open' | 'matched' | 'recovered' | 'archived' | 'removed';
export type FoundItemStatus = 'available' | 'claim_pending' | 'recovered' | 'archived' | 'removed';
export type ConfidenceTier = 'high' | 'possible' | 'low';
export type ClaimStatus = 'pending' | 'approved' | 'rejected' | 'disputed' | 'completed';
export type NotificationType =
  | 'match_found'
  | 'match_requested'
  | 'verification_requested'
  | 'claim_approved'
  | 'claim_rejected'
  | 'recovery_completed'
  | 'admin_notice';

export interface UserProfile {
  uid: string;
  displayName: string;
  photoURL?: string;
  role: 'user' | 'admin';
  accountStatus: 'active' | 'suspended';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface UserPrivateInfo {
  uid: string;
  email: string;
  phone?: string;
  preferredContact: ContactPreference;
  notifyMatches: boolean;
  notifyClaims: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface LostItem {
  id: string;
  ownerId: string;
  ownerName: string;
  itemName: string;
  category: ItemCategory;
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
  contactPreference: ContactPreference;
  visibility: 'public' | 'private';
  status: LostItemStatus;
  flaggedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FoundItem {
  id: string;
  ownerId: string;
  ownerName: string;
  itemName: string;
  category: ItemCategory;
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
  visibility: 'public' | 'private';
  status: FoundItemStatus;
  flaggedReason?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface FoundItemSecrets {
  ownerId: string;
  secretFeatures: string;
  exactPickupNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ScoreBreakdown {
  imageSimilarity: number;
  descriptionSimilarity: number;
  categorySimilarity: number;
  colorBrandSimilarity: number;
  locationProximity: number;
  dateProximity: number;
}

export interface MatchRecord {
  id: string;
  lostItemId: string;
  foundItemId: string;
  lostOwnerId: string;
  foundOwnerId: string;
  lostItemName: string;
  foundItemName: string;
  category: string;
  overallScore: number;
  confidenceTier: ConfidenceTier;
  scoreBreakdown: ScoreBreakdown;
  explanation: string;
  source: 'ai_suggested';
  status: 'suggested' | 'claim_requested' | 'dismissed' | 'verified';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface ClaimRecord {
  id: string;
  matchId?: string;
  lostItemId: string;
  foundItemId: string;
  itemName: string;
  claimantId: string;
  claimantName: string;
  finderId: string;
  finderName: string;
  verificationQuestions: string[];
  claimantAnswers: string;
  aiComparisonSummary?: string;
  status: ClaimStatus;
  finderDecisionNote?: string;
  disputeReason?: string;
  adminResolutionNote?: string;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface NotificationItem {
  id: string;
  recipientId: string;
  actorId: string;
  type: NotificationType;
  title: string;
  message: string;
  relatedEntityId?: string;
  read: boolean;
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface RecoveryRecord {
  id: string;
  claimId: string;
  lostItemId: string;
  foundItemId: string;
  itemName: string;
  category: string;
  claimantId: string;
  finderId: string;
  location?: string;
  visibility: 'public';
  createdAt?: unknown;
  updatedAt?: unknown;
}

export interface PlatformStats {
  lostCount: number;
  foundCount: number;
  recoveredCount: number;
}

export type AppView =
  | 'home'
  | 'browse'
  | 'report-lost'
  | 'report-found'
  | 'dashboard'
  | 'detective'
  | 'admin'
  | 'auth';
