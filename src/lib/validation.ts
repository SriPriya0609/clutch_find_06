import blueprint from '../../firebase-blueprint.json';

// Blueprint-synchronized volumetric bounds and regex patterns
export const FIELD_LIMITS = {
  idPattern: /^[a-zA-Z0-9_\-]+$/,
  datePattern: /^\d{4}-\d{2}-\d{2}$/,
  displayNameMax: blueprint.entities.UserProfile.properties.displayName.maxLength,
  photoUrlMax: blueprint.entities.UserProfile.properties.photoURL.maxLength,
  emailMax: blueprint.entities.UserPrivateInfo.properties.email.maxLength,
  phoneMax: blueprint.entities.UserPrivateInfo.properties.phone.maxLength,
  itemNameMin: blueprint.entities.LostItem.properties.itemName.minLength,
  itemNameMax: blueprint.entities.LostItem.properties.itemName.maxLength,
  descriptionMin: blueprint.entities.LostItem.properties.description.minLength,
  descriptionMax: blueprint.entities.LostItem.properties.description.maxLength,
  imageUrlMax: blueprint.entities.LostItem.properties.imageUrl.maxLength,
  aiSummaryMax: blueprint.entities.LostItem.properties.aiVisualSummary.maxLength,
  locationMin: blueprint.entities.LostItem.properties.location.minLength,
  locationMax: blueprint.entities.LostItem.properties.location.maxLength,
  brandMax: blueprint.entities.LostItem.properties.brand.maxLength,
  colourMax: blueprint.entities.LostItem.properties.colour.maxLength,
  distinctiveFeaturesMax: blueprint.entities.LostItem.properties.distinctiveFeatures.maxLength,
  publicHintsMax: blueprint.entities.FoundItem.properties.publicHints.maxLength,
  questionPromptMax: blueprint.entities.FoundItem.properties.verificationQuestionPrompt.maxLength,
  secretFeaturesMin: blueprint.entities.FoundItemSecrets.properties.secretFeatures.minLength,
  secretFeaturesMax: blueprint.entities.FoundItemSecrets.properties.secretFeatures.maxLength,
  exactPickupNoteMax: blueprint.entities.FoundItemSecrets.properties.exactPickupNote.maxLength,
  claimAnswersMin: blueprint.entities.ClaimRecord.properties.claimantAnswers.minLength,
  claimAnswersMax: blueprint.entities.ClaimRecord.properties.claimantAnswers.maxLength,
  noteMax: blueprint.entities.ClaimRecord.properties.finderDecisionNote.maxLength,
} as const;

export function clampStr(val: string | undefined | null, maxLen: number): string {
  return (val || '').trim().slice(0, maxLen);
}

export function sanitizeTagList(tags: string[] | undefined): string[] {
  if (!Array.isArray(tags)) return [];
  return tags
    .map((t) => String(t).trim().slice(0, 50))
    .filter(Boolean)
    .slice(0, 12);
}

export function formatSafeDate(dateVal: unknown): string {
  if (!dateVal) return 'Recently';
  if (typeof dateVal === 'string') return dateVal;
  if (typeof dateVal === 'object' && dateVal !== null && 'toDate' in dateVal) {
    try {
      return (dateVal as { toDate: () => Date }).toDate().toLocaleDateString('en-US', {
        month: 'short',
        day: 'numeric',
        year: 'numeric',
      });
    } catch {
      return 'Recently';
    }
  }
  return 'Recently';
}

export function isValidHttpOrRelativeUrl(url: string | undefined): boolean {
  if (!url) return false;
  if (url.startsWith('/')) return true;
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}
