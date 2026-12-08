-- Core schema. Target PostgreSQL 18. Run as the owner role (erp_owner).
-- Runtime roles: erp_app (business requests, one tenant at a time), erp_auth (sign-in and sign-up only),
-- erp_admin (platform admin service). None of them owns tables or has BYPASSRLS.

do $$ begin
  if not exists (select 1 from pg_roles where rolname = 'erp_app') then
    create role erp_app login nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'erp_auth') then
    create role erp_auth login nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
  if not exists (select 1 from pg_roles where rolname = 'erp_admin') then
    create role erp_admin login nosuperuser nocreatedb nocreaterole nobypassrls;
  end if;
end $$;

create schema if not exists app;

do $$ begin
  if to_regprocedure('uuidv7()') is null then
    create function public.uuidv7() returns uuid language sql volatile as 'select gen_random_uuid()';
  end if;
end $$;

create function app.tenant_id() returns uuid language sql stable
as $$ select nullif(current_setting('app.tenant_id', true), '')::uuid $$;

create domain app.money as numeric(18,4);
create domain app.rate  as numeric(21,9);
create domain app.qty   as numeric(18,6);

-- ============ platform ============
create table tenant (
  id uuid primary key default uuidv7(),
  slug text not null unique,
  name text not null,
  status text not null default 'active' check (status in ('active','suspended','closing','closed')),
  modules text[] not null default '{}',
  limits jsonb not null default '{}',
  timezone text not null default 'Asia/Kolkata',
  created_at timestamptz not null default now()
);

create table app_user (
  id uuid primary key default uuidv7(),
  email text not null unique,
  name text not null,
  status text not null default 'active' check (status in ('active','disabled')),
  created_at timestamptz not null default now()
);

-- ============ access ============
create table membership (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  user_id uuid not null references app_user,
  status text not null default 'invited' check (status in ('invited','active','disabled')),
  primary key (tenant_id, id),
  unique (tenant_id, user_id)
);

create table role (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  is_system boolean not null default false,
  primary key (tenant_id, id),
  unique (tenant_id, name)
);

create table role_permission (
  tenant_id uuid not null,
  role_id uuid not null,
  permission text not null,
  effect text not null default 'allow' check (effect in ('allow','deny')),
  primary key (tenant_id, role_id, permission),
  foreign key (tenant_id, role_id) references role (tenant_id, id) on delete cascade
);

create table membership_role (
  tenant_id uuid not null,
  membership_id uuid not null,
  role_id uuid not null,
  expires_at timestamptz,
  primary key (tenant_id, membership_id, role_id),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id) on delete cascade,
  foreign key (tenant_id, role_id) references role (tenant_id, id) on delete cascade
);

create table data_scope (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  membership_id uuid not null,
  dimension text not null check (dimension in ('company','branch','warehouse','price_list','party_group','owner','team')),
  value_id uuid,
  primary key (tenant_id, id),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id) on delete cascade
);

create table field_policy (
  tenant_id uuid not null,
  role_id uuid not null,
  field text not null,
  mode text not null check (mode in ('hidden','masked','readonly')),
  primary key (tenant_id, role_id, field),
  foreign key (tenant_id, role_id) references role (tenant_id, id) on delete cascade
);

create table approval_limit (
  tenant_id uuid not null,
  role_id uuid not null,
  resource text not null,
  max_amount app.money,
  max_discount_pct numeric(6,3),
  primary key (tenant_id, role_id, resource),
  foreign key (tenant_id, role_id) references role (tenant_id, id) on delete cascade
);

create table record_share (
  tenant_id uuid not null,
  record_type text not null,
  record_id uuid not null,
  membership_id uuid not null,
  access text not null check (access in ('read','write')),
  expires_at timestamptz,
  primary key (tenant_id, record_type, record_id, membership_id),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id) on delete cascade
);

create table sod_rule (
  tenant_id uuid not null references tenant,
  first_permission text not null,
  second_permission text not null,
  mode text not null default 'block' check (mode in ('block','warn')),
  primary key (tenant_id, first_permission, second_permission)
);

create table api_key (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  membership_id uuid not null,
  name text not null,
  prefix text not null,
  secret_hash bytea not null,
  scopes text[] not null default '{}',
  expires_at timestamptz,
  revoked_at timestamptz,
  primary key (tenant_id, id),
  unique (prefix),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id) on delete cascade
);

