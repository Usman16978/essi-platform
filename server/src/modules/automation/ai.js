import { config } from '../../config/env.js';
import { logger } from '../../config/logger.js';

/**
 * Optional small-model drafting.
 *
 * Any OpenAI-compatible endpoint works (Groq's free tier, OpenRouter free
 * models, Ollama locally). The model only *writes* a draft - it can never send,
 * approve or order anything.
 */

export function aiConfigured() {
  if (!config.ai.model) return false;
  // A local Ollama endpoint needs no API key; hosted providers do.
  const isLocal = /localhost|127\.0\.0\.1/.test(config.ai.baseUrl);
  return isLocal || Boolean(config.ai.apiKey);
}

/* Daily call budget: a draft is only written for a brand-new inbound message,
   so a handful of calls a day is normal. This guard keeps a free tier safe. */
const usage = { day: new Date().toISOString().slice(0, 10), calls: 0 };

function withinBudget() {
  if (!config.ai.dailyLimit) return true; // 0 = no internal cap

  const today = new Date().toISOString().slice(0, 10);
  if (usage.day !== today) {
    usage.day = today;
    usage.calls = 0;
  }
  return usage.calls < config.ai.dailyLimit;
}

export function aiUsage() {
  return { ...usage, dailyLimit: config.ai.dailyLimit };
}

function buildPrompt({ creatorName, threadMessages, templates, brand, stage, facts }) {
  const templateList = templates
    .map((t) => `- ${t.category}: ${String(t.content).replace(/\s+/g, ' ').slice(0, 220)}`)
    .join('\n');

  const thread = threadMessages
    .slice(-20)
    .map((m) => `${m.direction === 'outbound' ? 'BRAND' : 'CREATOR'}: ${String(m.body).replace(/\s+/g, ' ').slice(0, 900)}`)
    .join('\n');

  const asins = facts?.asins?.length ? facts.asins.join(', ') : 'none found in the thread';
  const address = facts?.hasAddress ? 'yes, already provided' : 'no, not provided yet';

  return [
    {
      role: 'system',
      content:
        'You are the assistant for an Amazon brand replying to Creator Connections creators. ' +
        'Read the WHOLE thread before writing. Facts are accumulated across every message, not just the last one. ' +
        'Write ONE short reply (max 60 words). Rules: never invent an ASIN, address, sample or shipment. ' +
        'If the facts show both an ASIN and a shipping address, do NOT ask for either again - confirm receipt and ' +
        'say a team member will contact them shortly to arrange the sample. Only ask for the item that is genuinely ' +
        'missing from the facts. Never claim a sample was already sent. If the message is an agency/promotional ' +
        'pitch, reply that the team will review it. Always be polite and sign off as the brand team. ' +
        'Reply in English only. Return strict JSON: {"intent":"short_intent","draft":"the reply text"}',
    },
    {
      role: 'user',
      content:
        `Brand: ${brand || 'the brand'}\nCreator: ${creatorName || 'creator'}\nStage: ${stage || 'unknown'}\n\n` +
        `Known facts from this thread:\n- ASIN(s): ${asins}\n- Shipping address: ${address}\n\n` +
        `Thread:\n${thread}\n\n` +
        `Preferred house templates (match this tone when suitable):\n${templateList || '(none)'}\n\n` +
        'Return the JSON now.',
    },
  ];
}

export async function draftWithAI(input) {
  if (!aiConfigured()) return null;
  if (!withinBudget()) {
    logger.warn('Daily AI draft budget reached; using rules instead', aiUsage());
    return null;
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), config.ai.timeoutMs);

  try {
    const response = await fetch(`${config.ai.baseUrl.replace(/\/$/, '')}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(config.ai.apiKey ? { Authorization: `Bearer ${config.ai.apiKey}` } : {}),
        // OpenRouter ignores these for other providers but uses them for ranking.
        'HTTP-Referer': config.clientOrigins[0] ?? 'http://localhost:5173',
        'X-Title': 'ACC Automation',
      },
      body: JSON.stringify({
        model: config.ai.model,
        temperature: 0.3,
        max_tokens: 700,
        messages: buildPrompt(input),
      }),
      signal: controller.signal,
    });

    if (!response.ok) {
      throw new Error(`AI endpoint returned ${response.status}`);
    }

    const payload = await response.json();
    usage.calls += 1;

    const raw = String(payload?.choices?.[0]?.message?.content ?? '');

    // Models sometimes wrap JSON in prose or code fences - take the first object.
    const start = raw.indexOf('{');
    const end = raw.lastIndexOf('}');
    if (start === -1 || end <= start) throw new Error('AI did not return JSON');

    const parsed = JSON.parse(raw.slice(start, end + 1));

    const draft = String(parsed.draft ?? '').trim();
    if (!draft) throw new Error('AI returned an empty draft');

    return { intent: String(parsed.intent ?? 'ai_draft').slice(0, 60), draft, model: config.ai.model };
  } catch (error) {
    logger.warn('AI drafting failed; falling back to rules', { error: error.message });
    return null;
  } finally {
    clearTimeout(timer);
  }
}
