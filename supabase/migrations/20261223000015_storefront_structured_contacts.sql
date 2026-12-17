-- Structured public contacts (WhatsApp/Instagram/Facebook/website/e-mail) for product
-- storefronts, mirroring the professional/establishment listings channels added in
-- 20261223000014_professional_listing_facebook_email_contacts.sql. Additive only: the
-- legacy free-text `contact` column stays (read-only fallback in the UI going forward,
-- never silently reinterpreted), `contacts` is a new optional jsonb object validated the
-- same way as listings' `contacts`, and both the draft (`product_storefronts`) and the
-- approved snapshot (`storefront_publications`) get the column so the public page keeps
-- showing only the last approved revision while an edit is in review.
set local lock_timeout='5s';
set local statement_timeout='60s';

alter table public.product_storefronts add column contacts jsonb not null default '{}'::jsonb;
alter table public.storefront_publications add column contacts jsonb not null default '{}'::jsonb;

-- `select p.*` in a view freezes the column list as of CREATE time -- adding a column to
-- storefront_publications does not retroactively appear in private.live_storefronts.
-- CREATE OR REPLACE VIEW only allows new columns strictly after the existing ones, but
-- `contacts` lands before the view's own trailing `e.expires_at`, so the view must be
-- dropped and recreated (same body, now expanding to include `contacts`) instead.
drop view private.live_storefronts;
create view private.live_storefronts as
 select p.*,e.expires_at from public.storefront_publications p
 join public.product_storefronts s on s.id=p.storefront_id
 join private.commercial_resources r on r.id=s.id
 join public.users u on u.id=s.owner_user_id
 join public.commercial_offerings f on f.code=r.offering_code
 join public.visibility_entitlements e on e.resource_id=s.id
 where f.integration_ready and u.account_status='active' and r.moderation_state='approved'
 and r.content_revision=r.approved_revision and p.revision=r.approved_revision
 and e.administrative_state='enabled' and e.starts_at<=statement_timestamp() and e.expires_at>statement_timestamp()
 and not exists(select 1 from public.account_restrictions a where a.user_id=u.id and not(a.action='temporary_suspension' and a.until<=statement_timestamp()));
revoke all on private.live_storefronts from public,anon,authenticated,service_role;

-- The previous overload's trailing default parameter (p_logo_media_id) makes a 5- or
-- 6-argument call ambiguous against this new 7-argument one (both have defaults that
-- could fill the rest): drop it explicitly instead of leaving two overloads behind, since
-- every real caller is updated in this same change to pass p_contacts too.
drop function if exists public.save_product_storefront(uuid,bigint,text,text,text,uuid);

create or replace function public.save_product_storefront(p_id uuid,p_revision bigint,p_name text,p_description text,p_contact text,p_logo_media_id uuid default null,p_contacts jsonb default null) returns void
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
-- v_contacts (not "contacts"): a PL/pgSQL variable sharing a column's name is still
-- assignable, but every bare reference to it inside the UPDATE below (including the target
-- column's own name on the left of "=") resolves ambiguously between the two.
declare r private.commercial_resources; v_contacts jsonb; existing_contacts jsonb; url text;
begin
 r:=private.lock_storefront(p_id);
 if (select draft_revision from public.product_storefronts where id=p_id) is distinct from p_revision then raise exception 'EDITORIAL_REVISION_CONFLICT';end if;
 if p_name is null or p_description is null or p_contact is null then raise exception 'INVALID_STOREFRONT';end if;
 if p_logo_media_id is not null and not exists(select 1 from public.storefront_media where id=p_logo_media_id and storefront_id=p_id and state='ready') then raise exception 'INVALID_STOREFRONT_MEDIA';end if;
 -- p_contacts omitted (null) means a caller that predates structured contacts and never
 -- intended to touch them: keep whatever is already saved. A caller that wants every
 -- channel gone passes '{}' explicitly -- it never relies on omission to mean removal.
 select contacts into existing_contacts from public.product_storefronts where id=p_id;
 v_contacts:=coalesce(p_contacts,existing_contacts,'{}'::jsonb);
 if jsonb_typeof(v_contacts)<>'object' or exists(select 1 from jsonb_object_keys(v_contacts)k where k not in('whatsapp','instagram','facebook','website','email')) then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(v_contacts->>'whatsapp'),'');if url is not null and url !~ '^https://wa\.me/[1-9][0-9]{7,14}$' then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(v_contacts->>'instagram'),'');if url is not null and url !~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._-]+/?$' then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(v_contacts->>'facebook'),'');if url is not null and(length(url)>300 or url !~* '^https://(www\.)?facebook\.com(/[^@[:space:]]*)?$') then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(v_contacts->>'website'),'');if url is not null and(length(url)>300 or url !~* '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$') then raise exception 'INVALID_CONTACTS';end if;
 -- Validated against the lowercased form, and that same form is what gets stored -- a
 -- client-built mailto: link, or any later comparison, never has to re-normalize case.
 url:=nullif(btrim(lower(v_contacts->>'email')),'');
 if url is not null then
 if length(url)>160 or url !~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'INVALID_CONTACTS';end if;
 v_contacts:=jsonb_set(v_contacts,'{email}',to_jsonb(url));
 end if;
 update public.product_storefronts set name=btrim(p_name),description=btrim(p_description),contact=btrim(p_contact),logo_media_id=p_logo_media_id,contacts=v_contacts where id=p_id;
 perform private.touch_storefront(p_id);
 perform private.storefront_audit(p_id,'storefront_edited',jsonb_build_object('previousRevision',p_revision));
