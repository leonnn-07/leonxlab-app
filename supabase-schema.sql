-- LeonXLab Supabase PostgreSQL schema
-- Paste this entire file into Supabase SQL Editor, then click Run.
-- This creates the persistent database schema. Keep the Supabase service-role/database URL server-side.

create extension if not exists pgcrypto;

create table if not exists public.users (
  id text primary key,
  email text not null unique,
  phone text unique,
  password_hash text not null,
  role text not null default 'admin',
  name text not null,
  created_at timestamptz not null default now()
);

create table if not exists public.customers (
  id text primary key,
  name text not null,
  email text not null unique,
  phone text,
  company text,
  status text not null default 'active',
  created_at timestamptz not null default now()
);

create table if not exists public.products (
  id text primary key,
  slug text not null unique,
  name text not null,
  description text not null,
  category text not null,
  platform text not null,
  version text not null,
  price numeric(14,2) not null,
  currency text not null default 'IDR',
  status text not null default 'published',
  features jsonb not null default '[]'::jsonb,
  screenshots jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.product_versions (
  id text primary key,
  product_id text not null references public.products(id),
  version text not null,
  release_date timestamptz not null,
  changelog text,
  download_url text,
  checksum text,
  minimum_os text,
  created_at timestamptz not null default now()
);

create table if not exists public.license_types (
  id text primary key,
  product_id text not null references public.products(id),
  name text not null,
  slug text not null,
  duration_days integer,
  price numeric(14,2) not null,
  currency text not null default 'IDR',
  max_activations integer not null,
  features jsonb not null default '[]'::jsonb,
  environment text not null default 'production',
  created_at timestamptz not null default now()
);

create table if not exists public.licenses (
  id text primary key,
  product_id text not null references public.products(id),
  customer_id text references public.customers(id),
  compact_code text unique,
  reference_code text not null unique,
  license_id text not null unique,
  title text,
  organizer text,
  year integer,
  license_type text not null,
  environment text not null,
  issued_at timestamptz not null,
  operating_date timestamptz not null,
  expires_at timestamptz,
  status text not null default 'active',
  max_activations integer not null,
  features jsonb not null default '[]'::jsonb,
  offline_license_code text,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.license_activations (
  id text primary key,
  license_id text not null references public.licenses(id),
  app_id text,
  activated_at timestamptz not null default now(),
  metadata jsonb
);

create table if not exists public.orders (
  id text primary key,
  customer_id text not null references public.customers(id),
  product_id text not null references public.products(id),
  status text not null default 'PENDING',
  total numeric(14,2) not null,
  currency text not null default 'IDR',
  dx3_code text unique,
  expires_at timestamptz,
  wa_number text,
  title text,
  organizer text,
  proof_url text,
  proof_submitted_at timestamptz,
  year integer,
  license_code text,
  license_type text,
  license_expires_at timestamptz,
  payment_amount numeric(14,2),
  payment_expires_at timestamptz,
  payment_matched_at timestamptz,
  payment_transaction_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.order_items (
  id text primary key,
  order_id text not null references public.orders(id) on delete cascade,
  product_id text not null references public.products(id),
  license_type text not null,
  quantity integer not null default 1,
  unit_price numeric(14,2) not null,
  created_at timestamptz not null default now()
);

create table if not exists public.payments (
  id text primary key,
  order_id text not null references public.orders(id) on delete cascade,
  provider text not null,
  status text not null default 'PENDING',
  amount numeric(14,2) not null,
  currency text not null default 'IDR',
  qr_code text,
  metadata jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.invoices (
  id text primary key,
  order_id text not null references public.orders(id),
  customer_id text not null references public.customers(id),
  amount numeric(14,2) not null,
  currency text not null default 'IDR',
  status text not null default 'draft',
  issued_at timestamptz not null default now(),
  pdf_url text
);

create table if not exists public.coupons (
  id text primary key,
  code text not null unique,
  description text,
  discount_percent numeric(5,2),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table if not exists public.audit_logs (
  id text primary key,
  actor text not null,
  action text not null,
  entity text not null,
  entity_id text,
  timestamp timestamptz not null default now(),
  metadata jsonb
);

create table if not exists public.support_tickets (
  id text primary key,
  customer_id text references public.customers(id),
  subject text not null,
  status text not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.payment_integration_settings (
  id integer primary key check (id = 1),
  merchant_id text,
  bearer_token text,
  refresh_cookie text,
  browser_id text,
  amount_scale integer not null default 100,
  updated_at timestamptz not null default now()
);

create index if not exists idx_users_email on public.users(email);
create index if not exists idx_customers_email on public.customers(email);
create index if not exists idx_products_slug on public.products(slug);
create index if not exists idx_products_status on public.products(status);
create index if not exists idx_licenses_reference on public.licenses(reference_code);
create index if not exists idx_licenses_license_id on public.licenses(license_id);
create index if not exists idx_licenses_product_id on public.licenses(product_id);
create index if not exists idx_licenses_customer_id on public.licenses(customer_id);
create index if not exists idx_licenses_expires_at on public.licenses(expires_at);
create index if not exists idx_orders_status on public.orders(status);
create index if not exists idx_orders_customer_id on public.orders(customer_id);
create index if not exists idx_orders_wa_number on public.orders(wa_number);
create index if not exists idx_orders_payment_status on public.orders(status, payment_expires_at);
create index if not exists idx_payments_order_id on public.payments(order_id);
create index if not exists idx_audit_logs_entity on public.audit_logs(entity, entity_id);
create index if not exists idx_audit_logs_actor on public.audit_logs(actor);

-- Keep API access private. The Node API should use the Supabase database connection
-- or service role, not direct browser access to these tables.
alter table public.users enable row level security;
alter table public.customers enable row level security;
alter table public.products enable row level security;
alter table public.product_versions enable row level security;
alter table public.license_types enable row level security;
alter table public.licenses enable row level security;
alter table public.license_activations enable row level security;
alter table public.orders enable row level security;
alter table public.order_items enable row level security;
alter table public.payments enable row level security;
alter table public.invoices enable row level security;
alter table public.coupons enable row level security;
alter table public.audit_logs enable row level security;
alter table public.support_tickets enable row level security;
alter table public.payment_integration_settings enable row level security;
