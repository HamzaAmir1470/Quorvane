import test from 'node:test';
import assert from 'node:assert/strict';
import { auth } from '../auth.js';
process.env.ALLOWED_EMAILS = 'me@x.com';
const none = { findOne: async () => null, updateOne: async () => assert.fail('must not store strangers') };
test('a stranger gets the same answer but no account', async () => assert.deepEqual(await auth('signup', { email: 'no@x.com', password: 'long-enough-password' }, none), { ok: true }));
test('unknown user cannot log in', () => assert.rejects(auth('login', { email: 'me@x.com', password: 'x' }, none)));
