// Pure helpers: no browser or Firebase dependencies, so they can be unit-tested in Node.

export class UserError extends Error {}

export const DOC_CHUNK_CHARS = 600000;        // base64 characters per document chunk
/* Report types. Reports uploaded before types existed count as performance reports. */
// (update 160) Course Maps: a PDF for one course (its "course" says which), shown in Course Prep under that course
export const REPORT_CATEGORIES = [['performance', 'Performance Reports'], ['course', 'Course Reports'], ['map', 'Course Maps']];
export const reportCategory = (d) => (d?.category === 'course' ? 'course' : d?.category === 'map' ? 'map' : 'performance');
export const MAX_ATTACHMENT_BYTES = 25 * 1024 * 1024; // per file attached to a question or reply
export const MAX_ATTACHMENTS = 5;                      // files per message
export const MAX_DOC_BYTES = 25 * 1024 * 1024; // uploads are split into ~6 MB batches, so this is a storage-budget choice, not a Firestore limit
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'; // no 0/O/1/I/L

/* ---------- IDs and access codes ---------- */
export const norm = (v) => String(v ?? '').trim().toLowerCase();

/** Firestore-safe key for a client ID. "C1001 " -> "c_c1001". Same input always gives the same key. */
export function clientKey(label) {
  const n = norm(label);
  if (!n) return '';
  return 'c_' + encodeURIComponent(n).replace(/\./g, '%2E');
}

export function makeCode(randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n))) {
  let out = '';
  while (out.length < 10) {
    for (const b of randomBytes(16)) {
      if (b < 248 && out.length < 10) out += CODE_ALPHABET[b % 31]; // 248 = 31*8: no modulo bias
    }
  }
  return out;
}
/* ---------- Team members (coaches, caddies, ...) ---------- */
// A team member's account gets its own key, "t_<random>", so it never collides with a player's
// "c_..." key and holds no data of its own. Which players they can see lives on their profile.
export const TEAM_PREFIX = 't_';
export const isTeamKey = (k) => typeof k === 'string' && k.startsWith(TEAM_PREFIX);
export function teamKey(randomBytes) { return TEAM_PREFIX + makeCode(randomBytes).toLowerCase(); }
export const DEFAULT_ROLES = ['coach', 'caddy', 'trainer', 'physio', 'manager', 'agent'];
/** Roles are stored lowercase and used as a Firestore path segment, so strip anything unsafe there. */
export function normRole(r) {
  return String(r ?? '').trim().replace(/\s+/g, ' ').replace(/[\/.]/g, '').replace(/^_+|_+$/g, '').slice(0, 30).toLowerCase();
}
export const roleLabel = (r) => (r === ANALYST_ROLE ? 'Callaway Analyst' : r === 'caddy' ? 'Caddie' /* (update 735: the stored role stays "caddy"; shown as Caddie) */ : r ? r.charAt(0).toUpperCase() + r.slice(1) : '');
/* Internal Callaway analysts: team-member accounts marked kind "analyst", with role "analyst" for each
   player they can see. They're managed on Player Access, never by the roster, and always see every
   report sent to their players. */
export const ANALYST_ROLE = 'analyst';



/** entries -> Map(email -> { name, access: { [playerKey]: { role, label } } }).
 *  labels (optional): player key -> name to show, instead of the ID in the file. */
export function rosterByEmail(entries, labels) {
  const out = new Map();
  for (const e of entries) {
    if (!out.has(e.email)) out.set(e.email, { name: e.name, access: {} });
    out.get(e.email).access[e.playerKey] = { role: e.role, label: labels?.get(e.playerKey) || e.playerLabel };
  }
  return out;
}

export function sameAccess(a = {}, b = {}) {
  const ka = Object.keys(a).sort(), kb = Object.keys(b).sort();
  return ka.length === kb.length && ka.every((k, i) => k === kb[i] && a[k].role === b[k].role && a[k].label === b[k].label);
}

