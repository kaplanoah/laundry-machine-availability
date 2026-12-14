// Prints the replies Twilio sends to STOP, START and HELP, worded as the texting campaign
// registered them, to paste into the Messaging Service's Advanced Opt-Out settings.
// Usage: npm run twilio-replies -- "<brand name>" <contact email> <site address>
import { writeKeywordReplies } from "../worker/src/texting.js";

const [brandName, contactEmail, siteAddress] = process.argv.slice(2);
if (!brandName || !contactEmail || !siteAddress?.startsWith("https://")) {
  console.error(
    'Give the brand name, contact email and site address, like: npm run twilio-replies -- "Alex Sample" help@example.com https://example.com',
  );
  process.exit(1);
}
const replies = writeKeywordReplies({ brandName, contactEmail }, siteAddress.replace(/\/+$/, ""));
console.log(`Opt-out (STOP):\n${replies.stop}\n`);
console.log(`Opt-in (START):\n${replies.start}\n`);
console.log(`Help (HELP):\n${replies.help}`);
