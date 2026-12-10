import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ImagePlus, Loader2, Lock } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { requestItemAnalysis } from '../lib/api';
import { createFoundItemReport } from '../lib/firestoreService';
import { uploadItemImage } from '../lib/storage';
import { FIELD_LIMITS } from '../lib/validation';
import { ITEM_CATEGORIES } from '../types/domain';
import type { AppView, ItemCategory } from '../types/domain';

interface ReportFoundFormProps {
  onNavigate: (view: AppView) => void;
  onSubmitted: () => void;
}

export const ReportFoundForm: React.FC<ReportFoundFormProps> = ({ onNavigate, onSubmitted }) => {
  const { user, userProfile, emailVerified } = useAuth();

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [dateFound, setDateFound] = useState(new Date().toISOString().slice(0, 10));
  const [location, setLocation] = useState('');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [publicHints, setPublicHints] = useState('');
  const [verificationQuestionPrompt, setVerificationQuestionPrompt] = useState('');
  const [secretFeatures, setSecretFeatures] = useState('');
  const [exactPickupNote, setExactPickupNote] = useState('');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [error, setError] = useState('');
  const [createdId, setCreatedId] = useState<string | null>(null);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Sign in to Report a Found Item</h1>
        <p className="mt-2 text-sm text-slate-600">
          Signing in protects sensitive verification clues so only you can review and approve ownership claims.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="mt-6 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold hover:bg-blue-700 transition-colors"
        >
          Sign In or Create Account
        </button>
      </div>
    );
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setSelectedFile(file);
    setPreviewUrl(URL.createObjectURL(file));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (!emailVerified) {
      setError('Please verify your email address using the banner above before submitting a report.');
      return;
    }
    if (itemName.trim().length < FIELD_LIMITS.itemNameMin) {
      setError('Item name must be at least 2 characters.');
      return;
    }
    if (description.trim().length < FIELD_LIMITS.descriptionMin) {
      setError('Public description must be at least 10 characters.');
      return;
    }
    if (secretFeatures.trim().length < FIELD_LIMITS.secretFeaturesMin) {
      setError('Please enter protected identifying details (at least 3 characters) to verify legitimate owners.');
      return;
    }

    setSubmitting(true);
    try {
      let uploadedImageUrl: string | undefined;
      let imageBase64: string | undefined;
      let imageMimeType: string | undefined;

      if (selectedFile) {
        setStageMessage('Uploading photo securely...');
        const uploaded = await uploadItemImage(selectedFile);
        uploadedImageUrl = uploaded.imageUrl;
        imageBase64 = uploaded.previewBase64;
        imageMimeType = uploaded.mimeType;
      }

      setStageMessage('Extracting AI visual tags & verification prompts...');
      let aiVisualSummary = '';
      let aiExtractedTags: string[] = [];
      let finalQuestionPrompt = verificationQuestionPrompt.trim();

      try {
        const analysis = await requestItemAnalysis({
          itemName,
          category,
          description,
          colour,
          brand,
          distinctiveFeatures: publicHints,
          imageBase64,
          imageMimeType,
        });
        aiVisualSummary = analysis.visualSummary;
        aiExtractedTags = analysis.extractedTags;
        if (!finalQuestionPrompt && analysis.suggestedVerificationQuestions.length > 0) {
          finalQuestionPrompt = analysis.suggestedVerificationQuestions[0];
        }
      } catch {
        // Proceed smoothly even if optional AI call fails
      }

      setStageMessage('Saving public listing & encrypted verification vault...');
      const id = await createFoundItemReport({
        ownerId: user.uid,
        ownerName: userProfile?.displayName || user.displayName || 'Finder',
        itemName,
        category,
        description,
        imageUrl: uploadedImageUrl,
        aiVisualSummary,
        aiExtractedTags,
        dateFound,
        location,
        brand,
        colour,
        publicHints,
        verificationQuestionPrompt:
          finalQuestionPrompt || 'Describe an engraving, sticker, or item inside that confirms this belongs to you.',
        secretFeatures,
        exactPickupNote,
      });

      setCreatedId(id);
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit found item report.');
    } finally {
      setSubmitting(false);
      setStageMessage('');
    }
  };

  if (createdId) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-5">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Found Item Listed Securely</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Report <span className="font-mono text-xs">{createdId}</span> is now live for matching. Your secret verification details are locked inside a private Firestore subcollection and hidden from public view.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
            >
              Open Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setCreatedId(null);
                setItemName('');
                setDescription('');
                setSecretFeatures('');
                setExactPickupNote('');
                setSelectedFile(null);
                setPreviewUrl('');
              }}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Report Another Found Item
            </button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-8">
        <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-slate-900">
          Report a Found Item
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Share general details publicly so the rightful owner can spot it, while locking serial numbers or hidden marks in our private verification vault.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="bg-white border border-slate-200 rounded-2xl p-6 sm:p-8 shadow-sm space-y-6">
        {error && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Item Name *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.itemNameMax}
              value={itemName}
              onChange={(e) => setItemName(e.target.value)}
              placeholder="e.g., Wireless Over-Ear Headphones"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Category *
            </label>
            <select
              value={category}
              onChange={(e) => setCategory(e.target.value as ItemCategory)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600"
            >
              {ITEM_CATEGORIES.map((cat) => (
                <option key={cat} value={cat}>
                  {cat}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Public Description (Avoid spoiling secret marks) *
          </label>
          <textarea
            required
            rows={3}
            minLength={10}
            maxLength={FIELD_LIMITS.descriptionMax}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="General appearance, condition, and where it was discovered..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Date Found *
            </label>
            <input
              type="date"
              required
              value={dateFound}
              onChange={(e) => setDateFound(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Colour *
            </label>
            <input
              type="text"
              required
              maxLength={FIELD_LIMITS.colourMax}
              value={colour}
              onChange={(e) => setColour(e.target.value)}
              placeholder="e.g., Matte Black"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Brand (Optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.brandMax}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Bose, Fossil"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Location Found *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.locationMax}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Civic Public Library, 2nd Floor"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Verification Question for Claimants (Optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.questionPromptMax}
              value={verificationQuestionPrompt}
              onChange={(e) => setVerificationQuestionPrompt(e.target.value)}
              placeholder="Leave blank for AI to suggest a smart question"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        {/* Protected Verification Vault Section */}
        <div className="p-5 rounded-xl bg-slate-900 text-white space-y-4">
          <div className="flex items-center gap-2 text-xs font-semibold text-blue-300">
            <Lock className="w-4 h-4" />
            <span>Protected Verification Vault (Never Displayed Publicly)</span>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1.5">
              Distinctive Hidden Characteristics *
            </label>
            <textarea
              required
              rows={3}
              minLength={3}
              maxLength={FIELD_LIMITS.secretFeaturesMax}
              value={secretFeatures}
              onChange={(e) => setSecretFeatures(e.target.value)}
              placeholder="Serial digits, engraved initials, wallpaper/lockscreen, exact items inside pockets, or unique scratches..."
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-200 mb-1.5">
              Safe Pickup / Desk Reference Note (Optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.exactPickupNoteMax}
              value={exactPickupNote}
              onChange={(e) => setExactPickupNote(e.target.value)}
              placeholder="e.g., Left at North Campus Security Desk"
              className="w-full px-3.5 py-2.5 rounded-xl bg-slate-800 border border-slate-700 text-sm text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Upload Photo (Optional, JPEG/PNG/WEBP)
          </label>
          <label className="flex flex-col sm:flex-row items-center gap-4 p-4 rounded-xl border border-dashed border-slate-300 hover:border-blue-500 bg-slate-50 cursor-pointer transition-colors">
            {previewUrl ? (
              <img
                src={previewUrl}
                alt="Preview"
                className="w-24 h-24 rounded-lg object-cover border border-slate-200 shrink-0"
              />
            ) : (
              <div className="w-16 h-16 rounded-xl bg-white border border-slate-200 flex items-center justify-center text-slate-400 shrink-0">
                <ImagePlus className="w-6 h-6" />
              </div>
            )}
            <div className="text-center sm:text-left">
              <div className="text-sm font-semibold text-slate-800">
                {selectedFile ? selectedFile.name : 'Upload a clear photo of the found item'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Avoid photographing sensitive ID numbers or credit card digits directly.
              </div>
            </div>
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              onChange={handleFileChange}
              className="hidden"
            />
          </label>
        </div>

        <div className="pt-2 flex items-center justify-end gap-3">
          <button
            type="button"
            disabled={submitting}
            onClick={() => onNavigate('browse')}
            className="px-5 py-2.5 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            Cancel
          </button>
          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold transition-colors disabled:opacity-60 inline-flex items-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? stageMessage || 'Saving...' : 'Publish Found Item'}
          </button>
        </div>
      </form>
    </div>
  );
};
