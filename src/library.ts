// The Library (left-hand sidebar): a place to keep multiple built taxonomies for quick
// reference and further work, organised under a fixed set of headings. Per-account cloud
// storage (Supabase, table `library_entries` — supabase/0002_create_library_entries.sql),
// replacing the previous browser-local IndexedDB storage: each signed-in user's Library now
// lives on their own account, isolated from every other user by Row Level Security, and follows
// them to any device/browser they sign into rather than being stranded on one machine. It's
// still an additional, optional place to park a copy of a taxonomy — a taxonomy's own save/load-
// to-file flow (Section 8) is completely unaffected.

import type { TaxonomyProject } from './types';
import { isTaxonomyProject, migrateProjectData } from './storage';
import { supabase } from './supabaseClient';

// James's report: "Add to Library only offers Cubic Business Model" — the previous shape had
// one "Cubic Business Model Related" heading which only revealed its real choices (Division,
// Location, Function, Chart of Accounts) via a second dropdown once that heading was picked, so
// the actual choices James wanted were invisible until then. Those four now sit directly in
// this list — still grouped together visually (LibrarySidebar.tsx puts a plain "Cubic Business
// Model" heading above them, exactly like WorkflowMenu already does) — with no nested
// category/subcategory step required to reach them.
export const LIBRARY_CATEGORIES = [
  'Division',
  'Location',
  'Function',
  'Chart of Accounts',
  'Item and Product Related',
  'Customer Related',
  'Personnel Related',
  'Asset Related',
  'Projects Related',
  'Plant Related',
  'General / Other',
] as const;

export type LibraryCategory = (typeof LIBRARY_CATEGORIES)[number];

// James's Cubic Business Model© (CLAUDE.md Section 9) — these four sit together under a shared,
// non-clickable "Cubic Business Model" heading in LibrarySidebar, same grouping idea as
// WorkflowMenu's CUBIC_BUSINESS_MODEL_WORKFLOW_LEVELS, just for the Library's own category list.
export const CUBIC_BUSINESS_MODEL_LIBRARY_CATEGORIES: readonly LibraryCategory[] = [
  'Division',
  'Location',
  'Function',
  'Chart of Accounts',
];

export interface LibraryEntry {
  id: string;
  category: LibraryCategory;
  /** Position within its category, ascending. Not necessarily contiguous. */
  order: number;
  project: TaxonomyProject;
  updatedAt: string;
  /** James's ask: entries flagged here are copied into every new subscriber's own Library the
   * first time they sign in (seedStarterSamplesForNewAccount, below) — toggled per entry via
   * LibrarySidebar's right-click menu. Only the entry's own owner can set this (ordinary
   * owner-only update policy, supabase/0003_add_starter_sample_flag.sql); a second, separate
   * select policy in that same migration is what lets a brand-new account — which owns nothing
   * yet — read these specific rows across every other account in order to copy them. */
  isStarterSample: boolean;
  /** James's ask: lets a subscriber check for and pull in starter samples marked AFTER their
   * first sign-in, not just whatever existed at that moment. Set only when this entry is itself
   * a copy of a starter sample (seedStarterSamplesForNewAccount or importSelectedStarterSamples,
   * below) — the id of the sample it was copied from. null for an entry built any other way
   * (New Taxonomy, Import CSV, Load from File, ...). Never used to keep a copy in sync with its
   * original after the fact — only to answer "have I already got this one?" */
  sourceSampleId: string | null;
  /** The source starter sample's own `updatedAt` at the moment this copy was made (supabase/0015)
   * -- null for an entry with no sourceSampleId, or one copied before 0015 shipped and never
   * backfilled. Compared against the CURRENT source's updatedAt (listStarterSampleUpdates, below)
   * to tell "James has updated this since I copied it" apart from a copy's own updatedAt, which
   * changes on the subscriber's own edits and says nothing about the original. */
  sourceUpdatedAt: string | null;
}

interface LibraryRow {
  id: string;
  user_id: string;
  category: string;
  entry_order: number;
  project: TaxonomyProject;
  updated_at: string;
  is_starter_sample: boolean;
  source_sample_id: string | null;
  source_updated_at: string | null;
}

const TABLE_NAME = 'library_entries';

