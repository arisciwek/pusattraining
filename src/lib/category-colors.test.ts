import test from 'node:test';
import assert from 'node:assert/strict';
import { clampChroma, formatHex } from 'culori';
import {
  CATEGORY_COLOR_SLOTS,
  parseCategoryColors,
  validateCategoryColors,
  contrastRatio,
  type CategoryColorEntry,
} from './category-colors.ts';

const SLOT_LC: Record<string, [number, number]> = {
  bg: [0.50, 0.15],
  textOnBg: [0.98, 0.02],
  bgSoft: [0.95, 0.03],
  textOnSoft: [0.20, 0.12],
  border: [0.50, 0.08],
  borderStrong: [0.35, 0.14],
  icon: [0.50, 0.15],
  focusRing: [0.45, 0.16],
};

function slotHex(hue: number, slot: string, lOffset = 0): string {
  const [l, c] = SLOT_LC[slot]!;
  const effectiveOffset = Math.max(-0.03, Math.min(0.03, lOffset));
  const color = clampChroma(
    { mode: 'oklch', l: Math.min(1, Math.max(0, l + effectiveOffset)), c, h: hue },
    'oklch',
  );
  return formatHex(color!);
}

function makeEntry(
  categoryId: number,
  slug: string,
  hue: number,
  lOffset = 0,
): CategoryColorEntry {
  return {
    categoryId,
    slug,
    lightnessOffset: lOffset,
    slots: Object.fromEntries(
      Object.keys(SLOT_LC).map((slot) => [slot, slotHex(hue, slot, lOffset)]),
    ) as CategoryColorEntry['slots'],
  };
}

const PAGE_A = { id: 2001, slug: 'ahli-k3', draft: false };
const PAGE_B = { id: 2004, slug: 'kebakaran', draft: false };

test('kontrak slot: 8 nama, urut konsisten', () => {
  assert.deepEqual([...CATEGORY_COLOR_SLOTS], [
    'bg',
    'textOnBg',
    'bgSoft',
    'textOnSoft',
    'border',
    'borderStrong',
    'icon',
    'focusRing',
  ]);
});

test('kalibrasi kontras: gamma sRGB, bukan RGB mentah', () => {
  assert.ok(Math.abs(contrastRatio('#000000', '#ffffff') - 21) < 0.1);
  assert.ok(Math.abs(contrastRatio('#767676', '#ffffff') - 4.54) < 0.06);
});

test('parseCategoryColors menerima 2 entri valid', () => {
  const entries = parseCategoryColors([makeEntry(2001, 'ahli-k3', 265), makeEntry(2004, 'kebakaran', 25)]);
  assert.equal(entries.length, 2);
  assert.equal(entries[0]!.slug, 'ahli-k3');
  assert.equal(typeof entries[0]!.slots.bg, 'string');
});

test('parseCategoryColors menolak struktur tidak valid', () => {
  assert.throws(() => parseCategoryColors('bukan-array'));
  assert.throws(() => parseCategoryColors(null));
  assert.throws(() => parseCategoryColors([{ ...makeEntry(0, 'x', 25) }]), /categoryId/);
  assert.throws(() => parseCategoryColors([{ ...makeEntry(1.5, 'x', 25) }]), /categoryId/);
  assert.throws(() => parseCategoryColors([makeEntry(2001, 'a', 25), makeEntry(2001, 'b', 145)]), /Duplikat/);

  const kurang = makeEntry(2001, 'a', 25);
  delete (kurang.slots as Record<string, unknown>).icon;
  assert.throws(() => parseCategoryColors([kurang]), /icon/);

  const lebih = { ...makeEntry(2001, 'a', 25), slots: { ...makeEntry(2001, 'a', 25).slots, extra: '#123456' } };
  assert.throws(() => parseCategoryColors([lebih]), /extra/);

  const hexRusak = makeEntry(2001, 'a', 25);
  hexRusak.slots.bg = '#12g45z';
  assert.throws(() => parseCategoryColors([hexRusak]), /hex/i);

  const offsetKeras = makeEntry(2001, 'a', 25, 0.07);
  assert.throws(() => parseCategoryColors([offsetKeras]), /lightnessOffset/);
});

test('validateCategoryColors lolos untuk fixture bagus', () => {
  validateCategoryColors([makeEntry(2001, 'ahli-k3', 265), makeEntry(2004, 'kebakaran', 25)], [PAGE_A, PAGE_B]);
});

test('validateCategoryColors menolak kontras teks rendah', () => {
  const entry = makeEntry(2004, 'kebakaran', 25);
  entry.slots.bg = '#8a8a8a';
  entry.slots.textOnBg = '#909090';
  assert.throws(
    () => validateCategoryColors([entry], [{ ...PAGE_B, id: 2004, slug: 'kebakaran' }]),
    /kontras|contrast/i,
  );
});

test('validateCategoryColors menolak hue terlalu dekat (terlalu mirip secara perseptual)', () => {
  const merah1 = makeEntry(2001, 'ahli-k3', 25, 0);
  const merah2 = makeEntry(2004, 'kebakaran', 27, 0); // beda 2 derajat -> terlalu mirip
  assert.throws(() => validateCategoryColors([merah1, merah2], [PAGE_A, PAGE_B]), /terlalu mirip secara perseptual/i);
});

test('coverage: kategori non-draft tanpa entri melempar', () => {
  assert.throws(() => validateCategoryColors([makeEntry(2001, 'ahli-k3', 265)], [PAGE_A, PAGE_B]), /2004/);
});

test('coverage: ID asing melempar', () => {
  assert.throws(() => validateCategoryColors([makeEntry(2999, 'asing', 25), makeEntry(2001, 'ahli-k3', 265), makeEntry(2004, 'kebakaran', 25)], [PAGE_A, PAGE_B]), /2999/);
});

test('coverage: slug tidak cocok melempar', () => {
  assert.throws(() => validateCategoryColors([makeEntry(2001, 'slug-lain', 265), makeEntry(2004, 'kebakaran', 25)], [PAGE_A, PAGE_B]), /slug-lain/);
});

test('kategori draft tanpa entri tidak melempar', () => {
  validateCategoryColors([makeEntry(2001, 'ahli-k3', 265)], [PAGE_A, { ...PAGE_B, draft: true }]);
});
