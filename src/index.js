'use strict';

/**
 * MemberPress SDK: a small client for the MemberPress REST API.
 * For servers only. The API key can read and change every member, so never put it in a web page.
 * @module memberpress-sdk
 */

/** The filters the API knows, by kind. It ignores any other name and answers with every row. */
const FILTERS = {
  members: [],
  memberships: ['group'],
  transactions: ['member', 'membership', 'coupon', 'status', 'gateway', 'subscription'],
  subscriptions: ['member', 'membership', 'coupon', 'status', 'gateway'],
  coupons: ['code'],
  groups: [],
  rules: [],
  reminders: [],
  events: []
};
const FILTERS_OF_ALL = ['page', 'per_page', 'search'];

/** Names the docs of version 1 used, and what the API calls them. */
const OLD_FILTERS = { member_id: 'member', membership_id: 'membership', limit: 'per_page' };
const OLD_FIELDS = { firstName: 'first_name', lastName: 'last_name' };

/** An answer from the site that is not a success. */
class MemberPressError extends Error {
  /**
   * @param {string} message
   * @param {{status?: number, code?: string}} [details] - The HTTP status, and the API's own code
   */
  constructor(message, { status, code } = {}) {
    super(message);
    this.name = 'MemberPressError';
    this.status = status;
    this.code = code;
  }
}

/** An id as the API takes it. Anything else could reach another address than the one meant. */
function toId(id, of) {
  const text = String(id);
  if (!/^[1-9]\d*$/.test(text)) {
    throw new TypeError(`${of} needs an id, a whole number above 0. It got: ${text}`);
  }
  return text;
}

/** Filters as a query. Throws on a name or value that would make the API answer with everyone's rows. */
function toQuery(kind, filters) {
  const known = [...FILTERS[kind], ...FILTERS_OF_ALL];
  const query = new URLSearchParams();
  for (const [given, value] of Object.entries(filters)) {
    const name = Object.hasOwn(OLD_FILTERS, given) ? OLD_FILTERS[given] : given;
    if (!known.includes(name)) {
      throw new TypeError(`${kind}.list() has no filter "${given}". It has: ${known.join(', ')}`);
    }
    if (value === undefined || value === null || value === '' || Number.isNaN(value)) {
      throw new TypeError(`${kind}.list() got no value for the filter "${given}". Leave it out to list all.`);
    }
    if (name === 'member' || name === 'membership') toId(value, `The filter "${given}"`);
    query.set(name, value);
  }
  const text = query.toString();
  return text ? `?${text}` : '';
}

/** Fields to store. Throws on the names of version 1, which the API drops without a word. */
function toFields(fields, of) {
  if (fields === null || typeof fields !== 'object' || Array.isArray(fields)) {
    throw new TypeError(`${of} needs an object with fields.`);
  }
  for (const [old, current] of Object.entries(OLD_FIELDS)) {
    if (Object.hasOwn(fields, old)) throw new TypeError(`${of}: use "${current}", not "${old}".`);
  }
  return fields;
}

class MemberPressSDK {
  #apiKey;
  #cache = new Map();

