# API reference

Every call returns a promise. It gives back what the site answered, or throws a `MemberPressError`. When the site takes too long, that is a `TimeoutError`.

## `new MemberPressSDK(config)`

| Option | Default | What it is |
|---|---|---|
| `apiKey` | required | The key from MemberPress > Developer > REST API |
| `baseUrl` | required | `https://yoursite.com/wp-json/mp/v1`. Plain `http` throws a `TypeError`, except for `localhost`, `127.0.0.1` and `[::1]`. |
| `timeout` | `30000` | Milliseconds to wait for an answer |
| `cacheTimeout` | `0` | Milliseconds to keep an answer to a read. `0` keeps none. Any change through the same client empties the cache. A change made on the site itself does not. |
| `debug` | `false` | Logs each request's method and path. Never the key, and never the filters, as a search can hold an email address. |

## `list(filters)`

Every kind has it: `members`, `memberships`, `transactions`, `subscriptions`, `coupons`, `groups`, `rules`, `reminders`, `events`.

| Filter | Where | What it is |
|---|---|---|
| `page` | All | The page, from 1 |
| `per_page` | All | Rows on a page. Without it the API gives 10. |
| `search` | All | Words to look for. For `events`, the event's name, such as `member-added`. |
| `member` | `transactions`, `subscriptions` | A member's id |
| `membership` | `transactions`, `subscriptions` | A membership's id |
| `status` | `transactions` | `complete`, `pending`, `failed` or `refunded` |
| `status` | `subscriptions` | `active`, `cancelled`, `suspended` or `pending` |
| `gateway` | `transactions`, `subscriptions` | A payment method's id |
| `coupon` | `transactions`, `subscriptions` | A coupon's id |
| `subscription` | `transactions` | A subscription's id. A one-time payment has none: its `subscription` is `'0'`, and `0` is not a filter. |
| `group` | `memberships` | A group's id |
| `code` | `coupons` | A coupon's code |

A filter that is not in this table throws a `TypeError` before anything is sent. So does one without a real value:

- **Ids, `page` and `per_page`** take a whole number above 0.
- **`search`, `status`, `gateway` and `code`** take a text that is not empty and not `0`.

The filters come as a plain object. A list or a `Map` throws too.

The API itself would ignore many of these and answer with every row: other members' rows too.

`member_id`, `membership_id` and `limit` from version 1 still work, as `member`, `membership` and `per_page`.

## `get(id)`

Every kind has it. An id that does not exist throws a `MemberPressError` with the code `mp_no_records_found`.

A member's record holds, among others:

```javascript
{
  id: 123,
  email: 'jane@example.com',
  username: 'jane',
  first_name: 'Jane',
  last_name: 'Doe',
  active_memberships: [{ id: 456, title: 'Gold' /* … */ }],
  recent_transactions: [/* … */],
  recent_subscriptions: [/* … */]
}
```

Transactions and subscriptions hold their member and membership as objects: `subscription.member.id`, `subscription.membership.title`. Most of their numbers are texts, such as `id: '789'` and `price: '15.00'`.

## `members.create(fields)`, `members.update(id, fields)`

| Field | |
|---|---|
| `email`, `username` | Both are needed to create a member |
| `first_name`, `last_name` | |
| `address1`, `address2`, `city`, `state`, `zip`, `country` | |
| `send_password_email` | `true` sends a new member an email to set a password |

An update changes only the fields you send. Creating a member does not give access to anything: that needs a transaction.

## `members.checkAccess(memberId, membershipId)`

Gives back `{ hasAccess: true }` or `{ hasAccess: false }`, from the member's `active_memberships`. A member who cancelled keeps access until the paid time ends, and `hasAccess` is `true` until then. It is always read from the site, never from the cache.

It answers for one membership. It does not read the site's access rules.

## `memberships.create(fields)`, `memberships.update(id, fields)`

| Field | |
|---|---|
| `title` | Needed to create a membership |
| `price` | `'15.00'` |
| `period_type` | `lifetime`, `weeks`, `months` or `years`. Without it a membership is `lifetime`, a one-time payment. |
| `period` | `1` with `months` bills each month, `3` each quarter |

```javascript
await sdk.memberships.create({ title: 'Monthly', price: '15.00', period: 1, period_type: 'months' });
```

**A new membership is published at once.** Your site lists more fields under MemberPress > Developer > REST API.

## `subscriptions.cancel(id)`

Stops future payments. The member keeps access until the paid time ends. Only an `active` subscription can be cancelled.

It gives back the subscription as it is stored afterwards, with `status: 'cancelled'`. If the site says yes but the subscription is still active, it throws a `MemberPressError` with the code `not_cancelled`. That can happen when the subscription's payment method was removed from the site.

## `request(path, options)`

For addresses of the API that have no call of their own. `options` can hold `method`, `body`, and `fresh: true` to read past the cache. It checks no filters, fields or ids.

```javascript
await sdk.request('coupons/42', { method: 'PUT', body: { discount_amount: 20 } });
```
