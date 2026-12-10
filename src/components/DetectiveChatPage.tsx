import React, { useEffect, useRef, useState } from 'react';
import { Bot, Loader2, Send, ShieldCheck } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { requestDetectiveChat } from '../lib/api';
import {
  fetchPublicFoundItems,
  fetchUserLostItems,
  fetchUserMatches,
} from '../lib/firestoreService';
import type { AppView } from '../types/domain';

interface Message {
  role: 'user' | 'model';
  text: string;
}

interface DetectiveChatPageProps {
  onNavigate: (view: AppView) => void;
}

const STARTER_PROMPTS = [
  'Analyze my lost item description and tell me what details are missing.',
  'Why did my top match receive its confidence score?',
  'What questions should I prepare to prove ownership safely?',
];

export const DetectiveChatPage: React.FC<DetectiveChatPageProps> = ({ onNavigate }) => {
  const { user, emailVerified } = useAuth();
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'model',
      text: 'Hello! I am the Lost & Found Detective Agent. Describe what you lost or found, or ask about your potential matches—I can help spot missing clues, explain match scores, and guide you through safe ownership verification.',
    },
  ]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [error, setError] = useState('');
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages]);

  if (!user) {
    return (
      <div className="max-w-xl mx-auto px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900">Sign in to Consult the AI Detective</h1>
        <p className="mt-2 text-sm text-slate-600">
          Your Detective Agent uses your safe report summaries and public listings to investigate clues privately.
        </p>
        <button
          type="button"
          onClick={() => onNavigate('auth')}
          className="mt-6 px-6 py-2.5 rounded-xl bg-blue-600 text-white text-sm font-semibold"
        >
          Sign In
        </button>
      </div>
    );
  }

  const sendMessage = async (textToSend: string) => {
    const trimmed = textToSend.trim();
    if (!trimmed || sending) return;
    setError('');

    if (!emailVerified) {
      setError('Please verify your email address before chatting with the AI Detective.');
      return;
    }

    const updatedHistory: Message[] = [...messages, { role: 'user', text: trimmed }];
    setMessages(updatedHistory);
    setInput('');
    setSending(true);

    try {
      const [lostItems, foundItems, matches] = await Promise.all([
        fetchUserLostItems(user.uid).catch(() => []),
        fetchPublicFoundItems(12).catch(() => []),
        fetchUserMatches(user.uid).catch(() => []),
      ]);

      const { reply } = await requestDetectiveChat({
        messages: updatedHistory,
        userContext: {
          lostItems: lostItems.map((l) => ({
            itemName: l.itemName,
            category: l.category,
            colour: l.colour,
            location: l.location,
            dateLost: l.dateLost,
            status: l.status,
            description: l.description,
          })),
          foundItemsSummary: foundItems.map((f) => ({
            itemName: f.itemName,
            category: f.category,
            colour: f.colour,
            location: f.location,
            dateFound: f.dateFound,
          })),
          matchesSummary: matches.map((m) => ({
            lostItemName: m.lostItemName,
            foundItemName: m.foundItemName,
            overallScore: m.overallScore,
            confidenceTier: m.confidenceTier,
            explanation: m.explanation,
          })),
        },
      });

      setMessages((prev) => [...prev, { role: 'model', text: reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Detective Agent could not reply.');
    } finally {
      setSending(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 sm:px-6 py-10">
      <div className="mb-6 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2.5">
            <Bot className="w-6 h-6 text-blue-600" />
            AI Detective Agent
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Ask follow-up questions about missing clues, match confidence breakdowns, or recovery steps.
          </p>
        </div>
        <div className="inline-flex items-center gap-1.5 text-xs text-slate-500">
          <ShieldCheck className="w-4 h-4 text-blue-600" />
          <span>Never reveals private contacts or auto-approves claims</span>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden shadow-sm flex flex-col h-[560px]">
        <div className="flex-1 overflow-y-auto p-5 space-y-4 bg-slate-50/50">
          {messages.map((msg, i) => (
            <div
              key={i}
              className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}
            >
              <div
                className={`max-w-[82%] rounded-2xl px-4 py-3 text-sm leading-relaxed whitespace-pre-wrap ${
                  msg.role === 'user'
                    ? 'bg-slate-900 text-white'
                    : 'bg-white border border-slate-200 text-slate-800'
                }`}
              >
                {msg.text}
              </div>
            </div>
          ))}
          {sending && (
            <div className="flex justify-start">
              <div className="bg-white border border-slate-200 rounded-2xl px-4 py-3 text-sm text-slate-500 inline-flex items-center gap-2">
                <Loader2 className="w-4 h-4 animate-spin text-blue-600" />
                Analyzing clues...
              </div>
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Starter Prompts */}
        <div className="px-4 py-2.5 border-t border-slate-200 bg-white flex flex-wrap gap-2">
          {STARTER_PROMPTS.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={sending}
              onClick={() => sendMessage(prompt)}
              className="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-xs font-medium text-slate-700 transition-colors"
            >
              {prompt}
            </button>
          ))}
        </div>

        {error && (
          <div className="px-4 py-2 bg-red-50 border-t border-red-200 text-xs text-red-700">
            {error}
          </div>
        )}

        <form
          onSubmit={(e) => {
            e.preventDefault();
            sendMessage(input);
          }}
          className="p-4 border-t border-slate-200 bg-white flex items-center gap-3"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder="Ask about missing item clues, match scores, or verification..."
            className="flex-1 px-4 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-600"
          />
          <button
            type="submit"
            disabled={sending || !input.trim()}
            className="px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
          >
            <Send className="w-4 h-4" />
            Send
          </button>
        </form>
      </div>
    </div>
  );
};