function rowToEntry(row: LibraryRow): LibraryEntry {
  return {
    id: row.id,
    category: row.category as LibraryCategory,
    order: row.entry_order,
    project: row.project,
    updatedAt: row.updated_at,
    isStarterSample: row.is_starter_sample,
    sourceSampleId: row.source_sample_id,
    sourceUpdatedAt: row.source_updated_at,
  };
}

/** Every Library operation is scoped to the signed-in user's own account — Row Level Security
 * enforces this server-side regardless, but resolving the id here lets each call build its own
 * row explicitly rather than relying on a default, and gives a clear, catchable error (rather
 * than an opaque RLS rejection) on the one path that genuinely shouldn't happen: a Library call
 * made with no active session. */
async function currentUserId(): Promise<string> {
  const { data, error } = await supabase.auth.getUser();
  if (error || !data.user) throw new Error('You need to be signed in to use the Library.');
  return data.user.id;
}

// Two generations of legacy category shapes to migrate on first read, so entries saved under
// either one don't silently vanish from every heading once they no longer match
// LIBRARY_CATEGORIES: the original "General Ledger Related" (pre-Cubic-Business-Model), and the
// later "Cubic Business Model Related" + a DIVISIONS/LOCATIONS/FUNCTIONS/GL ACCOUNTS subcategory
// (James's report that the nested picker hid the real choices — see LIBRARY_CATEGORIES above).
// Both collapse onto today's flat Division/Location/Function/Chart of Accounts categories.
const LEGACY_GENERAL_LEDGER_CATEGORY = 'General Ledger Related';
const LEGACY_CUBIC_BUSINESS_MODEL_CATEGORY = 'Cubic Business Model Related';
const LEGACY_SUBCATEGORY_TO_CATEGORY: Record<string, LibraryCategory> = {
  DIVISIONS: 'Division',
  LOCATIONS: 'Location',
  FUNCTIONS: 'Function',
  'GL ACCOUNTS': 'Chart of Accounts',
};

function migrateLegacyCategory(entry: LibraryEntry & { subcategory?: string }): LibraryEntry | null {
  const category = entry.category as string;
  if (category === LEGACY_GENERAL_LEDGER_CATEGORY) {
    const { subcategory: _subcategory, ...rest } = entry;
    return { ...rest, category: 'Chart of Accounts' };
  }
  if (category === LEGACY_CUBIC_BUSINESS_MODEL_CATEGORY) {
    const { subcategory, ...rest } = entry;
    return { ...rest, category: LEGACY_SUBCATEGORY_TO_CATEGORY[subcategory ?? ''] ?? 'Chart of Accounts' };
  }
  return null;
}

export async function listLibraryEntries(): Promise<LibraryEntry[]> {
  const userId = await currentUserId();
  const { data, error } = await supabase.from(TABLE_NAME).select('*').eq('user_id', userId);
  if (error) throw new Error(error.message);
  const entries = (data as LibraryRow[]).map(rowToEntry);
  const migrations = entries
    .map((e) => ({ original: e, migrated: migrateLegacyCategory(e) }))
    .filter((m): m is { original: LibraryEntry; migrated: LibraryEntry } => m.migrated !== null);
  if (migrations.length > 0) {
    await Promise.all(migrations.map((m) => putEntry(m.migrated)));
  }
  const migratedById = new Map(migrations.map((m) => [m.original.id, m.migrated]));
  // James's report: an entry saved to the Library before a newer settings field existed (e.g.
  // customAbbreviations) came back into the live app with that field still `undefined` once
  // reopened — this read straight from storage, unlike Load from File, which already runs this
  // same migration. Any code that spreads that field (toProperCasePreservingAbbreviations,
  // findUnknownAllCapsWords) threw the moment it ran, which read as "the button doesn't
  // register." Not written back to storage (unlike the category migration above) — cheap and
  // idempotent enough to just re-run on every load rather than adding another persisted-write
  // path for it.
  return entries.map((e) => {
    const base = migratedById.get(e.id) ?? e;
    return { ...base, project: migrateProjectData(base.project) };
  });
}

async function putEntry(entry: LibraryEntry): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase.from(TABLE_NAME).upsert({
    id: entry.id,
    user_id: userId,
    category: entry.category,
    entry_order: entry.order,
    project: entry.project,
    updated_at: entry.updatedAt,
    is_starter_sample: entry.isStarterSample,
    source_sample_id: entry.sourceSampleId,
    source_updated_at: entry.sourceUpdatedAt,
  });
  if (error) throw new Error(error.message);
}

