/**
 * Explicit, readable classification rules.
 *
 * Order matters: the first matching rule wins. Each rule is plain data so it can
 * be reviewed by a non-developer, and adding a rule never requires touching the
 * service that uses it. No catch-all regex parsing: messages that match nothing
 * are flagged for manual review.
 */

const ASIN_PATTERN = /\bB0[A-Z0-9]{8}\b/;

const RULES = [
  {
    id: 'shipping.status',
    intent: 'shipping_status',
    templateCategory: 'shipping_update',
    confidence: 0.7,
    when: ({ text }) => /tracking|where is my|any update|delivered|has it shipped|still waiting/i.test(text),
    reason: 'Creator is asking about an existing sample shipment.',
  },
  {
    id: 'sample_request.complete',
    intent: 'sample_request',
    templateCategory: 'sample_confirmation',
    confidence: 0.92,
    when: ({ asins, hasAddress, threadText }) =>
      asins.length > 0 && hasAddress && /sample|send|try|review|pr box|unit/i.test(threadText),
    reason: 'Creator provided an ASIN and a shipping address for a sample.',
  },
  {
    id: 'sample_request.address_missing',
    intent: 'sample_request',
    templateCategory: 'address_request',
    confidence: 0.8,
    when: ({ asins, hasAddress }) => asins.length > 0 && !hasAddress,
    reason: 'ASIN present but no complete shipping address.',
  },
  {
    id: 'sample_request.address_only',
    intent: 'sample_request',
    templateCategory: 'asin_request',
    confidence: 0.7,
    when: ({ asins, hasAddress }) => asins.length === 0 && hasAddress,
    reason: 'Shipping address present but the ASIN is missing - ask only for the ASIN.',
  },
  {
    id: 'content.shared',
    intent: 'content_shared',
    templateCategory: 'manual_review',
    confidence: 0.55,
    when: ({ threadText }) =>
      /posted|published|went live|here is the link|video is up|reel is|review is up/i.test(threadText),
    reason: 'Creator shared published content - reply personally rather than with a stock template.',
  },
  {
    id: 'collaboration.initial',
    intent: 'initial_inquiry',
    templateCategory: 'initial_response',
    confidence: 0.75,
    when: ({ threadText }) =>
      /collaborat|creator connections|campaign|partnership|work together|pr box|interested in/i.test(threadText),
    reason: 'New collaboration inquiry.',
  },
];

const ADDRESS_HINTS = /address|street|avenue|ave\b|road|rd\b|drive|dr\b|court|ct\b|lane|ln\b|boulevard|blvd|suite|apt|apartment|zip|postal|shipping|way\b/i;
const US_ZIP = /\b\d{5}(?:-\d{4})?\b/;

function extractAsins(text) {
  return [...new Set(text.match(new RegExp(ASIN_PATTERN.source, 'gi')) ?? [])].map((asin) =>
    asin.toUpperCase(),
  );
}

function looksLikeAddress(text) {
  // A US ZIP (or ZIP+4) on its own is already strong evidence.
  if (US_ZIP.test(text)) return true;
  if (!ADDRESS_HINTS.test(text)) return false;
  // A postal-code-ish token (4+ digits or a UK-style code) alongside an address hint.
  return /\b\d{4,6}\b|\b[A-Z]{1,2}\d[A-Z\d]?\s?\d[A-Z]{2}\b/i.test(text);
}

/**
 * @param {string} body inbound message text
 * @returns {{
 *   intent: string,
 *   matchedRule: string|null,
 *   confidence: number,
 *   requiresManualReview: boolean,
 *   reason: string,
 *   templateCategory: string|null,
 *   extracted: {asins: string[], hasAddress: boolean}
 * }}
 */
export function classifyMessage(body = '') {
  return classifyWithFacts(String(body), String(body));
}

/**
 * Classifies a whole conversation.
 *
 * Facts (ASIN, shipping address) are accumulated from every inbound message,
 * because creators send them across several bubbles - one message holds the
 * address, another the ASIN, another the storefront link. The intent itself is
 * read from the *latest* message, so a later tracking question is still handled
 * as a tracking question.
 *
 * @param {Array<{body: string, direction?: string}>} messages oldest first
 */
export function classifyConversation(messages = []) {
  const inbound = messages.filter((message) => message.direction !== 'outbound');
  if (!inbound.length) return classifyMessage('');

  const latest = inbound[inbound.length - 1];
  const historyText = inbound.map((message) => String(message.body ?? '')).join('\n');

  return classifyWithFacts(String(latest.body ?? ''), historyText);
}

function classifyWithFacts(latestText, factsText) {
  const text = latestText;
  const extracted = { asins: extractAsins(factsText), hasAddress: looksLikeAddress(factsText) };
  const context = { ...extracted, text, threadText: factsText };

  for (const rule of RULES) {
    if (rule.when(context)) {
      return {
        intent: rule.intent,
        matchedRule: rule.id,
        confidence: rule.confidence,
        requiresManualReview: rule.templateCategory === 'manual_review' || rule.confidence < 0.65,
        reason: rule.reason,
        templateCategory: rule.templateCategory,
        extracted,
      };
    }
  }

  return {
    intent: 'unclassified',
    matchedRule: null,
    confidence: 0,
    requiresManualReview: true,
    reason: 'No classification rule matched this message. A team member should review it.',
    templateCategory: 'manual_review',
    extracted,
  };
}