export const normalizeCode = (raw) => String(raw ?? '').replace(/[^A-Za-z0-9]/g, '').toUpperCase();
export const formatCode = (c) => `${c.slice(0, 5)}-${c.slice(5)}`;

/* ---------- CSV ---------- */
function detectDelimiter(text) {
  const firstLine = text.slice(0, Math.max(0, text.search(/\r?\n/)) || text.length);
  let best = ',', bestCount = 0;
  for (const d of [',', ';', '\t']) {
    const count = firstLine.split(d).length - 1;
    if (count > bestCount) { best = d; bestCount = count; }
  }
  return best;
}

export function parseCsv(text) {
  if (text.charCodeAt(0) === 0xfeff) text = text.slice(1);
  const delim = detectDelimiter(text);
  const rows = [];
  let row = [], field = '', inQuotes = false;
  for (let i = 0, n = text.length; i < n; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') { field += '"'; i++; } else inQuotes = false;
      } else field += c;
    } else if (c === '"' && field === '') inQuotes = true;
    else if (c === delim) { row.push(field); field = ''; }
    else if (c === '\n') { row.push(field); rows.push(row); row = []; field = ''; }
    else if (c !== '\r') field += c;
  }
  if (field !== '' || row.length) { row.push(field); rows.push(row); }
  return rows.filter((r) => !(r.length === 1 && r[0].trim() === ''));
}

export function tableFromCsvRows(rows) {
  if (!rows.length) throw new UserError('That file is empty.');
  const seen = new Set();
  const columns = rows[0].map((h, i) => {
    let name = String(h).trim() || `column_${i + 1}`;
    while (seen.has(name)) name += '_2';
    seen.add(name);
    return name;
  });
  const width = columns.length;
  const data = rows.slice(1).map((r) => (r.length === width ? r : Array.from({ length: width }, (_, i) => r[i] ?? '')));
  return { columns, rows: data };
}

/** objects from a Parquet reader -> same table shape as CSV */
export function tableFromObjects(objects) {
  if (!objects.length) throw new UserError('That file has no rows.');
  const columns = Object.keys(objects[0]);
  return { columns, rows: objects.map((o) => columns.map((c) => o[c])) };
}

