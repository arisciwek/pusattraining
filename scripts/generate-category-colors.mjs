/**
 * generate-category-colors.mjs
 * Membuat palet warna kategori pelatihan (15 kategori × 8 slot) dari hue-table
 * Arsitektur OKLCH (L+C disematkan, hue individual).
 * CLI:
 *   node scripts/generate-category-colors.mjs --write  -> tulis JSON + CSS
 *   node scripts/generate-category-colors.mjs --check  -> exit 0 jika data ≠ CSS manual
 *   node scripts/generate-category-colors.mjs --preview -> tulis HTML preview
 */

import { writeFileSync, existsSync, readFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parse as parseColor, formatHex, clampChroma, modeOklab } from 'culori';

// ── Konfigurasi ──────────────────────────────────────────────────────────────

const HUE_TABLE = {
  // categoryId → hue (derajat OKLCH), deretan 24° antar kategori, motif kebakaran→merah
  2004: 25, // Kebakaran & Tanggap Darurat → merah
  2002: 49, // K3 Konstruksi & Infrastruktur → oranye
  2006: 73, // Operator Alat Berat → amber
  2008: 97, // K3 Listrik → kuning
  2011: 121, // Lingkungan & Energi → hijau muda
  2010: 145, // Higiene Industri → hijau
  2007: 169, // Pesawat Uap & Bejana Tekan → teal
  2014: 193, // Program Khusus & Sertifikasi → cyan
  2015: 217, // Bekerja Pada Ketinggian → biru langit
  2003: 241, // K3 Migas & Pertambangan → biru
  2001: 265, // Ahli K3 & Manajemen K3 → ungu-biru
  2009: 289, // Juru Las (Welder) → ungu busar las
  2005: 313, // Ruang Terbatas & Gas → ungu-magenta
  2013: 337, // K3 Kimia → magenta
  2012: 1,   // P3K & Kesiapsiagaan Medis → pink
};

const CATEGORY_COLOR_SLOTS = [
  'bg',
  'textOnBg',
  'bgSoft',
  'textOnSoft',
  'border',
  'borderStrong',
  'icon',
  'focusRing',
];

const SLOT_LC = {
  bg: [0.50, 0.15],
  textOnBg: [0.98, 0.02],
  bgSoft: [0.95, 0.03],
  textOnSoft: [0.20, 0.12],
  border: [0.50, 0.08],
  borderStrong: [0.35, 0.14],
  icon: [0.50, 0.15],
  focusRing: [0.45, 0.16],
};

const CURRENT_DIR = dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = dirname(dirname(CURRENT_DIR)); // naik 2 level dari scripts/

mkdirSync(join(REPO_ROOT, 'src', 'data'), { recursive: true });
mkdirSync(join(REPO_ROOT, 'src', 'styles'), { recursive: true });

const CATEGORIES_DIR = join(REPO_ROOT, 'src', 'content', 'pages', 'categories');
const OUTPUT_JSON = join(REPO_ROOT, 'src', 'data', 'category-colors.json');
const OUTPUT_CSS = join(REPO_ROOT, 'src', 'styles', 'category-colors.css');

// ── Fungsi bantuan ─────────────────────────────────────────────────────────

function slotHex(hue, slot) {
  const [l, c] = SLOT_LC[slot];
  const color = clampChroma(
    { mode: 'oklch', l, c, h: hue },
    'oklch',
  );
  return formatHex(color);
}

function readCategoryPages() {
  // Baca frontmatter id: N dan slug: "..."
  const files = existsSync(CATEGORIES_DIR)
    ? readdirSync(CATEGORIES_DIR).filter(f => f.endsWith('.md'))
    : [];
  const pages = [];

  for (const f of files) {
    const content = readFileSync(join(CATEGORIES_DIR, f), 'utf-8');
    const idMatch = content.match(/^id:\s*(\d+)/m);
    const slugMatch = content.match(/^slug:\s*"([^"]+)"/m);
    if (idMatch && slugMatch) {
      pages.push({
        id: parseInt(idMatch[1]),
        slug: slugMatch[1],
        draft: content.includes('draft: true'),
      });
    }
  }
  return pages;
}

function buildEntries(pages) {
  const entries = [];

  for (const [id, hue] of Object.entries(HUE_TABLE)) {
    const categoryId = parseInt(id);
    const page = pages.find((p) => p.id === categoryId);
    const slug = page ? page.slug : `kategori-${categoryId}`;
    const lOffset = 0; // default: nggak dipakai kecuali resolusi CVD

    const slots = CATEGORY_COLOR_SLOTS.map((slot) => slotHex(hue, slot));

    entries.push({
      categoryId,
      slug,
      lightnessOffset: lOffset,
      slots: Object.fromEntries(
        CATEGORY_COLOR_SLOTS.map((s, i) => [s, slots[i]]),
      ),
    });
  }

  return entries;
}

function buildCss(entries) {
  let css = ':root {\n';
  for (const entry of entries) {
    const { slug, slots } = entry;
    for (const slotName of CATEGORY_COLOR_SLOTS) {
      const hex = slots[slotName];
      if (hex) {
        css += `  --cat-${slug}-${slotName}: ${hex};\n`;
      }
    }
  }
  css += '}\n';
  return css;
}

// ── CLI & Aliran ───────────────────────────────────────────────────────────

const args = process.argv.slice(2);
const mode = args[0]; // '--write', '--check', '--preview'

if (mode !== '--write' && mode !== '--check' && mode !== '--preview') {
  console.error('Argumen tidak dikenal. Gunakan --write, --check, atau --preview.');
  process.exit(1);
}

const pages = readCategoryPages();
const entries = buildEntries(pages);
const css = buildCss(entries);

// Tuliskan JSON
writeFileSync(OUTPUT_JSON, JSON.stringify(entries, null, 2) + '\n');
console.log(`[OK] Tulis: ${OUTPUT_JSON} (${entries.length} entri)`);

// Tuliskan CSS
writeFileSync(OUTPUT_CSS, css);
console.log(`[OK] Tulis: ${OUTPUT_CSS}`);

// Simpan metadata untuk --check
if (mode === '--check') {
  const metadataPath = join(REPO_ROOT, '.category-colors-meta.json');
  const meta = {
    entries,
    css,
    ts: Date.now(),
  };
  writeFileSync(metadataPath, JSON.stringify(meta, null, 2) + '\n');
  console.log(`[OK] Metadata untuk check: ${metadataPath}`);
  process.exit(0);
}

if (mode === '--preview') {
  // tulis HTML preview di /tmp/opencode/category-colors-preview.html
  const previewPath = '/tmp/opencode/category-colors-preview.html';
  let html = '<html><head><meta charset="utf-8"></head><body>\n';
  for (const entry of entries) {
    const { slug, slots } = entry;
    html += `<h2>${slug}</h2>\n`;
    for (const slotName of CATEGORY_COLOR_SLOTS) {
      const hex = slots[slotName];
      if (hex) {
        html += `<p><strong>${slotName}:</strong> <span style="color:${hex};background:#fff">&nbsp;&nbsp;&nbsp;</span> ${hex}</p>\n`;
      }
    }
  }
  html += '</body></html>';
  const previewDir = dirname(previewPath);
  if (!existsSync(previewDir)) {
    mkdirSync(previewDir, { recursive: true });
  }
  writeFileSync(previewPath, html);
  console.log(`[OK] Preview tulis: ${previewPath}`);
  process.exit(0);
}

// default: --write
console.log('[INFO] Mode default: --write (jika tidak diberikan argumen).');
process.exit(0);