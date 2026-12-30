'use strict';

// A small server on this machine answers the way the MemberPress API did on a test site.
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const { MemberPressSDK, MemberPressError } = require('../src/index.js');

const KEY = 'made-up-key';
let server;
let baseUrl;
let asked;
let answers;

before(async () => {
  server = http.createServer((request, response) => {
    let body = '';
    request.on('data', (piece) => (body += piece));
    request.on('end', () => {
      const path = request.url.replace('/wp-json/mp/v1/', '');
      const call = `${request.method} ${path}`;
      asked.push({ call, headers: request.headers, body: body && JSON.parse(body) });
      const found = answers[call];
      if (found === 'cut') return request.socket.destroy();
      if (found === 'cut inside') {
        response.writeHead(200, { 'Content-Length': 100 });
        response.write('{"id":');
        return setTimeout(() => request.socket.destroy(), 20);
      }
      const { status = 200, data, headers = {}, text, wait = 0 } = (typeof found === 'function' ? found() : found) ?? {
        status: 404,
        data: { code: 'rest_no_route', message: 'No route was found matching the URL and request method.' }
      };
      setTimeout(() => {
        response.writeHead(status, { 'Content-Type': 'application/json', ...headers });
        response.end(text ?? JSON.stringify(data));
      }, wait);
    });
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  baseUrl = `http://127.0.0.1:${server.address().port}/wp-json/mp/v1`;
});
after(() => {
  server.closeAllConnections();
  server.close();
});
beforeEach(() => {
  asked = [];
  answers = {};
});

const client = (more) => new MemberPressSDK({ apiKey: KEY, baseUrl, ...more });
const calls = () => asked.map((one) => one.call);

test('it needs a key and an address', () => {
  assert.throws(() => new MemberPressSDK(), /apiKey/);
  assert.throws(() => new MemberPressSDK({ apiKey: KEY }), /baseUrl/);
  assert.throws(() => new MemberPressSDK({ apiKey: KEY, baseUrl: 'yoursite.com' }), /baseUrl/);
});

test('the key never goes over plain http, except on this computer', () => {
  const at = (address) => new MemberPressSDK({ apiKey: KEY, baseUrl: address });
  for (const address of [
    'http://yoursite.com/wp-json/mp/v1', 'HTTP://yoursite.com', 'http://localhost.example.com', 'http://127.0.0.1.example.com',
    'http://localhost@example.com', 'http://192.168.1.5', 'ftp://localhost', '//yoursite.com', '', null, 5
  ]) {
    assert.throws(() => at(address), /https/, String(address));
  }
  for (const address of [
    'https://yoursite.com/wp-json/mp/v1', 'http://localhost/wp-json/mp/v1', 'http://localhost:8080', 'http://127.0.0.1:8080', 'http://[::1]:8080'
  ]) {
    assert.equal(at(`${address}/`).baseUrl, address);
  }
  const sdk = at('https://yoursite.com');
  assert.throws(() => (sdk.baseUrl = 'http://yoursite.com'), /https/);
  assert.equal(sdk.baseUrl, 'https://yoursite.com');
});

test('import works as well as require', async () => {
  const imported = await import('../src/index.js');
  assert.equal(imported.MemberPressSDK, MemberPressSDK);
  assert.equal(imported.MemberPressError, MemberPressError);
});

test('it sends the key as a header, and never shows it', async (t) => {
  answers['GET members'] = { data: [] };
  const lines = [];
  t.mock.method(console, 'log', (line) => lines.push(line));
  const sdk = client({ baseUrl: `${baseUrl}/`, debug: true });
  await sdk.members.list();
  assert.deepEqual(calls(), ['GET members']);
  assert.equal(asked[0].headers['memberpress-api-key'], KEY);
  assert.deepEqual(lines, ['MemberPress SDK: GET members']);
  assert.ok(!JSON.stringify(sdk).includes(KEY));
  assert.ok(!require('node:util').inspect(sdk, { showHidden: true, depth: 9 }).includes(KEY));
});

test('the log and the errors leave out what was searched for', async (t) => {
  const lines = [];
  t.mock.method(console, 'log', (line) => lines.push(line));
  const search = 'search=jane%40example.com';
  answers[`GET members?${search}`] = { status: 301, headers: { Location: `https://www.example.com/members?${search}` }, text: '' };
  await assert.rejects(client({ debug: true }).members.list({ search: 'jane@example.com' }), (error) => {
    assert.equal(error.code, 'redirected');
    assert.match(error.message, /to https:\/\/www\.example\.com\/members\. Set/);
    return true;
  });
  assert.deepEqual(lines, ['MemberPress SDK: GET members']);
  assert.deepEqual(calls(), [`GET members?${search}`]);
});

test('every kind can be listed and read', async () => {
  const kinds = [
    'members', 'memberships', 'transactions', 'subscriptions', 'coupons', 'groups', 'rules', 'reminders', 'events'
  ];
  for (const kind of kinds) {
    answers[`GET ${kind}?page=2&per_page=5`] = { data: [{ id: 1 }] };
    answers[`GET ${kind}/7`] = { data: { id: 7 } };
    assert.deepEqual(await client()[kind].list({ page: 2, per_page: 5 }), [{ id: 1 }]);
    assert.deepEqual(await client()[kind].get(7), { id: 7 });
  }
});

test("a list by member never asks for everyone's rows", async () => {
  answers['GET subscriptions?member=3&status=active'] = { data: [] };
  const { subscriptions, transactions } = client();
  await subscriptions.list({ member: 3, status: 'active' });
  await subscriptions.list({ member_id: 3, status: 'active' });
  assert.deepEqual(calls(), Array(2).fill('GET subscriptions?member=3&status=active'));

  for (const nobody of [undefined, null, '', NaN, 0, -1, 'jane', '3 or 4']) {
    await assert.rejects(subscriptions.list({ member: nobody }), TypeError);
    await assert.rejects(transactions.list({ member_id: nobody }), TypeError);
  }
  for (const nothing of [undefined, null, '', NaN]) {
    await assert.rejects(subscriptions.list({ member: 3, status: nothing }), /no value for the filter "status"/);
  }
  assert.equal(asked.length, 2);
});

test('no filter takes a value that the API reads as no filter', async () => {
  const filters = {
    memberships: ['group'],
    transactions: ['member', 'membership', 'coupon', 'subscription', 'status', 'gateway'],
    subscriptions: ['member', 'membership', 'coupon', 'status', 'gateway'],
    coupons: ['code'],
    members: ['page', 'per_page', 'search', 'limit']
  };
  const words = ['status', 'gateway', 'code', 'search'];
  for (const [kind, names] of Object.entries(filters)) {
    for (const name of names) {
      for (const value of [0, '0', false, true, ' ', '', null, undefined, NaN, {}, [], ...(words.includes(name) ? [] : [-1, 1.5, 'jane', '3 or 4'])]) {
        await assert.rejects(client()[kind].list({ [name]: value }), TypeError, `${kind} ${name} ${String(value)}`);
      }
    }
  }
  assert.deepEqual(calls(), []);

  answers['GET transactions?coupon=4&subscription=7&status=complete&gateway=abc-1'] = { data: [] };
  answers['GET coupons?code=2027'] = { data: [] };
  await client().transactions.list({ coupon: 4, subscription: '7', status: 'complete', gateway: 'abc-1' });
  await client().coupons.list({ code: 2027 });
  assert.equal(asked.length, 2);
});

test('filters come as a plain object, or not at all', async () => {
  class Own {}
  for (const filters of [null, 123, 'member=3', [], [3], new Map([['member', 3]]), new URLSearchParams('member=3'), Promise.resolve({ member: 3 }), new Own(), () => 3]) {
    await assert.rejects(client().subscriptions.list(filters), /plain object/);
  }
  assert.deepEqual(calls(), []);
  answers['GET subscriptions?member=3'] = { data: [] };
  await client().subscriptions.list(Object.assign(Object.create(null), { member: 3 }));
  await client().subscriptions.list(require('node:vm').runInNewContext('({ member: 3 })'));
  assert.equal(asked.length, 2);
});

test('a filter the API does not know is an error, not a full list', async () => {
  await assert.rejects(client().members.list({ status: 'active' }), /no filter "status".*page, per_page, search/);
  await assert.rejects(client().members.list({ offset: 10 }), /no filter "offset"/);
  await assert.rejects(client().transactions.list({ user: 3 }), /no filter "user"/);
  await assert.rejects(client().members.list({ constructor: 1 }), /no filter "constructor"/);
  await assert.rejects(client().events.list({ event: 'member-added' }), /no filter "event"/);
  assert.deepEqual(calls(), []);
});

test("the old name for a page's size still works", async () => {
  answers['GET members?per_page=2'] = { data: [] };
  await client().members.list({ limit: 2 });
  assert.deepEqual(calls(), ['GET members?per_page=2']);
});

test('an id has to be one', async () => {
  for (const id of [undefined, '', 0, -1, 1.5, 'me', '1/../2', '1?x=1']) {
    await assert.rejects(client().members.get(id), TypeError);
    await assert.rejects(client().members.update(id, {}), TypeError);
    await assert.rejects(client().subscriptions.cancel(id), TypeError);
    await assert.rejects(client().members.checkAccess(id, 1), TypeError);
    await assert.rejects(client().members.checkAccess(1, id), TypeError);
  }
  assert.deepEqual(calls(), []);
});

test('members and memberships can be created and changed', async () => {
  const fields = { email: 'ada@example.com', username: 'ada', first_name: 'Ada' };
  answers['POST members'] = { data: { id: 5, ...fields } };
  answers['PUT memberships/10'] = { data: { id: 10, price: '12.00' } };
  assert.equal((await client().members.create(fields)).id, 5);
  assert.equal((await client().memberships.update(10, { price: '12.00' })).price, '12.00');
  assert.deepEqual(asked.map((one) => one.body), [fields, { price: '12.00' }]);
});

test('field names the API would drop are an error', async () => {
  await assert.rejects(client().members.create({ email: 'a@example.com', firstName: 'Ada' }), /first_name/);
  await assert.rejects(client().members.update(5, { lastName: 'L' }), /last_name/);
  await assert.rejects(client().members.create(), TypeError);
  await assert.rejects(client().members.create([]), TypeError);
  assert.deepEqual(calls(), []);
});

test('checkAccess reads the memberships a member has now', async () => {
  answers['GET members/2'] = { data: { id: 2, active_memberships: [{ id: 10 }] } };
  answers['GET members/3'] = { data: { id: 3, active_memberships: [] } };
  answers['GET members/4'] = { data: { id: 4 } };
  const { members } = client();
  assert.deepEqual(await members.checkAccess(2, 10), { hasAccess: true });
  assert.deepEqual(await members.checkAccess('2', '10'), { hasAccess: true });
  assert.deepEqual(await members.checkAccess(2, 1), { hasAccess: false });
  assert.deepEqual(await members.checkAccess(3, 10), { hasAccess: false });
  await assert.rejects(members.checkAccess(4, 10), { code: 'no_memberships_told' });
});

test('checkAccess never answers from the cache', async () => {
  const sdk = client({ cacheTimeout: 60000 });
  answers['GET members/2'] = { data: { id: 2, active_memberships: [{ id: 10 }] } };
  await sdk.members.get(2);
  answers['GET members/2'] = { data: { id: 2, active_memberships: [] } };
  assert.deepEqual(await sdk.members.checkAccess(2, 10), { hasAccess: false });
});

test('cancel gives back the subscription as it is stored', async () => {
  answers['PUT subscriptions/1/cancel'] = { data: { message: 'The subscription was successfully cancelled.' } };
  answers['GET subscriptions/1'] = { data: { id: '1', status: 'cancelled' } };
  assert.deepEqual(await client().subscriptions.cancel(1), { id: '1', status: 'cancelled' });
});

test('cancel says so when the site did not cancel', async () => {
  answers['PUT subscriptions/1/cancel'] = { data: { message: 'The subscription was successfully cancelled.' } };
  answers['GET subscriptions/1'] = { data: { id: '1', status: 'active' } };
  await assert.rejects(client().subscriptions.cancel(1), { name: 'MemberPressError', code: 'not_cancelled' });
});

test('an error has a status and a code, and none of the site’s file paths', async () => {
  answers['GET members'] = { status: 401, data: { code: 'rest_forbidden', message: 'Sorry, you are not allowed to do that.' } };
  answers['GET members/9'] = {
    status: 500,
    data: { code: 'mp_no_records_found', message: 'There were no members found\n\n#0 /home/site/public_html/file.php(1): run()' }
  };
  await assert.rejects(client().members.list(), {
    name: 'MemberPressError', status: 401, code: 'rest_forbidden', message: 'Sorry, you are not allowed to do that.'
  });
  await assert.rejects(client().members.get(9), {
    status: 500, code: 'mp_no_records_found', message: 'There were no members found'
  });
});

test('a page in place of JSON, and a redirect, are errors', async () => {
  answers['GET members'] = { text: '<!doctype html><title>Home</title>' };
  answers['POST members'] = { status: 301, headers: { Location: 'https://www.example.com/' }, text: '' };
  await assert.rejects(client().members.list(), { code: 'not_json', status: 200 });
  await assert.rejects(client().members.create({ email: 'a@example.com' }), { code: 'redirected', status: 301 });
  assert.deepEqual(calls(), ['GET members', 'POST members']);
});

test('a line that breaks is an error of its own, as a change may have been made', async () => {
  for (const how of ['cut', 'cut inside']) {
    answers['POST members'] = how;
    await assert.rejects(client().members.create({ email: 'a@example.com' }), (error) => {
      assert.ok(error instanceof MemberPressError);
      assert.equal(error.code, 'no_answer');
      assert.match(error.message, /may have made it/);
      assert.ok(error.cause instanceof Error);
      return true;
    });
  }
  assert.deepEqual(calls(), ['POST members', 'POST members']);
  await assert.rejects(client().request('members', { method: 'NOT A METHOD' }), TypeError);
  assert.equal(asked.length, 2);
});

test('no error repeats the key', async () => {
  answers['GET members'] = { data: [] };
  await client({ apiKey: `${KEY}\n` }).members.list();
  assert.equal(asked[0].headers['memberpress-api-key'], KEY);
  for (const apiKey of [`${KEY}\n2`, `${KEY} 2`, `${KEY}\u2026`, 5, ' ', '']) {
    assert.throws(() => client({ apiKey }), (error) => error instanceof TypeError && !error.message.includes(KEY));
  }
});

test('it stops waiting for a site that does not answer', async () => {
  answers['GET members'] = { data: [], wait: 2000 };
  await assert.rejects(client({ timeout: 50 }).members.list(), { name: 'TimeoutError' });
});

test('it keeps no answer unless asked to, and none after a change', async () => {
  answers['GET members/2'] = { data: { id: 2 } };
  answers['PUT members/2'] = { data: { id: 2 } };
  const plain = client();
  await plain.members.get(2);
  await plain.members.get(2);
  assert.equal(asked.length, 2);

  asked = [];
  const keeping = client({ cacheTimeout: 60000 });
  const first = await keeping.members.get(2);
  first.id = 'changed by the caller';
  assert.deepEqual(await keeping.members.get(2), { id: 2 });
  assert.equal(asked.length, 1);
  await keeping.members.update(2, { first_name: 'Ada' });
  await keeping.members.get(2);
  assert.deepEqual(calls(), ['GET members/2', 'PUT members/2', 'GET members/2']);
});

test('a read that a change overtakes is not kept', async () => {
  const keeping = client({ cacheTimeout: 60000 });
  answers['GET members/2'] = { data: { first_name: 'Old' }, wait: 150 };
  answers['PUT members/2'] = { data: {} };
  const slow = keeping.members.get(2);
  await new Promise((later) => setTimeout(later, 30));
  await keeping.members.update(2, { first_name: 'New' });
  await slow;
  answers['GET members/2'] = { data: { first_name: 'New' } };
  assert.deepEqual(await keeping.members.get(2), { first_name: 'New' });
});

test('request() reaches what the SDK has no call for', async () => {
  answers['GET me'] = { data: { success: true } };
  assert.deepEqual(await client().request('me'), { success: true });
});
