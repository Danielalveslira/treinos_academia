-- Adds Facebook and e-mail as two more optional public contact channels for professional/
-- establishment listings, alongside the existing WhatsApp/Instagram/website (see
-- 20260929000005_professional_listings.sql and the active 3-arg overload added in
-- 20261203000001_professional_commercial_publication.sql, which this replaces in place).
-- Purely additive: `contacts`/`public_contacts` are already untyped jsonb, and
-- finalize_professional_listing_publish() already projects every non-empty key of `contacts`
-- into the published `public_contacts` array generically -- it needs no change here.
create or replace function public.save_professional_listing_draft(p_listing_id uuid,p_draft jsonb,p_revision bigint) returns jsonb
language plpgsql security definer set search_path='' set lock_timeout='5s' as $$
<<draft_values>>
declare r private.commercial_resources;l public.professional_listings;d public.professional_listing_drafts;
 name text;bio text;city text;category text;uf text;mode text;mods text[];specialties text[];contacts jsonb;community uuid;community_name text;mid uuid;address text;hours text;url text;
begin
 r:=private.lock_commercial_editorial(p_listing_id);
 if r.offering_code not in('professional_profile','establishment_profile') then raise exception 'LISTING_NOT_FOUND';end if;
 if r.owner_user_id is distinct from auth.uid() then perform private.require_evocash_admin(true);end if;
 select * into l from public.professional_listings where id=p_listing_id;
 select * into d from public.professional_listing_drafts where listing_id=p_listing_id;
 if d.version is distinct from p_revision then raise exception 'EDITORIAL_REVISION_CONFLICT';end if;
 if p_draft is null or jsonb_typeof(p_draft)<>'object' or exists(select 1 from jsonb_object_keys(p_draft) k where k not in('kind','displayName','categoryKey','modalityKeys','specialties','bio','city','uf','serviceMode','contacts','linkedCommunityId','mediaId','address','openingHours','useProfileAvatar')) then raise exception 'INVALID_ARGUMENT';end if;
 if p_draft->>'kind' is distinct from l.kind then raise exception 'KIND_IMMUTABLE';end if;
 name:=btrim(coalesce(p_draft->>'displayName',''));bio:=btrim(coalesce(p_draft->>'bio',''));city:=btrim(coalesce(p_draft->>'city',''));
 category:=coalesce(p_draft->>'categoryKey','');uf:=coalesce(p_draft->>'uf','');mode:=coalesce(p_draft->>'serviceMode','');
 if length(name)>80 then raise exception 'INVALID_DISPLAY_NAME';end if;
 if length(bio)>1500 then raise exception 'INVALID_BIO';end if;
 if length(city)>80 then raise exception 'INVALID_CITY';end if;
 if category<>'' and category not in('personal_trainer','coach','fisioterapia','nutricao','academia','box','studio','assessoria','outros') then raise exception 'INVALID_CATEGORY';end if;
 if uf<>'' and uf not in('AC','AL','AP','AM','BA','CE','DF','ES','GO','MA','MT','MS','MG','PA','PB','PR','PE','PI','RJ','RN','RS','RO','RR','SC','SP','SE','TO') then raise exception 'INVALID_UF';end if;
 if mode<>'' and mode not in('in_person','online','hybrid') then raise exception 'INVALID_SERVICE_MODE';end if;
 if jsonb_typeof(coalesce(p_draft->'modalityKeys','[]'))<>'array' or jsonb_typeof(coalesce(p_draft->'specialties','[]'))<>'array' then raise exception 'INVALID_ARGUMENT';end if;
 select coalesce(array_agg(distinct value),'{}') into mods from jsonb_array_elements_text(coalesce(p_draft->'modalityKeys','[]'))value;
 if cardinality(mods)>5 or not mods<@array['musculacao','corrida','cross_training','funcional','ciclismo','natacao','lutas','yoga','pilates','triatlo','danca','outros'] then raise exception 'INVALID_MODALITIES';end if;
 select coalesce(array_agg(distinct btrim(value)),'{}') into specialties from jsonb_array_elements_text(coalesce(p_draft->'specialties','[]'))value;
 if cardinality(specialties)>10 or exists(select 1 from unnest(specialties)s where length(s) not between 1 and 60) then raise exception 'TOO_MANY_SPECIALTIES';end if;
 contacts:=coalesce(p_draft->'contacts','{}');
 if jsonb_typeof(contacts)<>'object' or exists(select 1 from jsonb_object_keys(contacts)k where k not in('whatsapp','instagram','facebook','website','email')) then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(contacts->>'whatsapp'),'');if url is not null and url !~ '^https://wa\.me/[1-9][0-9]{7,14}$' then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(contacts->>'instagram'),'');if url is not null and url !~ '^https://(www\.)?instagram\.com/[A-Za-z0-9._-]+/?$' then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(contacts->>'facebook'),'');if url is not null and(length(url)>300 or url !~* '^https://(www\.)?facebook\.com(/[^@[:space:]]*)?$') then raise exception 'INVALID_CONTACTS';end if;
 url:=nullif(btrim(contacts->>'website'),'');if url is not null and(length(url)>300 or url !~* '^https://[a-z0-9.-]+\.[a-z]{2,}(:[0-9]+)?([/?#][^[:space:]]*)?$') then raise exception 'INVALID_CONTACTS';end if;
 -- Validated against the lowercased form, and that same form is what gets stored -- a
 -- client-built mailto: link, or any later comparison, never has to re-normalize case.
 url:=nullif(btrim(lower(contacts->>'email')),'');
 if url is not null then
 if length(url)>160 or url !~* '^[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}$' then raise exception 'INVALID_CONTACTS';end if;
 contacts:=jsonb_set(contacts,'{email}',to_jsonb(url));
 end if;
 community:=nullif(p_draft->>'linkedCommunityId','')::uuid;
 if community is not null then select c.name into community_name from public.communities c where c.id=community and c.owner_id=l.owner_id and c.is_active;
 if not found then raise exception 'INVALID_LINKED_COMMUNITY';end if;end if;
 mid:=nullif(p_draft->>'mediaId','')::uuid;
 if mid is not null and not exists(select 1 from public.storefront_media where id=mid and storefront_id=l.id and state='ready') then raise exception 'INVALID_STOREFRONT_MEDIA';end if;
 address:=case when l.kind='space' then btrim(coalesce(p_draft->>'address','')) else '' end;
 hours:=case when l.kind='space' then btrim(coalesce(p_draft->>'openingHours','')) else '' end;
 if length(address)>300 or length(hours)>500 then raise exception 'INVALID_ARGUMENT';end if;
 update public.professional_listing_drafts set display_name=draft_values.name,bio=draft_values.bio,city=draft_values.city,city_key=public._normalize_search_value(draft_values.city),uf=draft_values.uf,category_key=draft_values.category,service_mode=draft_values.mode,
 modality_keys=draft_values.mods,specialties=draft_values.specialties,contacts=draft_values.contacts,linked_community_id=draft_values.community,linked_community_name=draft_values.community_name,
 media_id=draft_values.mid,address=draft_values.address,opening_hours=draft_values.hours,use_profile_avatar=false,review_state='draft',version=version+1,rejection_summary=null,updated_at=clock_timestamp() where listing_id=l.id;
 update public.professional_listings set updated_at=clock_timestamp() where id=l.id;
 perform private.listing_audit(l.id,'listing_edited',jsonb_build_object('previousRevision',d.version,'revision',d.version+1));
 return jsonb_build_object('listingId',l.id,'version',d.version+1);
end $$;
