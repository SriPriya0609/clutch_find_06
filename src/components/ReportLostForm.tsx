import React, { useState } from 'react';
import { ArrowRight, CheckCircle2, ImagePlus, Loader2, SearchCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { requestAiMatching, requestItemAnalysis } from '../lib/api';
import {
  createLostItemReport,
  fetchPublicFoundItems,
  saveMatchSuggestions,
} from '../lib/firestoreService';
import { uploadItemImage } from '../lib/storage';
import { FIELD_LIMITS } from '../lib/validation';
import { ITEM_CATEGORIES } from '../types/domain';
import type { AppView, ContactPreference, ItemCategory, LostItem } from '../types/domain';

interface ReportLostFormProps {
  onNavigate: (view: AppView) => void;
  onSubmitted: () => void;
}

export const ReportLostForm: React.FC<ReportLostFormProps> = ({ onNavigate, onSubmitted }) => {
  const { user, userProfile, emailVerified } = useAuth();

  const [itemName, setItemName] = useState('');
  const [category, setCategory] = useState<ItemCategory>('Electronics');
  const [description, setDescription] = useState('');
  const [dateLost, setDateLost] = useState(new Date().toISOString().slice(0, 10));
  const [timeLost, setTimeLost] = useState('');
  const [location, setLocation] = useState('');
  const [brand, setBrand] = useState('');
  const [colour, setColour] = useState('');
  const [distinctiveFeatures, setDistinctiveFeatures] = useState('');
  const [contactPreference, setContactPreference] = useState<ContactPreference>('in_app');

  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [stageMessage, setStageMessage] = useState('');
  const [error, setError] = useState('');
  const [successResult, setSuccessResult] = useState<{
    reportId: string;
    matchCount: number;
    missingHints: string[];
  } | null>(null);

  if (!user) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Sign in to Report a Lost Item</h1>
        <p className="mt-2 text-sm text-slate-600">
          Creating an account keeps your contact details private and lets the AI Detective notify you when matches appear.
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
      setError('Please provide at least 10 characters in the item description.');
      return;
    }
    if (!location.trim() || !colour.trim() || !dateLost) {
      setError('Please complete all required fields (date, location, and colour).');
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

      setStageMessage('Analyzing item details with Gemini AI...');
      let aiVisualSummary = '';
      let aiExtractedTags: string[] = [];
      let missingHints: string[] = [];

      try {
        const analysis = await requestItemAnalysis({
          itemName,
          category,
          description,
          colour,
          brand,
          distinctiveFeatures,
          imageBase64,
          imageMimeType,
        });
        aiVisualSummary = analysis.visualSummary;
        aiExtractedTags = analysis.extractedTags;
        missingHints = analysis.missingInfoSuggestions;
      } catch {
        // Proceed with Firestore submission even if optional AI enrichment hits transient error
      }

      setStageMessage('Saving lost report to Firestore...');
      const reportId = await createLostItemReport({
        ownerId: user.uid,
        ownerName: userProfile?.displayName || user.displayName || 'Member',
        itemName,
        category,
        description,
        imageUrl: uploadedImageUrl,
        aiVisualSummary,
        aiExtractedTags,
        dateLost,
        timeLost,
        location,
        brand,
        colour,
        distinctiveFeatures,
        contactPreference,
      });

      setStageMessage('Searching found reports for potential matches...');
      let matchCount = 0;
      try {
        const foundItems = await fetchPublicFoundItems(40);
        const candidates = foundItems.filter(
          (f) => f.status !== 'recovered' && f.status !== 'removed' && f.ownerId !== user.uid
        );

        if (candidates.length > 0) {
          const { matches } = await requestAiMatching({
            lostItem: {
              id: reportId,
              itemName,
              category,
              description,
              colour,
              brand,
              location,
              dateStr: dateLost,
              distinctiveFeatures,
              aiVisualSummary,
              aiExtractedTags,
              imageUrl: uploadedImageUrl,
            },
            foundItems: candidates.map((f) => ({
              id: f.id,
              itemName: f.itemName,
              category: f.category,
              description: f.description,
              colour: f.colour,
              brand: f.brand,
              location: f.location,
              dateStr: f.dateFound,
              aiVisualSummary: f.aiVisualSummary,
              aiExtractedTags: f.aiExtractedTags,
              imageUrl: f.imageUrl,
            })),
          });

          const foundMap = new Map(candidates.map((f) => [f.id, f]));
          const hydrated = matches
            .map((m) => {
              const f = foundMap.get(m.foundItemId);
              return f ? { ...m, foundItem: f } : null;
            })
            .filter((x): x is NonNullable<typeof x> => x !== null);

          if (hydrated.length > 0) {
            const lostItemObj: LostItem = {
              id: reportId,
              ownerId: user.uid,
              ownerName: userProfile?.displayName || user.displayName || 'Member',
              itemName,
              category,
              description,
              imageUrl: uploadedImageUrl,
              aiVisualSummary,
              aiExtractedTags,
              dateLost,
              timeLost,
              location,
              brand,
              colour,
              distinctiveFeatures,
              contactPreference,
              visibility: 'public',
              status: 'open',
            };

            await saveMatchSuggestions({
              lostItem: lostItemObj,
              matches: hydrated,
              actorId: user.uid,
            });
            matchCount = hydrated.length;
          }
        }
      } catch {
        // AI matching errors do not block saved report
      }

      setSuccessResult({ reportId, matchCount, missingHints });
      onSubmitted();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to submit lost item report.');
    } finally {
      setSubmitting(false);
      setStageMessage('');
    }
  };

  if (successResult) {
    return (
      <div className="max-w-2xl mx-auto px-4 py-12">
        <div className="bg-white border border-slate-200 rounded-2xl p-8 shadow-sm">
          <div className="w-12 h-12 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center mb-5">
            <CheckCircle2 className="w-6 h-6" />
          </div>
          <h1 className="text-2xl font-bold text-slate-900">Lost Item Report Published</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Your report (<span className="font-mono text-xs">{successResult.reportId}</span>) is saved in Firestore and active in our matching pipeline.
          </p>

          <div className="mt-5 p-4 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <SearchCheck className="w-5 h-5 text-blue-600 shrink-0" />
              <div className="text-sm">
                <div className="font-semibold text-slate-900">
                  {successResult.matchCount > 0
                    ? `${successResult.matchCount} potential AI match${successResult.matchCount > 1 ? 'es' : ''} found!`
                    : 'No immediate matches yet — monitoring new found reports.'}
                </div>
                <div className="text-xs text-slate-500">
                  Check your Dashboard to review confidence breakdowns or submit verification.
                </div>
              </div>
            </div>
          </div>

          {successResult.missingHints.length > 0 && (
            <div className="mt-4 p-4 rounded-xl bg-blue-50/70 border border-blue-200 text-xs text-slate-700 space-y-1">
              <div className="font-semibold text-blue-900">AI Detective Tip to Improve Matching:</div>
              {successResult.missingHints.map((hint, idx) => (
                <div key={idx}>• {hint}</div>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => onNavigate('dashboard')}
              className="px-5 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 inline-flex items-center gap-2"
            >
              View in Dashboard
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => {
                setSuccessResult(null);
                setItemName('');
                setDescription('');
                setDistinctiveFeatures('');
                setSelectedFile(null);
                setPreviewUrl('');
              }}
              className="px-5 py-2.5 rounded-xl border border-slate-300 text-slate-700 text-sm font-semibold hover:bg-slate-50"
            >
              Report Another Item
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
          Report a Lost Item
        </h1>
        <p className="mt-2 text-sm text-slate-600">
          Provide accurate visual and location details. Gemini AI automatically extracts physical tags and scans found listings for potential matches.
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
              placeholder="e.g., Navy Canvas Backpack"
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
            Detailed Description *
          </label>
          <textarea
            required
            rows={4}
            minLength={10}
            maxLength={FIELD_LIMITS.descriptionMax}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Describe size, material, condition, contents, or what happened when you noticed it missing..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Date Lost *
            </label>
            <input
              type="date"
              required
              value={dateLost}
              onChange={(e) => setDateLost(e.target.value)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Time Lost (Optional)
            </label>
            <input
              type="time"
              value={timeLost}
              onChange={(e) => setTimeLost(e.target.value)}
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
              placeholder="e.g., Charcoal Black"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Location Lost *
            </label>
            <input
              type="text"
              required
              minLength={2}
              maxLength={FIELD_LIMITS.locationMax}
              value={location}
              onChange={(e) => setLocation(e.target.value)}
              placeholder="e.g., Central Station Platform 4"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Brand / Manufacturer (Optional)
            </label>
            <input
              type="text"
              maxLength={FIELD_LIMITS.brandMax}
              value={brand}
              onChange={(e) => setBrand(e.target.value)}
              placeholder="e.g., Sony, Apple, Herschel"
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-5">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Distinctive Features (Private Clues for Verification)
            </label>
            <textarea
              rows={3}
              maxLength={FIELD_LIMITS.distinctiveFeaturesMax}
              value={distinctiveFeatures}
              onChange={(e) => setDistinctiveFeatures(e.target.value)}
              placeholder="Stickers, engravings, scratches, keychain, or serial prefix..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
            />
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">
              Contact Preference *
            </label>
            <select
              value={contactPreference}
              onChange={(e) => setContactPreference(e.target.value as ContactPreference)}
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-600 mb-3"
            >
              <option value="in_app">In-App Verified Notifications (Recommended)</option>
              <option value="email">Email (Shared only after claim approval)</option>
              <option value="phone">Phone (Shared only after claim approval)</option>
            </select>
            <p className="text-xs text-slate-500">
              Your email and phone number are never publicly displayed on listings.
            </p>
          </div>
        </div>

        <div>
          <label className="block text-xs font-semibold text-slate-700 mb-1.5">
            Upload Item Photo (Optional, JPEG/PNG/WEBP up to 8MB)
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
                {selectedFile ? selectedFile.name : 'Choose a reference photo of your item'}
              </div>
              <div className="text-xs text-slate-500 mt-0.5">
                Gemini Vision extracts colors, materials, and visual traits to improve match accuracy.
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
            className="px-6 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold transition-colors disabled:opacity-60 inline-flex items-center gap-2"
          >
            {submitting && <Loader2 className="w-4 h-4 animate-spin" />}
            {submitting ? stageMessage || 'Submitting...' : 'Submit Lost Report & Scan Matches'}
          </button>
        </div>
      </form>
    </div>
  );
};
