import crypto from 'node:crypto';
import {
  ACTIVITY_ACTIONS,
  FULFILLED_ORDER_STATUSES,
} from '../../domain/constants.js';
import {
  ActivityLog,
  AmazonConnection,
  Conversation,
  Creator,
  Message,
  Product,
  ReplyTemplate,
  SampleOrder,
  SampleRequest,
  User,
} from '../models/index.js';
import { logger } from '../../config/logger.js';
import { stableKey } from '../../utils/text.js';

export const DEMO_ACCOUNT = {
  name: 'Sara Malik',
  email: 'owner@accautomation.dev',
  password: 'ACCAutomation!2026',
  role: 'owner',
};

const DEMO_TEAMMATE = {
  name: 'Imran Qureshi',
  email: 'manager@accautomation.dev',
  password: 'ACCAutomation!2026',
  role: 'manager',
};

const now = Date.now();
const minutesAgo = (minutes) => new Date(now - minutes * 60_000);

const TEMPLATE_DEFS = [
  {
    name: 'Initial Response',
    description: 'First reply to a new creator conversation. Collects the ASIN and address.',
    content: 'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.',
    category: 'initial_response',
    stage: 'initial',
  },
  {
    name: 'Sample Confirmation',
    description: 'Sent once a sample request is confirmed.',
    content:
      'Thank you! A team member will contact you shortly to arrange the sample and next steps.',
    category: 'sample_confirmation',
    stage: 'sample_confirmation',
  },
  {
    name: 'Sample Queued',
    description: 'Acknowledges a validated sample request while approval is pending.',
    content:
      "Thanks for the details!\nYour sample is queued for review - I'll share tracking as soon as it ships.",
    category: 'sample_confirmation',
    stage: 'sample_confirmation',
  },
  {
    name: 'Address Follow-up',
    description: 'Used when a creator mentioned a product but not a shipping address.',
    content:
      "Happy to help with a sample!\nCould you confirm the full shipping address (street, city, state, ZIP) and the ASIN you'd like?",
    category: 'address_request',
    stage: 'awaiting_address',
  },
  {
    name: 'ASIN Request',
    description: 'Used when a creator sent a shipping address but not the product ASIN.',
    content:
      "Thanks! I have your shipping details — please send the ASIN of the product you'd like a sample of and I'll get it shipped out to you.",
    category: 'asin_request',
    stage: 'awaiting_asin',
  },
  {
    name: 'Out of Stock Notice',
    description: 'For products that are unavailable for sampling right now.',
    content:
      "Thanks for your patience!\nThat product is currently out of stock - I'll let you know as soon as it's available again.",
    category: 'sample_unavailable',
    stage: 'general',
  },
  {
    name: 'Shipping Update',
    description: 'Short update while a sample is in transit.',
    content: 'Quick update - your sample has left our warehouse. Tracking will follow shortly.',
    category: 'shipping_update',
    stage: 'general',
  },
  {
    name: 'Manual Review',
    description: 'Neutral holding reply for anything the rules cannot classify confidently.',
    content: 'Thanks for your message!\nA team member will follow up with you shortly.',
    category: 'manual_review',
    stage: 'general',
  },
];

const PRODUCT_DEFS = [
  {
    asin: 'B0CHX1W1XY',
    sku: 'EXQ-KETTLE-01',
    name: 'Aurora Ceramic Pour-Over Kettle',
    brand: 'Aurora Home',
    price: { amount: 64.0, currency: 'USD' },
    status: 'active',
    inventory: { fulfillment: 'fba', available: 128, inbound: 40, reserved: 6, source: 'mock' },
  },
  {
    asin: 'B0CHX2Y2AB',
    sku: 'EXQ-PRESS-02',
    name: 'Lumen Glass French Press',
    brand: 'Aurora Home',
    price: { amount: 39.5, currency: 'USD' },
    status: 'active',
    inventory: { fulfillment: 'fba', available: 0, inbound: 0, reserved: 0, source: 'mock' },
  },
  {
    asin: 'B0CHX3Z3CD',
    sku: 'EXQ-RUNNER-03',
    name: 'Terra Linen Table Runner',
    brand: 'Terra Studio',
    price: { amount: 28.0, currency: 'USD' },
    status: 'active',
    inventory: { fulfillment: 'fba', available: 42, inbound: 12, reserved: 2, source: 'mock' },
  },
  {
    asin: 'B0CHX4A4EF',
    sku: 'EXQ-TUMBLER-04',
    name: 'Nimbus Stainless Tumbler',
    brand: 'Nimbus',
    price: { amount: 32.0, currency: 'USD' },
    status: 'active',
    inventory: { fulfillment: 'fba', available: 260, inbound: 0, reserved: 14, source: 'mock' },
  },
];

