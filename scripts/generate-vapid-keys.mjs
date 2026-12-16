#!/usr/bin/env node
// Generates the VAPID key pair the reminder worker signs pushes with.
//
//   node scripts/generate-vapid-keys.mjs
//
// Put the public key in PACE_WEB_PUSH_PUBLIC_KEY (and VITE_PACE_WEB_PUSH_PUBLIC_KEY
// if you ever serve it from the build) and the private key in
// PACE_WEB_PUSH_PRIVATE_KEY. Keep the private key out of the repository.
import { createECDH, randomBytes } from "node:crypto";

const base64url = (buffer) => Buffer.from(buffer).toString("base64url");

const ecdh = createECDH("prime256v1");
ecdh.generateKeys();

const publicKey = base64url(ecdh.getPublicKey());
const privateKey = base64url(ecdh.getPrivateKey());

// The worker rejects a public key that is not the uncompressed point form.
if (!/^[A-Za-z0-9_-]{87}$/.test(publicKey) || !/^[A-Za-z0-9_-]{43}$/.test(privateKey)) {
  console.error("Generated an unexpected key shape; not printing it.");
  process.exit(1);
}

console.log(`PACE_WEB_PUSH_PUBLIC_KEY=${publicKey}`);
console.log(`PACE_WEB_PUSH_PRIVATE_KEY=${privateKey}`);
console.log(`PACE_WEB_PUSH_CONTACT=mailto:you@example.com`);
console.log(`PACE_WEB_PUSH_CRON_SECRET=${base64url(randomBytes(32))}`);
