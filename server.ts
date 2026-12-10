import crypto from 'crypto';
import fs from 'fs';
import os from 'os';
import path from 'path';
import dotenv from 'dotenv';
import express from 'express';
import {
  createRateLimiter,
  requireVerifiedAuth,
} from './server/authMiddleware.ts';
import type { AuthenticatedRequest } from './server/authMiddleware.ts';
import {
  advisoryCompareClaimWithGemini,
  analyzeItemWithGemini,
  detectiveAgentChat,
  evaluateMatchesWithGemini,
} from './server/geminiClient.ts';
import type { ChatTurn } from './server/geminiClient.ts';
import type { ItemScoreInput } from './server/scoring.ts';

dotenv.config();

const PORT = Number(process.env.PORT) || 3000;

function resolveUploadsDir(): string {
  const localDir = path.resolve(process.cwd(), 'uploads');
  try {
    fs.mkdirSync(localDir, { recursive: true });
    return localDir;
  } catch {
    const tmpDir = path.join(os.tmpdir(), 'lost-found-detective-uploads');
    fs.mkdirSync(tmpDir, { recursive: true });
    return tmpDir;
  }
}

const UPLOADS_DIR = resolveUploadsDir();

function detectImageExtension(buffer: Buffer): { ext: string; mime: string } | null {
  if (buffer.length < 12) return null;
  // JPEG: FF D8 FF
  if (buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) {
    return { ext: 'jpg', mime: 'image/jpeg' };
  }
  // PNG: 89 50 4E 47
  if (buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47) {
    return { ext: 'png', mime: 'image/png' };
  }
  // WEBP: RIFF....WEBP
  if (
    buffer.subarray(0, 4).toString('ascii') === 'RIFF' &&
    buffer.subarray(8, 12).toString('ascii') === 'WEBP'
  ) {
    return { ext: 'webp', mime: 'image/webp' };
  }
  return null;
}

