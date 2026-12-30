# MemberPress SDK

[![npm version](https://img.shields.io/npm/v/memberpress-sdk.svg)](https://www.npmjs.com/package/memberpress-sdk)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)

A small JavaScript client for the MemberPress REST API. Read and update members and memberships, check who has access, and look up payments, from your own server.

> **Server side only.** The API key can read and change every member on your site. Never put it in a web page, a browser app or a mobile app: anyone who opens it could copy the key.

## What you need

- **Node.js 18** or newer. The SDK has no other dependencies.
- **MemberPress with the [Developer Tools add-on](https://memberpress.com/docs/overview-of-using-the-developer-tools/).**
- **A site with `https`.** The SDK refuses plain `http`, as the key could be read on the way. Only `localhost` may use it.
- **Permalinks** set to anything but "Plain", under Settings > Permalinks.
- **Your API key,** from MemberPress > Developer > REST API.

## Quick start

```bash
npm install memberpress-sdk
```

Keep the key out of your code, in an environment variable:

```bash
export MEMBERPRESS_API_KEY="your key"
export MEMBERPRESS_BASE_URL="https://yoursite.com/wp-json/mp/v1"
```

```javascript
const { MemberPressSDK } = require('memberpress-sdk');

const sdk = new MemberPressSDK({
  apiKey: process.env.MEMBERPRESS_API_KEY,
  baseUrl: process.env.MEMBERPRESS_BASE_URL
});

async function main() {
  for (const membership of await sdk.memberships.list()) {
    console.log(membership.id, membership.title, membership.price);
  }
}

main();
```

`import { MemberPressSDK } from 'memberpress-sdk'` works too.

## What it can do

| | list | get | create | update | More |
|---|---|---|---|---|---|
| `members` | yes | yes | yes | yes | `checkAccess(memberId, membershipId)` |
| `memberships` | yes | yes | yes | yes | |
| `transactions` | yes | yes | | | |
| `subscriptions` | yes | yes | | | `cancel(subscriptionId)` |
| `coupons`, `groups`, `rules`, `reminders`, `events` | yes | yes | | | |

```javascript
// Does this member have this membership now?
const { hasAccess } = await sdk.members.checkAccess(123, 456);

// The API needs a username as well as an email address.
const member = await sdk.members.create({
  email: 'jane@example.com',
  username: 'jane',
  first_name: 'Jane',
  last_name: 'Doe'
});

// One member's active subscriptions
const subscriptions = await sdk.subscriptions.list({ member: 123, status: 'active' });
```

Fields and filters are in the [API reference](docs/api-reference.md), and there are three small programs in [examples](examples).

### A list is one page

Without `per_page`, the API gives the first 10 rows. To read them all:

```javascript
async function listAll(kind) {
  const all = [];
  for (let page = 1; ; page++) {
    const rows = await sdk[kind].list({ page, per_page: 50 });
    all.push(...rows);
    if (rows.length < 50) return all;
  }
}

const members = await listAll('members');
```

### Not covered yet

There are no calls of their own for deleting, refunds, expiring a subscription, courses, lessons, quizzes, assignments and webhooks, or for creating anything but members and memberships. `sdk.request()` can reach the API's other addresses:

```javascript
const coupon = await sdk.request('coupons/42', { method: 'PUT', body: { discount_amount: 20 } });
```

Your site lists them all, with their fields, under MemberPress > Developer > REST API.

## When something goes wrong

An answer that is not a success throws a `MemberPressError`, with the HTTP `status` and a `code`. So does no answer at all, with the code `no_answer`:

```javascript
const { MemberPressError } = require('memberpress-sdk');

try {
  await sdk.members.get(123);
} catch (error) {
  if (!(error instanceof MemberPressError)) throw error;
  if (error.status === 401) console.error('The API key is not right.');
  else if (error.code === 'mp_no_records_found') console.error('There is no such member.');
  else console.error(error.message);
}
```

| What you see | What to check |
|---|---|
| Status 401 | The key. Copy it again from MemberPress > Developer > REST API. |
| `rest_no_route`, status 404 | Developer Tools is active, and `baseUrl` ends in `/wp-json/mp/v1`. |
| `not_json` | Permalinks are not "Plain", and no login or security page stands in front of the site. |
| `redirected` | `baseUrl` is the exact address of the site, with `https` and with or without `www`. |
| `mp_no_records_found` | The id. The API sends this with status 500, not 404. |
| `not_cancelled` | The site did not cancel the subscription. Its payment method may be gone. |
| A `TypeError` | The message names the filter, field or id to correct. Nothing was sent. |
| `no_answer` | The site's address, and that the site is up. The line broke before the answer was in, so **a change may have been made:** look before you send it again. |
| A `TimeoutError` | The site took over 30 seconds. Set `timeout`, in milliseconds. Here too a change may have been made. |

## Coming from version 1

See the [changelog](docs/changelog.md). Version 1's documentation filtered by `member_id`, which the API ignores: it answered with **every** member's rows. If your code cancels or changes what such a list gave it, check that code first.

## License

[MIT](LICENSE)