-- ============ organisation ============
create table company (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  country char(2) not null,
  currency char(3) not null,
  tax_id text,
  parent_id uuid,
  settings jsonb not null default '{}',
  primary key (tenant_id, id),
  unique (tenant_id, name),
  foreign key (tenant_id, parent_id) references company (tenant_id, id)
);

create table branch (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  name text not null,
  tax_registration text,
  state_code text,
  primary key (tenant_id, id),
  foreign key (tenant_id, company_id) references company (tenant_id, id)
);

create table fiscal_year (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  label text not null,
  starts_on date not null,
  ends_on date not null check (ends_on > starts_on),
  locked_until date,
  primary key (tenant_id, id),
  unique (tenant_id, company_id, label),
  foreign key (tenant_id, company_id) references company (tenant_id, id)
);

create table number_series (
  tenant_id uuid not null,
  company_id uuid not null,
  key text not null,
  fiscal_label text not null,
  prefix text not null,
  digits int not null default 5 check (digits between 1 and 10),
  next_value bigint not null default 1,
  primary key (tenant_id, company_id, key, fiscal_label),
  foreign key (tenant_id, company_id) references company (tenant_id, id)
);

-- Row lock held until commit, so a rolled back document never leaves a gap.
create function app.next_number(p_company uuid, p_key text, p_fy text) returns text
language plpgsql as $$
declare r record;
begin
  update number_series set next_value = next_value + 1
   where tenant_id = app.tenant_id() and company_id = p_company and key = p_key and fiscal_label = p_fy
  returning prefix, digits, next_value - 1 as v into r;
  if not found then raise exception 'number series % % missing', p_key, p_fy; end if;
  return r.prefix || lpad(r.v::text, greatest(r.digits, length(r.v::text)), '0');
end $$;

-- ============ parties and items ============
create table category (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  kind text not null check (kind in ('item','customer','supplier','territory')),
  name text not null,
  parent_id uuid,
  path text not null,
  defaults jsonb not null default '{}',
  primary key (tenant_id, id),
  unique (tenant_id, kind, path),
  foreign key (tenant_id, parent_id) references category (tenant_id, id)
);

create table party (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  code text not null,
  name text not null,
  kind text not null default 'company' check (kind in ('company','individual')),
  tax_id text,
  is_customer boolean not null default false,
  is_supplier boolean not null default false,
  group_id uuid,
  custom jsonb not null default '{}',
  disabled boolean not null default false,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, code),
  foreign key (tenant_id, group_id) references category (tenant_id, id)
);
create index on party (tenant_id, lower(name));

create table party_credit (
  tenant_id uuid not null,
  party_id uuid not null,
  company_id uuid not null,
  credit_limit app.money,
  skip_order_check boolean not null default false,
  primary key (tenant_id, party_id, company_id),
  foreign key (tenant_id, party_id) references party (tenant_id, id),
  foreign key (tenant_id, company_id) references company (tenant_id, id)
);

