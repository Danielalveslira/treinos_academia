-- Owner-facing "Minhas vitrines" needs to tell loading / limits-unconfigured / limit-reached /
-- creation-available apart (see OwnerStorefrontView.jsx), which requires knowing how many
-- storefronts the owner already has towards storefront_settings.max_storefronts -- the same
-- count create_product_storefront() enforces (ALL of the owner's rows, archived included; see
-- that function in 20261201000001_product_storefronts.sql). The existing page of `items` cannot
-- stand in for this: it is capped at 10 and must not be confused with the owner's real total.
-- Additive only: same signature, one more key in the returned `limits` object.
create or replace function public.list_managed_storefronts(p_admin boolean default false,p_before uuid default null,p_limit integer default 10) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare items jsonb; tariff jsonb; settings jsonb;
begin
 perform private.require_commercial_user();if p_admin then perform private.require_evocash_admin();end if;
 if p_limit is null or p_limit not between 1 and 20 then raise exception 'INVALID_PAGE';end if;
 select coalesce(jsonb_agg(private.storefront_json(s.id) order by s.id desc),'[]') into items from(select id from public.product_storefronts where (p_admin or owner_user_id=auth.uid()) and (p_before is null or id<p_before) order by id desc limit p_limit)s;
 select jsonb_build_object('price',v.unit_price_cash::text,'minDays',v.min_days,'maxDays',v.max_days,'salesEnabled',f.sales_enabled and f.integration_ready) into tariff from public.commercial_offerings f join lateral(select * from public.commercial_price_versions where offering_code=f.code and active_from<=statement_timestamp() order by active_from desc limit 1)v on true where f.code='product_storefront';
 select jsonb_build_object('maxProducts',max_products,'maxStorefronts',max_storefronts,'revision',revision::text,'usedStorefronts',(select count(*) from public.product_storefronts where owner_user_id=auth.uid())) into settings from public.storefront_settings where id;
 return jsonb_build_object('items',items,'price',tariff,'limits',settings,'serverTime',statement_timestamp(),'nextCursor',case when jsonb_array_length(items)=p_limit then items->-1->>'id' else null end);
end $$;