const CREATOR_DEFS = [
  {
    key: 'maya',
    name: 'Maya Chen',
    handle: '@mayafinds',
    email: 'maya@mayafinds.co',
    marketplace: 'US',
    status: 'awaiting_reply',
    tags: ['top-creator', 'home-decor'],
    notes: 'Strong evergreen home content. Prefers kettle + linen pairings.',
    stage: 'sample_confirmed',
  },
  {
    key: 'jordan',
    name: 'Jordan Blake',
    handle: '@jordanblake',
    email: 'jordan.blake@creators.dev',
    marketplace: 'US',
    status: 'new',
    tags: ['tiktok'],
    stage: 'new',
  },
  {
    key: 'priya',
    name: 'Priya Raman',
    handle: '@priyareviews',
    email: 'priya@priyareviews.com',
    marketplace: 'US',
    status: 'sampled',
    tags: ['reviewer', 'lifestyle'],
    stage: 'closed',
  },
  {
    key: 'daniel',
    name: 'Daniel Ortiz',
    handle: '@danielmakes',
    email: 'daniel@danielmakes.co',
    marketplace: 'US',
    status: 'active',
    tags: ['kitchen'],
    stage: 'awaiting_address',
  },
  {
    key: 'emily',
    name: 'Emily Novak',
    handle: '@emilynovak',
    email: 'emily@novakstudio.uk',
    marketplace: 'UK',
    status: 'active',
    tags: ['styling'],
    stage: 'awaiting_address',
  },
  {
    key: 'tasha',
    name: 'Tasha Moore',
    handle: '@tashamoore',
    email: 'tasha@tashamoore.co',
    marketplace: 'US',
    status: 'awaiting_reply',
    tags: ['tiktok', 'multi-product'],
    stage: 'awaiting_asin',
  },
  {
    key: 'lucas',
    name: 'Lucas Weber',
    handle: '@lucasweber',
    email: 'lucas@weber.studio',
    marketplace: 'DE',
    status: 'paused',
    tags: ['germany'],
    stage: 'new',
  },
  {
    key: 'aisha',
    name: 'Aisha Rahman',
    handle: '@aisharahman',
    email: 'aisha@rahman.co',
    marketplace: 'US',
    status: 'sampled',
    tags: ['top-creator'],
    stage: 'closed',
  },
  {
    key: 'noah',
    name: 'Noah Bennett',
    handle: '@noahbennett',
    email: 'noah@bennett.co',
    marketplace: 'US',
    status: 'new',
    tags: ['new-lead'],
    stage: 'new',
  },
  {
    key: 'grace',
    name: 'Grace Kim',
    handle: '@gracekim',
    email: 'grace@gracekim.co',
    marketplace: 'US',
    status: 'active',
    tags: ['kitchen'],
    stage: 'awaiting_address',
  },
];

const ADDRESS_MAYA = {
  recipient: 'Maya Chen',
  line1: '412 Alder Street',
  line2: 'Apt 3',
  city: 'Austin',
  state: 'TX',
  postalCode: '78701',
  country: 'US',
  phone: '+1 512 555 0134',
};

const ADDRESS_PRIYA = {
  recipient: 'Priya Raman',
  line1: '88 Cedar Lane',
  city: 'Portland',
  state: 'OR',
  postalCode: '97205',
  country: 'US',
};

