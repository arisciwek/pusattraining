#!/usr/bin/env node

/**
 * Hasilkan blok aturan 301 legacy dari docs/LEGACY-REDIRECT-MAP.csv
 * ke dalam public/.htaccess.
 *
 * Sumber kebenaran tunggal adalah CSV. Blok di .htaccess diberi penanda
 * BEGIN/END dan tidak boleh diedit manual karena akan ditimpa.
 *
 * Pemakaian:
 *   node scripts/generate-htaccess-redirects.mjs --write
 *   node scripts/generate-htaccess-redirects.mjs --check
 */

import { readFile, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

export const DEFAULT_CSV_PATH = 'docs/LEGACY-REDIRECT-MAP.csv';
export const DEFAULT_HTACCESS_PATH = 'public/.htaccess';

export const BEGIN_MARKER = '  # BEGIN LEGACY REDIRECTS';
export const END_MARKER = '  # END LEGACY REDIRECTS';

const SITE_ORIGIN = 'https://pusattrainingk3.com';

/** Parser CSV RFC 4180 minimal: kutip ganda, koma di dalam kutip, baris CRLF. */
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let field = '';
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const char = text[i];

    if (inQuotes) {
      if (char === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += char;
      }
      continue;
    }

    if (char === '"') {
      inQuotes = true;
    } else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n') {
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else if (char !== '\r') {
      field += char;
    }
  }

  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }

  return rows.filter((cells) => cells.some((cell) => cell.trim() !== ''));
}

/** Ubah URL absolut (atau template ber-`:param`) menjadi pathname. */
export function toPathname(url, { field = 'url' } = {}) {
  const raw = String(url ?? '').trim();
  if (raw === '') {
    throw new Error(`Nilai ${field} kosong.`);
  }

  let pathname;
  if (raw.startsWith('/')) {
    pathname = raw;
  } else {
    let parsed;
    try {
      parsed = new URL(raw);
    } catch {
      throw new Error(`Nilai ${field} bukan URL absolut maupun path: ${raw}`);
    }
    pathname = parsed.pathname;
  }

  if (!pathname.startsWith('/')) {
    throw new Error(`Pathname ${field} harus diawali "/": ${raw}`);
  }
  return pathname;
}

