/**
 * Focused check for the Creator Connections ingestion pipeline.
 *
 *   npm run test:ingest --workspace server
 *
 * Spins an in-memory MongoDB, feeds a fake adapter payload through
 * `ingestAdapterMessages`, and asserts that creators, conversations and messages
 * are created once and never duplicated on a re-sync.
 */
import assert from 'node:assert/strict';
import mongoose from 'mongoose';
import { MongoMemoryServer } from 'mongodb-memory-server';

process.env.NODE_ENV = 'test';
process.env.MONGODB_URI = '';

const { Conversation, Creator, Message } = await import('../src/db/models/index.js');
const { ingestAdapterMessages } = await import('../src/modules/amazon/ingest.service.js');

const memory = await MongoMemoryServer.create();
await mongoose.connect(memory.getUri('ingest_check'));

const now = new Date();
const payload = [
  {
    threadId: 'thread-a',
    threadUrl: 'https://sellercentral.amazon.com/creatorconnections/thread/a',
    creatorName: 'Ashlyn W',
    creatorHandle: 'handle-a',
    externalId: 'msg-a1',
    body: 'Hi! I would like a sample of B09PHP9BK.',
    direction: 'inbound',
    occurredAt: new Date(now.getTime() - 60_000),
    unread: true,
  },
  {
    threadId: 'thread-a',
    threadUrl: 'https://sellercentral.amazon.com/creatorconnections/thread/a',
    creatorName: 'Ashlyn W',
    creatorHandle: 'handle-a',
    externalId: 'msg-a2',
    body: 'Address: 466 South Harmony Court, Layton, Utah 84041.',
    direction: 'inbound',
    occurredAt: now,
    unread: true,
  },
  {
    threadId: 'thread-b',
    threadUrl: 'https://sellercentral.amazon.com/creatorconnections/thread/b',
    creatorName: 'Marco D',
    creatorHandle: 'handle-b',
    externalId: 'msg-b1',
    body: 'Can you send the pantry box?',
    direction: 'inbound',
    occurredAt: now,
    unread: false,
  },
];

const first = await ingestAdapterMessages({ messages: payload, marketplace: 'US', adapterMode: 'browser' });
assert.equal(first.threads, 2, 'two threads ingested');
assert.equal(first.inserted, 3, 'three messages inserted');

const second = await ingestAdapterMessages({ messages: payload, marketplace: 'US', adapterMode: 'browser' });
assert.equal(second.inserted, 0, 're-sync inserts nothing');
assert.equal(second.skipped, 3, 're-sync recognises all three as duplicates');

const creators = await Creator.find({ marketplace: 'US' }).lean();
assert.equal(creators.length, 2, 'two creators created');

const conversations = await Conversation.find().lean();
assert.equal(conversations.length, 2, 'one conversation per creator');
assert.ok(
  conversations.every((conversation) => conversation.threadUrl?.includes('/creatorconnections/')),
  'thread url is stored for reply delivery',
);

const messages = await Message.find().lean();
assert.equal(messages.length, 3, 'no duplicate messages');
assert.ok(
  messages.every((message) => message.status === 'new' && message.adapter === 'browser'),
  'inbound messages wait for triage',
);

const unbounded = await Conversation.findOne({ threadUrl: /thread\/a/ }).lean();
assert.ok(unbounded.lastInboundAt, 'last inbound timestamp is tracked');

console.log('Ingestion check passed: 2 threads, 3 messages, 0 duplicates on re-sync.');

await mongoose.disconnect();
await memory.stop();
