# Training Course Schema Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Emit one deterministic Schema.org `@graph` on every published training detail page, with `Course` as the main entity and optional nodes derived from the blocks actually rendered.

**Architecture:** A pure helper in `src/lib/` assembles the graph from training data, related schedules, and rendered block data. The `/pelatihan/[slug].astro` page calls it once and installs the JSON-LD through `SiteLayout`'s named `head` slot. No block component writes schema, and no Markdown file is edited.

**Tech Stack:** Astro 7, TypeScript 7, Node built-in test runner importing `.ts` directly, existing `src/lib/site.ts` constants.

**Spec:** `docs/superpowers/specs/2026-11-24-training-course-schema-design.md`

## Global Constraints

- `src/content/trainings/*.md` remains the source of truth for training facts.
- `Course` is the primary entity; `WebPage.mainEntity` references it. Never emit `WebPage` alone as a course offering.
- `Organization` is always complete and built from `ORGANIZATION` in `src/lib/site.ts` plus `CONTACT_PHONE_E164`; do not hardcode company identity or emit a partial organization.
- Every related schedule produces a `CourseInstance` regardless of `status`; never prune nodes because a batch is not active.
- Each schedule also gets a companion `Event` with `eventStatus`: `cancelled → EventCancelled`, `postponed → EventPostponed`, otherwise `EventScheduled`.
- No invented price, currency, capacity, venue, availability, or certification claim. Omit unsupported fields, never whole nodes.
- `FAQPage` is emitted only when a `training-faq` block is present; its content comes from that block's `items`.
- Category pages under `/pelatihan/<category>/` emit no training graph.
- No new dependency.

## Review Focus

- A training with no `image`, no `venue`, and no `delivery` must still produce a valid graph with those fields omitted. Pinned in Task 1 Step 1.
- A completed, postponed, or cancelled schedule must still produce a complete `CourseInstance` and an `Event` with the correct `eventStatus`; status never empties the graph. Pinned in Task 1 Step 1.
- `WebPage.mainEntity` and every `CourseInstance.course` must reference the same `@id` as the emitted `Course`, otherwise the graph is disconnected. Pinned in Task 1 Step 1.
- Removing a `training-faq` block must remove `FAQPage`; keeping it must not duplicate a second graph. Pinned in Task 1 Step 1 and Task 2 Step 1.
- A category page sharing the `/pelatihan/[slug]` route must not inherit training schema. Pinned in Task 2 Step 1.

---

### Task 1: Pure JSON-LD helper and unit tests

**Files:**
- Create: `src/lib/training-structured-data.ts`
- Test: `scripts/training-structured-data.test.mjs`

**Interfaces:**
- Consumes: `TrainingDetailBlock` from `src/blocks/types.ts`; `ORGANIZATION` from `src/lib/site.ts`; `CONTACT_PHONE_E164` from `src/lib/contact.ts`.
- Produces:
  - `trainingPageJsonLd(input: TrainingStructuredDataInput): { "@context": "https://schema.org"; "@graph": Array<Record<string, unknown>> }`
  - `TrainingStructuredDataInput = { training: { title: string; description: string; image?: string }; schedules: Array<{ slug: string; title: string; startDate: string; endDate: string; status: "scheduled" | "ongoing" | "completed" | "postponed" | "cancelled"; delivery?: { attendanceMode: "offline" | "online" | "mixed" }; venue?: { name: string; address?: string } }>; blocks: TrainingDetailBlock[]; canonicalUrl: string }`

- [ ] **Step 1: Write the failing tests**

Create `scripts/training-structured-data.test.mjs` importing `trainingPageJsonLd` from `../src/lib/training-structured-data.ts`. With a fixture `canonicalUrl` of `https://pusattrainingk3.com/pelatihan/operator-forklift/`, assert:
  - the graph contains exactly one node with `@type === "Course"`, its `@id` is `https://pusattrainingk3.com/pelatihan/operator-forklift/#course`, and the `WebPage` node has `mainEntity: { "@id": <that id> }`;
  - `Organization` has `@id` `https://pusattrainingk3.com/#organization` and includes every field from `ORGANIZATION` (`name`, `alternateName`, `legalName`, `url`, `email`, `taxID`, `identifier`, and `PostalAddress`) plus `telephone` derived from `CONTACT_PHONE_E164`;
  - all five schedules (`scheduled`, `ongoing`, `completed`, `postponed`, `cancelled`) produce `CourseInstance` nodes whose `course` is `{ "@id": <course id> }`, and `courseMode` maps `offline → inPerson`, `online → online`, `mixed → blended`; a companion `Event` per schedule maps `cancelled → EventCancelled`, `postponed → EventPostponed`, and the other three → `EventScheduled`;
  - a fixture with no `image`, no `delivery`, and no `venue` still parses, and those optional keys are absent from the nodes;
  - a `training-faq` block with two items produces exactly one `FAQPage` whose `mainEntity` has two `Question` entries; without that block there is no `FAQPage`.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `node --test scripts/training-structured-data.test.mjs`
