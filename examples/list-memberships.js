'use strict';

// List the site's memberships.
// MEMBERPRESS_API_KEY=… MEMBERPRESS_BASE_URL=https://yoursite.com/wp-json/mp/v1 node examples/list-memberships.js
const { MemberPressSDK } = require('../src/index.js');

const sdk = new MemberPressSDK({
  apiKey: process.env.MEMBERPRESS_API_KEY,
  baseUrl: process.env.MEMBERPRESS_BASE_URL
});

async function main() {
  const memberships = await sdk.memberships.list({ per_page: 50 });
  for (const { id, title, price, period, period_type } of memberships) {
    const billed = period_type === 'lifetime' ? 'once' : `every ${period} ${period_type}`;
    console.log(`${id}  ${title}: ${price}, ${billed}`);
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