end $$;
-- The previous overload (dropped above) was revoked from anon/public and granted only to
-- authenticated; this 7-argument signature is a new catalog entry (new OID) that starts
-- with Postgres's own default -- EXECUTE granted to PUBLIC -- until told otherwise.
revoke all on function public.save_product_storefront(uuid,bigint,text,text,text,uuid,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.save_product_storefront(uuid,bigint,text,text,text,uuid,jsonb) to authenticated;

create or replace function private.storefront_json(p_id uuid) returns jsonb language sql stable set search_path='' as $$
 select jsonb_build_object('id',s.id,'name',s.name,'description',s.description,'contact',s.contact,'contacts',s.contacts,'logoMediaId',s.logo_media_id,'ownerUserId',s.owner_user_id,
 'revision',s.draft_revision::text,'draftState',s.draft_state,'editorialState',case when r.moderation_state in('suspended','archived') then r.moderation_state else s.draft_state end,'hasPublishedVersion',exists(select 1 from public.storefront_publications where storefront_id=s.id),'publishedRevision',r.approved_revision::text,'canContract',r.moderation_state='approved' and r.approved_revision=r.content_revision,'expiresAt',e.expires_at,'entitlementId',e.id,
 'publicationState',case when r.moderation_state='suspended' then 'suspended' when e.administrative_state in('suspended','revoked') then e.administrative_state when e.expires_at<=statement_timestamp() then 'expired' when private.commercial_resource_visible(s.id) then 'active' else 'private' end,
 'remainingSeconds',greatest(0,floor(extract(epoch from e.expires_at-statement_timestamp())))::text,
 'products',coalesce((select jsonb_agg(jsonb_build_object('id',p.id,'name',p.name,'brand',p.brand,'description',p.description,'category',p.category,'storeUrl',p.store_url,'mediaId',p.media_id,'priceCentavos',p.price_centavos::text,'displayOrder',p.display_order,'archived',p.archived) order by p.display_order,p.id) from (select * from public.partner_products where storefront_id=s.id and not archived order by display_order,id limit 20) p),'[]'),
 'productCount',(select count(*) from public.partner_products where storefront_id=s.id and not archived),
 -- Same per-product completeness condition set_storefront_editorial checks before allowing
 -- 'submitted' (see that function below), as a single aggregate COUNT over every active
 -- product -- never truncated to the first page like the `products` field above, and never
 -- requiring the client to fetch every row just to know how many are incomplete.
 'incompleteProductCount',(select count(*) from public.partner_products p left join public.storefront_media m on m.id=p.media_id where p.storefront_id=s.id and not p.archived and
 (length(btrim(p.name))<2 or length(btrim(p.brand))<2 or length(btrim(p.description))<10 or length(btrim(p.category))<2 or p.store_url='' or m.state is distinct from 'ready')),
 'lastDecision',(select reason from public.commercial_order_events where payload ? 'storefrontId' and payload->>'storefrontId'=s.id::text and action in('approved','rejected','editorial_suspended') order by id desc limit 1))
 from public.product_storefronts s join private.commercial_resources r on r.id=s.id left join public.visibility_entitlements e on e.resource_id=s.id where s.id=p_id
$$;

create or replace function public.set_storefront_editorial(p_id uuid,p_revision bigint,p_state text,p_reason text default '') returns void
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
declare r private.commercial_resources; s public.product_storefronts; period jsonb;
begin
 r:=private.lock_storefront(p_id);
 select * into s from public.product_storefronts where id=p_id;
 if s.draft_revision is distinct from p_revision then raise exception 'EDITORIAL_REVISION_CONFLICT';end if;
 if p_state is null or p_state not in('submitted','approved','rejected','suspended','archived','draft') then raise exception 'INVALID_EDITORIAL_STATE';end if;
 if p_state in('approved','rejected','suspended') or r.moderation_state='suspended' then
 perform private.require_evocash_admin(true);
 if p_reason is null or length(btrim(p_reason)) not between 5 and 500 then raise exception 'MODERATION_REASON_REQUIRED';end if;
 if r.moderation_state='suspended' and p_state<>'draft' then raise exception 'STOREFRONT_SUSPENDED';end if;
 if p_state in('approved','rejected') and s.draft_state<>'submitted' then raise exception 'CONTENT_NOT_SUBMITTED';end if;
 end if;
 if p_state in('submitted','approved') then
 if length(btrim(s.description))<10 or not exists(select 1 from public.users where id=s.owner_user_id and account_status='active') or
 not exists(select 1 from public.partner_products where storefront_id=p_id and not archived) or
 exists(select 1 from public.partner_products p left join public.storefront_media m on m.id=p.media_id where p.storefront_id=p_id and not p.archived and
 (length(btrim(p.name))<2 or length(btrim(p.brand))<2 or length(btrim(p.description))<10 or length(btrim(p.category))<2 or p.store_url='' or m.state is distinct from 'ready')) then raise exception 'STOREFRONT_INCOMPLETE';end if;end if;
 update public.product_storefronts set draft_revision=draft_revision+1,
 draft_state=case when p_state in('suspended','archived') then draft_state else p_state end,updated_at=clock_timestamp() where id=p_id;
 if p_state='approved' then
 insert into public.storefront_publications(storefront_id,revision,name,description,contact,logo_media_id,contacts,approved_at)
 values(s.id,s.draft_revision+1,s.name,s.description,s.contact,s.logo_media_id,s.contacts,clock_timestamp())
 on conflict(storefront_id) do update set revision=excluded.revision,name=excluded.name,description=excluded.description,contact=excluded.contact,logo_media_id=excluded.logo_media_id,contacts=excluded.contacts,approved_at=excluded.approved_at;
 delete from public.storefront_published_products where storefront_id=p_id;
 insert into public.storefront_published_products(product_id,storefront_id,name,brand,description,category,store_url,media_id,price_centavos,display_order)
 select id,storefront_id,name,brand,description,category,store_url,media_id,price_centavos,display_order from public.partner_products where storefront_id=p_id and not archived;
 update private.commercial_resources set content_revision=s.draft_revision+1,approved_revision=s.draft_revision+1,moderation_state='approved' where id=p_id;
 elsif p_state in('suspended','archived') then
 update private.commercial_resources set moderation_state=p_state where id=p_id;
 elsif p_state='draft' and r.moderation_state in('suspended','archived') then
 update private.commercial_resources set moderation_state=case when exists(select 1 from public.storefront_publications where storefront_id=p_id) then 'approved' else 'draft' end where id=p_id;
 elsif r.approved_revision is null then
 update private.commercial_resources set moderation_state=p_state where id=p_id;
 end if;
 select jsonb_build_object('expiresAt',expires_at,'entitlementId',id) into period from public.visibility_entitlements where resource_id=p_id;
 perform private.storefront_audit(p_id,case p_state when 'suspended' then 'editorial_suspended' when 'archived' then 'owner_archived' when 'draft' then 'storefront_edited' else p_state end,
 coalesce(period,'{}')||jsonb_build_object('revision',s.draft_revision+1,'previousRevision',s.draft_revision,'previousState',s.draft_state,'state',p_state,'publishedRevision',r.approved_revision),coalesce(nullif(btrim(p_reason),''),'Alteração editorial pelo proprietário'));
end $$;

create or replace function public.public_product_catalog(p_mode text default 'groups',p_search text default '',p_category text default '',p_brand text default '',p_offset integer default 0,p_limit integer default 20) returns jsonb
language plpgsql stable security definer set search_path='' set plan_cache_mode='force_custom_plan' as $$
declare result jsonb; off integer:=least(greatest(coalesce(p_offset,0),0),10000); lim integer:=least(greatest(coalesce(p_limit,20),1),30); target uuid; scope_id uuid; term text:=lower(left(coalesce(p_search,''),80));
begin
 perform set_config('response.headers','[{"Cache-Control":"no-store"},{"CDN-Cache-Control":"no-store"}]',true);
 if p_mode not in('groups','items','categories','detail','product') or p_mode is null then raise exception 'INVALID_PAGE';end if;
 if coalesce(p_brand,'')<>'' then
 if p_brand !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then return jsonb_build_object('groups','[]'::jsonb,'items','[]'::jsonb,'totalProducts',0,'totalBrands',0,'serverTime',statement_timestamp());end if;
 target:=p_brand::uuid;end if;
 scope_id:=target;
 if p_mode='product' then
 select storefront_id into scope_id from public.storefront_published_products where product_id=target;
 if not found then return jsonb_build_object('groups','[]'::jsonb,'items','[]'::jsonb,'totalProducts',0,'totalBrands',0,'serverTime',statement_timestamp());end if;
 end if;
 if p_mode='categories' then
 return coalesce((with live as materialized(select storefront_id from private.live_storefronts)
 select jsonb_agg(category order by category) from(select distinct p.category from public.storefront_published_products p join live s on s.storefront_id=p.storefront_id)c),'[]');end if;
 if p_mode='groups' then
 with live as materialized(select * from private.live_storefronts),
 counts as(select p.storefront_id,count(*) n from public.storefront_published_products p join live s on s.storefront_id=p.storefront_id group by p.storefront_id),
 page as(select s.*,c.n from live s join counts c on c.storefront_id=s.storefront_id order by s.storefront_id desc limit lim offset off)
 select jsonb_build_object('serverTime',statement_timestamp(),'validUntil',(select min(expires_at) from page),
 'totalProducts',coalesce((select sum(n) from counts),0),'totalBrands',(select count(*) from counts),'items','[]'::jsonb,
 'groups',coalesce(jsonb_agg(jsonb_build_object('key',s.storefront_id,'brand',s.name,'description',s.description,'contact',s.contact,'contacts',s.contacts,'logoMediaId',s.logo_media_id,'expiresAt',s.expires_at,'count',s.n,
 'items',(select coalesce(jsonb_agg(to_jsonb(p)),'[]') from(select product_id as id,storefront_id,name,brand,description,category,store_url,media_id,price_centavos::text as price_centavos,display_order,s.expires_at,s.name as storefront_name from public.storefront_published_products where storefront_id=s.storefront_id order by display_order,product_id limit 5)p)) order by s.storefront_id desc),'[]')) into result from page s;
 else
 with live as materialized(select * from private.live_storefronts s where scope_id is null or s.storefront_id=scope_id),
 filtered as materialized(select p.product_id as id,p.storefront_id,p.name,p.brand,p.description,p.category,p.store_url,p.media_id,p.price_centavos::text as price_centavos,p.display_order,s.expires_at,s.name as storefront_name
 from public.storefront_published_products p join live s on s.storefront_id=p.storefront_id
 where (p_mode<>'product' or p.product_id=target) and (coalesce(p_category,'')='' or p.category=p_category)
 and(term='' or position(term in lower(p.name||' '||p.brand||' '||s.name))>0)),
 page as(select * from filtered order by display_order,id limit lim offset off)
 select jsonb_build_object('serverTime',statement_timestamp(),'validUntil',(select min(expires_at) from page),'totalProducts',(select count(*) from filtered),'totalBrands',(select count(distinct storefront_id) from filtered),
 'items',coalesce((select jsonb_agg(to_jsonb(p)) from page p),'[]'),
 'groups',case when p_mode='detail' then coalesce((select jsonb_agg(jsonb_build_object('key',s.storefront_id,'brand',s.name,'description',s.description,'contact',s.contact,'contacts',s.contacts,'logoMediaId',s.logo_media_id,'expiresAt',s.expires_at)) from live s where exists(select 1 from filtered where storefront_id=s.storefront_id)),'[]') else '[]'::jsonb end) into result;
 end if;
 return result;
end $$;
