# Changelog

This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 2.0.0

Every call was run against a test site with MemberPress 1.14.4 and Developer Tools 1.4.2.

### Check your code first

- **`member_id` and `membership_id` did nothing in version 1.** The API ignored them, and `subscriptions.list({ member_id })` gave back everyone's subscriptions. The example that cancels a subscription could therefore cancel another member's. Both names now work as `member` and `membership`.
- **A filter the API does not know, or one without a value, now throws** instead of giving back every row. That includes `offset`, and `status` for members. Use `page` with `per_page`.
- **`0`, `false` and a word in place of an id throw too.** The API takes `coupon: 0` or `member: false` for no filter at all, and gives back everyone's rows. A one-time payment has the subscription `0`, so check for that before you list by it.
- **`baseUrl` must start with `https`.** Over plain `http` the key could be read on the way. Only `localhost` may still use it.

### Removed

- `members.updateStatus()`. The API has no such address, so it always failed. A member has access through transactions, not through a status.
- The methods straight on the client. Use the ones by kind:

  | Version 1 | Now |
  |---|---|
  | `sdk.createMember()` | `sdk.members.create()` |
  | `sdk.getMember()` | `sdk.members.get()` |
  | `sdk.listMembers()` | `sdk.members.list()` |
  | `sdk.checkMemberAccess()` | `sdk.members.checkAccess()` |
  | `sdk.updateMemberStatus()` | Nothing, as for `members.updateStatus()` |
  | `sdk.listMemberships()` | `sdk.memberships.list()` |
  | `sdk.getMembership()` | `sdk.memberships.get()` |
  | `sdk.listTransactions()` | `sdk.transactions.list()` |
  | `sdk.getTransaction()` | `sdk.transactions.get()` |
  | `sdk.listSubscriptions()` | `sdk.subscriptions.list()` |
  | `sdk.getSubscription()` | `sdk.subscriptions.get()` |
  | `sdk.cancelSubscription()` | `sdk.subscriptions.cancel()` |

- `sdk.apiKey`. The key can no longer be read from the client, so it can't end up in a log with it. Keep it where you read it from. For another key, make a new client.
- `sdk.cache`. To read past the cache once, use `sdk.request(path, { fresh: true })`. To keep nothing, leave `cacheTimeout` out.
- The `headers` option of `sdk.request()`. It is ignored now: the SDK sets the headers the API needs. For others, call the API with `fetch`.
- `require('memberpress-sdk').default`. Use `const { MemberPressSDK } = require('memberpress-sdk')`.
- The browser build and the script tag. An API key in a web page can be read by every visitor.
- The unused `node-fetch` package. The SDK needs Node.js 18 or newer.

### Changed

- `members.checkAccess()` works now. The address it asked never existed. It reads the member's record and gives back `{ hasAccess }`, without `expiresAt`.
- `subscriptions.cancel()` gives back the subscription, as documented, and throws when the site did not cancel it.
- `members.create()` throws for `firstName` and `lastName`, which the API dropped. Use `first_name` and `last_name`.
- Errors are a `MemberPressError` with a `status` and a `code`. When the line breaks, the code is `no_answer`, and a change may have been made all the same. File paths of the site no longer stand in the message.
- Nothing is cached unless you set `cacheTimeout`. A change through the same client empties the cache.
- The key goes in the `MEMBERPRESS-API-KEY` header, as some hosts remove `Authorization`.
- Redirects are an error, so the key never goes to another address.
- `debug` logs a request's method and path only. The filters can hold somebody's email address.

### Added

- `list` and `get` for coupons, groups, rules, reminders and events.
- `members.update()`, `memberships.create()` and `memberships.update()`.
- `timeout`, 30 seconds unless you set it.
- Tests, a license file, and links to this repository.

## 1.0.0 - 2025-04-17

- First release.
