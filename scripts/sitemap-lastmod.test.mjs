import assert from 'node:assert/strict';
import { mkdtemp, mkdir, rm, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import test from 'node:test';

import { buildScheduleLastmodMap, buildSitemapLastmodMap } from './sitemap-lastmod.mjs';

async function writeMarkdown(root, relativePath, content) {
  const path = join(root, relativePath);
  await mkdir(join(path, '..'), { recursive: true });
  await writeFile(path, content, 'utf8');
}

test('sitemap lastmod follows published schedule updates for detail, month, and index', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'pusattraining-sitemap-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await writeMarkdown(root, 'trainings/training-a.md', `---
type: training
trainingSlug: training-a
slug: kelas-a
draft: false
---
`);

  await writeMarkdown(root, 'pages/jadwal.md', `---
type: page
slug: jadwal
pubDate: '2026-11-01T00:00:00Z'
updatedDate: '2026-11-17T00:00:00Z'
draft: false
---
`);

  await writeMarkdown(root, 'schedules/2026/training-a/batch-1.md', `---
type: schedule
trainingSlug: training-a
slug: batch-1
startDate: '2026-11-23'
timezone: Asia/Jakarta
pubDate: '2026-11-10T00:00:00Z'
updatedDate: '2026-11-18T00:00:00Z'
draft: false
sites:
  main:
    enabled: true
---
`);

  await writeMarkdown(root, 'schedules/2026/training-a/batch-2.md', `---
type: schedule
trainingSlug: training-a
slug: batch-2
startDate: '2026-11-24'
timezone: Asia/Jakarta
pubDate: '2026-11-10T00:00:00Z'
updatedDate: '2026-11-19T00:00:00Z'
draft: false
sites:
  main:
    enabled: true
---
`);

  await writeMarkdown(root, 'schedules/2026/training-a/hidden.md', `---
type: schedule
trainingSlug: training-a
slug: hidden
startDate: '2026-11-25'
timezone: Asia/Jakarta
pubDate: '2026-11-10T00:00:00Z'
updatedDate: '2026-11-20T00:00:00Z'
draft: false
sites:
  main:
    enabled: false
---
`);

  const lastmod = await buildScheduleLastmodMap(root);
  assert.equal(lastmod.get('/jadwal/2026-11/kelas-a/batch-1/').toISOString(), '2026-11-18T00:00:00.000Z');
  assert.equal(lastmod.get('/jadwal/2026-11/kelas-a/batch-2/').toISOString(), '2026-11-19T00:00:00.000Z');
  assert.equal(lastmod.get('/jadwal/2026-11/').toISOString(), '2026-11-19T00:00:00.000Z');
  assert.equal(lastmod.get('/jadwal/').toISOString(), '2026-11-19T00:00:00.000Z');
  assert.equal(lastmod.has('/jadwal/2026-11/kelas-a/hidden/'), false);
});

test('datetime schedule month is resolved in its IANA timezone', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'pusattraining-sitemap-zone-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  await writeMarkdown(root, 'trainings/training-a.md', `---
trainingSlug: training-a
slug: kelas-a
draft: false
---
`);
  await writeMarkdown(root, 'schedules/2026/training-a/cross-month.md', `---
trainingSlug: training-a
slug: cross-month
startDate: '2026-10-31T17:30:00Z'
timezone: Asia/Jakarta
pubDate: '2026-10-01T00:00:00Z'
updatedDate: '2026-10-02T00:00:00Z'
draft: false
sites:
  main:
    enabled: true
---
`);

  const lastmod = await buildScheduleLastmodMap(root);
  assert.equal(lastmod.has('/jadwal/2026-11/kelas-a/cross-month/'), true);
  assert.equal(lastmod.has('/jadwal/2026-10/kelas-a/cross-month/'), false);
});

test('sitemap lastmod covers articles, trainings, categories, services, pages, and listing routes', async (t) => {
  const root = await mkdtemp(join(tmpdir(), 'pusattraining-sitemap-content-'));
  t.after(() => rm(root, { recursive: true, force: true }));

  for (let day = 1; day <= 10; day += 1) {
    const date = String(day).padStart(2, '0');
    await writeMarkdown(root, `articles/a-${day}.md`, `---
type: article
slug: a-${day}
pubDate: '2026-01-${date}T00:00:00+00:00'
${day === 10 ? "updatedDate: '2026-02-01T00:00:00+00:00'\n" : ''}draft: false
---
`);
  }

  await writeMarkdown(root, 'articles/draft-article.md', `---
type: article
slug: draft-article
pubDate: '2026-01-01T00:00:00+00:00'
draft: true
---
`);

  await writeMarkdown(root, 'trainings/training-a.md', `---
type: training
trainingSlug: training-a
slug: t-a
pubDate: '2026-03-01T00:00:00+00:00'
updatedDate: '2026-03-05T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'trainings/draft-training.md', `---
type: training
trainingSlug: draft-training
slug: draft-training
pubDate: '2026-03-01T00:00:00+00:00'
updatedDate: '2026-03-02T00:00:00+00:00'
draft: true
---
`);

  await writeMarkdown(root, 'pages/categories/cat-a.md', `---
type: page
pageType: category
slug: cat-a
pubDate: '2026-03-08T00:00:00+00:00'
updatedDate: '2026-03-10T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'pages/home.md', `---
type: page
pageType: standard
slug: home
pubDate: '2026-04-01T00:00:00+00:00'
updatedDate: '2026-04-01T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'pages/pelatihan.md', `---
type: page
pageType: standard
slug: pelatihan
pubDate: '2026-03-19T00:00:00+00:00'
updatedDate: '2026-03-20T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'pages/jadwal.md', `---
type: page
pageType: standard
slug: jadwal
pubDate: '2026-11-01T00:00:00+00:00'
updatedDate: '2026-11-01T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'services/s-a.md', `---
type: service
slug: s-a
pubDate: '2026-05-01T00:00:00+00:00'
updatedDate: '2026-05-02T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'services/s-b.md', `---
type: service
slug: s-b
pubDate: '2026-05-03T00:00:00+00:00'
updatedDate: '2026-05-03T00:00:00+00:00'
draft: false
---
`);

  await writeMarkdown(root, 'schedules/2026/training-a/batch-1.md', `---
type: schedule
trainingSlug: training-a
slug: batch-1
startDate: '2026-11-23'
timezone: Asia/Jakarta
pubDate: '2026-11-10T00:00:00Z'
updatedDate: '2026-11-18T00:00:00Z'
draft: false
sites:
  main:
    enabled: true
---
`);

  const lastmod = await buildSitemapLastmodMap(root);

  assert.equal(lastmod.get('/artikel/a-10/').toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(lastmod.get('/artikel/a-1/').toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(lastmod.get('/artikel/').toISOString(), '2026-02-01T00:00:00.000Z');
  assert.equal(lastmod.get('/artikel/2/').toISOString(), '2026-01-01T00:00:00.000Z');
  assert.equal(lastmod.has('/artikel/draft-article/'), false);

  assert.equal(lastmod.get('/pelatihan/t-a/').toISOString(), '2026-03-05T00:00:00.000Z');
  assert.equal(lastmod.get('/pelatihan/cat-a/').toISOString(), '2026-03-10T00:00:00.000Z');
  assert.equal(lastmod.get('/pelatihan/').toISOString(), '2026-03-20T00:00:00.000Z');
  assert.equal(lastmod.get('/training/').toISOString(), '2026-03-20T00:00:00.000Z');
  assert.equal(lastmod.has('/pelatihan/draft-training/'), false);

  assert.equal(lastmod.get('/').toISOString(), '2026-04-01T00:00:00.000Z');

  assert.equal(lastmod.get('/layanan/s-a/').toISOString(), '2026-05-02T00:00:00.000Z');
  assert.equal(lastmod.get('/layanan/').toISOString(), '2026-05-03T00:00:00.000Z');

  assert.equal(lastmod.get('/jadwal/2026-11/t-a/batch-1/').toISOString(), '2026-11-18T00:00:00.000Z');
  assert.equal(lastmod.get('/jadwal/').toISOString(), '2026-11-18T00:00:00.000Z');
});
