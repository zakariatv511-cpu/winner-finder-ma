import test from 'node:test';
import assert from 'node:assert/strict';
import {authState} from '../lib/auth.js';
import {q} from '../lib/db.js';
test('remote data needs a password and hosted startup refuses local fallback',async()=>{
 for(const k of ['APP_PASSWORD','DATABASE_URL','POSTGRES_URL','SITE_NAME','URL','RENDER','NETLIFY','VERCEL','WINNER_HOSTED'])delete process.env[k];
 assert.equal(authState({}),'ok');
 process.env.DATABASE_URL='mock';
 assert.equal(authState({}),'setup');
 delete process.env.DATABASE_URL;
 process.env.SITE_NAME='example';process.env.URL='https://example.invalid';
 assert.equal(authState({}),'setup');
 await assert.rejects(q('SELECT 1'),{code:'NO_DB'});
});
