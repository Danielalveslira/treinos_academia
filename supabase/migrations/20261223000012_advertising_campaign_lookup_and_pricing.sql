set local lock_timeout='5s';
set local statement_timeout='30s';
-- Simplificação do portal de publicidade (PROMPT_EVOLUTUS_SIMPLIFICACAO_PUBLICIDADE_ANUNCIANTE_SUPERADMIN.md).
--
-- 1) `AdvertisingCentral.jsx` resolvia um link direto (?adId=) varrendo get_advertising_campaigns
-- em blocos de 20 até achar o id (tabela sem GRANT nenhum, não dá para contornar com uma
-- consulta direta). `p_ad_id` é aditivo (default null preserva todo chamador existente) e
-- reaproveita a mesma autorização/derivação de status já validada.
--
-- 2) `p_status`/advertising_campaigns_summary só reconheciam um status técnico exato por vez.
-- 'pending' é um bucket virtual (nunca gravado em lugar nenhum) que cobre exatamente os quatro
-- estados que pedem ação do anunciante: rascunho, em análise, reprovado, aprovado sem
-- contratação. A MESMA lista literal aparece nas duas funções (e também, para fins de rótulo,
-- em src/utils/advertisingStatus.js) -- qualquer mudança de precedência precisa ser replicada
-- nos três lugares, mesma observação já feita no comentário original de get_advertising_campaigns.
alter function public.get_advertising_campaigns(uuid,uuid,text) set schema private;
alter function private.get_advertising_campaigns(uuid,uuid,text) rename to get_advertising_campaigns_before_id_lookup;
revoke all on function private.get_advertising_campaigns_before_id_lookup(uuid,uuid,text) from public,anon,authenticated,service_role;

