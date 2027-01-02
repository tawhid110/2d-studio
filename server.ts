import { GoogleGenAI } from '@google/genai';
import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';

import {
  AuthVerificationError,
  verifyFirebaseBearerToken,
  type VerifiedAiUser,
} from './server/aiAuth.ts';
import { AiRateLimiter, buildAiCacheKey } from './server/aiRateLimiter.ts';

const PORT = Number(process.env.PORT) || 3000;
const ROOT_DIR = process.cwd();
const GUIDE_PATH = path.resolve(ROOT_DIR, 'src/docs/2d-forge-ai-guide.md');

function parsePositiveInt(raw: string | undefined, fallback: number, min: number, max: number): number {
  const parsed = Number.parseInt(raw ?? '', 10);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(max, parsed));
}

const DAILY_LIMIT_PER_USER = parsePositiveInt(process.env.AI_DAILY_LIMIT_PER_USER, 10, 1, 200);
const GLOBAL_DAILY_LIMIT = parsePositiveInt(process.env.AI_GLOBAL_DAILY_LIMIT, 100, 1, 2000);
const COOLDOWN_SECONDS = parsePositiveInt(process.env.AI_COOLDOWN_SECONDS, 15, 0, 300);

const aiLimiter = new AiRateLimiter({
  dailyLimitPerUser: DAILY_LIMIT_PER_USER,
  globalDailyLimit: GLOBAL_DAILY_LIMIT,
  cooldownMs: COOLDOWN_SECONDS * 1000,
  cacheTtlMs: 15 * 60 * 1000,
  maxCacheEntries: 60,
});

function loadGuideReference(): string {
  try {
    return fs.readFileSync(GUIDE_PATH, 'utf8');
  } catch (err) {
    console.warn('[server:loadGuideReference] Failed to read AI guide:', err);
    return '';
  }
}

function getGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured. Add it in Settings > Secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function cleanDslOutput(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:dsl|text)?\s*\n([\s\S]*?)\n```\s*$/i);
  return (fenced ? fenced[1] : trimmed).trim();
}

function buildSystemInstruction(guide: string): string {
  return [
    'You are the KineticCode Motion Graphics Authoring Engine (2D Forge DSL v2).',
    'Output ONLY valid, runnable DSL v2 script text — no explanations, no markdown prose, no backticks.',
    'Follow every syntax rule, normalized 0..1 coordinate rule (including GROUP local 0..1 coordinates where 0.5, 0.5 is center), safe-zone rule, and enum value from the specification below.',
    'Prefer concise, expressive kinetic motion using `enter=pop|slide_up|fade|zoom`, `exit=fade|pop`, `ICON <name>`, `SFX`, `CAMERA`, and clean scene transitions.',
    'Always keep all text and layers safely inside x=[0.12..0.88] and y=[0.14..0.82] so nothing clips off-screen or overlaps the bottom caption bar.',
    '',
    '=== 2D FORGE SPECIFICATION ===',
    guide,
  ].join('\n');
}

async function requireSignedInUser(req: Request, res: Response): Promise<VerifiedAiUser | null> {
  try {
    return await verifyFirebaseBearerToken(req.headers.authorization);
  } catch (err) {
    if (err instanceof AuthVerificationError) {
      res.status(err.status).json({ error: err.message });
      return null;
    }
    console.error('[server:requireSignedInUser]', err);
    res.status(401).json({ error: 'Authentication check failed. Please sign in again.' });
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '512kb' }));

  const guideText = loadGuideReference();
  const systemInstruction = buildSystemInstruction(guideText);

  app.get('/api/ai/quota', async (req, res) => {
    const user = await requireSignedInUser(req, res);
    if (!user) return;
    res.json({ quota: aiLimiter.getQuotaSnapshot(user.uid) });
  });

  app.post('/api/ai/generate-dsl', async (req, res) => {
    const user = await requireSignedInUser(req, res);
    if (!user) return;

    const prompt = typeof req.body?.prompt === 'string' ? req.body.prompt.trim() : '';
    const aspect = req.body?.aspect === '16:9' ? '16:9' : '9:16';
    const currentDsl = typeof req.body?.currentDsl === 'string' ? req.body.currentDsl.slice(0, 12000) : '';

    if (!prompt || prompt.length > 1000) {
      res.status(400).json({ error: 'Prompt must be between 1 and 1000 characters.' });
      return;
    }

    const cacheKey = buildAiCacheKey(['generate', aspect, prompt, currentDsl]);
    const cached = aiLimiter.getCachedResponse(cacheKey);
    if (cached) {
      res.json({ dsl: cached, cached: true, quota: aiLimiter.getQuotaSnapshot(user.uid) });
      return;
    }

    const slot = aiLimiter.tryAcquire(user.uid);
    if (!slot.allowed) {
      res.setHeader('Retry-After', String(slot.retryAfterSec));
      res.status(slot.status).json({
        error: slot.message,
        reason: slot.reason,
        retryAfterSec: slot.retryAfterSec,
        quota: slot.quota,
      });
      return;
    }

    let calledUpstream = false;
    try {
      const dims = aspect === '16:9' ? '1920x1080' : '1080x1920';
      const userMessage = currentDsl.trim()
        ? `Target resolution: ${dims} (${aspect}).\nModify or remix the existing 2D Forge DSL script according to this request:\n${prompt}\n\nExisting DSL:\n${currentDsl}`
        : `Target resolution: ${dims} (${aspect}).\nCreate a punchy, visually polished 2D Forge DSL animation for this request:\n${prompt}`;

      const ai = getGeminiClient();
      calledUpstream = true;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: userMessage,
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low', max_output_tokens: 2048 },
        store: false,
      });

      const dsl = cleanDslOutput(interaction.output_text ?? '');
      if (!dsl) {
        slot.release(true);
        res.status(502).json({
          error: 'AI returned an empty script. Please try again.',
          quota: aiLimiter.getQuotaSnapshot(user.uid),
        });
        return;
      }

      aiLimiter.setCachedResponse(cacheKey, dsl);
      slot.release(true);
      res.json({ dsl, cached: false, quota: aiLimiter.getQuotaSnapshot(user.uid) });
    } catch (err) {
      slot.release(calledUpstream);
      const message = err instanceof Error ? err.message : 'Failed to generate DSL script.';
      console.error('[server:/api/ai/generate-dsl]', err);
      res.status(500).json({ error: message, quota: aiLimiter.getQuotaSnapshot(user.uid) });
    }
  });

  app.post('/api/ai/fix-dsl', async (req, res) => {
    const user = await requireSignedInUser(req, res);
    if (!user) return;

    const dsl = typeof req.body?.dsl === 'string' ? req.body.dsl.slice(0, 12000) : '';
    const diagnostics = typeof req.body?.diagnostics === 'string' ? req.body.diagnostics.slice(0, 2000) : '';

    if (!dsl.trim()) {
      res.status(400).json({ error: 'DSL script is required for auto-fix.' });
      return;
    }

    const cacheKey = buildAiCacheKey(['fix', dsl, diagnostics]);
    const cached = aiLimiter.getCachedResponse(cacheKey);
    if (cached) {
      res.json({ dsl: cached, cached: true, quota: aiLimiter.getQuotaSnapshot(user.uid) });
      return;
    }

    const slot = aiLimiter.tryAcquire(user.uid);
    if (!slot.allowed) {
      res.setHeader('Retry-After', String(slot.retryAfterSec));
      res.status(slot.status).json({
        error: slot.message,
        reason: slot.reason,
        retryAfterSec: slot.retryAfterSec,
        quota: slot.quota,
      });
      return;
    }

    let calledUpstream = false;
    try {
      const ai = getGeminiClient();
      calledUpstream = true;
      const interaction = await ai.interactions.create({
        model: 'gemini-helium',
        input: [
          'Fix all syntax, schema, and layout issues listed below in this 2D Forge DSL script while keeping the creative concept intact.',
          'Return ONLY the corrected raw DSL script.',
          '',
          'Issues to fix:',
          diagnostics || 'Ensure valid syntax, valid enums, and no off-screen clips or caption overlaps.',
          '',
          'Current DSL:',
          dsl,
        ].join('\n'),
        system_instruction: systemInstruction,
        generation_config: { thinking_level: 'low', max_output_tokens: 2048 },
        store: false,
      });

      const fixed = cleanDslOutput(interaction.output_text ?? '');
      if (!fixed) {
        slot.release(true);
        res.status(502).json({
          error: 'AI repair returned an empty script.',
          quota: aiLimiter.getQuotaSnapshot(user.uid),
        });
        return;
      }

      aiLimiter.setCachedResponse(cacheKey, fixed);
      slot.release(true);
      res.json({ dsl: fixed, cached: false, quota: aiLimiter.getQuotaSnapshot(user.uid) });
    } catch (err) {
      slot.release(calledUpstream);
      const message = err instanceof Error ? err.message : 'Failed to auto-fix DSL script.';
      console.error('[server:/api/ai/fix-dsl]', err);
      res.status(500).json({ error: message, quota: aiLimiter.getQuotaSnapshot(user.uid) });
    }
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (!isProd) {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ROOT_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`[KineticCode] Server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('[server:startServer] Fatal startup error:', err);
  process.exit(1);
});