function escapeRegexSegment(segment) {
  return segment.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

const PARAM_SEGMENT = /^:[A-Za-z_][A-Za-z0-9_]*$/;

/**
 * Susun pola RewriteRule dari pathname.
 * Segmen `:param` menjadi grup tangkap `([^/]+)`; sisanya di-escape.
 * Garis miring di akhir dibuat opsional agar /path dan /path/ sama-sama cocok.
 */
export function buildRewritePattern(pathname) {
  const trimmed =
    pathname.length > 1 && pathname.endsWith('/') ? pathname.slice(0, -1) : pathname;
  if (trimmed === '/' || trimmed === '') {
    throw new Error('Redirect dari root tidak didukung.');
  }

  let groupIndex = 0;
  const segments = trimmed.replace(/^\//, '').split('/');
  const pattern = segments
    .map((segment) => {
      if (PARAM_SEGMENT.test(segment)) {
        groupIndex += 1;
        return '([^/]+)';
      }
      return escapeRegexSegment(segment);
    })
    .join('/');

  return { pattern: `^${pattern}/?$`, groups: groupIndex };
}

/** Ganti `:param` pada tujuan dengan backreference `$n` berurutan. */
export function buildRewriteTarget(pathname, expectedGroups) {
  let groupIndex = 0;
  const segments = pathname.split('/').map((segment) => {
    if (PARAM_SEGMENT.test(segment)) {
      groupIndex += 1;
      return `$${groupIndex}`;
    }
    return segment;
  });

  if (groupIndex !== expectedGroups) {
    throw new Error(
      `Jumlah parameter tujuan (${groupIndex}) tidak sama dengan sumber (${expectedGroups}).`,
    );
  }

  return segments.join('/');
}

/** Ubah baris CSV menjadi daftar redirect ternormalisasi. */
export function buildRedirectEntries(csvText) {
  const rows = parseCsv(csvText);
  if (rows.length === 0) {
    return [];
  }

  const [header, ...dataRows] = rows;
  const columns = header.map((cell) => cell.trim());
  const oldIdx = columns.indexOf('old_url');
  const newIdx = columns.indexOf('new_url');
  const statusIdx = columns.indexOf('redirect_status');

  if (oldIdx === -1 || newIdx === -1) {
    throw new Error('Header CSV harus memuat kolom old_url dan new_url.');
  }

  const entries = [];
  const seen = new Map();

  dataRows.forEach((cells, index) => {
    const lineNumber = index + 2;
    const status = statusIdx === -1 ? '' : String(cells[statusIdx] ?? '').trim();
    if (status !== '' && status !== 'implemented') {
      throw new Error(`Baris ${lineNumber}: redirect_status "${status}" tidak didukung.`);
    }

    const oldPath = toPathname(cells[oldIdx], { field: `old_url baris ${lineNumber}` });
    const newPath = toPathname(cells[newIdx], { field: `new_url baris ${lineNumber}` });

    if (oldPath === newPath) {
      throw new Error(`Baris ${lineNumber}: old_url dan new_url identik (${oldPath}).`);
    }

    const { pattern, groups } = buildRewritePattern(oldPath);
    const target = buildRewriteTarget(newPath, groups);

    if (seen.has(pattern)) {
      throw new Error(
        `Pola ganda untuk ${oldPath}: sudah dipakai baris ${seen.get(pattern)} (baris ${lineNumber}).`,
      );
    }
    seen.set(pattern, lineNumber);

    entries.push({ oldPath, newPath, pattern, target, lineNumber });
  });

  entries.sort((a, b) => (a.oldPath < b.oldPath ? -1 : a.oldPath > b.oldPath ? 1 : 0));
  return entries;
}

/** Rangkai blok .htaccess lengkap dengan penanda. */
export function renderRedirectBlock(entries) {
  return [
    BEGIN_MARKER,
    '  # Dihasilkan oleh scripts/generate-htaccess-redirects.mjs dari',
    `  # ${DEFAULT_CSV_PATH}. JANGAN diedit manual.`,
    '  # Regenerate: npm run redirects:generate',
    ...entries.map(
      (entry) => `  RewriteRule ${entry.pattern} ${entry.target} [R=301,L]`,
    ),
    END_MARKER,
  ].join('\n');
}

/** Ganti blok berpenanda di dalam isi .htaccess. */
export function replaceMarkerBlock(htaccessText, block) {
  const beginIndex = htaccessText.indexOf(BEGIN_MARKER);
  const endIndex = htaccessText.indexOf(END_MARKER);

  if (beginIndex === -1 || endIndex === -1) {
    throw new Error(
      `Penanda tidak ditemukan di .htaccess. Tambahkan baris berikut lebih dulu:\n${BEGIN_MARKER}\n${END_MARKER}`,
    );
  }
  if (endIndex < beginIndex) {
    throw new Error('Penanda END muncul sebelum BEGIN di .htaccess.');
  }

  const endOfEndMarker = endIndex + END_MARKER.length;
  return htaccessText.slice(0, beginIndex) + block + htaccessText.slice(endOfEndMarker);
}

function parseArgs(argv) {
  const options = { mode: 'check', csvPath: DEFAULT_CSV_PATH, htaccessPath: DEFAULT_HTACCESS_PATH };
  for (const arg of argv) {
    if (arg === '--write') options.mode = 'write';
    else if (arg === '--check') options.mode = 'check';
    else if (arg.startsWith('--csv=')) options.csvPath = arg.slice('--csv='.length);
    else if (arg.startsWith('--htaccess=')) options.htaccessPath = arg.slice('--htaccess='.length);
    else throw new Error(`Argumen tidak dikenal: ${arg}`);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  const csvPath = resolve(options.csvPath);
  const htaccessPath = resolve(options.htaccessPath);

  const [csvText, htaccessText] = await Promise.all([
    readFile(csvPath, 'utf8'),
    readFile(htaccessPath, 'utf8'),
  ]);

  const entries = buildRedirectEntries(csvText);
  const block = renderRedirectBlock(entries);
  const nextText = replaceMarkerBlock(htaccessText, block);

  if (options.mode === 'write') {
    if (nextText === htaccessText) {
      console.log(`Tidak ada perubahan. ${entries.length} redirect sudah sinkron.`);
      return;
    }
    await writeFile(htaccessPath, nextText, 'utf8');
    console.log(`Ditulis: ${entries.length} redirect -> ${options.htaccessPath}`);
    return;
  }

  if (nextText !== htaccessText) {
    console.error(
      `Blok redirect di ${options.htaccessPath} tidak sinkron dengan ${options.csvPath} (${entries.length} baris).`,
    );
    console.error('Jalankan: npm run redirects:generate');
    process.exit(1);
  }
  console.log(`Sinkron: ${entries.length} redirect sesuai ${options.csvPath}.`);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(error.message);
    process.exit(1);
  });
}
