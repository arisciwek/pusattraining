import {
  parse as parseColor,
  formatHex,
  wcagContrast,
  differenceEuclidean,
  converter,
} from 'culori';

export const CATEGORY_COLOR_SLOTS = [
  'bg',
  'textOnBg',
  'bgSoft',
  'textOnSoft',
  'border',
  'borderStrong',
  'icon',
  'focusRing',
] as const;

export type CategoryColorSlots = Record<(typeof CATEGORY_COLOR_SLOTS)[number], string>;

export interface CategoryColorEntry {
  categoryId: number;
  slug: string;
  lightnessOffset: number;
  slots: CategoryColorSlots;
}

const HEX_REGEX = /^#[0-9a-fA-F]{6}$/;

export function contrastRatio(c1: string, c2: string): number {
  return wcagContrast(c1, c2);
}

function assertValidHex(hex: string, label: string): void {
  if (!HEX_REGEX.test(hex)) {
    throw new Error(`Format warna hex tidak valid pada ${label}: "${hex}". Harus berupa #RRGGBB.`);
  }
}

export function parseCategoryColors(data: unknown): CategoryColorEntry[] {
  if (!Array.isArray(data)) {
    throw new Error('Data kategori warna harus berupa array JSON.');
  }

  const seenIds = new Set<number>();
  const entries: CategoryColorEntry[] = [];

  for (const item of data) {
    if (!item || typeof item !== 'object') {
      throw new Error('Setiap entri kategori warna harus berupa objek.');
    }

    const { categoryId, slug, lightnessOffset, slots } = item as Partial<CategoryColorEntry>;

    if (typeof categoryId !== 'number' || !Number.isInteger(categoryId) || categoryId <= 0) {
      throw new Error(`categoryId tidak valid: ${categoryId}. Harus berupa integer positif.`);
    }

    if (seenIds.has(categoryId)) {
      throw new Error(`Error: Duplikat categoryId ${categoryId}`);
    }
    seenIds.add(categoryId);

    if (typeof slug !== 'string' || slug.trim() === '') {
      throw new Error(`slug tidak valid untuk categoryId ${categoryId}.`);
    }

    if (typeof lightnessOffset !== 'number' || Math.abs(lightnessOffset) > 0.06) {
      throw new Error(`lightnessOffset tidak valid untuk categoryId ${categoryId} (${slug}): ${lightnessOffset}. Harus berupa angka antara -0.06 dan 0.06.`);
    }

    if (!slots || typeof slots !== 'object') {
      throw new Error(`slots tidak valid untuk categoryId ${categoryId} (${slug}).`);
    }

    const slotObj = slots as Record<string, unknown>;
    const keys = Object.keys(slotObj);

    for (const requiredKey of CATEGORY_COLOR_SLOTS) {
      if (!(requiredKey in slotObj)) {
        throw new Error(`Slot wajib "${requiredKey}" hilang untuk kategori "${slug}" (ID ${categoryId}).`);
      }
    }

    for (const key of keys) {
      if (!CATEGORY_COLOR_SLOTS.includes(key as typeof CATEGORY_COLOR_SLOTS[number])) {
        throw new Error(`Slot tidak dikenal "${key}" pada kategori "${slug}" (ID ${categoryId}).`);
      }
      const val = slotObj[key];
      if (typeof val !== 'string') {
        throw new Error(`Nilai slot "${key}" pada kategori "${slug}" bukan string.`);
      }
      assertValidHex(val, `kategori ${slug} slot ${key}`);
    }

    entries.push({
      categoryId,
      slug,
      lightnessOffset,
      slots: slots as CategoryColorSlots,
    });
  }

  return entries;
}

export function validateCategoryColors(
  entries: CategoryColorEntry[],
  categoryPages: { id: number; slug: string; draft: boolean }[],
): void {
  const pageMap = new Map(categoryPages.map((p) => [p.id, p]));
  const entryMap = new Map(entries.map((e) => [e.categoryId, e]));

  for (const page of categoryPages) {
    if (page.draft) continue;
    const entry = entryMap.get(page.id);
    if (!entry) {
      throw new Error(`Kategori non-draft "${page.slug}" (ID ${page.id}) tidak memiliki entri di category-colors.json.`);
    }
    if (entry.slug !== page.slug) {
      throw new Error(`Slug tidak cocok untuk categoryId ${page.id}: JSON menyatakan "${entry.slug}", halaman kategori menyatakan "${page.slug}".`);
    }
  }

  for (const entry of entries) {
    const page = pageMap.get(entry.categoryId);
    if (!page) {
      throw new Error(`Entri warna merujuk categoryId ${entry.categoryId} (${entry.slug}) yang tidak ditemukan di halaman kategori.`);
    }
  }

  for (const entry of entries) {
    const { slug, slots } = entry;

    const rTextBg = wcagContrast(slots.textOnBg, slots.bg);
    if (rTextBg < 4.5) {
      throw new Error(`Kontras teks pada bg kategori "${slug}" kurang dari 4.5:1 (${rTextBg.toFixed(2)}:1 antara textOnBg dan bg).`);
    }

    const rTextSoft = wcagContrast(slots.textOnSoft, slots.bgSoft);
    if (rTextSoft < 4.5) {
      throw new Error(`Kontras teks pada bgSoft kategori "${slug}" kurang dari 4.5:1 (${rTextSoft.toFixed(2)}:1 antara textOnSoft dan bgSoft).`);
    }

    const rBorder = wcagContrast(slots.border, slots.bgSoft);
    if (rBorder < 3.0) {
      throw new Error(`Kontras border kategori "${slug}" kurang dari 3.0:1 terhadap bgSoft (${rBorder.toFixed(2)}:1).`);
    }

    const rFocus = wcagContrast(slots.focusRing, '#ffffff');
    if (rFocus < 3.0) {
      throw new Error(`Kontras focusRing kategori "${slug}" kurang dari 3.0:1 terhadap putih (${rFocus.toFixed(2)}:1).`);
    }
  }

  const oklabDiff = differenceEuclidean('oklab');
  const toOklab = converter('oklab');

  const points = entries.map((entry) => ({
    slug: entry.slug,
    oklab: toOklab(parseColor(entry.slots.icon)!),
  }));

  const MIN_DELTA = 0.08;

  for (let i = 0; i < points.length; i++) {
    for (let j = i + 1; j < points.length; j++) {
      const a = points[i]!;
      const b = points[j]!;

      const dist = oklabDiff(a.oklab, b.oklab);
      if (dist < MIN_DELTA) {
        throw new Error(`Kategori "${a.slug}" dan "${b.slug}" terlalu mirip secara perseptual (ΔOKLab = ${dist.toFixed(3)} < ${MIN_DELTA}). Sesuaikan hue kategori.`);
      }
    }
  }
}
