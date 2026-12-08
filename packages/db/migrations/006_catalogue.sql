-- Masters. The tables themselves came with 001; this adds what phase 03 needs.
alter table tax_template_line alter column account_id drop not null;  -- accounts arrive with phase 04
alter table item
  add column parent_id uuid,
  add column attributes jsonb not null default '{}',
  add column barcodes text[] not null default '{}',
  add foreign key (tenant_id, parent_id) references item (tenant_id, id);

create table payment_term (
  tenant_id uuid not null references tenant,
  id uuid not null default uuidv7(),
  name text not null,
  due_days integer not null check (due_days between 0 and 3650),
  primary key (tenant_id, id),
  unique (tenant_id, name)
);
alter table payment_term enable row level security;
alter table payment_term force row level security;
create policy tenant_isolation on payment_term to erp_app using (tenant_id = app.tenant_id()) with check (tenant_id = app.tenant_id());
create policy platform_admin on payment_term to erp_admin using (true) with check (true);
create policy migration_owner on payment_term to current_user using (true) with check (true);
grant select, insert, update, delete on payment_term to erp_app, erp_admin;

alter table party
  add column email text,
  add column phone text,
  add column price_list_id uuid,
  add column payment_term_id uuid,
  add foreign key (tenant_id, price_list_id) references price_list (tenant_id, id),
  add foreign key (tenant_id, payment_term_id) references payment_term (tenant_id, id);

create index party_name_trgm on party using gin (name gin_trgm_ops);
create index item_name_trgm on item using gin (name gin_trgm_ops);
create index item_code_trgm on item using gin (code gin_trgm_ops);
create index item_barcodes on item using gin (barcodes);

alter table ai_policy alter column groups set default '{identity,platform,catalogue}';
update ai_policy set groups = array_append(groups, 'catalogue') where not 'catalogue' = any(groups);

-- Roles are copied into each business when it is made, so existing ones need the new permissions.
insert into role_permission (tenant_id, role_id, permission)
select r.tenant_id, r.id, unnest(t.permissions::text[])
from role r join (values
  ('Admin', '{org.company.read,party.record.read,item.record.read,pricing.price.read,tax.template.read,org.company.manage,party.record.manage,item.record.manage,pricing.price.manage,tax.template.manage}'),
  ('Auditor', '{org.company.read,party.record.read,item.record.read,pricing.price.read,tax.template.read}'),
  ('Accountant', '{org.company.read,party.record.read,item.record.read,pricing.price.read,tax.template.read,tax.template.manage}'),
  ('Sales', '{party.record.read,party.record.manage,item.record.read,pricing.price.read}'),
  ('Purchase', '{party.record.read,party.record.manage,item.record.read}'),
  ('Stock', '{item.record.read,item.record.manage}'),
  ('Cashier', '{party.record.read,item.record.read,pricing.price.read}')
) as t(name, permissions) on t.name = r.name
on conflict do nothing;
