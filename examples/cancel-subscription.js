'use strict';

// Show a member's active subscriptions, or cancel one of them.
// MEMBERPRESS_API_KEY=… MEMBERPRESS_BASE_URL=… node examples/cancel-subscription.js 123        (shows)
// MEMBERPRESS_API_KEY=… MEMBERPRESS_BASE_URL=… node examples/cancel-subscription.js 123 789    (cancels 789)
const { MemberPressSDK } = require('../src/index.js');

const sdk = new MemberPressSDK({
  apiKey: process.env.MEMBERPRESS_API_KEY,
  baseUrl: process.env.MEMBERPRESS_BASE_URL
});

async function main() {
  const [memberId, subscriptionId] = process.argv.slice(2);

  if (!subscriptionId) {
    const active = await sdk.subscriptions.list({ member: memberId, status: 'active', per_page: 50 });
    if (active.length === 0) console.log(`Member ${memberId} has no active subscription.`);
    for (const { id, membership, price } of active) console.log(`${id}  ${membership.title}, ${price}`);
    return;
  }

  // Look at whose it is before cancelling: this can't be undone.
  const subscription = await sdk.subscriptions.get(subscriptionId);
  if (String(subscription.member.id) !== String(memberId)) {
    throw new Error(`Subscription ${subscriptionId} is not member ${memberId}'s. Nothing was cancelled.`);
  }
  const { status } = await sdk.subscriptions.cancel(subscriptionId);
  console.log(`Subscription ${subscriptionId} is now ${status}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