export function toCsv(columns, rows) {
  const cell = (v) => {
    if (v === null || v === undefined) return '';
    const s = String(v);
    return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  return [columns.map((c) => cell(c.name ?? c)).join(','), ...rows.map((r) => r.map(cell).join(','))].join('\r\n');
}

/* ---------- Type inference ---------- */
const NUM_RE = /^[+-]?(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?$/;
const DATE_RE = /^(\d{4})-(\d{1,2})-(\d{1,2})(?:[ T](\d{1,2}):(\d{2})(?::\d{2}(?:\.\d+)?)?(?:Z|[+-]\d{2}:?\d{2})?)?$/;
const isBlank = (v) =>
  v === null || v === undefined || (typeof v === 'number' && Number.isNaN(v)) || (typeof v === 'string' && v.trim() === '');
const pad = (n) => String(n).padStart(2, '0');

function dateParts(v) {
  if (v instanceof Date) {
    return isNaN(v) ? null : { y: v.getUTCFullYear(), m: v.getUTCMonth() + 1, d: v.getUTCDate(), h: v.getUTCHours(), mi: v.getUTCMinutes() };
  }
  const m = DATE_RE.exec(String(v).trim());
  return m ? { y: +m[1], m: +m[2], d: +m[3], h: m[4] === undefined ? null : +m[4], mi: m[5] === undefined ? null : +m[5] } : null;
}

function inferColumn(values) {
  const present = values.filter((v) => !isBlank(v));
  const blankTo = (fn) => (v) => (isBlank(v) ? null : fn(v));
  if (!present.length) return { type: 'text', convert: () => null };

  if (present.every((v) => (typeof v === 'number' && isFinite(v)) || typeof v === 'bigint')) {
    return { type: 'number', convert: blankTo((v) => Number(v)) };
  }
  const dateLike = present.every((v) => v instanceof Date || (typeof v === 'string' && DATE_RE.test(v.trim())));
  if (dateLike) {
    const parts = present.map(dateParts);
    if (parts.every(Boolean)) {
      const withTime = parts.some((p) => p.h !== null && (p.h !== 0 || p.mi !== 0));
      return {
        type: 'date',
        convert: blankTo((v) => {
          const p = dateParts(v);
          const day = `${p.y}-${pad(p.m)}-${pad(p.d)}`;
          return withTime ? `${day} ${pad(p.h ?? 0)}:${pad(p.mi ?? 0)}` : day;
        }),
      };
    }
  }
  if (present.every((v) => typeof v === 'string' && NUM_RE.test(v.trim()) && !/^[+-]?0\d/.test(v.trim()))) {
    return { type: 'number', convert: blankTo((v) => Number(String(v).trim())) };
  }
  return { type: 'text', convert: blankTo((v) => (typeof v === 'bigint' ? v.toString() : String(v))) };
}

export const NAME_COLUMNS = ['player', 'playername', 'name', 'golfer', 'fullname', 'playerfullname'];

export function resolveIdColumn(columns, input) {
  const want = String(input ?? '').trim();
  let i = columns.indexOf(want);
  if (i < 0) i = columns.findIndex((c) => c.trim().toLowerCase() === want.toLowerCase());
  return i;
}

const idString = (v) => (isBlank(v) ? '' : typeof v === 'number' || typeof v === 'bigint' ? String(v) : norm(v));

/**
 * table: { columns: string[], rows: any[][] }
 * Returns rows grouped per person, with the ID column removed.
 */
export function buildDataset(table, idInput) {
  const { columns, rows } = table;
  const idCol = resolveIdColumn(columns, idInput);
  if (idCol < 0) {
    throw new UserError(`There's no column named "${idInput}". Columns in this file: ${columns.slice(0, 25).join(', ')}`);
  }
  if (!rows.length) throw new UserError('That file has no rows.');

  const cols = [], converters = [];
  columns.forEach((name, i) => {
    if (i === idCol) return;
    const { type, convert } = inferColumn(rows.map((r) => r[i]));
    cols.push({ name, type });
    converters.push([i, convert]);
  });

  // A column with the player's name (e.g. "player"), shown instead of the ID wherever players are listed.
  const squashName = (c) => String(c).toLowerCase().replace(/[^a-z0-9]/g, '');
  const nameCol = columns.findIndex((c, i) => i !== idCol && NAME_COLUMNS.includes(squashName(c)));

  const byClient = new Map();
  let blankIdRows = 0;
  for (const r of rows) {
    const id = idString(r[idCol]);
    if (!id) { blankIdRows++; continue; }
    const key = clientKey(id);
    let g = byClient.get(key);
    if (!g) byClient.set(key, (g = { label: id, rows: [] }));
    if (nameCol >= 0 && !g.name && !isBlank(r[nameCol])) g.name = String(r[nameCol]).trim();
    g.rows.push(converters.map(([i, convert]) => convert(r[i])));
  }
  if (!byClient.size) throw new UserError(`Every value in "${columns[idCol]}" is blank, so no row can be matched to a person.`);
  return { idColumn: columns[idCol], columns: cols, byClient, rowCount: rows.length, blankIdRows };
}

/* ---------- Chunking (Firestore documents are limited to ~1 MiB) ---------- */
// (update 193) Stored pieces are packed: each column once per piece, and a column whose values repeat (dates,
// events, courses, categories, clubs, balls …) as its distinct values plus each row's place in that list.
// Usually well under half the size of plain rows. Pieces stored before this (plain "[[…],[…]]") still read the same.
const valKey = (v) => (v === null || v === undefined ? "n" : typeof v === "string" ? "s" + v : typeof v === "number" ? "d" + v : "b" + v);
export function packRows(rows) {
  const w = rows.reduce((m, r) => Math.max(m, r.length), 0);
  const cols = [];
  for (let c = 0; c < w; c++) {
    const vals = rows.map((r) => (r[c] === undefined ? null : r[c]));
    const raw = JSON.stringify(vals);
    const pos = new Map(), uniq = [];
    const idx = vals.map((v) => { const k = valKey(v); let i = pos.get(k); if (i === undefined) { i = uniq.length; pos.set(k, i); uniq.push(v); } return i; });
    const dict = `{"d":${JSON.stringify(uniq)},"i":${JSON.stringify(idx)}}`;
    cols.push(dict.length < raw.length ? dict : raw);
  }
  return `{"v":2,"n":${rows.length},"w":${w},"c":[${cols.join(",")}]}`;
}
/** One stored piece back into rows (either kind). */
export function parseChunk(str) {
  const x = JSON.parse(str);
  if (Array.isArray(x)) return x;
  const cols = x.c.map((c) => (Array.isArray(c) ? c : c.i.map((i) => c.d[i])));
  const rows = new Array(x.n);
  for (let r = 0; r < x.n; r++) { const row = new Array(x.w); for (let c = 0; c < x.w; c++) row[c] = cols[c][r]; rows[r] = row; }
  return rows;
}

/* (update 399) Stored pieces, gzipped: each piece is packed as above, then compressed and saved as bytes ({ z }), about
   a fifth of the size. Pieces saved before this ({ data: text }) still read the same. Works in the browser and in Node
   (CompressionStream is in both). */
export const ZIP_MAX_BYTES = 900000; // (a Firestore document holds a little over 1 MiB)
const streamBytes = async (u8, stream) => new Uint8Array(await new Response(new Blob([u8]).stream().pipeThrough(stream)).arrayBuffer());
export const gzipText = (str) => streamBytes(new TextEncoder().encode(str), new CompressionStream("gzip"));
export const gunzipText = async (u8) => new TextDecoder().decode(await streamBytes(u8, new DecompressionStream("gzip")));
/** A stored piece's bytes, whichever way they come back (the web SDK's Bytes, Node's Buffer, a Uint8Array). */
const bytesOf = (z) => (z instanceof Uint8Array ? z : typeof z?.toUint8Array === "function" ? z.toUint8Array() : z?._byteString?.binaryString ? Uint8Array.from(z._byteString.binaryString, (c) => c.charCodeAt(0)) : new Uint8Array(z));
/** One stored piece (the document's data: { z } or { data }) back into rows. */
export async function readChunk(d) {
  if (!d) return [];
  if (d.z != null) return parseChunk(await gunzipText(bytesOf(d.z)));
  return parseChunk(d.data);
}
/** Rows into gzipped pieces (each under ZIP_MAX_BYTES): Uint8Array[]. */
export async function chunkRowsZ(rows) {
  const out = [];
  const emit = async (run) => {
    if (!run.length) return;
    const z = await gzipText(packRows(run));
    if (z.length <= ZIP_MAX_BYTES || run.length === 1) { out.push(z); return; }
    const h = Math.ceil(run.length / 2);
    await emit(run.slice(0, h)); await emit(run.slice(h));
  };
  let run = [], size = 0;
  const budget = 6000000; // (plain characters a piece: packed and gzipped, usually well under the limit)
  for (const row of rows) {
    const n = JSON.stringify(row).length;
    if (run.length && size + n + 1 > budget) { await emit(run); run = []; size = 0; }
    run.push(row); size += n + 1;
  }
  await emit(run);
  if (!out.length) out.push(await gzipText(packRows([])));
  return out;
}

export function splitString(str, size) {
  const out = [];
  for (let i = 0; i < str.length; i += size) out.push(str.slice(i, i + size));
  return out.length ? out : [''];
}

export const readableSize = (bytes) =>
  bytes >= 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`;

export const slugify = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'data';