/** James's ask: toggles whether this entry is copied into every new subscriber's own Library on
 * their first sign-in. Owner-only, same as every other Library write (RLS). */
export async function setStarterSample(id: string, isStarterSample: boolean): Promise<void> {
  const entries = await listLibraryEntries();
  const existing = entries.find((e) => e.id === id);
  if (!existing) throw new Error('This Library entry no longer exists.');
  await putEntry({ ...existing, isStarterSample, updatedAt: new Date().toISOString() });
}

export async function deleteLibraryEntry(id: string): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase.from(TABLE_NAME).delete().eq('id', id).eq('user_id', userId);
  if (error) throw new Error(error.message);
}

function nextOrder(entries: LibraryEntry[], category: LibraryCategory): number {
  const inScope = entries.filter((e) => e.category === category);
  return inScope.length === 0 ? 0 : Math.max(...inScope.map((e) => e.order)) + 1;
}

/** Saves a snapshot of `project` as a brand-new Library entry under `category`. A newly added
 * entry never starts flagged as a starter sample — that's a deliberate, separate action
 * (setStarterSample) on an entry someone's decided is genuinely ready to hand to new
 * subscribers, not the default for everyday work. `sourceSampleId`/`sourceUpdatedAt` are only
 * ever passed by seedStarterSamplesForNewAccount/importSelectedStarterSamples, below — every
 * other caller leaves them null (an entry built any other way isn't a copy of anything). */
export async function addLibraryEntry(
  project: TaxonomyProject,
  category: LibraryCategory,
  sourceSampleId: string | null = null,
  sourceUpdatedAt: string | null = null,
): Promise<LibraryEntry> {
  const entries = await listLibraryEntries();
  const entry: LibraryEntry = {
    id: crypto.randomUUID(),
    category,
    order: nextOrder(entries, category),
    project,
    updatedAt: new Date().toISOString(),
    isStarterSample: false,
    sourceSampleId,
    sourceUpdatedAt,
  };
  if (sourceSampleId !== null) {
    await upsertSeededCopy(entry);
  } else {
    await putEntry(entry);
  }
  return entry;
}

/** Used only when copying a starter sample into a subscriber's own Library
 * (seedStarterSamplesForNewAccount / importSelectedStarterSamples). James's report
 * (2026-10-14): new accounts were ending up with 2-3 copies of every starter sample. Root cause:
 * the sign-in effect that kicks off seeding could fire more than once for one login (each with a
 * slightly different signed-in-email value — see the fix in Login.tsx), and each pass's own "is
 * my Library still empty?" check could come back true before the other pass's inserts had landed
 * — a client-side check like that can reduce the race, never close it. Upserting on
 * (user_id, source_sample_id) instead of id (supabase/0006_prevent_duplicate_starter_sample_
 * copies.sql) is a real database guarantee: Postgres never treats two NULLs as equal, so ordinary
 * entries (source_sample_id always null) are untouched — only two actual copies of the same
 * sample for the same account can ever collide, and the second one updates the first in place
 * instead of becoming a duplicate row. */
async function upsertSeededCopy(entry: LibraryEntry): Promise<void> {
  const userId = await currentUserId();
  const { error } = await supabase.from(TABLE_NAME).upsert(
    {
      id: entry.id,
      user_id: userId,
      category: entry.category,
      entry_order: entry.order,
      project: entry.project,
      updated_at: entry.updatedAt,
      is_starter_sample: entry.isStarterSample,
      source_sample_id: entry.sourceSampleId,
    },
    { onConflict: 'user_id,source_sample_id' },
  );
  if (error) throw new Error(error.message);
}

/** Overwrites an existing entry's saved taxonomy content (category/order untouched). */
export async function updateLibraryEntryProject(id: string, project: TaxonomyProject): Promise<void> {
  const entries = await listLibraryEntries();
  const existing = entries.find((e) => e.id === id);
  if (!existing) throw new Error('This Library entry no longer exists.');
  await putEntry({ ...existing, project, updatedAt: new Date().toISOString() });
}

/** Renames an entry — patches the stored project's own title, so it stays the single
 * source of truth for what's shown both in the Library and if the taxonomy is reopened. */
export async function renameLibraryEntry(id: string, title: string): Promise<void> {
  const entries = await listLibraryEntries();
  const existing = entries.find((e) => e.id === id);
  if (!existing) throw new Error('This Library entry no longer exists.');
  await putEntry({ ...existing, project: { ...existing.project, title }, updatedAt: new Date().toISOString() });
}

