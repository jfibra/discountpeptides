-- Discount Peptides CMS: content tables, admin access, audit log.
--
-- Security model
--   * Public (anon / authenticated) roles may only SELECT rows that are visible.
--   * No role except service_role may INSERT / UPDATE / DELETE. The site writes
--     only from admin server actions, which verify the admin and use the
--     service-role key on the server.
--   * admins, audit_log and auth_attempts are not readable by the public at all.

-- ---------------------------------------------------------------------------
-- helpers
-- ---------------------------------------------------------------------------
create or replace function public.cms_set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- admins: who may use the admin. Rows are created by the invite flow.
-- ---------------------------------------------------------------------------
create table public.admins (
  user_id     uuid primary key references auth.users (id) on delete cascade,
  email       text not null,
  role        text not null check (role in ('owner', 'editor')),
  invited_by  uuid references auth.users (id) on delete set null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- categories (catalog filter categories)
-- ---------------------------------------------------------------------------
create table public.categories (
  id          uuid primary key default gen_random_uuid(),
  name        text not null unique check (char_length(name) between 1 and 120),
  slug        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  description text,
  sort_order  integer not null default 0,
  visible     boolean not null default true,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- compounds
-- slug must equal the site's compoundSlug(name): the price list finds a
-- compound page's rows by that rule.
-- ---------------------------------------------------------------------------
create table public.compounds (
  id                 uuid primary key default gen_random_uuid(),
  name               text not null unique check (char_length(name) between 1 and 160),
  slug               text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  category_id        uuid references public.categories (id) on delete set null,
  formats            text[] not null default '{}',
  description        text,
  phd_slug           text check (phd_slug is null or phd_slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  verification_notes text,
  is_excluded        boolean not null default false, -- listed under "excluded from comparison"
  visible            boolean not null default true,
  sort_order         integer not null default 0,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index compounds_category_idx on public.compounds (category_id);

-- Notes shown under one compound + format + size on the price list.
create table public.size_notes (
  id          uuid primary key default gen_random_uuid(),
  compound_id uuid not null references public.compounds (id) on delete cascade,
  format      text not null check (char_length(format) between 1 and 40),
  size_label  text not null check (char_length(size_label) between 1 and 120),
  notes       text not null check (char_length(notes) between 1 and 2000),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (compound_id, format, size_label)
);

-- ---------------------------------------------------------------------------
-- vendors
-- ---------------------------------------------------------------------------
create table public.vendors (
  id                          uuid primary key default gen_random_uuid(),
  name                        text not null unique check (char_length(name) between 1 and 120),
  slug                        text not null unique check (slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$'),
  visible                     boolean not null default true,
  sort_order                  integer not null default 0,
  site_url                    text,
  logo_url                    text,
  -- affiliate & code
  affiliate_status            text not null default 'not_applied'
                                check (affiliate_status in ('approved', 'not_applied', 'pending', 'no_program', 'declined')),
  tracking_type               text check (tracking_type in ('link', 'link_plus_code')),
  affiliate_link_base         text,
  affiliate_link_style        text check (affiliate_link_style in ('base')),
  affiliate_path_suffix       text,
  partner_label               text,
  promo_code                  text,
  code_discount_pct           numeric(5, 2) check (code_discount_pct is null or (code_discount_pct > 0 and code_discount_pct < 100)),
  code_disclosure             text, -- the commission line shown with the code
  allow_sales                 boolean not null default false, -- confirmed tracking + commission on sale orders
  -- shipping & payment
  currency                    text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  ships_to                    text,
  ships_to_label              text,
  shipping_info               text,
  payment_methods             text[],
  payment_note                text,
  shipping_payment_researched date,
  extra_links                 jsonb not null default '[]'::jsonb check (jsonb_typeof(extra_links) = 'array'),
  -- origin & COA audit
  origin                      text not null default 'pending' check (origin in ('us', 'cn_us', 'cn', 'eu', 'pending')),
  coa_status                  text not null default 'pending' check (coa_status in ('verified', 'listed', 'vendor', 'on_request', 'pending')),
  coa_labs                    text[] not null default '{}',
  purity_min                  numeric(5, 2) check (purity_min is null or (purity_min >= 0 and purity_min <= 100)),
  purity_max                  numeric(5, 2) check (purity_max is null or (purity_max >= 0 and purity_max <= 100)),
  purity_basis                text check (purity_basis in ('range', 'avg', 'floor')),
  coa_count                   integer check (coa_count is null or coa_count >= 0),
  coa_count_label             text,
  audit_notes                 text,
  -- vendor_config keys the columns above don't model, kept verbatim
  config_extra                jsonb not null default '{}'::jsonb check (jsonb_typeof(config_extra) = 'object'),
  created_at                  timestamptz not null default now(),
  updated_at                  timestamptz not null default now(),
  check (purity_min is null or purity_max is null or purity_max >= purity_min)
);

-- ---------------------------------------------------------------------------
-- offers: one vendor's price for one compound + format + size
-- ---------------------------------------------------------------------------
create table public.offers (
  id               uuid primary key default gen_random_uuid(),
  compound_id      uuid not null references public.compounds (id) on delete cascade,
  vendor_id        uuid not null references public.vendors (id) on delete cascade,
  format           text not null check (char_length(format) between 1 and 40),
  size_label       text not null check (char_length(size_label) between 1 and 120),
  amount_mg        numeric(12, 4) check (amount_mg is null or amount_mg > 0),
  price            numeric(12, 2) not null check (price > 0),
  compare_at_price numeric(12, 2) check (compare_at_price is null or compare_at_price > price),
  currency         text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  product_url      text,
  promo_code       text, -- overrides the vendor's code for this offer only
  no_code          boolean not null default false, -- the vendor's code does not apply
  is_live          boolean not null default false, -- confirmed by the daily price check
  last_checked_at  timestamptz,
  last_check_error text,
  visible          boolean not null default true,
  sort_order       integer not null default 0,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),
  unique (compound_id, vendor_id, format, size_label)
);
create index offers_compound_idx on public.offers (compound_id);
create index offers_vendor_idx on public.offers (vendor_id);
create index offers_checked_idx on public.offers (last_checked_at);

-- ---------------------------------------------------------------------------
-- vendor sales banners
-- ---------------------------------------------------------------------------
create table public.sales_banners (
  id                     uuid primary key default gen_random_uuid(),
  vendor_id              uuid not null references public.vendors (id) on delete cascade,
  gives                  text not null check (char_length(gives) between 1 and 2000),
  code                   text,
  combines_with_our_code boolean,
  exclusions             text,
  starts_at              timestamptz,
  ends_at                timestamptz,
  source                 text,
  verified_on            date,
  visible                boolean not null default true,
  sort_order             integer not null default 0,
  created_at             timestamptz not null default now(),
  updated_at             timestamptz not null default now(),
  check (starts_at is null or ends_at is null or ends_at > starts_at)
);
create index sales_banners_vendor_idx on public.sales_banners (vendor_id);

-- ---------------------------------------------------------------------------
-- site copy blocks (hero, strips, disclaimers, contact, about, privacy, ...)
-- ---------------------------------------------------------------------------
create table public.site_copy (
  key         text primary key check (key ~ '^[a-z0-9]+([._-][a-z0-9]+)*$'),
  label       text not null,
  page        text not null,
  format      text not null default 'html' check (format in ('html', 'text', 'json')),
  content     text not null,
  enabled     boolean not null default true, -- false = show the built-in template text
  sort_order  integer not null default 0,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- SEO per page
-- ---------------------------------------------------------------------------
create table public.seo_pages (
  id             uuid primary key default gen_random_uuid(),
  path           text not null unique check (path ~ '^/[A-Za-z0-9._~/-]*$'),
  title          text,
  description    text,
  og_title       text,
  og_description text,
  og_image       text,
  canonical      text,
  noindex        boolean not null default false,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- redirects
-- ---------------------------------------------------------------------------
create table public.redirects (
  id          uuid primary key default gen_random_uuid(),
  source_path text not null unique check (source_path ~ '^/[A-Za-z0-9._~/%-]*$'),
  destination text not null check (destination ~ '^(/|https?://)'),
  status_code integer not null default 308 check (status_code in (301, 302, 307, 308)),
  enabled     boolean not null default true,
  note        text,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  check (destination <> source_path)
);

-- ---------------------------------------------------------------------------
-- audit log (who / what / before / after) and login rate limiting
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  at          timestamptz not null default now(),
  actor_id    uuid,
  actor_email text,
  action      text not null,
  entity      text not null,
  entity_id   text,
  summary     text,
  before      jsonb,
  after       jsonb
);
create index audit_log_at_idx on public.audit_log (at desc);
create index audit_log_entity_idx on public.audit_log (entity, entity_id);

create table public.auth_attempts (
  id      bigint generated always as identity primary key,
  at      timestamptz not null default now(),
  kind    text not null check (kind in ('login', 'reset', 'mfa')),
  key     text not null, -- sha256 of the email or IP, never the raw value
  success boolean not null default false
);
create index auth_attempts_key_idx on public.auth_attempts (key, at desc);

-- ---------------------------------------------------------------------------
-- updated_at triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['categories', 'compounds', 'size_notes', 'vendors', 'offers',
                           'sales_banners', 'site_copy', 'seo_pages', 'redirects']
  loop
    execute format('create trigger %I before update on public.%I for each row execute function public.cms_set_updated_at()',
                   t || '_set_updated_at', t);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.admins        enable row level security;
alter table public.categories    enable row level security;
alter table public.compounds     enable row level security;
alter table public.size_notes    enable row level security;
alter table public.vendors       enable row level security;
alter table public.offers        enable row level security;
alter table public.sales_banners enable row level security;
alter table public.site_copy     enable row level security;
alter table public.seo_pages     enable row level security;
alter table public.redirects     enable row level security;
alter table public.audit_log     enable row level security;
alter table public.auth_attempts enable row level security;

-- Writes: nobody but service_role (which bypasses RLS).
revoke insert, update, delete, truncate, references, trigger
  on public.categories, public.compounds, public.size_notes, public.vendors, public.offers,
     public.sales_banners, public.site_copy, public.seo_pages, public.redirects
  from anon, authenticated;
revoke all on public.admins, public.audit_log, public.auth_attempts from anon, authenticated;
grant select
  on public.categories, public.compounds, public.size_notes, public.vendors, public.offers,
     public.sales_banners, public.site_copy, public.seo_pages, public.redirects
  to anon, authenticated;

-- Reads: visible rows only.
create policy "public read visible categories" on public.categories
  for select to anon, authenticated using (visible);

create policy "public read visible compounds" on public.compounds
  for select to anon, authenticated using (visible);

create policy "public read notes of visible compounds" on public.size_notes
  for select to anon, authenticated
  using (exists (select 1 from public.compounds c where c.id = compound_id and c.visible));

create policy "public read visible vendors" on public.vendors
  for select to anon, authenticated using (visible);

create policy "public read visible offers" on public.offers
  for select to anon, authenticated
  using (
    visible
    and exists (select 1 from public.compounds c where c.id = compound_id and c.visible)
    and exists (select 1 from public.vendors v where v.id = vendor_id and v.visible)
  );

create policy "public read visible sales banners" on public.sales_banners
  for select to anon, authenticated
  using (visible and exists (select 1 from public.vendors v where v.id = vendor_id and v.visible));

create policy "public read enabled copy" on public.site_copy
  for select to anon, authenticated using (enabled);

create policy "public read seo" on public.seo_pages
  for select to anon, authenticated using (true);

create policy "public read enabled redirects" on public.redirects
  for select to anon, authenticated using (enabled);

-- admins, audit_log, auth_attempts: RLS on, no policies => service_role only.

-- ---------------------------------------------------------------------------
-- Storage: public-read bucket for logos and images; writes are service_role only
-- (no INSERT/UPDATE/DELETE policies on storage.objects for this bucket).
-- ---------------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('media', 'media', true, 5242880,
        array['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'image/avif'])
on conflict (id) do nothing;