create table address (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  party_id uuid not null,
  kind text not null,
  line1 text not null, line2 text, city text, state_code text, country char(2) not null, postal_code text,
  primary key (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
);

create table contact (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  party_id uuid not null,
  name text not null, email text, phone text,
  is_primary boolean not null default false,
  primary key (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
);

create table item (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  code text not null,
  name text not null,
  kind text not null check (kind in ('goods','service','manufactured','bundle','asset')),
  group_id uuid,
  stock_uom text not null,
  tracking text not null default 'none' check (tracking in ('none','batch','serial','batch_serial')),
  has_expiry boolean not null default false,
  shelf_life_days int,
  valuation_method text not null default 'moving_average'
    check (valuation_method in ('fifo','moving_average','lifo','standard')),
  tax_code text,
  max_discount_pct numeric(6,3),
  allow_negative boolean not null default false,
  custom jsonb not null default '{}',
  disabled boolean not null default false,
  primary key (tenant_id, id),
  unique (tenant_id, code),
  foreign key (tenant_id, group_id) references category (tenant_id, id)
);

create table item_uom (
  tenant_id uuid not null,
  item_id uuid not null,
  uom text not null,
  factor app.rate not null check (factor > 0),
  barcode text,
  primary key (tenant_id, item_id, uom),
  foreign key (tenant_id, item_id) references item (tenant_id, id)
);

create table price_list (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  currency char(3) not null,
  side text not null check (side in ('selling','buying')),
  primary key (tenant_id, id),
  unique (tenant_id, name)
);

create table item_price (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  price_list_id uuid not null,
  item_id uuid not null,
  uom text not null,
  party_id uuid,
  batch_id uuid,
  rate app.rate not null check (rate >= 0),
  valid_from date not null default current_date,
  valid_to date check (valid_to >= valid_from),
  primary key (tenant_id, id),
  foreign key (tenant_id, price_list_id) references price_list (tenant_id, id),
  foreign key (tenant_id, item_id) references item (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
);
create index on item_price (tenant_id, item_id, price_list_id, valid_from desc);

create table offer (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  priority int not null default 0,
  stackable boolean not null default false,
  conditions jsonb not null,
  benefit jsonb not null,
  coupon_code text,
  max_uses int,
  used int not null default 0 check (used >= 0),
  starts_on date not null,
  ends_on date,
  active boolean not null default true,
  primary key (tenant_id, id),
  unique (tenant_id, coupon_code),
  check (max_uses is null or used <= max_uses)
);

create table tax_template (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  side text not null check (side in ('selling','buying')),
  tax_category text,
  valid_from date not null default current_date,
  primary key (tenant_id, id),
  unique (tenant_id, name, valid_from)
);

create table tax_template_line (
  tenant_id uuid not null,
  template_id uuid not null,
  seq int not null,
  component text not null,
  account_id uuid not null,
  charge_type text not null check (charge_type in ('actual','on_net','on_previous_amount','on_previous_total','on_qty')),
  rate app.rate not null default 0,
  inclusive boolean not null default false,
  ref_seq int,
  primary key (tenant_id, template_id, seq),
  foreign key (tenant_id, template_id) references tax_template (tenant_id, id) on delete cascade
);

-- ============ accounting ============
create table account (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  code text not null,
  name text not null,
  root_type text not null check (root_type in ('asset','liability','equity','income','expense')),
  account_type text,
  is_group boolean not null default false,
  parent_id uuid,
  currency char(3) not null,
  frozen boolean not null default false,
  primary key (tenant_id, id),
  unique (tenant_id, company_id, code),
  foreign key (tenant_id, company_id) references company (tenant_id, id),
  foreign key (tenant_id, parent_id) references account (tenant_id, id)
);
alter table tax_template_line add foreign key (tenant_id, account_id) references account (tenant_id, id);

create table gl_entry (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  posting_date date not null,
  account_id uuid not null,
  party_id uuid,
  debit app.money not null default 0 check (debit >= 0),
  credit app.money not null default 0 check (credit >= 0),
  currency char(3) not null,
  debit_in_currency app.money not null default 0,
  credit_in_currency app.money not null default 0,
  cost_center_id uuid,
  dimensions jsonb not null default '{}',
  voucher_type text not null,
  voucher_id uuid not null,
  reverses_id uuid,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id, posting_date),
  check (debit = 0 or credit = 0),
  foreign key (tenant_id, company_id) references company (tenant_id, id),
  foreign key (tenant_id, account_id) references account (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
) partition by range (posting_date);
create table gl_entry_default partition of gl_entry default;
create index on gl_entry (tenant_id, voucher_type, voucher_id);
create index on gl_entry (tenant_id, account_id, posting_date);

create function app.check_gl_balanced() returns trigger language plpgsql as $$
declare d numeric;
begin
  select coalesce(sum(debit) - sum(credit), 0) into d from gl_entry
   where tenant_id = new.tenant_id and voucher_type = new.voucher_type and voucher_id = new.voucher_id;
  if d <> 0 then
    raise exception 'unbalanced voucher % %: difference %', new.voucher_type, new.voucher_id, d
      using errcode = 'check_violation';
  end if;
  return null;
end $$;

create constraint trigger gl_balanced after insert on gl_entry_default
  deferrable initially deferred for each row execute function app.check_gl_balanced();

create function app.check_account_postable() returns trigger language plpgsql as $$
begin
  if exists (select 1 from account where tenant_id = new.tenant_id and id = new.account_id
             and (is_group or frozen or company_id <> new.company_id)) then
    raise exception 'account cannot be posted to' using errcode = 'check_violation';
  end if;
  if exists (select 1 from fiscal_year where tenant_id = new.tenant_id and company_id = new.company_id
             and locked_until >= new.posting_date and new.posting_date >= starts_on) then
    raise exception 'period is locked' using errcode = 'check_violation';
  end if;
  return new;
end $$;
-- Constraint triggers cannot sit on a partitioned parent, so every partition is created through this function.
create function app.create_gl_partition(p_year int) returns void language plpgsql as $$
declare n text := format('gl_entry_%s', p_year);
begin
  execute format('create table %I partition of gl_entry for values from (%L) to (%L)',
                 n, make_date(p_year,1,1), make_date(p_year+1,1,1));
  execute format('create constraint trigger gl_balanced after insert on %I deferrable initially deferred for each row execute function app.check_gl_balanced()', n);
end $$;

create trigger gl_postable before insert on gl_entry for each row execute function app.check_account_postable();

create table payment_ledger_entry (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  posting_date date not null,
  party_id uuid not null,
  side text not null check (side in ('receivable','payable')),
  voucher_type text not null,
  voucher_id uuid not null,
  against_type text not null,
  against_id uuid not null,
  amount app.money not null,
  due_date date,
  primary key (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
);
create index on payment_ledger_entry (tenant_id, against_type, against_id);
create index on payment_ledger_entry (tenant_id, party_id, side);

-- ============ stock ============
create table warehouse (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  name text not null,
  parent_id uuid,
  is_group boolean not null default false,
  kind text not null default 'store' check (kind in ('store','transit','rejected','wip','customer_owned')),
  account_id uuid,
  primary key (tenant_id, id),
  unique (tenant_id, company_id, name),
  foreign key (tenant_id, company_id) references company (tenant_id, id),
  foreign key (tenant_id, parent_id) references warehouse (tenant_id, id),
  foreign key (tenant_id, account_id) references account (tenant_id, id)
);

create table batch (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  item_id uuid not null,
  number text not null,
  made_on date,
  expires_on date check (expires_on >= made_on),
  supplier_batch text,
  disabled boolean not null default false,
  primary key (tenant_id, id),
  unique (tenant_id, item_id, number),
  foreign key (tenant_id, item_id) references item (tenant_id, id)
);

create table serial_unit (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  item_id uuid not null,
  number text not null,
  batch_id uuid,
  warehouse_id uuid,
  status text not null default 'new' check (status in ('new','in_stock','delivered','consumed','inactive')),
  warranty_until date,
  primary key (tenant_id, id),
  unique (tenant_id, item_id, number),
  foreign key (tenant_id, item_id) references item (tenant_id, id),
  foreign key (tenant_id, batch_id) references batch (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references warehouse (tenant_id, id)
);

-- Facts only. Never updated. Derived values live in stock_valuation so reposting cannot rewrite history.
create table stock_ledger_entry (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  seq bigint generated always as identity,
  company_id uuid not null,
  posted_at timestamptz not null,
  item_id uuid not null,
  warehouse_id uuid not null,
  qty app.qty not null check (qty <> 0 or voucher_type = 'stock_count'),
  incoming_rate app.rate,
  voucher_type text not null,
  voucher_id uuid not null,
  voucher_line_id uuid,
  reverses_id uuid,
  primary key (tenant_id, id),
  foreign key (tenant_id, item_id) references item (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references warehouse (tenant_id, id)
);
create index on stock_ledger_entry (tenant_id, item_id, warehouse_id, posted_at, seq);

create table stock_ledger_tracking (
  tenant_id uuid not null,
  entry_id uuid not null,
  line_no int not null,
  batch_id uuid,
  serial_id uuid,
  qty app.qty not null,
  primary key (tenant_id, entry_id, line_no),
  foreign key (tenant_id, entry_id) references stock_ledger_entry (tenant_id, id),
  foreign key (tenant_id, batch_id) references batch (tenant_id, id),
  foreign key (tenant_id, serial_id) references serial_unit (tenant_id, id)
);

create table stock_valuation (
  tenant_id uuid not null,
  entry_id uuid not null,
  revision int not null default 1,
  qty_after app.qty not null,
  valuation_rate app.rate not null,
  value_after app.money not null,
  value_change app.money not null,
  layers jsonb not null default '[]',
  primary key (tenant_id, entry_id, revision),
  foreign key (tenant_id, entry_id) references stock_ledger_entry (tenant_id, id)
);

create table stock_balance (
  tenant_id uuid not null,
  item_id uuid not null,
  warehouse_id uuid not null,
  actual app.qty not null default 0,
  reserved app.qty not null default 0 check (reserved >= 0),
  ordered app.qty not null default 0,
  requested app.qty not null default 0,
  planned app.qty not null default 0,
  value app.money not null default 0,
  version bigint not null default 0,
  primary key (tenant_id, item_id, warehouse_id),
  foreign key (tenant_id, item_id) references item (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references warehouse (tenant_id, id)
);

create table stock_reservation (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  item_id uuid not null,
  warehouse_id uuid not null,
  batch_id uuid,
  source_type text not null,
  source_line_id uuid not null,
  qty app.qty not null check (qty > 0),
  fulfilled app.qty not null default 0 check (fulfilled >= 0 and fulfilled <= qty),
  primary key (tenant_id, id),
  foreign key (tenant_id, item_id, warehouse_id) references stock_balance (tenant_id, item_id, warehouse_id)
);

-- ============ sales documents (template for every transaction) ============
create table sales_invoice (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  branch_id uuid,
  number text,
  state text not null default 'draft' check (state in ('draft','posted','cancelled')),
  kind text not null default 'invoice' check (kind in ('invoice','credit_note','debit_note')),
  channel text not null default 'back_office' check (channel in ('back_office','pos','portal','api','ai')),
  customer_id uuid not null,
  posting_date date not null,
  due_date date,
  currency char(3) not null,
  fx_rate app.rate not null default 1 check (fx_rate > 0),
  update_stock boolean not null default false,
  net_total app.money not null default 0,
  tax_total app.money not null default 0,
  grand_total app.money not null default 0,
  outstanding app.money not null default 0,
  party_snapshot jsonb not null default '{}',
  return_against_id uuid,
  amends_id uuid,
  custom jsonb not null default '{}',
  version int not null default 1,
  owner_membership_id uuid not null,
  created_at timestamptz not null default now(),
  posted_at timestamptz,
  primary key (tenant_id, id),
  unique (tenant_id, company_id, number),
  check (state = 'draft' or number is not null),
  foreign key (tenant_id, company_id) references company (tenant_id, id),
  foreign key (tenant_id, branch_id) references branch (tenant_id, id),
  foreign key (tenant_id, customer_id) references party (tenant_id, id),
  foreign key (tenant_id, return_against_id) references sales_invoice (tenant_id, id),
  foreign key (tenant_id, amends_id) references sales_invoice (tenant_id, id),
  foreign key (tenant_id, owner_membership_id) references membership (tenant_id, id)
);
create index on sales_invoice (tenant_id, customer_id, posting_date desc);
create index on sales_invoice (tenant_id, state, due_date) where outstanding > 0;

create table sales_invoice_line (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  invoice_id uuid not null,
  seq int not null,
  item_id uuid not null,
  description text,
  qty app.qty not null,
  uom text not null,
  conversion app.rate not null default 1 check (conversion > 0),
  list_rate app.rate not null default 0,
  discount_pct numeric(6,3) not null default 0,
  rate app.rate not null,
  net_amount app.money not null,
  tax_detail jsonb not null default '[]',
  price_trace jsonb not null default '[]',
  warehouse_id uuid,
  order_line_id uuid,
  delivery_line_id uuid,
  primary key (tenant_id, id),
  unique (tenant_id, invoice_id, seq),
  foreign key (tenant_id, invoice_id) references sales_invoice (tenant_id, id) on delete cascade,
  foreign key (tenant_id, item_id) references item (tenant_id, id),
  foreign key (tenant_id, warehouse_id) references warehouse (tenant_id, id)
);

create function app.guard_posted_document() returns trigger language plpgsql as $$
declare allowed text[] := array['state','outstanding','unallocated','version'];
begin
  if tg_op = 'DELETE' then
    if old.state <> 'draft' then raise exception 'only drafts can be deleted'; end if;
    return old;
  end if;
  if old.state = 'cancelled' then raise exception 'cancelled documents are final'; end if;
  if old.state = 'posted' then
    if new.state = 'draft' then raise exception 'posted documents cannot return to draft'; end if;
    if (to_jsonb(new) - allowed) <> (to_jsonb(old) - allowed) then
      raise exception 'posted documents cannot be edited';
    end if;
  end if;
  return new;
end $$;
create trigger sales_invoice_guard before update or delete on sales_invoice
  for each row execute function app.guard_posted_document();

create function app.guard_posted_lines() returns trigger language plpgsql as $$
declare t uuid; d uuid;
begin
  if tg_op = 'DELETE' then t := old.tenant_id; d := old.invoice_id;
  else t := new.tenant_id; d := new.invoice_id; end if;
  if exists (select 1 from sales_invoice where tenant_id = t and id = d and state <> 'draft') then
    raise exception 'lines of a posted document cannot change';
  end if;
  if tg_op = 'DELETE' then return old; end if;
  return new;
end $$;
create trigger sales_invoice_line_guard before insert or update or delete on sales_invoice_line
  for each row execute function app.guard_posted_lines();

create table payment (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  company_id uuid not null,
  number text,
  state text not null default 'draft' check (state in ('draft','posted','cancelled')),
  direction text not null check (direction in ('receive','pay','transfer')),
  party_id uuid,
  mode text not null,
  posting_date date not null,
  amount app.money not null check (amount > 0),
  unallocated app.money not null default 0 check (unallocated >= 0),
  reference text,
  source text not null default 'manual',
  primary key (tenant_id, id),
  unique (tenant_id, company_id, number),
  foreign key (tenant_id, company_id) references company (tenant_id, id),
  foreign key (tenant_id, party_id) references party (tenant_id, id)
);

create trigger payment_guard before update or delete on payment
  for each row execute function app.guard_posted_document();

create table payment_allocation (
  tenant_id uuid not null,
  payment_id uuid not null,
  against_type text not null,
  against_id uuid not null,
  amount app.money not null check (amount <> 0),
  primary key (tenant_id, payment_id, against_type, against_id),
  foreign key (tenant_id, payment_id) references payment (tenant_id, id)
);

-- ============ platform services ============
create table audit_event (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  at timestamptz not null default now(),
  actor_type text not null check (actor_type in ('user','ai_chat','mcp','api_key','automation','platform_admin','system')),
  actor_id uuid,
  on_behalf_of uuid,
  client text,
  action text not null,
  record_type text not null,
  record_id uuid,
  changes jsonb,
  reason text,
  request_id uuid not null,
  ip inet,
  prev_hash bytea,
  hash bytea not null,
  primary key (tenant_id, id, at)
) partition by range (at);
create table audit_event_default partition of audit_event default;
create index on audit_event (tenant_id, record_type, record_id, at desc);

create table idempotency_key (
  tenant_id uuid not null references tenant,
  key text not null,
  action text not null,
  request_hash bytea not null,
  response jsonb,
  created_at timestamptz not null default now(),
  primary key (tenant_id, key)
);

create table outbox (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  topic text not null,
  payload jsonb not null,
  available_at timestamptz not null default now(),
  published_at timestamptz,
  primary key (tenant_id, id)
);
create index on outbox (available_at) where published_at is null;

create table scheduled_task (
  tenant_id uuid not null references tenant,
  job_type text not null,
  cron text not null,
  enabled boolean not null default true,
  next_run_at timestamptz not null,
  last_status text,
  primary key (tenant_id, job_type)
);
create index on scheduled_task (next_run_at) where enabled;

create table job_run (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  job_type text not null,
  period_key text not null,
  queue text not null,
  status text not null default 'queued' check (status in ('queued','running','done','failed','cancelled')),
  attempts int not null default 0,
  progress jsonb not null default '{}',
  error text,
  started_at timestamptz,
  finished_at timestamptz,
  primary key (tenant_id, id),
  unique (tenant_id, job_type, period_key)
);

create table email_message (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  dedupe_key text not null,
  template text not null,
  to_address text not null,
  record_type text,
  record_id uuid,
  priority int not null default 5,
  status text not null default 'queued'
    check (status in ('queued','sending','sent','delivered','bounced','failed','blocked','cancelled')),
  provider_id text,
  send_after timestamptz not null default now(),
  primary key (tenant_id, id),
  unique (tenant_id, dedupe_key)
);

create table gateway_account (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  provider text not null,
  secret_ciphertext bytea not null,
  webhook_token text not null unique,
  active boolean not null default true,
  primary key (tenant_id, id)
);

create table gateway_event (
  tenant_id uuid not null,
  gateway_id uuid not null,
  event_id text not null,
  payload jsonb not null,
  processed_at timestamptz,
  primary key (tenant_id, gateway_id, event_id),
  foreign key (tenant_id, gateway_id) references gateway_account (tenant_id, id)
);

-- ============ AI ============
create table ai_policy (
  tenant_id uuid not null references tenant,
  set_by text not null check (set_by in ('platform','tenant')),
  chat_enabled boolean not null default false,
  mcp_enabled boolean not null default false,
  max_risk text not null default 'read' check (max_risk in ('read','draft','commit')),
  tool_groups text[] not null default '{}',
  daily_token_limit bigint,
  primary key (tenant_id, set_by)
);

create table ai_conversation (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  membership_id uuid not null,
  title text,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id)
);

create table ai_message (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  conversation_id uuid not null,
  role text not null check (role in ('user','assistant','tool')),
  parts jsonb not null,
  input_tokens int, output_tokens int,
  created_at timestamptz not null default now(),
  primary key (tenant_id, id),
  foreign key (tenant_id, conversation_id) references ai_conversation (tenant_id, id) on delete cascade
);

create table ai_action_request (
  tenant_id uuid not null,
  id uuid not null default uuidv7(),
  membership_id uuid not null,
  source text not null check (source in ('chat','mcp')),
  client text,
  action text not null,
  input jsonb not null,
  preview jsonb not null,
  input_hash bytea not null,
  record_version int,
  status text not null default 'pending' check (status in ('pending','approved','rejected','executed','expired','failed')),
  expires_at timestamptz not null,
  decided_by uuid,
  decided_at timestamptz,
  primary key (tenant_id, id),
  foreign key (tenant_id, membership_id) references membership (tenant_id, id)
);

-- ============ row level security for every tenant table ============
do $$
declare t record;
begin
  for t in
    select c.relname from pg_class c
    join pg_namespace n on n.oid = c.relnamespace and n.nspname = 'public'
    join pg_attribute a on a.attrelid = c.oid and a.attname = 'tenant_id' and not a.attisdropped
    where c.relkind in ('r','p') and not c.relispartition
  loop
    execute format('alter table %I enable row level security', t.relname);
    execute format('alter table %I force row level security', t.relname);
    execute format('create policy tenant_isolation on %I to erp_app using (tenant_id = app.tenant_id()) with check (tenant_id = app.tenant_id())', t.relname);
    execute format('create policy platform_admin on %I to erp_admin using (true) with check (true)', t.relname);
    execute format('create policy migration_owner on %I to current_user using (true) with check (true)', t.relname);
    execute format('grant select, insert, update, delete on %I to erp_app, erp_admin', t.relname);
  end loop;
end $$;

alter table tenant enable row level security;
create policy own_tenant on tenant for select to erp_app using (id = app.tenant_id());
create policy platform_admin on tenant to erp_admin using (true) with check (true);
grant select on tenant to erp_app;
grant select, insert, update on tenant to erp_admin;
grant select, insert, update on app_user to erp_auth, erp_admin;
grant select, update on app_user to erp_app;

alter table app_user enable row level security;
alter table app_user force row level security;
create policy same_tenant_read on app_user for select to erp_app
  using (exists (select 1 from membership m where m.user_id = app_user.id and m.tenant_id = app.tenant_id()));
create policy own_profile on app_user for update to erp_app
  using (id = nullif(current_setting('app.user_id', true), '')::uuid)
  with check (id = nullif(current_setting('app.user_id', true), '')::uuid);
create policy auth_service on app_user to erp_auth using (true) with check (true);
create policy platform_admin on app_user to erp_admin using (true) with check (true);
create policy migration_owner on app_user to current_user using (true) with check (true);

-- sign-in must list the businesses a person belongs to, and nothing else
grant select, insert, update on membership to erp_auth;
grant select, insert on tenant to erp_auth;
create policy auth_service on membership to erp_auth using (true) with check (true);
create policy auth_service on tenant to erp_auth using (true) with check (true);

grant usage on schema app, public to erp_app, erp_auth, erp_admin;
grant execute on all functions in schema app to erp_app, erp_admin;
grant usage on all sequences in schema public to erp_app, erp_admin;

create policy migration_owner on tenant to current_user using (true) with check (true);
revoke execute on function app.create_gl_partition(int) from public, erp_app, erp_admin;

-- ledgers and audit are append only for every runtime role
revoke update, delete on gl_entry, payment_ledger_entry, stock_ledger_entry,
  stock_ledger_tracking, audit_event from erp_app, erp_admin;
revoke delete on stock_valuation from erp_app, erp_admin;
