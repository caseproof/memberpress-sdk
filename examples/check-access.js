'use strict';

// Does a member have a membership now?
// MEMBERPRESS_API_KEY=… MEMBERPRESS_BASE_URL=… node examples/check-access.js jane@example.com 456
const { MemberPressSDK } = require('../src/index.js');

const sdk = new MemberPressSDK({
  apiKey: process.env.MEMBERPRESS_API_KEY,
  baseUrl: process.env.MEMBERPRESS_BASE_URL
});

async function main() {
  const [email, membershipId] = process.argv.slice(2);
  if (!email || !membershipId) throw new Error('Give an email address and a membership id.');

  // A search can find other members too, so take only the one with exactly this address.
  const found = await sdk.members.list({ search: email, per_page: 50 });
  const member = found.find((one) => one.email.toLowerCase() === email.toLowerCase());
  if (!member) throw new Error(`There is no member with the address ${email}.`);

  const { hasAccess } = await sdk.members.checkAccess(member.id, membershipId);
  console.log(`${email} ${hasAccess ? 'has' : 'does not have'} membership ${membershipId}.`);
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
