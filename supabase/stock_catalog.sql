-- Expose only catalog fields. Existing stocks permissions and RLS still apply.
create or replace view public.stock_catalog with (security_invoker = true) as
with inventory as (
  select id, item_name, selling_price, image_url, quantity, notes,
    lower(coalesce(nullif(trim(to_jsonb(s)->>'shop_id'), ''),
      substring(notes from '(?i)\[SHOP:([a-z0-9_-]+)\]'), 'namfon')) as slug
  from public.stocks s
)
select id, item_name, selling_price, image_url, quantity,
  case when slug in ('2055796816','02055796816') then 'namfon' else slug end as shop,
  coalesce(notes like '#ORDERING#%', false) as ordering,
  coalesce(substring(notes from '^#(?:ORDERING|INSTOCK)# \[CAT:([^]]{1,48})\]'), '') as category
from inventory;

revoke all on public.stock_catalog from public, anon, authenticated;
grant select on public.stock_catalog to anon, authenticated;