Expected: FAIL because the helper module does not exist.

- [ ] **Step 3: Implement the helper**

Implement `trainingPageJsonLd` in `src/lib/training-structured-data.ts`. Always emit a complete `Organization` from `ORGANIZATION` and `CONTACT_PHONE_E164`, plus `Course`, `WebPage`, and `BreadcrumbList` with items Beranda → Pelatihan → training title. Emit one `CourseInstance` per schedule with no status filtering, carrying `startDate`, `endDate`, `name`, `url`, optional `courseMode`, and optional `location`; emit a companion `Event` per schedule with `eventStatus` mapped from `status`. Add `FAQPage` only when a `training-faq` block exists, with `@id` `${canonicalUrl}#faq`. Omit individual fields whose source value is absent; never omit a whole node because of status, and do not default price or availability.

- [ ] **Step 4: Run the tests to verify they pass**

Run: `node --test scripts/training-structured-data.test.mjs`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/lib/training-structured-data.ts scripts/training-structured-data.test.mjs
git commit -m "feat: add training Course JSON-LD helper"
```

### Task 2: Render the graph on training detail pages

**Files:**
- Modify: `src/pages/pelatihan/[slug].astro:1-106`
- Test: `scripts/training-structured-data.test.mjs` (add one page-shape assertion)

**Interfaces:**
- Consumes: `trainingPageJsonLd` from Task 1, `relatedSchedules`, `trainingBlocks`, `title`, `description`, `entry.data.image`, and `Astro.url.pathname`/`Astro.site` already present in the page.
- Produces: one `<script type="application/ld+json">` in `<head>` for `kind === 'training'` only.

- [ ] **Step 1: Write the failing page-shape test**

Add to `scripts/training-structured-data.test.mjs` a test reading the built file `dist/pelatihan/operator-forklift/index.html` after a build and asserting it contains exactly one `application/ld+json` script whose parsed `@graph` has a `Course` node; also assert `dist/pelatihan/higiene-industri/index.html` (a category route produced by the same file) contains no training `Course` node. Skip this assertion when either built file does not exist so the helper test can run before a build.

- [ ] **Step 2: Run the tests to verify they fail**

Run: `npm run build && node --test scripts/training-structured-data.test.mjs`
Expected: FAIL on the page-shape assertions because the page does not yet emit JSON-LD.

- [ ] **Step 3: Wire the helper into the page**

In `src/pages/pelatihan/[slug].astro`, derive `canonicalUrl` with `new URL(Astro.url.pathname, Astro.site).href` for `kind === 'training'`, call `trainingPageJsonLd({ training: entry.data, schedules: relatedSchedules, blocks: trainingBlocks, canonicalUrl })`, and pass `Fragment slot="head"` to `SiteLayout` containing `<script type="application/ld+json" set:html={JSON.stringify(structuredData)} />`. Do not render the script when `kind === 'category'`.

- [ ] **Step 4: Run the tests and full checks**

Run: `npm run check && npm run build && node --test scripts/training-structured-data.test.mjs`
Expected: all exit 0; page-shape assertions pass.

- [ ] **Step 5: Commit**

```bash
git add src/pages/pelatihan/'[slug].astro' scripts/training-structured-data.test.mjs
git commit -m "feat: emit training Course schema in page head"
```

## Deferred work (not in this plan)

- Connecting `Course` to a `Service` entity for the training's certification scheme.
- Adding `offers` from a structured numeric price with a declared currency.
- Adding schema to `/training/` or other archive pages.
- Opening a pull request or deploying; this plan stops at a clean local build.
