const test = require('node:test');
const assert = require('node:assert/strict');
const account = require('../api/account');

const envKeys = ['SUPABASE_URL', 'SUPABASE_ANON_KEY', 'SUPABASE_SERVICE_ROLE_KEY'];
const originalEnv = Object.fromEntries(envKeys.map(key => [key, process.env[key]]));
const originalFetch = global.fetch;
const originalConsoleError = console.error;

function responseMock() {
  return {
    statusCode: 200,
    headers: {},
    body: null,
    status(code) { this.statusCode = code; return this; },
    setHeader(name, value) { this.headers[name] = value; },
    json(value) { this.body = value; return this; }
  };
}

function mockAccountFetch({ failOrders = false, failLegacyOrders = false } = {}) {
  const calls = [];
  global.fetch = async (url, options = {}) => {
    calls.push({ url: String(url), options });
    if (String(url).endsWith('/auth/v1/user')) {
      return { ok: true, status: 200, json: async () => ({ id: 'user-1', email: 'test@example.com' }) };
    }
    if (String(url).includes('/rest/v1/orders?')) {
      if ((failOrders && String(url).includes('plan_code')) || (failLegacyOrders && !String(url).includes('plan_code'))) {
        return {
          ok: false,
          status: 400,
          text: async () => JSON.stringify({ code: '42703', message: 'column orders.plan_code does not exist' })
        };
      }
      return { ok: true, status: 200, text: async () => '[]' };
    }
    if (String(url).includes('/rest/v1/credit_lots?')) {
      return { ok: true, status: 200, text: async () => '[]' };
    }
    if (String(url).includes('/rest/v1/profiles?')) {
      return { ok: true, status: 200, text: async () => '[]' };
    }
    throw new Error('Unexpected mocked URL: ' + url);
  };
  return calls;
}

test.beforeEach(() => {
  process.env.SUPABASE_URL = 'https://unit-test.supabase.co';
  process.env.SUPABASE_ANON_KEY = 'test-anon-key';
  process.env.SUPABASE_SERVICE_ROLE_KEY = 'sb_secret_test-key';
});

test.afterEach(() => {
  for (const key of envKeys) {
    if (originalEnv[key] === undefined) delete process.env[key];
    else process.env[key] = originalEnv[key];
  }
  global.fetch = originalFetch;
  console.error = originalConsoleError;
});

test('authenticated account returns all three Premium packages', async () => {
  const calls = mockAccountFetch();
  const res = responseMock();
  await account({ method: 'GET', headers: { authorization: 'Bearer test-access-token' } }, res);

  assert.equal(res.statusCode, 200);
  assert.deepEqual(res.body.plans.map(plan => plan.code), ['BASIC', 'PLUS', 'PRO']);
  assert.deepEqual(res.body.plans.map(plan => plan.amount), [199000, 1625000, 16275000]);
  assert.deepEqual(res.body.plans.map(plan => plan.credits), [1000, 10000, 105000]);
  assert.equal(res.body.plan.tier, 'free');
  assert.equal(res.headers['Cache-Control'], 'no-store');
  assert.ok(calls.every(call => !JSON.stringify(call.options.headers || {}).includes('test-access-token') || call.url.endsWith('/auth/v1/user')));
  const restCall = calls.find(call => call.url.includes('/rest/v1/orders?'));
  assert.equal(restCall.options.headers.apikey, 'sb_secret_test-key');
  assert.equal(restCall.options.headers.Authorization, undefined);
});

test('database failure returns a support request id without leaking database details', async () => {
  mockAccountFetch({ failOrders: true, failLegacyOrders: true });
  const errors = [];
  console.error = (...args) => errors.push(args);
  const res = responseMock();
  await account({ method: 'GET', headers: { authorization: 'Bearer test-access-token' } }, res);

  assert.equal(res.statusCode, 500);
  assert.equal(res.body.error, 'Không xử lý được yêu cầu.');
  assert.match(res.body.requestId, /^[0-9a-f-]{36}$/i);
  assert.equal(JSON.stringify(res.body).includes('column orders.plan_code'), false);
  assert.equal(errors.length, 1);
  assert.equal(errors[0][1].code, '42703');
  assert.equal(errors[0][1].endpoint, '/rest/v1/orders');
});

test('legacy orders schema still allows account and Premium package display', async () => {
  mockAccountFetch({ failOrders: true });
  const warnings = [];
  const originalWarn = console.warn;
  console.warn = (...args) => warnings.push(args);
  try {
    const res = responseMock();
    await account({ method: 'GET', headers: { authorization: 'Bearer test-access-token' } }, res);

    assert.equal(res.statusCode, 200);
    assert.deepEqual(res.body.plans.map(plan => plan.code), ['BASIC', 'PLUS', 'PRO']);
    assert.deepEqual(res.body.orders, []);
    assert.equal(warnings.length, 1);
    assert.equal(warnings[0][1].code, '42703');
  } finally {
    console.warn = originalWarn;
  }
});
