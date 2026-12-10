import { auth } from './firebase';
import type { ConfidenceTier, ScoreBreakdown } from '../types/domain';

async function authFetch<T>(url: string, body: unknown): Promise<T> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('You must be signed in to perform AI analysis.');
  }
  const token = await user.getIdToken();
  const response = await fetch(url, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify(body),
  });

  const data = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export interface AnalyzeItemResponse {
  visualSummary: string;
  extractedTags: string[];
  suggestedVerificationQuestions: string[];
  missingInfoSuggestions: string[];
}

export function requestItemAnalysis(payload: {
  itemName: string;
  category: string;
  description: string;
  colour: string;
  brand?: string;
  distinctiveFeatures?: string;
  imageBase64?: string;
  imageMimeType?: string;
}): Promise<AnalyzeItemResponse> {
  return authFetch<AnalyzeItemResponse>('/api/ai/analyze-item', payload);
}

export interface AiMatchCandidateResult {
  foundItemId: string;
  overallScore: number;
  confidenceTier: ConfidenceTier;
  scoreBreakdown: ScoreBreakdown;
  explanation: string;
}

export function requestAiMatching(payload: {
  lostItem: {
    id: string;
    itemName: string;
    category: string;
    description: string;
    colour: string;
    brand?: string;
    location: string;
    dateStr: string;
    distinctiveFeatures?: string;
    aiVisualSummary?: string;
    aiExtractedTags?: string[];
    imageUrl?: string;
  };
  foundItems: Array<{
    id: string;
    itemName: string;
    category: string;
    description: string;
    colour: string;
    brand?: string;
    location: string;
    dateStr: string;
    aiVisualSummary?: string;
    aiExtractedTags?: string[];
    imageUrl?: string;
  }>;
}): Promise<{ matches: AiMatchCandidateResult[] }> {
  return authFetch<{ matches: AiMatchCandidateResult[] }>('/api/ai/match-items', payload);
}

export function requestDetectiveChat(payload: {
  messages: Array<{ role: 'user' | 'model'; text: string }>;
  userContext: {
    lostItems: Array<{
      itemName: string;
      category: string;
      colour: string;
      location: string;
      dateLost: string;
      status: string;
      description: string;
    }>;
    foundItemsSummary: Array<{
      itemName: string;
      category: string;
      colour: string;
      location: string;
      dateFound: string;
    }>;
    matchesSummary: Array<{
      lostItemName: string;
      foundItemName: string;
      overallScore: number;
      confidenceTier: string;
      explanation: string;
    }>;
  };
}): Promise<{ reply: string }> {
  return authFetch<{ reply: string }>('/api/ai/detective-chat', payload);
}

export function requestClaimAdvisory(payload: {
  itemName: string;
  verificationQuestions: string[];
  claimantAnswers: string;
  secretFeatures: string;
}): Promise<{
  alignmentSummary: string;
  keyMatches: string[];
  discrepancies: string[];
  advisoryNote: string;
}> {
  return authFetch('/api/ai/compare-claim', payload);
}
