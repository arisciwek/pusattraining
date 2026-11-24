# Training Course Schema Design

## Intent

Training detail pages at `/pelatihan/<slug>/` currently emit only `BreadcrumbList` JSON-LD. Visitors and parsers get no machine-readable statement that the page describes a specific training program with real scheduled deliveries. The goal is to add a connected Schema.org graph derived from content and schedules already in the repository, and to make structured data follow the blocks an author selects instead of being copied into 133 Markdown files.

## Goals

- Emit one deterministic JSON-LD graph per published training detail page.
- Use `Course` as the primary entity, with `WebPage`, `Organization`, and `BreadcrumbList` as supporting nodes.
- Keep `Organization` complete on every training page regardless of any batch status; never emit a partial organization.
- Derive one `CourseInstance` from every related schedule linked by `trainingSlug`, including completed, postponed, and cancelled batches. Do not prune nodes because a batch is no longer active.
- Convey each schedule's real state with a companion `Event` node carrying `eventStatus`, so the graph stays complete and truthful.
- Derive optional nodes from the blocks actually rendered on the page, so adding or removing a block changes the graph automatically.
- Keep all values factual: no invented price, capacity, venue, availability, or certification claim.

## Non-goals

- No schema for category pages under `/pelatihan/<category>/`.
- No status-based pruning of `Organization`, `Course`, or `CourseInstance` nodes.
- No manual `schema` block or hand-written JSON-LD in Markdown frontmatter.
- No change to article, homepage, schedule, or service structured data.
- No deploy or vhost change in this spike.

## Constraints

- `src/content/trainings/*.md` stays the source of truth for training facts.
- `SiteLayout.astro` owns `<head>` and exposes `<slot name="head" />`; article pages already use that slot for JSON-LD.
- Training blocks are data validated by a discriminated union in `src/content.config.ts` and rendered by `TrainingDetailRenderer.astro` inside `<body>`; block components cannot write into `<head>`.
- `isMainSiteSchedule` already filters drafts and schedules not enabled for the main site.
- Tests use Node's built-in test runner and import `src/lib/*.ts` directly, as in `scripts/schedule-routing.test.mjs`.

## Approaches considered

1. **Block components emit their own JSON-LD in the body.** Rejected: several independent graphs duplicate `Organization` and `Course` with the same `@id`, nodes disappear silently when a block is removed, and head metadata lives in a different component.
2. **Explicit `schema` block in frontmatter.** Rejected: authors would duplicate facts already visible on the page, creating drift and defeating validation.
3. **Page-level helper that reads the rendered blocks.** Chosen: one owner of the graph, deterministic `@id`s, no content-file edits, and the same pattern already proven in the `tnvcertification` repository's `src/lib/structured-data.ts`.

## Decisions

- New pure helper `src/lib/training-structured-data.ts` exporting `trainingPageJsonLd({ training, schedules, blocks, canonicalUrl })`.
- Always emit: `Organization`, `Course`, `WebPage`, `BreadcrumbList`. `WebPage.mainEntity` references the `Course` `@id`.
- `Organization` is always complete, built from `ORGANIZATION` in `src/lib/site.ts` plus `CONTACT_PHONE_E164`: `name`, `alternateName`, `legalName`, `url`, `email`, `telephone`, `taxID`, `identifier`, and a `PostalAddress` derived from the configured address. Never emit a partial organization.
- `Course` uses the canonical URL plus `#course` as `@id`; fields come only from training data (`title`, `description`, `image`, `language`). Status of any batch never removes these fields.
- Every schedule passing `isMainSiteSchedule` produces a `CourseInstance`, whatever its `status`. Add `courseMode`, `startDate`, `endDate`, and `location` when the source fields exist. Add a companion `Event` with `eventStatus`: `cancelled → EventCancelled`, `postponed → EventPostponed`, everything else → `EventScheduled`.
- `FAQPage` is emitted only when a `training-faq` block is present; its `mainEntity` is built from that block's `items`. No FAQ rich-result promise is made.
- `/pelatihan/[slug].astro` calls the helper only for `kind === 'training'` and installs the result through `Fragment slot="head"`.
- Tests live in `scripts/training-structured-data.test.mjs` and cover the main entity, schedule filtering, and block-driven FAQ inclusion.

## Validation

- `node --test scripts/training-structured-data.test.mjs`
- `npm run check`
- `npm run build`
- Inspect one built training page to confirm a single, parseable JSON-LD block.