/** Sets the full ordered id list for one category — covers both a plain reorder within that
 * category and a move in from a different one in the same call (every id passed here ends up
 * in `category`, at its position in the array). */
export async function setLibraryCategoryOrder(category: LibraryCategory, orderedIds: string[]): Promise<void> {
  const userId = await currentUserId();
  const entries = await listLibraryEntries();
  const rows = orderedIds
    .map((id, index) => {
      const existing = entries.find((e) => e.id === id);
      if (!existing) return null;
      return {
        id,
        user_id: userId,
        category,
        entry_order: index,
        project: existing.project,
        updated_at: existing.updatedAt,
        is_starter_sample: existing.isStarterSample,
        source_sample_id: existing.sourceSampleId,
      };
    })
    .filter((r): r is NonNullable<typeof r> => r !== null);
  if (rows.length === 0) return;
  const { error } = await supabase.from(TABLE_NAME).upsert(rows);
  if (error) throw new Error(error.message);
}

// One-time migration off this browser's old, pre-cloud IndexedDB storage — the exact shape
// library.ts used before per-account cloud storage existed. Read-only: never written back to,
// and never deleted, so it stays a safety net regardless of how the cloud migration goes.
const LEGACY_DB_NAME = 'taxonomy-builder-library';
const LEGACY_STORE_NAME = 'entries';

function openLegacyDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(LEGACY_DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(LEGACY_STORE_NAME)) {
        db.createObjectStore(LEGACY_STORE_NAME, { keyPath: 'id' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function readLegacyEntries(): Promise<LibraryEntry[]> {
  try {
    const db = await openLegacyDb();
    return await new Promise<LibraryEntry[]>((resolve, reject) => {
      const tx = db.transaction(LEGACY_STORE_NAME, 'readonly');
      const req = tx.objectStore(LEGACY_STORE_NAME).getAll();
      req.onsuccess = () => resolve(req.result as LibraryEntry[]);
      req.onerror = () => reject(req.error);
    });
  } catch {
    // No legacy IndexedDB at all (a browser/profile that never had the old Library) — nothing
    // to migrate, not an error.
    return [];
  }
}

// James's report (caught before he tried it, not after): this browser's old local IndexedDB
// Library belongs to whichever account happened to be using this browser before cloud storage
// existed — it isn't scoped to any one account. Gating migrateLegacyLocalLibrary purely on "is
// THIS account's cloud Library empty" meant a second, different account signing into the SAME
// browser (e.g. testing a brand-new subscriber signup right here) would also see an empty cloud
// Library and walk off with a copy of the FIRST account's entire old local Library — not the
// curated starter samples, someone else's real, possibly private, taxonomies. A plain
// localStorage flag makes the offer happen at most once per browser, ever, regardless of which
// account is signed in when it fires — exactly matching what "this browser's local data" can
// actually mean once more than one account might use it.
const LEGACY_MIGRATION_DONE_KEY = 'taxonomy-builder-legacy-library-migration-done';

/** Brings this browser's old local Library across to the signed-in user's cloud account —
 * called once on startup (App.tsx), before the first `listLibraryEntries()`. Only acts the FIRST
 * time it's ever run on this browser (see LEGACY_MIGRATION_DONE_KEY above) — and even then, only
 * when the cloud Library is genuinely empty AND this browser has local entries to offer. Returns
 * how many entries were migrated, or 0. */
export async function migrateLegacyLocalLibrary(): Promise<number> {
  if (localStorage.getItem(LEGACY_MIGRATION_DONE_KEY) === '1') return 0;
  const cloud = await listLibraryEntries();
  if (cloud.length > 0) {
    localStorage.setItem(LEGACY_MIGRATION_DONE_KEY, '1');
    return 0;
  }
  const local = await readLegacyEntries();
  localStorage.setItem(LEGACY_MIGRATION_DONE_KEY, '1');
  if (local.length === 0) return 0;
  for (const entry of local) {
    await addLibraryEntry(migrateProjectData(entry.project), entry.category);
  }
  return local.length;
}

/** James's ask: every new subscriber's own Library starts with a curated set of sample
 * taxonomies, for training purposes — copied in the first time they sign in. Reads every entry
 * flagged `isStarterSample` across every account (0003's second select policy is what makes that
 * readable at all for a brand-new account that owns nothing yet), and copies each one into the
 * CURRENT user's own Library as an ordinary, fully-owned entry (fresh id, isStarterSample reset
 * to false — a subscriber's own copy is theirs to edit or delete freely, not a live link back to
 * the original). Called on every app startup (App.tsx), after migrateLegacyLocalLibrary — only
 * acts when the cloud Library is still empty at that point, so an existing subscriber (or one
 * who just had their old local Library brought across) is never seeded on top of what they
 * already have. Returns how many entries were seeded, or 0.
 *
 * James's report (2026-10-14): a brand-new account's Library sidebar sat empty with nothing on
 * screen saying why, for however long this sequential round-trip-per-sample loop took — he
 * assumed nothing was happening and refreshed the browser, which only "worked" because the
 * first attempt had quietly carried on far enough in the background for the Library to no
 * longer be empty by the time the reload checked it again. `onProgress`, when given, is called
 * after every sample is processed (whether or not it actually added anything) — same shape as
 * `importSelectedStarterSamples`' own, already-solved version of this exact problem. */
export async function seedStarterSamplesForNewAccount(
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const cloud = await listLibraryEntries();
  if (cloud.length > 0) return 0;
  const samples = await listAllStarterSamples();
  for (let i = 0; i < samples.length; i++) {
    await addLibraryEntry(
      migrateProjectData(samples[i].project),
      samples[i].category,
      samples[i].id,
      samples[i].updatedAt,
    );
    onProgress?.(i + 1, samples.length);
  }
  return samples.length;
}

async function listAllStarterSamples(): Promise<LibraryEntry[]> {
  const { data, error } = await supabase.from(TABLE_NAME).select('*').eq('is_starter_sample', true);
  if (error) throw new Error(error.message);
  return (data as LibraryRow[]).map(rowToEntry);
}

/** James's ask: "Refresh Library" — after the initial seeding above (a one-time copy at first
 * sign-in, not a live sync — see seedStarterSamplesForNewAccount's own comment), a subscriber can
 * check for starter samples marked SINCE then. A sample counts as already-had the moment ANY of
 * the signed-in user's own entries carries its id as their sourceSampleId — including one they've
 * since edited beyond recognition, but deliberately not one they've deleted outright (a deleted
 * copy is treated as "never had it," so it can be offered again; James can always re-star it if
 * that's not what someone wants). */
export async function listNewStarterSamples(): Promise<LibraryEntry[]> {
  const [mine, samples] = await Promise.all([listLibraryEntries(), listAllStarterSamples()]);
  const alreadyHave = new Set(mine.map((e) => e.sourceSampleId).filter((id): id is string => id !== null));
  // James's report (2026-12-03): the supervisor account owns the starter-sample originals
  // themselves (sourceSampleId null -- they were never copied FROM anything), so the check above
  // alone never excludes them, and every one of his own samples showed up as "new" to him. A
  // sample whose id is already one of the signed-in user's own entries' ids obviously can't be
  // "new" either, regardless of whether it's a copy or the original itself.
  const myIds = new Set(mine.map((e) => e.id));
  return samples.filter((s) => !myIds.has(s.id) && !alreadyHave.has(s.id));
}

/** Copies the chosen subset of `listNewStarterSamples()`'s own results into the signed-in user's
 * Library, each as an ordinary, fully-owned entry (fresh id, isStarterSample reset to false, same
 * as the initial seeding). Returns how many were actually added — a sample id that's vanished (no
 * longer flagged, or deleted) since the list was fetched is silently skipped rather than failing
 * the whole batch, since the list the user ticked boxes against may be slightly stale by the time
 * they click Import. Each entry is still a separate sequential network round trip, so with two
 * dozen-odd samples this can take a visible few seconds — James's report: with nothing on screen
 * saying so, a second click on "Add Samples" before the first run finished re-ran the whole batch
 * on top of itself, each duplicated. `onProgress`, when given, is called after every id is
 * processed (whether or not it actually added anything) — the caller's own busy state, not this
 * function, is what should actually stop a second click from starting a second run. */
export async function importSelectedStarterSamples(
  ids: string[],
  onProgress?: (done: number, total: number) => void,
): Promise<number> {
  const samples = await listAllStarterSamples();
  const byId = new Map(samples.map((s) => [s.id, s]));
  let added = 0;
  for (let i = 0; i < ids.length; i++) {
    const sample = byId.get(ids[i]);
    if (sample) {
      await addLibraryEntry(migrateProjectData(sample.project), sample.category, sample.id, sample.updatedAt);
      added++;
    }
    onProgress?.(i + 1, ids.length);
  }
  return added;
}

/** Stage E part 2 (James's ask): the already-held counterpart to listNewStarterSamples -- every
 * one of the signed-in user's own entries that's a copy of a starter sample James has since
 * edited (the sample's current updatedAt is later than the one recorded when this copy was made
 * — supabase/0015). A copy whose source has since been un-starred or deleted is skipped (nothing
 * to compare against, same "never had it" treatment listNewStarterSamples gives a deleted copy),
 * as is a copy made before 0015 shipped and never backfilled (sourceUpdatedAt still null) — safer
 * to miss a genuine update than to flag every old copy as "updated" the moment this ships. */
export async function listStarterSampleUpdates(): Promise<{ sample: LibraryEntry; myEntry: LibraryEntry }[]> {
  const [mine, samples] = await Promise.all([listLibraryEntries(), listAllStarterSamples()]);
  const samplesById = new Map(samples.map((s) => [s.id, s]));
  const updates: { sample: LibraryEntry; myEntry: LibraryEntry }[] = [];
  for (const entry of mine) {
    if (!entry.sourceSampleId || !entry.sourceUpdatedAt) continue;
    const sample = samplesById.get(entry.sourceSampleId);
    if (!sample) continue;
    if (sample.updatedAt > entry.sourceUpdatedAt) {
      updates.push({ sample, myEntry: entry });
    }
  }
  return updates;
}

/** Replaces `myEntryId`'s rows/settings with `sample`'s current content -- a deliberate,
 * explicitly confirmed action (James's ask: never silently overwrite a subscriber's own copy),
 * reached only via listStarterSampleUpdates' own results. Keeps the entry's own id, category,
 * order, and its own title/tableName/purpose exactly as the subscriber left them (same precedent
 * as libraryBulkReplace.ts's applyFileRowsToProject — only the content actually meant to come
 * from the new source is replaced, never the subscriber's own identifying customisation of their
 * copy) -- just the taxonomy content (rows, settings) and the sourceUpdatedAt marker itself move
 * to the sample's current version. */
export async function applyStarterSampleUpdate(myEntryId: string, sample: LibraryEntry): Promise<void> {
  const entries = await listLibraryEntries();
  const existing = entries.find((e) => e.id === myEntryId);
  if (!existing) throw new Error('This Library entry no longer exists.');
  const migratedSampleProject = migrateProjectData(sample.project);
  await putEntry({
    ...existing,
    project: {
      ...migratedSampleProject,
      title: existing.project.title,
      tableName: existing.project.tableName,
      purpose: existing.project.purpose,
    },
    sourceUpdatedAt: sample.updatedAt,
    updatedAt: new Date().toISOString(),
  });
}

/** James's ask: when a starter sample is un-starred or deleted, a subscriber who already holds a
 * copy of it should be asked whether to keep it (as an ordinary, fully independent entry from
 * here on) or remove it -- never left silently as-is with no say, and never silently deleted
 * either. "Orphaned" means this copy's sourceSampleId no longer matches any CURRENTLY active
 * starter sample -- whether that sample was deleted outright or just un-starred looks identical
 * from the copy-holder's side, and gets the same choice either way. */
export async function listOrphanedStarterCopies(): Promise<LibraryEntry[]> {
  const [mine, samples] = await Promise.all([listLibraryEntries(), listAllStarterSamples()]);
  const activeSampleIds = new Set(samples.map((s) => s.id));
  return mine.filter((e) => e.sourceSampleId !== null && !activeSampleIds.has(e.sourceSampleId));
}

/** "Keep" response to an orphaned copy (listOrphanedStarterCopies) -- severs the link to its
 * former source entirely, so it reads as an ordinary, fully independent entry from here on and is
 * never asked about again (the orphan check above only ever looks at entries that still carry a
 * sourceSampleId). "Remove" needs no counterpart function -- the existing deleteLibraryEntry
 * already does exactly that. */
export async function keepOrphanedStarterCopy(id: string): Promise<void> {
  const entries = await listLibraryEntries();
  const existing = entries.find((e) => e.id === id);
  if (!existing) throw new Error('This Library entry no longer exists.');
  await putEntry({ ...existing, sourceSampleId: null, sourceUpdatedAt: null, updatedAt: new Date().toISOString() });
}

/** Stage E part 2b (James's ask): the supervisor-facing push counterpart to
 * listStarterSampleUpdates/applyStarterSampleUpdate above -- emails every subscriber who holds a
 * copy of this starter sample that it's been updated, pointing them at "Check for New Samples"
 * (part 2a) rather than changing their copy itself. Runs entirely as a Postgres function
 * (supabase/0016, reusing the same pg_net/Vault Resend pattern as the sign-up and renewal-
 * reminder emails) restricted to the supervisor account; returns how many were actually emailed. */
export async function notifyStarterSampleUpdate(sampleId: string): Promise<number> {
  const { data, error } = await supabase.rpc('notify_starter_sample_update', { p_sample_id: sampleId });
  if (error) throw new Error(error.message);
  return data as number;
}

// Export/Import Library: James's request for a way to (a) carry his Library to a new machine —
// this account's Library now already follows them to any device (see the file-level comment
// above), but Export/Import remains useful for handing a curated subset to interested parties as
// a demo, or bundling sample files with a sale — and (b) that same "hand a subset to someone
// else" need. Both are the same underlying need: a portable file holding one or more Library
// entries, built from a user-chosen selection (LibrarySidebar.tsx), downloaded via download.ts's
// existing downloadBlob helper. Import always merges into whatever Library is already open — a
// fresh id per entry — never replacing or overwriting, matching the app's established "never
// silently overwrite" convention (see confirmAddToLibrary's own overwrite-vs-new-version prompt
// in App.tsx).
const LIBRARY_EXPORT_BUNDLE_TYPE = 'taxonomy-builder-library-export';

export interface LibraryExportBundle {
  type: typeof LIBRARY_EXPORT_BUNDLE_TYPE;
  version: 1;
  exportedAt: string;
  entries: Array<{ category: LibraryCategory; project: TaxonomyProject }>;
}

/** Builds a portable bundle from a chosen set of Library entries, ready to hand to downloadBlob. */
export function buildLibraryExportBundle(entries: LibraryEntry[]): LibraryExportBundle {
  return {
    type: LIBRARY_EXPORT_BUNDLE_TYPE,
    version: 1,
    exportedAt: new Date().toISOString(),
    entries: entries.map((e) => ({ category: e.category, project: e.project })),
  };
}

/** Parses and validates a Library export file's contents, running every entry's project through
 * the same backward-compatibility migrations a plain "Load from File" project gets — so a bundle
 * exported by an older build still imports cleanly. Throws with a user-facing message on
 * anything that doesn't look like a genuine Library export. */
export function parseLibraryExportBundle(data: unknown): LibraryExportBundle {
  if (typeof data !== 'object' || data === null) {
    throw new Error('This file does not look like a Library export.');
  }
  const bundle = data as Record<string, unknown>;
  if (bundle.type !== LIBRARY_EXPORT_BUNDLE_TYPE || !Array.isArray(bundle.entries)) {
    throw new Error('This file does not look like a Library export.');
  }
  const categoryNames: readonly string[] = LIBRARY_CATEGORIES;
  const entries = bundle.entries.map((raw, index) => {
    if (typeof raw !== 'object' || raw === null) {
      throw new Error(`Entry ${index + 1} in this file is not valid.`);
    }
    const r = raw as Record<string, unknown>;
    if (!isTaxonomyProject(r.project)) {
      throw new Error(`Entry ${index + 1} in this file does not contain a valid taxonomy.`);
    }
    const category = typeof r.category === 'string' && categoryNames.includes(r.category)
      ? (r.category as LibraryCategory)
      : 'General / Other';
    return { category, project: migrateProjectData(r.project) };
  });
  return {
    type: LIBRARY_EXPORT_BUNDLE_TYPE,
    version: 1,
    exportedAt: typeof bundle.exportedAt === 'string' ? bundle.exportedAt : new Date().toISOString(),
    entries,
  };
}

/** Adds every entry in `bundle` to the Library as a brand-new entry (fresh id, appended to its
 * category) — always merges into what's already there, never replaces or overwrites an existing
 * entry. Returns how many entries were added. */
export async function importLibraryBundle(bundle: LibraryExportBundle): Promise<number> {
  for (const { category, project } of bundle.entries) {
    await addLibraryEntry(project, category);
  }
  return bundle.entries.length;
}