export async function createApp() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '8mb' }));

  const aiRateLimiter = createRateLimiter(20);

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'lost-and-found-detective', timestamp: new Date().toISOString() });
  });

  // Safe local upload fallback when Firebase Storage bucket is not yet activated in Console
  app.post('/api/uploads', requireVerifiedAuth, createRateLimiter(30), (req: AuthenticatedRequest, res) => {
    try {
      const { imageBase64, fileName } = req.body as { imageBase64?: string; fileName?: string };
      if (typeof imageBase64 !== 'string' || !imageBase64.trim()) {
        res.status(400).json({ error: 'Missing imageBase64 payload.' });
        return;
      }

      const cleaned = imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '');
      const buffer = Buffer.from(cleaned, 'base64');
      if (buffer.length === 0 || buffer.length > 5 * 1024 * 1024) {
        res.status(400).json({ error: 'Image must be between 1 byte and 5 MB.' });
        return;
      }

      const detected = detectImageExtension(buffer);
      if (!detected) {
        res.status(400).json({ error: 'Only valid JPEG, PNG, or WEBP images are allowed.' });
        return;
      }

      const safePrefix = String(fileName || 'item')
        .replace(/[^a-zA-Z0-9_-]/g, '')
        .slice(0, 24) || 'item';
      const generatedName = `${safePrefix}-${crypto.randomUUID()}.${detected.ext}`;
      const targetPath = path.resolve(UPLOADS_DIR, generatedName);
      if (!targetPath.startsWith(UPLOADS_DIR + path.sep)) {
        res.status(400).json({ error: 'Invalid file path.' });
        return;
      }

      fs.writeFileSync(targetPath, buffer);
      res.json({ url: `/api/uploads/${generatedName}` });
    } catch {
      res.status(500).json({ error: 'Failed to store uploaded image.' });
    }
  });

  app.get('/api/uploads/:filename', (req, res) => {
    const filename = path.basename(req.params.filename || '');
    if (!/^[a-zA-Z0-9_-]+\.(jpg|png|webp)$/.test(filename)) {
      res.status(400).json({ error: 'Invalid filename.' });
      return;
    }
    const targetPath = path.resolve(UPLOADS_DIR, filename);
    if (!targetPath.startsWith(UPLOADS_DIR + path.sep) || !fs.existsSync(targetPath)) {
      res.status(404).json({ error: 'Image not found.' });
      return;
    }
    res.sendFile(targetPath);
  });

  app.post('/api/ai/analyze-item', requireVerifiedAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as {
        itemName?: string;
        category?: string;
        description?: string;
        colour?: string;
        brand?: string;
        distinctiveFeatures?: string;
        imageBase64?: string;
        imageMimeType?: string;
      };

      if (!body.itemName || !body.category || !body.description || !body.colour) {
        res.status(400).json({ error: 'itemName, category, description, and colour are required.' });
        return;
      }

      const result = await analyzeItemWithGemini({
        itemName: String(body.itemName).slice(0, 120),
        category: String(body.category).slice(0, 40),
        description: String(body.description).slice(0, 2000),
        colour: String(body.colour).slice(0, 60),
        brand: body.brand ? String(body.brand).slice(0, 100) : undefined,
        distinctiveFeatures: body.distinctiveFeatures ? String(body.distinctiveFeatures).slice(0, 1000) : undefined,
        imageBase64: typeof body.imageBase64 === 'string' ? body.imageBase64.replace(/^data:image\/[a-zA-Z0-9+.-]+;base64,/, '') : undefined,
        imageMimeType: typeof body.imageMimeType === 'string' ? body.imageMimeType : undefined,
      });

      res.json(result);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI analysis failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/match-items', requireVerifiedAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as {
        lostItem?: ItemScoreInput;
        foundItems?: ItemScoreInput[];
      };

      if (!body.lostItem || !Array.isArray(body.foundItems)) {
        res.status(400).json({ error: 'lostItem and foundItems array are required.' });
        return;
      }

      const matches = await evaluateMatchesWithGemini(
        body.lostItem,
        body.foundItems.slice(0, 40)
      );
      res.json({ matches });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'AI matching failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/detective-chat', requireVerifiedAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as {
        messages?: ChatTurn[];
        userContext?: {
          lostItems?: Array<{ itemName: string; category: string; colour: string; location: string; dateLost: string; status: string; description: string }>;
          foundItemsSummary?: Array<{ itemName: string; category: string; colour: string; location: string; dateFound: string }>;
          matchesSummary?: Array<{ lostItemName: string; foundItemName: string; overallScore: number; confidenceTier: string; explanation: string }>;
        };
      };

      if (!Array.isArray(body.messages) || body.messages.length === 0) {
        res.status(400).json({ error: 'Conversation messages array is required.' });
        return;
      }

      const sanitizedMessages: ChatTurn[] = body.messages.slice(-14).map((m) => ({
        role: m.role === 'model' ? 'model' : 'user',
        text: String(m.text || '').slice(0, 2000),
      }));

      const reply = await detectiveAgentChat(sanitizedMessages, {
        lostItems: Array.isArray(body.userContext?.lostItems) ? body.userContext.lostItems : [],
        foundItemsSummary: Array.isArray(body.userContext?.foundItemsSummary) ? body.userContext.foundItemsSummary : [],
        matchesSummary: Array.isArray(body.userContext?.matchesSummary) ? body.userContext.matchesSummary : [],
      });

      res.json({ reply });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Detective chat failed.';
      res.status(502).json({ error: message });
    }
  });

  app.post('/api/ai/compare-claim', requireVerifiedAuth, aiRateLimiter, async (req: AuthenticatedRequest, res) => {
    try {
      const body = req.body as {
        itemName?: string;
        verificationQuestions?: string[];
        claimantAnswers?: string;
        secretFeatures?: string;
      };

      if (!body.itemName || !body.claimantAnswers || !body.secretFeatures) {
        res.status(400).json({ error: 'itemName, claimantAnswers, and secretFeatures are required.' });
        return;
      }

      const comparison = await advisoryCompareClaimWithGemini({
        itemName: String(body.itemName).slice(0, 120),
        verificationQuestions: Array.isArray(body.verificationQuestions)
          ? body.verificationQuestions.slice(0, 5).map(String)
          : [],
        claimantAnswers: String(body.claimantAnswers).slice(0, 2000),
        secretFeatures: String(body.secretFeatures).slice(0, 1000),
      });

      res.json(comparison);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Advisory comparison failed.';
      res.status(502).json({ error: message });
    }
  });

  const distDir = path.resolve(process.cwd(), 'dist');
  const hasDist = fs.existsSync(path.join(distDir, 'index.html'));
  const runningViaTsx = process.execArgv.some((a) => a.includes('tsx'));
  const isProd =
    process.env.NODE_ENV === 'production' ||
    Boolean(process.env.K_SERVICE) ||
    (!runningViaTsx && hasDist && process.env.VITEST !== 'true');

  if (!isProd && process.env.VITEST !== 'true') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (hasDist) {
    app.use(express.static(distDir));
    app.get('/{*splat}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  return app;
}

const isDirectRun =
  typeof process !== 'undefined' &&
  Array.isArray(process.argv) &&
  process.argv[1] &&
  (process.argv[1].endsWith('server.ts') || process.argv[1].endsWith('server.js'));

if (isDirectRun && process.env.VITEST !== 'true') {
  createApp()
    .then((app) => {
      app.listen(PORT, '0.0.0.0', () => {
        console.log(`Lost & Found Detective server listening on http://0.0.0.0:${PORT}`);
      });
    })
    .catch((err) => {
      console.error('Failed to start server:', err);
      process.exit(1);
    });
}
