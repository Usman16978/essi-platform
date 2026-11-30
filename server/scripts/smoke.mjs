const BASE = process.env.API_BASE ?? 'http://localhost:4000/api';
let cookie = '';

/**
 * End-to-end API smoke suite (62 checks).
 *
 * Requires a running API on :4000 with the demo seed. It mutates demo data, so
 * restart the API afterwards to return to a clean seeded state.
 */

async function call(method, path, body) {
  const response = await fetch(BASE + path, {
    method,
    headers: {
      'Content-Type': 'application/json',
      ...(cookie ? { cookie } : {}),
      Origin: 'http://localhost:5173',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const setCookie = response.headers.getSetCookie?.() ?? [];
  for (const entry of setCookie) {
    const pair = entry.split(';')[0];
    if (pair.startsWith('acc_session=')) cookie = pair;
  }
  const text = await response.text();
  let json = null;
  try {
    json = text ? JSON.parse(text) : null;
  } catch {
    json = text;
  }
  return { status: response.status, body: json };
}

const results = [];
const check = (name, ok, detail) => {
  results.push({ name, ok, detail });
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? `  ${detail}` : ''}`);
};

// 1. auth
let res = await call('POST', '/auth/login', { email: 'owner@accautomation.dev', password: 'ACCAutomation!2026' });
check('POST /auth/login', res.status === 200 && res.body?.data?.user?.role === 'owner', `status ${res.status}`);
check('session cookie set', cookie.startsWith('acc_session='));

res = await call('GET', '/auth/me');
check('GET /auth/me', res.status === 200 && res.body?.data?.user?.email === 'owner@accautomation.dev');

res = await call('GET', '/auth/me');
const anon = await fetch(BASE + '/auth/me');
check('unauthenticated /auth/me is 401', anon.status === 401, `status ${anon.status}`);

// 2. overview
res = await call('GET', '/overview');
const stats = res.body?.data?.stats;
check('GET /overview', res.status === 200 && stats?.totalCreators === 10, JSON.stringify(stats));
check('overview recent rows', res.body?.data?.recentMessages?.length > 0 && res.body?.data?.recentSamples?.length > 0);

// 3. creators
res = await call('GET', '/creators?limit=20');
const creators = res.body?.data?.items ?? [];
check('GET /creators', res.status === 200 && creators.length === 10, `${creators.length} items`);
check('creator has conversation summary', Boolean(creators[0]?.conversation));

const maya = creators.find((c) => c.name === 'Maya Chen');
res = await call('GET', `/creators/${maya._id}`);
check('GET /creators/:id', res.status === 200 && res.body?.data?.messages?.length > 0 && res.body?.data?.samples?.length > 0);

res = await call('POST', '/creators', { name: 'Smoke Tester', handle: '@smoke', marketplace: 'US', tags: ['test'] });
const newCreator = res.body?.data?.creator;
check('POST /creators', res.status === 201 && newCreator?.name === 'Smoke Tester');
res = await call('POST', '/creators', { name: 'Smoke Tester', handle: '@smoke', marketplace: 'US' });
check('duplicate creator blocked', res.status === 409, `status ${res.status}`);
res = await call('PUT', `/creators/${newCreator._id}`, { status: 'active', notes: 'smoke' });
check('PUT /creators/:id', res.status === 200 && res.body?.data?.creator?.status === 'active');
res = await call('POST', '/creators', { name: '' });
check('creator validation rejects empty name', res.status === 422, `status ${res.status}`);

// 4. messages
res = await call('GET', '/messages?limit=60');
const inbound = res.body?.data?.items ?? [];
check('GET /messages', res.status === 200 && inbound.length > 0, `${inbound.length} inbound`);
check('GET /messages pendingCount', typeof res.body?.data?.pendingCount === 'number');

res = await call('GET', `/conversations/${maya._id}`);
const convo = res.body?.data;
check('GET /conversations/:creatorId', res.status === 200 && convo?.messages?.length >= 3 && convo?.templates?.length === 7);

const draftTarget = inbound.find((m) => m.status === 'draft_ready' || m.status === 'processing');
res = await call('GET', `/messages/${draftTarget._id}`);
check('GET /messages/:id', res.status === 200 && res.body?.data?.message?._id === draftTarget._id);

res = await call('POST', `/messages/${draftTarget._id}/draft`, { submitForApproval: false });
check('POST /messages/:id/draft', res.status === 200 && Boolean(res.body?.data?.message?.draft?.body), res.body?.error?.message);
res = await call('POST', `/messages/${draftTarget._id}/draft`, {
  body: 'Smoke-tested reply body.',
  submitForApproval: true,
});
check('POST /messages/:id/draft (manual + submit)', res.status === 200 && res.body?.data?.message?.status === 'awaiting_approval');

res = await call('POST', `/messages/${draftTarget._id}/approve`, { note: 'smoke test' });
check('POST /messages/:id/approve', res.status === 200 && res.body?.data?.message?.status === 'approved');

res = await call('POST', `/messages/${draftTarget._id}/send`);
check(
  'POST /messages/:id/send (mock)',
  res.status === 200 && res.body?.data?.message?.status === 'sent' && res.body?.data?.simulated === true,
  res.body?.error?.message,
);
res = await call('POST', `/messages/${draftTarget._id}/send`);
check('second send blocked', res.status === 409, `status ${res.status}`);

const rejectTarget = inbound.find((m) => m.status === 'waiting' || m.status === 'new');
res = await call('POST', `/messages/${rejectTarget._id}/reject`, { reason: 'smoke test rejection' });
check('POST /messages/:id/reject', res.status === 200 && res.body?.data?.message?.status === 'rejected');
res = await call('POST', `/messages/${rejectTarget._id}/draft`, {});
check('rejected message can be re-drafted', res.status === 200, res.body?.error?.message);

// failure path via mock hook
res = await call('POST', `/messages/${rejectTarget._id}/draft`, { body: '[simulate-failure] nope', submitForApproval: true });
res = await call('POST', `/messages/${rejectTarget._id}/approve`, {});
res = await call('POST', `/messages/${rejectTarget._id}/send`);
check('send failure keeps status failed', res.status === 502 && res.body?.error?.code === 'SEND_FAILED');

// 5. templates
res = await call('GET', '/templates');
check('GET /templates', res.status === 200 && res.body?.data?.items?.length === 7);
res = await call('POST', '/templates', {
  name: 'Smoke Template',
  content: 'Smoke content',
  category: 'custom',
  stage: 'general',
});
const template = res.body?.data?.template;
check('POST /templates', res.status === 201 && template?.name === 'Smoke Template', res.body?.error?.message);
res = await call('PUT', `/templates/${template._id}`, { isActive: false });
check('PUT /templates/:id', res.status === 200 && res.body?.data?.template?.isActive === false);
res = await call('DELETE', `/templates/${template._id}`);
check('DELETE /templates/:id', res.status === 200 && res.body?.data?.deleted === true);
res = await call('GET', '/templates?active=true');
check('GET /templates?active', res.status === 200 && res.body?.data?.items.every((t) => t.isActive));

// 6. samples
res = await call('GET', '/samples');
const samples = res.body?.data?.items ?? [];
check('GET /samples', res.status === 200 && samples.length === 6, `${samples.length} items`);
const mayaSample = samples.find((s) => s.creator?.name === 'Maya Chen');
res = await call('GET', `/samples/${mayaSample._id}`);
check('GET /samples/:id', res.status === 200 && res.body?.data?.sample?.asin === 'B0CHX1W1XY');

res = await call('POST', `/samples/${mayaSample._id}/check-inventory`);
check('POST /samples/:id/check-inventory', res.status === 200 && res.body?.data?.sample?.status === 'in_stock');

res = await call('POST', `/samples/${mayaSample._id}/approve`, { note: 'smoke' });
const preparedOrder = res.body?.data?.order;
check('POST /samples/:id/approve â†’ order prepared', res.status === 200 && preparedOrder?.status === 'awaiting_approval', res.body?.error?.message);

res = await call('POST', `/sample-orders/${preparedOrder._id}/approve`, { note: 'smoke approve' });
check('POST /sample-orders/:id/approve', res.status === 200 && res.body?.data?.order?.status === 'approved');

res = await call('POST', `/sample-orders/${preparedOrder._id}/execute`);
check(
  'POST /sample-orders/:id/execute (mock)',
  res.status === 200 && res.body?.data?.order?.status === 'ordered' && res.body?.data?.order?.orderReference?.startsWith('MOCK-'),
  res.body?.error?.message,
);
res = await call('POST', `/sample-orders/${preparedOrder._id}/execute`);
check('double execute blocked', res.status === 409, `status ${res.status}`);

const outOfStock = samples.find((s) => s.status === 'out_of_stock');
res = await call('POST', `/samples/${outOfStock._id}/approve`, {});
check('out-of-stock sample cannot be approved', res.status === 409 && res.body?.error?.code === 'OUT_OF_STOCK');

res = await call('POST', '/samples', { creatorId: newCreator._id, asin: 'B0CHX4A4EF' });
check('POST /samples without address', res.status === 201 && res.body?.data?.sample?.status === 'in_stock', res.body?.error?.message);
const noAddress = res.body?.data?.sample;
res = await call('POST', `/samples/${noAddress._id}/approve`, {});
check('approval needs complete address', res.status === 409 && res.body?.error?.code === 'ADDRESS_INCOMPLETE');

res = await call('POST', '/samples', { creatorId: newCreator._id, asin: 'B0CHX4A4EF' });
check('duplicate open sample blocked', res.status === 409, `status ${res.status}`);

res = await call('POST', `/samples/${noAddress._id}/reject`, { reason: 'smoke rejection' });
check('POST /samples/:id/reject', res.status === 200 && res.body?.data?.sample?.status === 'rejected');

// 7. orders
res = await call('GET', '/sample-orders');
check('GET /sample-orders', res.status === 200 && res.body?.data?.items?.length >= 3, `${res.body?.data?.items?.length} items`);
check('GET /sample-orders orderedCount', res.body?.data?.orderedCount >= 2);
res = await call('GET', `/sample-orders/${preparedOrder._id}`);
check('GET /sample-orders/:id', res.status === 200 && res.body?.data?.order?.timeline?.length >= 3);

// 8. amazon
res = await call('GET', '/amazon/status');
check('GET /amazon/status', res.status === 200 && res.body?.data?.isMock === true && res.body?.data?.health?.ok === true);
res = await call('GET', '/amazon/products');
check('GET /amazon/products', res.status === 200 && res.body?.data?.items?.length === 4);
res = await call('GET', '/amazon/inventory?asin=B0CHX1W1XY');
check('GET /amazon/inventory', res.status === 200 && res.body?.data?.inventory?.available === 128);
res = await call('GET', '/amazon/logs');
check('GET /amazon/logs', res.status === 200 && res.body?.data?.items?.length > 0);
res = await call('POST', '/amazon/sync');
check('POST /amazon/sync', res.status === 200 && res.body?.data?.simulated === true);
res = await call('POST', '/amazon/connect', { marketplace: 'US', mode: 'spapi' });
check('adapter mode mismatch blocked', res.status === 409, `status ${res.status}`);
res = await call('POST', '/amazon/connect', { marketplace: 'US', sellerId: 'A2X-SMOKE', label: 'Smoke sub-user' });
check('POST /amazon/connect', res.status === 200 && res.body?.data?.connection?.status === 'connected');

// 9. automation
res = await call('GET', '/messages?status=new,processing&limit=60');
const queuedBefore = res.body?.data?.items ?? [];
res = await call('GET', '/automation/status');
check('GET /automation/status', res.status === 200 && res.body?.data?.autoSend === false, res.body?.error?.message);
res = await call('POST', '/automation/run', {});
const automationRun = res.body?.data;
check(
  'POST /automation/run prepares drafts (no send)',
  res.status === 200 && automationRun?.trigger === 'manual' && automationRun?.drafted >= 1 && automationRun?.failed === 0,
  JSON.stringify(automationRun?.failures ?? res.body?.error?.message),
);
const autoIds = new Set(automationRun?.failures?.map((f) => f.messageId) ?? []);
res = await call('GET', '/messages?status=new,processing&limit=60');
const queuedAfter = res.body?.data?.items ?? [];
check(
  'automation moved queued messages out of new/processing',
  queuedAfter.every((item) => autoIds.has(item._id)),
  `${queuedBefore.length} before, ${queuedAfter.length} after`,
);
res = await call('POST', '/automation/run', {});
check('repeat automation pass is safe', res.status === 200 && res.body?.data?.drafted === 0);

// 10. role enforcement
const managerCookie = cookie;
cookie = '';
res = await call('POST', '/auth/login', { email: 'manager@accautomation.dev', password: 'ACCAutomation!2026' });
check('manager login', res.status === 200 && res.body?.data?.user?.role === 'manager');
res = await call('POST', '/amazon/connect', { marketplace: 'US' });
check('manager cannot connect Amazon', res.status === 403, `status ${res.status}`);
res = await call('POST', '/templates', { name: 'nope', content: 'nope' });
check('manager can create template', res.status === 201, `status ${res.status}`);
res = await call('DELETE', `/templates/${res.body?.data?.template?._id}`);
check('manager cannot delete template', res.status === 403, `status ${res.status}`);
cookie = managerCookie;

// 10. logout
res = await call('POST', '/auth/logout');
check('POST /auth/logout', res.status === 204);
const afterLogout = await fetch(BASE + '/auth/me', { headers: { cookie } });
check('session cleared after logout', afterLogout.status === 401, `status ${afterLogout.status}`);

const failed = results.filter((r) => !r.ok);
console.log(`\n${results.length - failed.length}/${results.length} checks passed`);
if (failed.length) {
  console.log('FAILED:');
  for (const item of failed) console.log(` - ${item.name} ${item.detail ?? ''}`);
  process.exitCode = 1;
}
