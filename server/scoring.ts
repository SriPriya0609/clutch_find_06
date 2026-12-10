export interface ItemScoreInput {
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
}

export interface ScoreBreakdown {
  imageSimilarity: number;
  descriptionSimilarity: number;
  categorySimilarity: number;
  colorBrandSimilarity: number;
  locationProximity: number;
  dateProximity: number;
}

export type ConfidenceTier = 'high' | 'possible' | 'low';

export const SCORE_WEIGHTS = {
  imageSimilarity: 0.25,
  descriptionSimilarity: 0.25,
  categorySimilarity: 0.15,
  colorBrandSimilarity: 0.15,
  locationProximity: 0.10,
  dateProximity: 0.10,
} as const;

const ADJACENT_CATEGORIES: Record<string, string[]> = {
  Bags: ['Accessories', 'Clothing'],
  Accessories: ['Bags', 'Jewellery', 'Electronics', 'Clothing'],
  Jewellery: ['Accessories'],
  Electronics: ['Accessories'],
  Clothing: ['Bags', 'Accessories'],
  Documents: ['Books', 'Bags'],
  Books: ['Documents'],
  Other: [],
};

const COLOR_SYNONYMS: Record<string, string[]> = {
  black: ['charcoal', 'onyx', 'ebony', 'dark', 'matte black', 'obsidian'],
  blue: ['navy', 'cobalt', 'indigo', 'azure', 'slate blue', 'midnight'],
  brown: ['tan', 'cognac', 'camel', 'chestnut', 'walnut', 'chocolate', 'leather'],
  gray: ['grey', 'silver', 'slate', 'graphite', 'ash', 'gunmetal'],
  grey: ['gray', 'silver', 'slate', 'graphite', 'ash', 'gunmetal'],
  silver: ['gray', 'grey', 'steel', 'chrome', 'metallic', 'brushed'],
  white: ['ivory', 'cream', 'off-white', 'pearl'],
  red: ['crimson', 'burgundy', 'maroon', 'wine', 'scarlet'],
  green: ['olive', 'emerald', 'forest', 'sage', 'mint'],
  gold: ['brass', 'champagne', 'bronze', 'rose gold', 'yellow'],
};

function tokenize(text: string | undefined): string[] {
  if (!text) return [];
  return text
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2);
}

function jaccardSimilarity(tokensA: string[], tokensB: string[]): number {
  if (tokensA.length === 0 || tokensB.length === 0) return 0;
  const setA = new Set(tokensA);
  const setB = new Set(tokensB);
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection += 1;
  }
  const union = setA.size + setB.size - intersection;
  if (union === 0) return 0;
  return Math.round((intersection / union) * 100);
}

export function computeCategorySimilarity(catA: string, catB: string): number {
  if (catA === catB) return 100;
  const adjacent = ADJACENT_CATEGORIES[catA] || [];
  if (adjacent.includes(catB)) return 45;
  return 0;
}

export function computeColorBrandSimilarity(
  colourA: string,
  brandA: string | undefined,
  colourB: string,
  brandB: string | undefined
): number {
  const cTokensA = tokenize(colourA);
  const cTokensB = tokenize(colourB);

  let colorScore = 0;
  if (cTokensA.length > 0 && cTokensB.length > 0) {
    const directOverlap = jaccardSimilarity(cTokensA, cTokensB);
    if (directOverlap > 0) {
      colorScore = Math.max(70, directOverlap);
    } else {
      const expandedA = new Set<string>(cTokensA);
      for (const tok of cTokensA) {
        for (const syn of COLOR_SYNONYMS[tok] || []) {
          expandedA.add(syn);
        }
      }
      const synonymHit = cTokensB.some((t) => expandedA.has(t));
      colorScore = synonymHit ? 65 : 10;
    }
  }

  const bA = (brandA || '').trim().toLowerCase();
  const bB = (brandB || '').trim().toLowerCase();
  let brandScore = 50; // neutral if brand is omitted on one side
  if (bA && bB) {
    if (bA === bB) {
      brandScore = 100;
    } else if (bA.includes(bB) || bB.includes(bA)) {
      brandScore = 80;
    } else {
      brandScore = 0;
    }
  }

  return Math.round(colorScore * 0.55 + brandScore * 0.45);
}

