import { GoogleGenAI, Type } from '@google/genai';
import type { GenerateContentResponse } from '@google/genai';
import {
  classifyConfidenceTier,
  computeWeightedScore,
  prefilterCandidates,
} from './scoring.ts';
import type { ItemScoreInput, ScoreBreakdown, ConfidenceTier } from './scoring.ts';

const MODEL_NAME = 'gemini-4-hydrogen';

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
    throw new Error('GEMINI_API_KEY is not configured on the server.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

async function withRetry<T>(fn: () => Promise<T>, maxRetries = 2): Promise<T> {
  let lastError: unknown;
  for (let attempt = 0; attempt <= maxRetries; attempt += 1) {
    try {
      return await fn();
    } catch (error) {
      lastError = error;
      if (attempt < maxRetries) {
        await new Promise((resolve) => setTimeout(resolve, 600 * (attempt + 1)));
      }
    }
  }
  throw lastError;
}

export interface AnalyzeItemInput {
  itemName: string;
  category: string;
  description: string;
  colour: string;
  brand?: string;
  distinctiveFeatures?: string;
  imageBase64?: string;
  imageMimeType?: string;
}

export interface AnalyzeItemResult {
  visualSummary: string;
  extractedTags: string[];
  suggestedVerificationQuestions: string[];
  missingInfoSuggestions: string[];
}

export async function analyzeItemWithGemini(input: AnalyzeItemInput): Promise<AnalyzeItemResult> {
  const ai = getGeminiClient();

  const textPrompt = `Analyze this lost/found item report for a Lost & Found matching platform.
Item Name: ${input.itemName}
Category: ${input.category}
Colour: ${input.colour}
Brand: ${input.brand || 'Not specified'}
Description: ${input.description}
Distinctive Features: ${input.distinctiveFeatures || 'None listed'}

Tasks:
1. Summarize visible and physical characteristics concisely (under 300 characters). If an image is provided, describe key visual details (shape, material, markings, wear, logos).
2. Extract up to 8 concise lowercase keyword tags describing the item type, material, color, and notable features.
3. Suggest 2 private verification questions that a finder could ask a claimant to confirm ownership without exposing secrets.
4. List 1-2 short suggestions for missing details that would improve match accuracy (empty array if description is thorough).`;

  const parts: Array<{ text: string } | { inlineData: { mimeType: string; data: string } }> = [];
  if (input.imageBase64 && input.imageMimeType) {
    parts.push({
      inlineData: {
        mimeType: input.imageMimeType,
        data: input.imageBase64,
      },
    });
  }
  parts.push({ text: textPrompt });

  const response: GenerateContentResponse = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: { parts },
      config: {
        systemInstruction:
          'You are a careful forensic Lost & Found analyst. Only describe observable facts from the text or image. Never invent serial numbers or brand names that are not present.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            visualSummary: { type: Type.STRING },
            extractedTags: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            suggestedVerificationQuestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
            missingInfoSuggestions: {
              type: Type.ARRAY,
              items: { type: Type.STRING },
            },
          },
          required: [
            'visualSummary',
            'extractedTags',
            'suggestedVerificationQuestions',
            'missingInfoSuggestions',
          ],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text || '{}').trim()) as Partial<AnalyzeItemResult>;
  return {
    visualSummary: String(parsed.visualSummary || input.description).slice(0, 1400),
    extractedTags: Array.isArray(parsed.extractedTags)
      ? parsed.extractedTags.slice(0, 10).map((t) => String(t).slice(0, 50))
      : [],
    suggestedVerificationQuestions: Array.isArray(parsed.suggestedVerificationQuestions)
      ? parsed.suggestedVerificationQuestions.slice(0, 3).map((q) => String(q).slice(0, 260))
      : [],
    missingInfoSuggestions: Array.isArray(parsed.missingInfoSuggestions)
      ? parsed.missingInfoSuggestions.slice(0, 3).map((s) => String(s).slice(0, 240))
      : [],
  };
}

export interface EvaluatedMatch {
  foundItemId: string;
  overallScore: number;
  confidenceTier: ConfidenceTier;
  scoreBreakdown: ScoreBreakdown;
  explanation: string;
}