create function public.get_advertising_campaigns(p_account uuid default null,p_after uuid default null,p_status text default null,p_ad_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 if p_account is null then perform private.require_evocash_admin(); else perform private.require_advertising_editor(p_account); end if;
 if p_status is not null and p_status not in ('pending','draft','submitted','rejected','approved_unpaid','contracted_pending_start','live','blocked','paused','suspended','pause_limit_suspended','legacy_suspended','ended','archived') then
 raise exception 'INVALID_STATUS_FILTER';
 end if;
 return coalesce((
 select jsonb_agg(to_jsonb(f)-'status_key' order by f.ad_id desc) from (
 select x.* from (
 select y.*,
 case
 when y.moderation_state='archived' or y.state='archived' then 'archived'
 when y.moderation_state='suspended' then coalesce(
 case y.suspension_origin when 'pause_limit' then 'pause_limit_suspended' when 'legacy_voluntary' then 'legacy_suspended' end,
 'suspended')
 when y.advertiser_paused and y.expires_at is not null and y.expires_at>statement_timestamp() then 'paused'
 when y.moderation_state<>'approved' then case y.state when 'rejected' then 'rejected' when 'submitted' then 'submitted' else 'draft' end
 when y.expires_at is null then 'approved_unpaid'
 when y.expires_at<=statement_timestamp() then 'ended'
 when y.starts_at>statement_timestamp() then 'contracted_pending_start'
 when y.delivery_state='active' and y.placement_delivery_active then 'live'
 else 'blocked'
 end as status_key
 from (
 select d.*,a.name as partner_name,r.offering_code,r.moderation_state,
 (select o.id from public.advertising_operations o where o.resource_id=r.id order by o.id desc limit 1) as pause_operation_id,
 (r.advertiser_paused_at is not null) as advertiser_paused,e.starts_at,e.expires_at,
 case when e.starts_at <= statement_timestamp() and e.expires_at > statement_timestamp() and r.advertiser_pause_period_start is distinct from e.starts_at then 0 else r.advertiser_pause_count end as pauses_used,
 case when e.starts_at <= statement_timestamp() and e.expires_at > statement_timestamp() and r.advertiser_pause_period_start is distinct from e.starts_at then 3 else 3 - r.advertiser_pause_count end as pauses_available,
 case when r.moderation_state = 'suspended'
 then private.advertising_suspension_origin(r.id, d.account_id) else null end as suspension_origin,
 case when r.moderation_state = 'suspended'
 then (select o.reason from public.advertising_operations o
 where o.resource_id = r.id and o.action in ('suspend', 'admin_suspend', 'suspend_pause_limit')
 order by o.id desc limit 1) else null end as suspension_reason,
 case when private.commercial_resource_visible(r.id) then 'active' when e.expires_at<=statement_timestamp() then 'expired' else 'private' end delivery_state,
 greatest(0,floor(extract(epoch from e.expires_at-statement_timestamp())))::bigint remaining_seconds,
 (a.owner_user_id=auth.uid()) as can_pay,
 (select jsonb_agg(jsonb_build_object('code',i.placement_code,'context',i.context_id)) from private.advertising_resource_inventory i where i.resource_id=d.ad_id) as placements,
 (select bool_or(private.advertising_eligible(d.ad_id,i.placement_code,i.context_id))
 from private.advertising_resource_inventory i where i.resource_id=d.ad_id) as placement_delivery_active,
 (select jsonb_build_object('salesEnabled',f.sales_enabled and f.integration_ready,'price',v.unit_price_cash::text,'minDays',v.min_days,'maxDays',v.max_days)
 from public.commercial_offerings f left join lateral(select * from public.commercial_price_versions where offering_code=f.code and active_from<=statement_timestamp() order by active_from desc limit 1)v on true where f.code=r.offering_code) as tariff
 from private.advertising_drafts d join private.commercial_resources r on r.id=d.ad_id
 join public.advertiser_accounts a on a.id=d.account_id
 left join public.visibility_entitlements e on e.resource_id=d.ad_id
 where (p_account is null or d.account_id=p_account) and (p_after is null or d.ad_id<p_after) and (p_ad_id is null or d.ad_id=p_ad_id)
 ) y
 ) x
 where p_status is null
 or (p_status='pending' and x.status_key in ('draft','submitted','rejected','approved_unpaid'))
 or (p_status<>'pending' and x.status_key=p_status)
 order by x.ad_id desc limit 20
 ) f
 ),'[]'::jsonb);
end $$;
revoke all on function public.get_advertising_campaigns(uuid,uuid,text,uuid) from public,anon,service_role;
grant execute on function public.get_advertising_campaigns(uuid,uuid,text,uuid) to authenticated;

-- Mesmo cluster 'pending' acima (draft/submitted/rejected/approved_unpaid), para o resumo
-- compacto da seção 2.1 do prompt ("Pendências"). Duplicação deliberada, com referência
-- cruzada em vez de um helper compartilhado: ver o comentário equivalente acima.
create or replace function public.advertising_campaigns_summary(p_account uuid) returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_advertising_editor(p_account);
 return (
 select jsonb_build_object(
 'total',count(*),
 'live',count(*) filter (where
 r.moderation_state='approved' and e.expires_at is not null and e.expires_at>statement_timestamp()
 and e.starts_at<=statement_timestamp()
 and private.commercial_resource_visible(r.id)
 and exists(select 1 from private.advertising_resource_inventory i where i.resource_id=d.ad_id and private.advertising_eligible(d.ad_id,i.placement_code,i.context_id))),
 'submitted',count(*) filter (where r.moderation_state<>'approved' and d.state='submitted'),
 -- Réplica exata (não um resumo aproximado) dos ramos de get_advertising_campaigns que
 -- produzem status_key em ('draft','submitted','rejected','approved_unpaid"): o ramo
 -- "moderation_state<>'approved'" daquele CASE sempre cai em draft/submitted/rejected
 -- (o "else 'draft'" cobre qualquer d.state que não seja 'rejected'/'submitted'), nunca
 -- filtrar por d.state aqui além disso ou o resumo some de alguns rascunhos de verdade.
 'pending',count(*) filter (where
 not (r.moderation_state='archived' or d.state='archived')
 and r.moderation_state<>'suspended'
 and not (r.advertiser_paused_at is not null and e.expires_at is not null and e.expires_at>statement_timestamp())
 and (r.moderation_state<>'approved' or e.expires_at is null))
 ) from private.advertising_drafts d join private.commercial_resources r on r.id=d.ad_id
 left join public.visibility_entitlements e on e.resource_id=d.ad_id
 where d.account_id=p_account
 );
end $$;

-- Tarifa/revisão do preço por espaço, direto na mesma leitura que já alimenta o cartão de
-- configurações (seção 6.2 do prompt): "espaço, configurações e resultados em três áreas
-- simples" -- sem isto, o superadmin teria que abrir uma segunda tela (Financeiro) só para
-- ver o preço vigente de um espaço publicitário. `revision` aqui é a de commercial_offerings
-- (não a do placement, que é outra entidade/concorrência) -- é o p_expected_revision correto
-- para reaproveitar admin_publish_commercial_price na mesma ação "Editar preço".
create or replace function public.admin_advertising_inventory() returns jsonb
language plpgsql stable security definer set search_path='' as $$
begin
 perform private.require_evocash_admin();
 return jsonb_build_object(
  'placements',(select jsonb_agg(to_jsonb(p) || jsonb_build_object(
    'activeContracts',(select count(distinct o.resource_id) from private.advertising_reservations r
      join public.commercial_orders o on o.id=r.order_id
      where r.placement_code=p.code and o.status='fulfilled'
        and r.starts_at<=statement_timestamp() and r.expires_at>statement_timestamp()),
    'affectedCampaigns',coalesce((select jsonb_agg(to_jsonb(x)) from (
      select o.resource_id as id, coalesce(a.title,'Campanha removida') as title, max(r.expires_at) as expires_at
      from private.advertising_reservations r join public.commercial_orders o on o.id=r.order_id
      left join public.sponsored_ads a on a.id=o.resource_id
      where r.placement_code=p.code and o.status='fulfilled'
        and r.starts_at<=statement_timestamp() and r.expires_at>statement_timestamp()
      group by o.resource_id,a.title order by max(r.expires_at),o.resource_id limit 20
    ) x),'[]'::jsonb),
    'tariff',(select jsonb_build_object('code',f.code,'revision',f.revision,'price',v.unit_price_cash::text,'minDays',v.min_days,'maxDays',v.max_days,'activeFrom',v.active_from)
      from public.commercial_offerings f left join lateral(
        select * from public.commercial_price_versions where offering_code=f.code and active_from<=statement_timestamp() order by active_from desc limit 1
      )v on true where f.code=p.offering_code),
    'futureTariff',(select jsonb_build_object('price',v2.unit_price_cash::text,'minDays',v2.min_days,'maxDays',v2.max_days,'activeFrom',v2.active_from)
      from public.commercial_price_versions v2 where v2.offering_code=p.offering_code and v2.active_from>statement_timestamp()
      order by v2.active_from asc limit 1)
  ) order by p.code) from public.advertising_placements p),
  'serverTime',statement_timestamp(),
  'networkRevision',(select network_revision::text from private.advertising_configuration where id),
  'networkPlacements',coalesce((select jsonb_agg(placement_code order by placement_code) from private.advertising_network_bundle),'[]'::jsonb));
end $$;
