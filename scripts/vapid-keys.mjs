// Prints a new VAPID key pair for push notifications.
// Run: node scripts/vapid-keys.mjs   (Node 20+), then paste both values into Cloudflare as secrets.
import { generateVapidKeys } from '../worker/webpush.js';

const { publicKey, privateKey } = await generateVapidKeys();
console.log(`VAPID_PUBLIC_KEY=${publicKey}`);
console.log(`VAPID_PRIVATE_KEY=${privateKey}`);
