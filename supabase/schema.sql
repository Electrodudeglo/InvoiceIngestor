-- InvoiceIngestor database schema (Supabase / Postgres).
-- Run this first, then seed.sql, in the Supabase SQL editor.
-- Tables are prefixed inv_ so they can share a project with other apps.

create table public.inv_purchase_orders (
  po_number   text primary key,
  supplier    text not null,
  site        text not null,
  cost_centre text not null check (cost_centre in ('Garden','Cafe')),
  created_at  timestamptz not null default now()
);

create table public.inv_po_lines (
  id          bigint generated always as identity primary key,
  po_number   text not null references public.inv_purchase_orders(po_number) on delete cascade,
  sku         text not null,
  description text not null,
  qty         numeric(12,2) not null,
  unit_price  numeric(12,2) not null,
  unique (po_number, sku)
);

create table public.inv_goods_received (
  id           bigint generated always as identity primary key,
  po_number    text not null references public.inv_purchase_orders(po_number) on delete cascade,
  sku          text not null,
  qty_received numeric(12,2) not null,
  received_on  date not null default current_date
);
create index on public.inv_goods_received (po_number);

-- One row per uploaded invoice: where the file is, what the AI read, and what happened to it.
create table public.inv_invoices (
  id             uuid primary key default gen_random_uuid(),
  source         text not null default 'upload',
  file_name      text not null,
  mime_type      text,
  storage_path   text,            -- path in the private 'invoices' bucket
  supplier       text,
  invoice_number text,
  invoice_date   text,
  po_number      text,
  net            numeric(12,2),
  vat_rate       numeric(5,2),
  vat            numeric(12,2),
  total          numeric(12,2),
  extraction     jsonb,           -- the full JSON returned by OpenAI
  model          text,
  read_error     text,
  status         text not null default 'received'
                 check (status in ('received','read_failed','extracted','posted','review','approved_manual','fixed','rejected')),
  problems       text[] not null default '{}',
  corrections    jsonb not null default '{}',
  decision       text check (decision in ('approve','reject','query')),
  decided_at     timestamptz,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index on public.inv_invoices (created_at desc);
create index on public.inv_invoices (supplier, invoice_number);

create table public.inv_audit_log (
  id         bigint generated always as identity primary key,
  invoice_id uuid references public.inv_invoices(id) on delete cascade,
  message    text not null,
  created_at timestamptz not null default now()
);
create index on public.inv_audit_log (invoice_id);

-- Server-only access: RLS on with no policies, so only the service role key can read or write.
alter table public.inv_purchase_orders enable row level security;
alter table public.inv_po_lines        enable row level security;
alter table public.inv_goods_received  enable row level security;
alter table public.inv_invoices        enable row level security;
alter table public.inv_audit_log       enable row level security;

-- Private bucket for the original invoice files.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('invoices', 'invoices', false, 15728640, array['application/pdf','image/png','image/jpeg','image/webp'])
on conflict (id) do nothing;

-- Hand-typed fallback when the AI can't read a document (or a reviewer retypes fields).
alter table public.inv_invoices add column manual_entry jsonb;
alter table public.inv_invoices add column entered_by_hand boolean not null default false;