  /**
   * @param {Object} config
   * @param {string} config.apiKey - The key from MemberPress > Developer > REST API
   * @param {string} config.baseUrl - For example 'https://yoursite.com/wp-json/mp/v1'
   * @param {number} [config.timeout=30000] - Milliseconds to wait for an answer
   * @param {number} [config.cacheTimeout=0] - Milliseconds to keep an answer. 0 keeps none.
   * @param {boolean} [config.debug=false] - Log each request, never the key
   */
  constructor({ apiKey, baseUrl, timeout = 30000, cacheTimeout = 0, debug = false } = {}) {
    if (!apiKey) throw new TypeError('MemberPressSDK needs an apiKey.');
    if (!/^https?:\/\//.test(baseUrl || '')) {
      throw new TypeError("MemberPressSDK needs a baseUrl such as 'https://yoursite.com/wp-json/mp/v1'.");
    }
    this.#apiKey = apiKey;
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.timeout = timeout;
    this.cacheTimeout = cacheTimeout;
    this.debug = debug;

    const reads = (kind) => ({
      list: async (filters = {}) => this.request(`${kind}${toQuery(kind, filters)}`),
      get: async (id) => this.request(`${kind}/${toId(id, `${kind}.get()`)}`)
    });
    const writes = (kind) => ({
      create: async (fields) =>
        this.request(kind, { method: 'POST', body: toFields(fields, `${kind}.create()`) }),
      update: async (id, fields) =>
        this.request(`${kind}/${toId(id, `${kind}.update()`)}`, {
          method: 'PUT',
          body: toFields(fields, `${kind}.update()`)
        })
    });

    this.members = {
      ...reads('members'),
      ...writes('members'),
      checkAccess: (memberId, membershipId) => this.#checkAccess(memberId, membershipId)
    };
    this.memberships = { ...reads('memberships'), ...writes('memberships') };
    this.transactions = reads('transactions');
    this.subscriptions = { ...reads('subscriptions'), cancel: (id) => this.#cancel(id) };
    this.coupons = reads('coupons');
    this.groups = reads('groups');
    this.rules = reads('rules');
    this.reminders = reads('reminders');
    this.events = reads('events');
  }

  /**
   * Ask the API for something the SDK has no call for.
   * @param {string} path - For example 'coupons?code=WELCOME'
   * @param {{method?: string, body?: Object, fresh?: boolean}} [options] - `fresh` reads past the cache
   * @returns {Promise<any>} The answer, read as JSON
   * @throws {MemberPressError}
   */
  async request(path, { method = 'GET', body, fresh = false } = {}) {
    if (this.debug) console.log(`MemberPress SDK: ${method} ${path}`);
    if (method !== 'GET') {
      try {
        return JSON.parse(await this.#fetch(path, method, body));
      } finally {
        // A new cache, not an emptied one: a read still under way keeps its older answer in the old one.
        this.#cache = new Map();
      }
    }
    const cache = this.#cache;
    const kept = cache.get(path);
    if (!fresh && kept && Date.now() - kept.at < this.cacheTimeout) return JSON.parse(kept.text);
    const text = await this.#fetch(path, method);
    if (this.cacheTimeout > 0) cache.set(path, { at: Date.now(), text });
    return JSON.parse(text);
  }

  /** The text of a good answer, known to be JSON. */
  async #fetch(path, method, body) {
    const answer = await fetch(`${this.baseUrl}/${path}`, {
      method,
      headers: { 'MEMBERPRESS-API-KEY': this.#apiKey, 'Content-Type': 'application/json' },
      body: body === undefined ? undefined : JSON.stringify(body),
      // Following one would send the key on to another address, and turn a POST into a GET.
      redirect: 'manual',
      signal: AbortSignal.timeout(this.timeout)
    });
    const text = await answer.text();
    const { status } = answer;
    if (status >= 300 && status < 400) {
      const to = answer.headers.get('location');
      throw new MemberPressError(`The site redirects to ${to}. Set baseUrl to the address it uses.`, {
        status,
        code: 'redirected'
      });
    }
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      throw new MemberPressError(
        `The site did not answer with JSON (HTTP ${status}). Check baseUrl and the site's permalinks.`,
        { status, code: 'not_json' }
      );
    }
    if (!answer.ok) {
      // Some of the API's messages go on with a trace of the site's own files, after an empty line.
      const said = String(data?.message ?? answer.statusText).split(/\r?\n\s*\r?\n/)[0].trim();
      throw new MemberPressError(said, { status, code: data?.code });
    }
    return text;
  }

  /** Whether a member can use a membership now. Read from the member's own record, and never from the cache. */
  async #checkAccess(memberId, membershipId) {
    const wanted = toId(membershipId, 'members.checkAccess()');
    const path = `members/${toId(memberId, 'members.checkAccess()')}`;
    const member = await this.request(path, { fresh: true });
    if (!Array.isArray(member?.active_memberships)) {
      throw new MemberPressError('The site did not say which memberships this member has.', {
        code: 'no_memberships_told'
      });
    }
    return { hasAccess: member.active_memberships.some((membership) => String(membership.id) === wanted) };
  }

  /** Stop a subscription's future payments. Gives back the subscription as it is stored then. */
  async #cancel(id) {
    const wanted = toId(id, 'subscriptions.cancel()');
    await this.request(`subscriptions/${wanted}/cancel`, { method: 'PUT' });
    // The API can answer "successfully cancelled" when nothing was: a payment method that is gone.
    const subscription = await this.request(`subscriptions/${wanted}`, { fresh: true });
    if (subscription.status !== 'cancelled') {
      throw new MemberPressError(
        `Subscription ${wanted} was not cancelled, its status is still "${subscription.status}". ` +
          'Check its payment method on the site.',
        { code: 'not_cancelled' }
      );
    }
    return subscription;
  }
}

module.exports = { MemberPressSDK, MemberPressError };