const ADDRESS_EMILY = {
  recipient: 'Emily Novak',
  line1: '14 Marlborough Road',
  city: 'London',
  state: 'Greater London',
  postalCode: 'SW1A 2AA',
  country: 'GB',
};

const ADDRESS_AISHA = {
  recipient: 'Aisha Rahman',
  line1: '902 Birch Avenue',
  city: 'Chicago',
  state: 'IL',
  postalCode: '60611',
  country: 'US',
};

const THREADS = {
  maya: [
    {
      direction: 'inbound',
      minutesAgo: 2880,
      status: 'sent',
      body: 'Hi! I found you through Creator Connections. I create cozy home content and would love to collaborate on your pour-over kettle.',
    },
    {
      direction: 'outbound',
      minutesAgo: 2874,
      status: 'sent',
      body: 'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.',
      template: 'Initial Response',
    },
    {
      direction: 'inbound',
      minutesAgo: 44,
      status: 'awaiting_approval',
      body:
        'Perfect - ASIN B0CHX1W1XY for the Aurora kettle. Shipping to 412 Alder Street, Apt 3, Austin, TX 78701. Excited to film this one!',
      draft: { template: 'Sample Queued', intent: 'sample_request' },
    },
  ],
  jordan: [
    {
      direction: 'inbound',
      minutesAgo: 12,
      status: 'draft_ready',
      body:
        'Hey! Do you have a PR box available for the Nimbus tumbler? I have 38k followers on TikTok and post twice a week.',
      draft: { template: 'Initial Response', intent: 'initial_inquiry' },
    },
  ],
  priya: [
    {
      direction: 'inbound',
      minutesAgo: 4400,
      status: 'sent',
      body: 'Hi team, could I get the Terra linen runner for a spring tablescape video?',
    },
    {
      direction: 'outbound',
      minutesAgo: 4390,
      status: 'sent',
      body: 'thanks for reaching out!\nPlease send one product ASIN and your full shipping address.',
      template: 'Initial Response',
    },
    {
      direction: 'outbound',
      minutesAgo: 4200,
      status: 'sent',
      body: 'Sample sent!\nLooking forward.',
      template: 'Sample Confirmation',
    },
    {
      direction: 'inbound',
      minutesAgo: 180,
      status: 'awaiting_approval',
      body: 'Posted! Here is the link - the runner looked gorgeous in the morning light. Let me know if you want the raw clips too.',
      draft: {
        body:
          "That's fantastic - thank you for sharing! I'll pass this to the team and reach out about the next drop.",
        source: 'manual',
        intent: 'content_shared',
      },
    },
  ],
  daniel: [
    {
      direction: 'inbound',
      minutesAgo: 95,
      status: 'processing',
      body: 'Can I get the Lumen French Press for an espresso routine video? ASIN B0CHX2Y2AB.',
      classification: { intent: 'sample_request', matchedRule: 'sample_request.asin_provided', confidence: 0.92 },
    },
  ],
  emily: [
    {
      direction: 'inbound',
      minutesAgo: 5900,
      status: 'sent',
      body: 'Hello! I style small kitchens for a UK audience and would love to feature one of your pieces.',
    },
    {
      direction: 'outbound',
      minutesAgo: 5880,
      status: 'sent',
      body: 'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.',
      template: 'Initial Response',
    },
    {
      direction: 'inbound',
      minutesAgo: 2600,
      status: 'approved',
      body:
        'Lovely - ASIN B0CHX4A4EF please. Address: 14 Marlborough Road, London SW1A 2AA, United Kingdom.',
      draft: { template: 'Sample Queued', intent: 'sample_request' },
      approvalNote: 'Approved on review call. Send after stock check.',
    },
  ],
  tasha: [
    {
      direction: 'inbound',
      minutesAgo: 26,
      status: 'draft_ready',
      body:
        "I'd love two samples: the Aurora kettle and the Terra linen runner. Also, do you ship to Canada? I split my time between Toronto and LA.",
      draft: {
        body:
          "Thanks Tasha! Happy to look into both samples - could you confirm which ASINs you'd like and whether you'd prefer shipping to your US or Canadian address?",
        source: 'manual',
        intent: 'multi_sample_request',
        requiresManualReview: true,
        reviewReason: 'Two ASINs plus cross-border shipping - needs a human decision.',
      },
      classification: {
        intent: 'multi_sample_request',
        matchedRule: 'sample_request.multiple_asins',
        confidence: 0.61,
        requiresManualReview: true,
        reason: 'Multiple ASINs and an international address were mentioned.',
      },
    },
  ],
  lucas: [
    {
      direction: 'inbound',
      minutesAgo: 8600,
      status: 'sent',
      body: 'Hallo! Ich produziere Kaffee-Content fuer ein deutsches Publikum. Koennen wir zusammenarbeiten?',
    },
    {
      direction: 'outbound',
      minutesAgo: 8590,
      status: 'sent',
      body: 'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.',
      template: 'Initial Response',
    },
  ],
  aisha: [
    {
      direction: 'inbound',
      minutesAgo: 9000,
      status: 'sent',
      body: 'Hi! I would love to try the Aurora kettle - my audience is all about slow mornings.',
    },
    {
      direction: 'outbound',
      minutesAgo: 8990,
      status: 'sent',
      body: 'Thanks for reaching out.\nPlease send one product ASIN and your full shipping address.',
      template: 'Initial Response',
    },
    {
      direction: 'outbound',
      minutesAgo: 8700,
      status: 'sent',
      body: 'Sample sent!\nLooking forward.',
      template: 'Sample Confirmation',
    },
    {
      direction: 'inbound',
      minutesAgo: 5000,
      status: 'rejected',
      body: 'Received it yesterday - thank you! Filming next week.',
      rejectionReason: 'Informational update only - no reply required.',
    },
  ],
  noah: [
    {
      direction: 'inbound',
      minutesAgo: 5,
      status: 'new',
      body: 'Hi there! New creator here - 12k followers, mostly coffee and desk setup content. How do I join your Creator Connections campaign?',
    },
  ],
  grace: [
    {
      direction: 'inbound',
      minutesAgo: 1500,
      status: 'failed',
      body: 'Any update on my sample request from last week?',
      draft: { template: 'Shipping Update', intent: 'shipping_status' },
      sendError: {
        code: 'AMAZON_RATE_LIMITED',
        message: 'Amazon returned a throttling response. The reply was not delivered; retry from the message view.',
        at: minutesAgo(1480),
      },
      approval: { note: 'Approved by Sara, delivery failed.' },
      sentAt: null,
    },
  ],
};