export function computeLocationProximity(locA: string, locB: string): number {
  const normA = locA.trim().toLowerCase();
  const normB = locB.trim().toLowerCase();
  if (!normA || !normB) return 25;
  if (normA === normB) return 100;
  if (normA.includes(normB) || normB.includes(normA)) return 85;
  const overlap = jaccardSimilarity(tokenize(normA), tokenize(normB));
  return Math.min(100, Math.max(10, overlap + (overlap > 0 ? 25 : 0)));
}

export function computeDateProximity(dateLost: string, dateFound: string): number {
  const lostMs = Date.parse(dateLost);
  const foundMs = Date.parse(dateFound);
  if (Number.isNaN(lostMs) || Number.isNaN(foundMs)) return 40;

  const diffDays = Math.round((foundMs - lostMs) / (1000 * 60 * 60 * 24));
  // Found more than 2 days BEFORE item was reported lost is less plausible
  if (diffDays < -2) return 10;
  const absDays = Math.abs(diffDays);
  if (absDays <= 1) return 100;
  if (absDays <= 3) return 88;
  if (absDays <= 7) return 75;
  if (absDays <= 14) return 62;
  if (absDays <= 30) return 48;
  if (absDays <= 60) return 30;
  return 15;
}

export function computeDescriptionBaseline(lost: ItemScoreInput, found: ItemScoreInput): number {
  const textA = [
    lost.itemName,
    lost.description,
    lost.distinctiveFeatures,
    lost.aiVisualSummary,
    ...(lost.aiExtractedTags || []),
  ].join(' ');
  const textB = [
    found.itemName,
    found.description,
    found.distinctiveFeatures,
    found.aiVisualSummary,
    ...(found.aiExtractedTags || []),
  ].join(' ');

  const nameOverlap = jaccardSimilarity(tokenize(lost.itemName), tokenize(found.itemName));
  const fullOverlap = jaccardSimilarity(tokenize(textA), tokenize(textB));
  return Math.min(100, Math.round(nameOverlap * 0.45 + fullOverlap * 0.55));
}

export function computeWeightedScore(breakdown: ScoreBreakdown): number {
  const raw =
    breakdown.imageSimilarity * SCORE_WEIGHTS.imageSimilarity +
    breakdown.descriptionSimilarity * SCORE_WEIGHTS.descriptionSimilarity +
    breakdown.categorySimilarity * SCORE_WEIGHTS.categorySimilarity +
    breakdown.colorBrandSimilarity * SCORE_WEIGHTS.colorBrandSimilarity +
    breakdown.locationProximity * SCORE_WEIGHTS.locationProximity +
    breakdown.dateProximity * SCORE_WEIGHTS.dateProximity;
  return Math.max(0, Math.min(100, Math.round(raw)));
}

export function classifyConfidenceTier(overallScore: number): ConfidenceTier {
  if (overallScore >= 72) return 'high';
  if (overallScore >= 48) return 'possible';
  return 'low';
}

export function prefilterCandidates(
  lost: ItemScoreInput,
  candidates: ItemScoreInput[],
  maxCount = 10
): Array<{ candidate: ItemScoreInput; baseline: ScoreBreakdown; preScore: number }> {
  const scored = candidates.map((candidate) => {
    const categorySimilarity = computeCategorySimilarity(lost.category, candidate.category);
    const colorBrandSimilarity = computeColorBrandSimilarity(
      lost.colour,
      lost.brand,
      candidate.colour,
      candidate.brand
    );
    const locationProximity = computeLocationProximity(lost.location, candidate.location);
    const dateProximity = computeDateProximity(lost.dateStr, candidate.dateStr);
    const descriptionSimilarity = computeDescriptionBaseline(lost, candidate);
    const imageSimilarity = lost.imageUrl && candidate.imageUrl ? 50 : 30;

    const baseline: ScoreBreakdown = {
      imageSimilarity,
      descriptionSimilarity,
      categorySimilarity,
      colorBrandSimilarity,
      locationProximity,
      dateProximity,
    };

    return {
      candidate,
      baseline,
      preScore: computeWeightedScore(baseline),
    };
  });

  // Avoid unrelated items with 0 category similarity and weak description overlap
  return scored
    .filter((entry) => entry.baseline.categorySimilarity > 0 || entry.baseline.descriptionSimilarity >= 25)
    .sort((a, b) => b.preScore - a.preScore)
    .slice(0, maxCount);
}