export async function evaluateMatchesWithGemini(
  lostItem: ItemScoreInput,
  foundItems: ItemScoreInput[]
): Promise<EvaluatedMatch[]> {
  const candidates = prefilterCandidates(lostItem, foundItems, 10);
  if (candidates.length === 0) {
    return [];
  }

  const ai = getGeminiClient();

  const candidatePayload = candidates.map((c) => ({
    foundItemId: c.candidate.id,
    itemName: c.candidate.itemName,
    category: c.candidate.category,
    colour: c.candidate.colour,
    brand: c.candidate.brand || 'Unspecified',
    description: c.candidate.description,
    aiVisualSummary: c.candidate.aiVisualSummary || '',
    aiExtractedTags: c.candidate.aiExtractedTags || [],
    location: c.candidate.location,
    dateFound: c.candidate.dateStr,
    baselineScores: c.baseline,
  }));

  const prompt = `Evaluate potential Lost & Found matches between this LOST item and candidate FOUND items.
IMPORTANT RULES:
- Do NOT match unrelated items just because they share the same category (for example, a smartphone is NOT a match for wireless headphones even if both are Electronics; a silver ring is NOT a match for a gold necklace).
- Rate aiImageSimilarity (0-100) based on visual/physical characteristics overlap (use visual summaries, tags, color, form factor) — be conservative when visual info is missing.
- Rate aiDescriptionSimilarity (0-100) based on specific object type, model, materials, and identifying details.
- Write a grounded, transparent 1-2 sentence explanation citing specific matching clues AND any differences/caveats.

LOST ITEM:
${JSON.stringify({
  itemName: lostItem.itemName,
  category: lostItem.category,
  colour: lostItem.colour,
  brand: lostItem.brand || 'Unspecified',
  description: lostItem.description,
  distinctiveFeatures: lostItem.distinctiveFeatures || '',
  aiVisualSummary: lostItem.aiVisualSummary || '',
  aiExtractedTags: lostItem.aiExtractedTags || [],
  location: lostItem.location,
  dateLost: lostItem.dateStr,
})}

CANDIDATE FOUND ITEMS:
${JSON.stringify(candidatePayload)}`;

  const response: GenerateContentResponse = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'You are the Lost & Found Detective matching engine. Be strictly accurate and skeptical of false positives. Never fabricate similarities.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.ARRAY,
          items: {
            type: Type.OBJECT,
            properties: {
              foundItemId: { type: Type.STRING },
              aiImageSimilarity: { type: Type.NUMBER },
              aiDescriptionSimilarity: { type: Type.NUMBER },
              explanation: { type: Type.STRING },
              isPlausibleSameObject: { type: Type.BOOLEAN },
            },
            required: [
              'foundItemId',
              'aiImageSimilarity',
              'aiDescriptionSimilarity',
              'explanation',
              'isPlausibleSameObject',
            ],
          },
        },
      },
    })
  );

  const evaluations = JSON.parse((response.text || '[]').trim()) as Array<{
    foundItemId: string;
    aiImageSimilarity: number;
    aiDescriptionSimilarity: number;
    explanation: string;
    isPlausibleSameObject: boolean;
  }>;

  const evalMap = new Map(evaluations.map((e) => [e.foundItemId, e]));
  const results: EvaluatedMatch[] = [];

  for (const entry of candidates) {
    const aiEval = evalMap.get(entry.candidate.id);
    if (!aiEval || !aiEval.isPlausibleSameObject) {
      continue;
    }

    const clamp = (n: number) => Math.max(0, Math.min(100, Math.round(Number.isFinite(n) ? n : 0)));
    const blendedDescription = clamp(
      entry.baseline.descriptionSimilarity * 0.35 + aiEval.aiDescriptionSimilarity * 0.65
    );
    const blendedImage = clamp(aiEval.aiImageSimilarity);

    const scoreBreakdown: ScoreBreakdown = {
      imageSimilarity: blendedImage,
      descriptionSimilarity: blendedDescription,
      categorySimilarity: entry.baseline.categorySimilarity,
      colorBrandSimilarity: entry.baseline.colorBrandSimilarity,
      locationProximity: entry.baseline.locationProximity,
      dateProximity: entry.baseline.dateProximity,
    };

    const overallScore = computeWeightedScore(scoreBreakdown);
    if (overallScore < 30) {
      continue;
    }

    results.push({
      foundItemId: entry.candidate.id,
      overallScore,
      confidenceTier: classifyConfidenceTier(overallScore),
      scoreBreakdown,
      explanation: String(aiEval.explanation || 'AI-suggested potential match based on item metadata.').slice(0, 1400),
    });
  }

  return results.sort((a, b) => b.overallScore - a.overallScore).slice(0, 6);
}

export interface ChatTurn {
  role: 'user' | 'model';
  text: string;
}

