# Changelog

This project follows [Semantic Versioning](https://semver.org/spec/v2.0.0.html).

## 2.0.0

Every call was run against a test site with MemberPress 1.14.4 and Developer Tools 1.4.2.

### Check your code first

- **`member_id` and `membership_id` did nothing in version 1.** The API ignored them, and `subscriptions.list({ member_id })` gave back everyone's subscriptions. The example that cancels a subscription could therefore cancel another member's. Both names now work as `member` and `membership`.
- **A filter the API does not know, or one without a value, now throws** instead of giving back every row. That includes `offset`, and `status` for members. Use `page` with `per_page`.

### Removed

- `members.updateStatus()`. The API has no such address, so it always failed. A member has access through transactions, not through a status.
- The browser build and the script tag. An API key in a web page can be read by every visitor.
- The unused `node-fetch` package. The SDK needs Node.js 18 or newer.

### Changed

- `members.checkAccess()` works now. The address it asked never existed. It reads the member's record and gives back `{ hasAccess }`, without `expiresAt`.
- `subscriptions.cancel()` gives back the subscription, as documented, and throws when the site did not cancel it.
- `members.create()` throws for `firstName` and `lastName`, which the API dropped. Use `first_name` and `last_name`.
- Errors are a `MemberPressError` with a `status` and a `code`. File paths of the site no longer stand in the message.
- Nothing is cached unless you set `cacheTimeout`. A change through the same client empties the cache.
- The key goes in the `MEMBERPRESS-API-KEY` header, as some hosts remove `Authorization`.
- Redirects are an error, so the key never goes to another address.

### Added

- `list` and `get` for coupons, groups, rules, reminders and events.
- `members.update()`, `memberships.create()` and `memberships.update()`.
- `timeout`, 30 seconds unless you set it.
- Tests, a license file, and links to this repository.

## 1.0.0 - 2025-04-17

- First release.
