-- Visitor engagement: email alerts (watchlist / newsletter), vendor reviews,
-- click counters, and the short-lived counts that rate-limit the public forms.
--
-- Security model (same as the CMS tables)
--   * RLS is on for every table here.
--   * The public (anon / authenticated) can't write to any of them directly.
--     The site's API routes are the only way in: they check a honeypot, form
--     timing, input and a per-IP rate limit, then insert with the service
--     role. (Granting anon INSERT would let anyone skip those checks by
--     posting straight to the REST API with the publishable key.)
--   * The only public read is approved reviews, and only their display
--     columns. Subscribers, click counters and rate counts aren't readable.

-- ---------------------------------------------------------------------------
-- subscribers: email alerts. One row per address.
-- ---------------------------------------------------------------------------
create table public.subscribers (
  id uuid primary key default gen_random_uuid(),
  email text not null unique
    check (email = lower(btrim(email)) and char_length(email) <= 254 and email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  status text not null default 'subscribed' check (status in ('subscribed', 'unsubscribed')),
  -- Which emails they get. The forms sign people up for both.
  topics text[] not null default array['price_alerts', 'deals'],
  -- Saved peptides (compound names), kept in step with the visitor's stars.
  favourites text[] not null default '{}' check (cardinality(favourites) <= 300),
  source text check (char_length(source) <= 60),
  -- Private code for the unsubscribe link and for updating the saved list.
  manage_token text not null unique
    default replace(gen_random_uuid()::text || gen_random_uuid()::text, '-', ''),
  consent_text text check (char_length(consent_text) <= 500),
  subscribed_at timestamptz not null default now(),
  unsubscribed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index subscribers_status_idx on public.subscribers (status, created_at desc);

-- ---------------------------------------------------------------------------
-- reviews: vendor service reviews. Shown only once approved in the admin.
-- ---------------------------------------------------------------------------
create table public.reviews (
  id uuid primary key default gen_random_uuid(),
  vendor_id uuid not null references public.vendors (id) on delete cascade,
  rating smallint not null check (rating between 1 and 5),
  reviewer_name text not null check (char_length(btrim(reviewer_name)) between 1 and 60),
  review_text text not null check (char_length(btrim(review_text)) between 10 and 2000),
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  moderated_at timestamptz,
  moderated_by uuid references auth.users (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index reviews_status_idx on public.reviews (status, created_at desc);
create index reviews_vendor_idx on public.reviews (vendor_id);

-- ---------------------------------------------------------------------------
-- click_counts: one counter per day, peptide and vendor. Who clicked isn't stored.
-- ---------------------------------------------------------------------------
create table public.click_counts (
  day date not null,
  peptide text not null check (char_length(peptide) between 1 and 160),
  vendor text not null check (char_length(vendor) between 1 and 120),
  clicks integer not null default 0 check (clicks >= 0),
  primary key (day, peptide, vendor)
);
create index click_counts_vendor_idx on public.click_counts (vendor, day);

-- Adds one click (atomic). Called by /api/track-click with the service role.
create or replace function public.count_click(p_peptide text, p_vendor text)
returns void
language sql
set search_path = ''
as $$
  insert into public.click_counts (day, peptide, vendor, clicks)
  values ((now() at time zone 'utc')::date, p_peptide, p_vendor, 1)
  on conflict (day, peptide, vendor) do update set clicks = public.click_counts.clicks + 1;
$$;

-- Totals since a day, for the "popular" badges (/api/get-clicks) and the admin.
create or replace function public.click_totals(p_since date)
returns table (peptide text, vendor text, clicks bigint)
language sql
stable
set search_path = ''
as $$
  select c.peptide, c.vendor, sum(c.clicks)::bigint
  from public.click_counts c
  where c.day >= p_since
  group by c.peptide, c.vendor;
$$;

-- ---------------------------------------------------------------------------
-- public_rate_events: recent form submissions per hashed IP / email.
-- Rows older than an hour are deleted on the next submission (see the
-- privacy page: "the count expires").
-- ---------------------------------------------------------------------------
create table public.public_rate_events (
  id bigint generated always as identity primary key,
  at timestamptz not null default now(),
  kind text not null check (kind in ('subscribe', 'watchlist', 'review', 'unsubscribe')),
  key text not null
);
create index public_rate_events_key_idx on public.public_rate_events (kind, key, at desc);
create index public_rate_events_at_idx on public.public_rate_events (at);

-- Checks and records one submission against each limit, in one round trip.
-- p_keys are hashed (IP or email) keys, p_max the hourly limit for each.
-- Returns false, recording nothing, when any limit is used up.
create or replace function public.rate_allow(p_kind text, p_keys text[], p_max int[])
returns boolean
language plpgsql
set search_path = ''
as $$
declare
  i int;
begin
  delete from public.public_rate_events where at < now() - interval '1 hour';
  for i in 1 .. coalesce(array_length(p_keys, 1), 0) loop
    -- Two submissions at once from the same IP/email wait for each other.
    perform pg_advisory_xact_lock(hashtextextended(p_kind || ':' || p_keys[i], 0));
    if (select count(*) from public.public_rate_events e
        where e.kind = p_kind and e.key = p_keys[i] and e.at >= now() - interval '1 hour') >= p_max[i] then
      return false;
    end if;
  end loop;
  insert into public.public_rate_events (kind, key) select p_kind, k from unnest(p_keys) as k;
  return true;
end;
$$;

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
create trigger subscribers_set_updated_at before update on public.subscribers
  for each row execute function public.cms_set_updated_at();
create trigger reviews_set_updated_at before update on public.reviews
  for each row execute function public.cms_set_updated_at();

-- ---------------------------------------------------------------------------
-- Row level security and grants
-- ---------------------------------------------------------------------------
alter table public.subscribers        enable row level security;
alter table public.reviews            enable row level security;
alter table public.click_counts       enable row level security;
alter table public.public_rate_events enable row level security;

revoke all on public.subscribers, public.reviews, public.click_counts, public.public_rate_events
  from anon, authenticated;

-- Approved reviews: display columns only (not who moderated them).
grant select (id, vendor_id, rating, reviewer_name, review_text, status, created_at)
  on public.reviews to anon, authenticated;
create policy "public read approved reviews" on public.reviews
  for select to anon, authenticated
  using (status = 'approved'
         and exists (select 1 from public.vendors v where v.id = vendor_id and v.visible));

-- The click and rate-limit functions are for the server only.
revoke execute on function public.count_click(text, text) from public, anon, authenticated;
revoke execute on function public.click_totals(date) from public, anon, authenticated;
grant execute on function public.count_click(text, text) to service_role;
grant execute on function public.click_totals(date) to service_role;
revoke execute on function public.rate_allow(text, text[], int[]) from public, anon, authenticated;
grant execute on function public.rate_allow(text, text[], int[]) to service_role;

-- Let the REST API see the new tables and functions straight away.
notify pgrst, 'reload schema';