export async function detectiveAgentChat(
  messages: ChatTurn[],
  userContext: {
    lostItems: Array<{ itemName: string; category: string; colour: string; location: string; dateLost: string; status: string; description: string }>;
    foundItemsSummary: Array<{ itemName: string; category: string; colour: string; location: string; dateFound: string }>;
    matchesSummary: Array<{ lostItemName: string; foundItemName: string; overallScore: number; confidenceTier: string; explanation: string }>;
  }
): Promise<string> {
  const ai = getGeminiClient();

  const systemInstruction = `You are The Lost & Found Detective Agent — an empathetic, methodical investigative assistant helping users recover lost belongings or return found items.

Your capabilities:
1. Analyze item descriptions and point out missing identifying clues (brand, exact shade, scratches, case/cover, serial prefix, contents, precise time/location).
2. Ask clear, helpful follow-up questions to strengthen their report.
3. Explain why suggested matches might be promising (referencing score breakdown dimensions like color/brand, location, date, visual clues) while emphasizing that AI scores are advisory only.
4. Guide users through the safe ownership verification workflow.

STRICT PRIVACY & OWNERSHIP GUARDRAILS:
- NEVER invent or reveal private contact info (emails, phone numbers, home addresses) or hidden found-item verification secrets.
- NEVER independently declare or approve ownership; always remind users that the human finder must review and approve claims.
- Keep responses concise, structured, and easy to follow for non-technical users.

User's Current Safe Context (no PII or hidden secrets):
Lost Reports: ${JSON.stringify(userContext.lostItems.slice(0, 6))}
Recent Public Found Listings: ${JSON.stringify(userContext.foundItemsSummary.slice(0, 10))}
Active Match Suggestions: ${JSON.stringify(userContext.matchesSummary.slice(0, 6))}`;

  const history = messages.slice(0, -1).map((m) => ({
    role: m.role,
    parts: [{ text: m.text }],
  }));
  const latestMessage = messages[messages.length - 1]?.text || 'Hello Detective, can you help me?';

  const chat = ai.chats.create({
    model: MODEL_NAME,
    history,
    config: {
      systemInstruction,
    },
  });

  const response = await withRetry(() => chat.sendMessage({ message: latestMessage }));
  return (response.text || 'I could not generate a response right now. Please try again.').trim();
}

export interface ClaimAdvisoryResult {
  alignmentSummary: string;
  keyMatches: string[];
  discrepancies: string[];
  advisoryNote: string;
}

export async function advisoryCompareClaimWithGemini(input: {
  itemName: string;
  verificationQuestions: string[];
  claimantAnswers: string;
  secretFeatures: string;
}): Promise<ClaimAdvisoryResult> {
  const ai = getGeminiClient();

  const prompt = `Compare a claimant's verification answers against the finder's protected secret details for: ${input.itemName}.
Verification Questions Asked: ${JSON.stringify(input.verificationQuestions)}
Claimant's Answers: ${input.claimantAnswers}
Finder's Protected Secret Details: ${input.secretFeatures}

Provide a strictly neutral, factual comparison to assist the human finder. Do NOT make an approval decision.`;

  const response = await withRetry(() =>
    ai.models.generateContent({
      model: MODEL_NAME,
      contents: prompt,
      config: {
        systemInstruction:
          'You assist human finders in reviewing ownership claims. Summarize factual agreements and mismatches without approving or rejecting ownership yourself.',
        responseMimeType: 'application/json',
        responseSchema: {
          type: Type.OBJECT,
          properties: {
            alignmentSummary: { type: Type.STRING },
            keyMatches: { type: Type.ARRAY, items: { type: Type.STRING } },
            discrepancies: { type: Type.ARRAY, items: { type: Type.STRING } },
            advisoryNote: { type: Type.STRING },
          },
          required: ['alignmentSummary', 'keyMatches', 'discrepancies', 'advisoryNote'],
        },
      },
    })
  );

  const parsed = JSON.parse((response.text || '{}').trim()) as Partial<ClaimAdvisoryResult>;
  return {
    alignmentSummary: String(parsed.alignmentSummary || 'Comparison complete. Please review details manually.').slice(0, 600),
    keyMatches: Array.isArray(parsed.keyMatches) ? parsed.keyMatches.slice(0, 5).map(String) : [],
    discrepancies: Array.isArray(parsed.discrepancies) ? parsed.discrepancies.slice(0, 5).map(String) : [],
    advisoryNote: String(
      parsed.advisoryNote || 'Advisory comparison only. Final ownership approval rests exclusively with you.'
    ).slice(0, 300),
  };
}