async function wipeCollections() {
  await Promise.all([
    ActivityLog.deleteMany({}),
    AmazonConnection.deleteMany({}),
    SampleOrder.deleteMany({}),
    SampleRequest.deleteMany({}),
    Message.deleteMany({}),
    Conversation.deleteMany({}),
    Creator.deleteMany({}),
    Product.deleteMany({}),
    ReplyTemplate.deleteMany({}),
    User.deleteMany({}),
  ]);
}

export async function seedDatabase({ reset = false, inMemory = false } = {}) {
  if (reset) {
    await wipeCollections();
  } else {
    const existingUsers = await User.countDocuments();
    if (existingUsers > 0) {
      return { seeded: false, counts: null };
    }
  }

  const passwordHash = await User.hashPassword(DEMO_ACCOUNT.password);
  const owner = await User.create({
    name: DEMO_ACCOUNT.name,
    email: DEMO_ACCOUNT.email,
    passwordHash,
    role: DEMO_ACCOUNT.role,
    lastLoginAt: minutesAgo(120),
  });

  await User.create({
    name: DEMO_TEAMMATE.name,
    email: DEMO_TEAMMATE.email,
    passwordHash,
    role: DEMO_TEAMMATE.role,
  });

  const templates = {};
  for (const def of TEMPLATE_DEFS) {
    const template = await ReplyTemplate.create({
      ...def,
      isSystem: true,
      isActive: true,
      createdBy: owner._id,
      updatedBy: owner._id,
      usageCount: def.name === 'Initial Response' ? 37 : def.name === 'Sample Confirmation' ? 21 : 4,
    });
    templates[def.name] = template;
  }

  for (const def of PRODUCT_DEFS) {
    await Product.create({
      ...def,
      marketplace: 'US',
      lastSyncedAt: minutesAgo(18),
      inventory: { ...def.inventory, lastSyncedAt: minutesAgo(18) },
    });
  }

  const creators = new Map();

  for (const def of CREATOR_DEFS) {
    const thread = THREADS[def.key] ?? [];
    const inbound = thread.filter((entry) => entry.direction === 'inbound');
    const outbound = thread.filter((entry) => entry.direction === 'outbound');
    const lastEntry = [...thread].sort((a, b) => a.minutesAgo - b.minutesAgo)[0];

    const creator = await Creator.create({
      name: def.name,
      externalId: `CC-${def.key.toUpperCase()}-${1000 + CREATOR_DEFS.indexOf(def)}`,
      handle: def.handle,
      email: def.email,
      marketplace: def.marketplace,
      status: def.status,
      tags: def.tags,
      notes: def.notes,
      firstContactAt: minutesAgo(Math.max(...thread.map((entry) => entry.minutesAgo), 60)),
      lastActivityAt: minutesAgo(lastEntry?.minutesAgo ?? 60),
      metrics: {
        messagesIn: inbound.length,
        messagesOut: outbound.length,
        samplesRequested: 0,
        samplesOrdered: 0,
      },
    });

    const conversation = await Conversation.create({
      creator: creator._id,
      marketplace: def.marketplace,
      subject: 'Creator Connections conversation',
      stage: def.stage,
      status: def.stage === 'closed' ? 'closed' : 'open',
      lastMessageAt: minutesAgo(lastEntry?.minutesAgo ?? 60),
      lastMessagePreview: lastEntry?.body.slice(0, 160),
      lastInboundAt: minutesAgo(inbound[inbound.length - 1]?.minutesAgo ?? 60),
      unreadCount: lastEntry?.status === 'new' ? 1 : 0,
      messageCount: thread.length,
    });

    for (const [index, entry] of thread.entries()) {
      const template = entry.template ? templates[entry.template] : null;
      const draftDef = entry.draft;
      const draftTemplate = draftDef?.template ? templates[draftDef.template] : null;
      const draftBody = draftDef?.body ?? draftTemplate?.content;

      await Message.create({
        conversation: conversation._id,
        creator: creator._id,
        direction: entry.direction,
        body: entry.body,
        marketplace: def.marketplace,
        externalId: `MOCK-MSG-${def.key}-${index + 1}`,
        dedupeKey: stableKey([
          'seed',
          def.key,
          index,
          crypto.createHash('sha1').update(entry.body).digest('hex').slice(0, 12),
        ]),
        status: entry.status,
        classification: entry.classification ?? {
          intent: draftDef?.intent ?? (entry.direction === 'outbound' ? 'reply' : 'general'),
          matchedRule: draftDef ? 'seed.template_match' : 'seed.history',
          confidence: draftDef ? 0.86 : 1,
          requiresManualReview: Boolean(draftDef?.requiresManualReview),
          reason: draftDef?.reviewReason,
        },
        draft: draftBody
          ? {
              body: draftBody,
              templateId: (draftTemplate ?? template)?._id,
              source: draftDef?.source ?? 'template',
              intent: draftDef?.intent,
              requiresManualReview: Boolean(draftDef?.requiresManualReview),
              reviewReason: draftDef?.reviewReason,
              createdBy: owner._id,
              createdAt: minutesAgo(entry.minutesAgo - 2),
              updatedAt: minutesAgo(entry.minutesAgo - 2),
            }
          : undefined,
        approval: entry.approvalNote
          ? { approvedBy: owner._id, approvedAt: minutesAgo(entry.minutesAgo - 30), note: entry.approvalNote }
          : undefined,
        rejection: entry.rejectionReason
          ? { rejectedBy: owner._id, rejectedAt: minutesAgo(entry.minutesAgo - 20), reason: entry.rejectionReason }
          : undefined,
        occurredAt: minutesAgo(entry.minutesAgo),
        processedAt: entry.status === 'new' ? undefined : minutesAgo(entry.minutesAgo - 1),
        sentAt: entry.status === 'sent' ? minutesAgo(entry.minutesAgo - 1) : undefined,
        sendError: entry.sendError,
        adapter: 'mock',
      });
    }

    creators.set(def.key, creator);
  }

  const sampleDefs = [
    {
      key: 'maya',
      asin: 'B0CHX1W1XY',
      sku: 'EXQ-KETTLE-01',
      productName: 'Aurora Ceramic Pour-Over Kettle',
      status: 'in_stock',
      address: ADDRESS_MAYA,
      requestedMinutesAgo: 40,
      inventory: { available: true, quantity: 128, source: 'mock', checkedAt: minutesAgo(38) },
    },
    {
      key: 'priya',
      asin: 'B0CHX3Z3CD',
      sku: 'EXQ-RUNNER-03',
      productName: 'Terra Linen Table Runner',
      status: 'completed',
      address: ADDRESS_PRIYA,
      requestedMinutesAgo: 4300,
      inventory: { available: true, quantity: 42, source: 'mock', checkedAt: minutesAgo(4280) },
      isOpen: false,
    },
    {
      key: 'daniel',
      asin: 'B0CHX2Y2AB',
      sku: 'EXQ-PRESS-02',
      productName: 'Lumen Glass French Press',
      status: 'out_of_stock',
      requestedMinutesAgo: 90,
      inventory: { available: false, quantity: 0, source: 'mock', checkedAt: minutesAgo(88) },
    },
    {
      key: 'emily',
      asin: 'B0CHX4A4EF',
      sku: 'EXQ-TUMBLER-04',
      productName: 'Nimbus Stainless Tumbler',
      status: 'awaiting_approval',
      address: ADDRESS_EMILY,
      requestedMinutesAgo: 2580,
      inventory: { available: true, quantity: 260, source: 'mock', checkedAt: minutesAgo(2570) },
    },
    {
      key: 'tasha',
      asin: 'B0CHX1W1XY',
      sku: 'EXQ-KETTLE-01',
      productName: 'Aurora Ceramic Pour-Over Kettle',
      status: 'awaiting_inventory_check',
      requestedMinutesAgo: 20,
      inventory: { available: undefined, quantity: undefined, source: 'mock' },
    },
    {
      key: 'aisha',
      asin: 'B0CHX1W1XY',
      sku: 'EXQ-KETTLE-01',
      productName: 'Aurora Ceramic Pour-Over Kettle',
      status: 'shipped',
      address: ADDRESS_AISHA,
      requestedMinutesAgo: 8900,
      inventory: { available: true, quantity: 128, source: 'mock', checkedAt: minutesAgo(8890) },
      isOpen: false,
    },
  ];

  const sampleRequests = new Map();

  for (const def of sampleDefs) {
    const creator = creators.get(def.key);
    const conversation = await Conversation.findOne({ creator: creator._id });
    const request = await SampleRequest.create({
      creator: creator._id,
      conversation: conversation._id,
      asin: def.asin,
      sku: def.sku,
      productName: def.productName,
      marketplace: creator.marketplace,
      quantity: 1,
      shippingAddress: def.address,
      status: def.status,
      isOpen: def.isOpen ?? true,
      inventory: def.inventory,
      source: 'message',
      requestedAt: minutesAgo(def.requestedMinutesAgo),
      approval: ['approved', 'order_pending', 'ordered', 'shipped', 'completed'].includes(def.status)
        ? { approvedBy: owner._id, approvedAt: minutesAgo(def.requestedMinutesAgo - 20) }
        : undefined,
    });

    creator.metrics.samplesRequested += 1;
    await creator.save();
    sampleRequests.set(def.key, request);
  }

  const orderDefs = [
    {
      key: 'priya',
      status: 'completed',
      orderReference: 'MOCK-ORD-100198',
      createdMinutesAgo: 4200,
      executedMinutesAgo: 4180,
    },
    {
      key: 'aisha',
      status: 'shipped',
      orderReference: 'MOCK-ORD-100214',
      createdMinutesAgo: 8600,
      executedMinutesAgo: 8580,
    },
  ];

  for (const def of orderDefs) {
    const request = sampleRequests.get(def.key);
    const creator = creators.get(def.key);

    const order = await SampleOrder.create({
      sampleRequest: request._id,
      creator: creator._id,
      asin: request.asin,
      sku: request.sku,
      productName: request.productName,
      quantity: 1,
      marketplace: request.marketplace,
      shippingAddress: request.shippingAddress,
      status: def.status,
      idempotencyKey: stableKey(['seed-order', def.key, def.orderReference]),
      orderReference: def.orderReference,
      externalOrderId: `MOCK-EXT-${def.orderReference}`,
      isMock: true,
      adapterMode: 'mock',
      approvedBy: owner._id,
      approvedAt: minutesAgo(def.createdMinutesAgo - 10),
      executedBy: owner._id,
      executedAt: minutesAgo(def.executedMinutesAgo),
      attempts: 1,
      lastAttemptAt: minutesAgo(def.executedMinutesAgo),
      timeline: [
        { status: 'awaiting_approval', at: minutesAgo(def.createdMinutesAgo), note: 'Prepared from approved sample request.' },
        { status: 'approved', at: minutesAgo(def.createdMinutesAgo - 10), note: 'Approved by Sara Malik.', actor: owner._id },
        { status: 'ordered', at: minutesAgo(def.executedMinutesAgo), note: 'Mock adapter simulated order submission.', actor: owner._id },
        ...(def.status === 'completed'
          ? [{ status: 'completed', at: minutesAgo(def.createdMinutesAgo - 120), note: 'Creator confirmed delivery.' }]
          : []),
      ],
    });

    await SampleRequest.findByIdAndUpdate(request._id, {
      order: order._id,
      status: def.status,
      isOpen: false,
    });

    if (FULFILLED_ORDER_STATUSES.includes(def.status)) {
      creator.metrics.samplesOrdered += 1;
      await creator.save();
    }
  }

  await AmazonConnection.create({
    label: 'Seller Central (sub-user)',
    marketplace: 'US',
    mode: 'mock',
    status: 'connected',
    sellerId: 'A2X-DEMO-SELLER',
    capabilities: ['creator_messages', 'catalog_lookup', 'inventory_lookup', 'sample_orders'],
    lastSyncAt: minutesAgo(9),
    lastHealthCheckAt: minutesAgo(9),
    connectedBy: owner._id,
    connectedAt: minutesAgo(60 * 24 * 12),
    healthChecks: [
      { at: minutesAgo(600), ok: true, latencyMs: 184, detail: 'Mock adapter handshake ok' },
      { at: minutesAgo(300), ok: true, latencyMs: 176, detail: 'Mock adapter handshake ok' },
      { at: minutesAgo(9), ok: true, latencyMs: 168, detail: 'Mock adapter handshake ok' },
    ],
  });

  const activitySeed = [
    {
      action: ACTIVITY_ACTIONS.MESSAGE_SENT,
      entity: { type: 'message', id: null },
      summary: 'Reply sent to Maya Chen',
      minutesAgo: 2874,
    },
    {
      action: ACTIVITY_ACTIONS.SAMPLE_APPROVED,
      entity: { type: 'sample', id: sampleRequests.get('priya')?._id },
      summary: 'Sample approved for Priya Raman (Terra Linen Table Runner)',
      minutesAgo: 4250,
    },
    {
      action: ACTIVITY_ACTIONS.ORDER_EXECUTED,
      entity: { type: 'sample_order', id: null },
      summary: 'Mock order MOCK-ORD-100198 placed for Priya Raman',
      minutesAgo: 4180,
    },
    {
      action: ACTIVITY_ACTIONS.SAMPLE_APPROVED,
      entity: { type: 'sample', id: sampleRequests.get('aisha')?._id },
      summary: 'Sample approved for Aisha Rahman (Aurora Ceramic Pour-Over Kettle)',
      minutesAgo: 8650,
    },
    {
      action: ACTIVITY_ACTIONS.ORDER_EXECUTED,
      entity: { type: 'sample_order', id: null },
      summary: 'Mock order MOCK-ORD-100214 placed for Aisha Rahman',
      minutesAgo: 8580,
    },
    {
      action: ACTIVITY_ACTIONS.AMAZON_SYNCED,
      entity: { type: 'amazon_connection', id: null },
      summary: 'Mock Seller Central sync completed - 4 products, 6 conversations checked',
      minutesAgo: 9,
    },
    {
      action: ACTIVITY_ACTIONS.SEED_LOADED,
      entity: { type: 'system', id: null },
      summary: 'Demo dataset loaded with mock Amazon adapter',
      minutesAgo: 1,
      actor: { type: 'system', name: 'seed' },
    },
  ];

  for (const entry of activitySeed) {
    await ActivityLog.create({
      actor: entry.actor ?? {
        type: 'user',
        userId: owner._id,
        name: owner.name,
        ip: '127.0.0.1',
      },
      action: entry.action,
      entity: entry.entity,
      summary: entry.summary,
      createdAt: minutesAgo(entry.minutesAgo),
      updatedAt: minutesAgo(entry.minutesAgo),
    });
  }

  const counts = {
    users: await User.countDocuments(),
    creators: await Creator.countDocuments(),
    conversations: await Conversation.countDocuments(),
    messages: await Message.countDocuments(),
    templates: await ReplyTemplate.countDocuments(),
    products: await Product.countDocuments(),
    sampleRequests: await SampleRequest.countDocuments(),
    sampleOrders: await SampleOrder.countDocuments(),
    activityLogs: await ActivityLog.countDocuments(),
  };

  logger.info('Seed complete', { counts, inMemory, demoAccount: DEMO_ACCOUNT.email });

  return { seeded: true, counts };
}

