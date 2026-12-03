-- One-time setup: Stage E part 2 (MASTER_BRIEFING.md §4) -- lets the app tell "my copy of a
-- starter sample is now stale" apart from "I've never had this one", by recording the source
-- sample's own updated_at at the moment each copy was made
-- (seedStarterSamplesForNewAccount / importSelectedStarterSamples, library.ts). A copy's own
-- updated_at can't be reused for this -- it changes whenever the SUBSCRIBER edits their own copy,
-- which has nothing to do with whether James has since updated the original.
--
-- Backfilled for every existing copy to the CURRENT source's updated_at, so nothing already held
-- shows up as "updated" the moment this ships -- only a genuine edit to the source AFTER this
-- runs will ever surface as one.
--
-- Run this once, in Supabase's SQL Editor. Safe to re-run (every statement is idempotent -- the
-- backfill only ever touches rows where source_updated_at is still null).

alter table public.library_entries add column if not exists source_updated_at timestamptz;

update public.library_entries copy
set source_updated_at = src.updated_at
from public.library_entries src
where copy.source_sample_id = src.id
  and copy.source_updated_at is null;
