import assert from 'node:assert/strict';
import test from 'node:test';

import { PRODUCTION_SITE_URL, resolveSiteUrl } from './site-url.mjs';

test('plain build falls back to the production www origin, never .lan', () => {
  assert.equal(resolveSiteUrl({}), 'https://www.pusattrainingk3.com');
  assert.equal(PRODUCTION_SITE_URL, 'https://www.pusattrainingk3.com');
});

test('SITE_URL overrides the fallback for local and staging builds', () => {
  assert.equal(
    resolveSiteUrl({ SITE_URL: 'http://pusattrainingk3.lan' }),
    'http://pusattrainingk3.lan',
  );
});

test('blank SITE_URL is ignored', () => {
  assert.equal(resolveSiteUrl({ SITE_URL: '   ' }), PRODUCTION_SITE_URL);
});

test('Vercel production URL is upgraded to https', () => {
  assert.equal(
    resolveSiteUrl({ VERCEL_PROJECT_PRODUCTION_URL: 'pusattraining.example' }),
    'https://pusattraining.example',
  );
});

test('SITE_URL wins over the Vercel production URL', () => {
  assert.equal(
    resolveSiteUrl({
      SITE_URL: 'https://staging.example',
      VERCEL_PROJECT_PRODUCTION_URL: 'prod.example',
    }),
    'https://staging.example',
  );
});