/**
 * Keeps users and reply templates but removes the demo workspace content, so the
 * dashboard only shows data that came from the live Amazon account.
 */
/**
 * Creates the reply templates only (no demo creators or messages). Used on a
 * hosted deployment where the dashboard must show real account data only.
 */
export async function seedTemplatesOnly() {
  const existing = await ReplyTemplate.countDocuments();
  if (existing > 0) return { created: 0, total: existing };

  for (const def of TEMPLATE_DEFS) {
    await ReplyTemplate.create({ ...def, isSystem: true, isActive: true });
  }

  return { created: TEMPLATE_DEFS.length, total: TEMPLATE_DEFS.length };
}

/**
 * Creates (or refreshes) the primary login from ADMIN_EMAIL / ADMIN_PASSWORD so
 * the client signs in with the credentials we configure, not a demo account.
 */
export async function ensureAdminUser({ email, password, name } = {}) {
  if (!email || !password) return null;

  const normalized = String(email).toLowerCase().trim();
  const passwordHash = await User.hashPassword(password);
  const existing = await User.findOne({ email: normalized });

  if (existing) {
    existing.passwordHash = passwordHash;
    existing.role = 'owner';
    existing.status = 'active';
    if (!existing.name && name) existing.name = name;
    await existing.save({ validateBeforeSave: false });
    return { created: false, email: normalized };
  }

  await User.create({
    name: name || 'Workspace owner',
    email: normalized,
    passwordHash,
    role: 'owner',
    status: 'active',
  });

  return { created: true, email: normalized };
}

export async function clearDemoContent() {
  await Promise.all([
    Message.deleteMany({}),
    Conversation.deleteMany({}),
    Creator.deleteMany({}),
    SampleRequest.deleteMany({}),
    SampleOrder.deleteMany({}),
    Product.deleteMany({}),
    ActivityLog.deleteMany({}),
  ]);
  return true;
}