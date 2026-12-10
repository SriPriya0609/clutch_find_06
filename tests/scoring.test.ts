import { describe, expect, it } from 'vitest';
import {
  classifyConfidenceTier,
  computeCategorySimilarity,
  computeColorBrandSimilarity,
  computeDateProximity,
  computeLocationProximity,
  computeWeightedScore,
  prefilterCandidates,
} from '../server/scoring.ts';

describe('Weighted Matching Scoring Engine', () => {
  it('computes exact, adjacent, and unrelated category scores', () => {
    expect(computeCategorySimilarity('Electronics', 'Electronics')).toBe(100);
    expect(computeCategorySimilarity('Bags', 'Accessories')).toBe(45);
    expect(computeCategorySimilarity('Electronics', 'Clothing')).toBe(0);
  });

  it('recognizes color synonyms and brand alignment', () => {
    const score = computeColorBrandSimilarity('Navy Blue', 'Herschel', 'Midnight Blue', 'Herschel');
    expect(score).toBeGreaterThanOrEqual(75);

    const mismatch = computeColorBrandSimilarity('Black', 'Apple', 'Red', 'Samsung');
    expect(mismatch).toBeLessThan(20);
  });

  it('penalizes items found well before the reported lost date', () => {
    expect(computeDateProximity('2026-05-10', '2026-05-11')).toBe(100);
    expect(computeDateProximity('2026-05-10', '2026-05-01')).toBe(10);
  });

  it('computes location proximity and weighted total accurately', () => {
    expect(computeLocationProximity('Central Station Platform 4', 'Central Station')).toBe(85);
    const total = computeWeightedScore({
      imageSimilarity: 80,
      descriptionSimilarity: 85,
      categorySimilarity: 100,
      colorBrandSimilarity: 90,
      locationProximity: 85,
      dateProximity: 100,
    });
    expect(total).toBe(88);
    expect(classifyConfidenceTier(total)).toBe('high');
    expect(classifyConfidenceTier(55)).toBe('possible');
    expect(classifyConfidenceTier(35)).toBe('low');
  });

  it('filters out completely unrelated categories during candidate prefiltering', () => {
    const lost = {
      id: 'lost-1',
      itemName: 'Silver Wedding Ring',
      category: 'Jewellery',
      description: 'Platinum and silver band with interior engraving',
      colour: 'Silver',
      location: 'Downtown Cafe',
      dateStr: '2026-05-10',
    };

    const candidates = [
      {
        id: 'found-unrelated',
        itemName: 'Blue Denim Jacket',
        category: 'Clothing',
        description: 'Medium size denim jacket left on chair',
        colour: 'Blue',
        location: 'Downtown Cafe',
        dateStr: '2026-05-10',
      },
      {
        id: 'found-related',
        itemName: 'Silver Engraved Band Ring',
        category: 'Jewellery',
        description: 'Silver ring found near espresso counter',
        colour: 'Silver',
        location: 'Downtown Cafe',
        dateStr: '2026-05-10',
      },
    ];

    const filtered = prefilterCandidates(lost, candidates, 10);
    expect(filtered).toHaveLength(1);
    expect(filtered[0].candidate.id).toBe('found-related');
  });
});
