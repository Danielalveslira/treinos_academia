\ir _helpers/auth_session.sql
\ir _helpers/commercial_terms.sql
begin;
select plan(9);

-- 20261223000012 (PROMPT_EVOLUTUS_SIMPLIFICACAO_PUBLICIDADE_ANUNCIANTE_SUPERADMIN.md): deep
-- link por id (sem mais varrer páginas de 20 no cliente) e o bucket virtual 'pending' do
-- filtro/resumo (rascunho + em análise + reprovado + aprovado sem contratação).
insert into auth.users(id,aud,role,email,encrypted_password,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
select ('78000000-0000-0000-0000-'||lpad(i::text,12,'0'))::uuid,'authenticated','authenticated','ads-lookup-'||i||'@example.invalid','x',now(),'{}','{}',now(),now() from generate_series(1,3)i;
update public.users set role='superadmin' where id='78000000-0000-0000-0000-000000000003';
create temp table lk_results(name text primary key,value jsonb); grant all on lk_results to authenticated;

select pg_temp.set_test_user('78000000-0000-0000-0000-000000000001',true);
set local role authenticated;
insert into lk_results values('account_a',to_jsonb(public.create_advertising_account('Synthetic lookup advertiser A')));
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000002',true);
set local role authenticated;
insert into lk_results values('account_b',to_jsonb(public.create_advertising_account('Synthetic lookup advertiser B')));
reset role;

select pg_temp.set_test_user('78000000-0000-0000-0000-000000000001',true);
set local role authenticated;
-- Conta A: um rascunho (nunca enviado), uma reprovada, uma aprovada sem contratação.
select public.create_advertising_campaign((select(value#>>'{}')::uuid from lk_results where name='account_a'),'home_banner',null,'Rascunho','','https://example.invalid/lk-draft','78010000-0000-0000-0000-000000000001');
select public.create_advertising_campaign((select(value#>>'{}')::uuid from lk_results where name='account_a'),'home_banner',null,'Reprovada','','https://example.invalid/lk-rejected','78010000-0000-0000-0000-000000000002');
select public.edit_advertising_campaign('78010000-0000-0000-0000-000000000002',1,'Reprovada','','https://example.invalid/lk-rejected',true);
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000003',true);
set local role authenticated;
select public.admin_review_advertising_campaign('78010000-0000-0000-0000-000000000002',2,false,'Synthetic lookup rejection');
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select public.create_advertising_campaign((select(value#>>'{}')::uuid from lk_results where name='account_a'),'home_banner',null,'Aprovada sem pagar','','https://example.invalid/lk-unpaid','78010000-0000-0000-0000-000000000003');
select public.edit_advertising_campaign('78010000-0000-0000-0000-000000000003',1,'Aprovada sem pagar','','https://example.invalid/lk-unpaid',true);
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000003',true);
set local role authenticated;
select public.admin_review_advertising_campaign('78010000-0000-0000-0000-000000000003',2,true,'Synthetic lookup approval');
reset role;

-- Conta B: uma campanha própria, só para provar isolamento no lookup por id.
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000002',true);
set local role authenticated;
select public.create_advertising_campaign((select(value#>>'{}')::uuid from lk_results where name='account_b'),'home_banner',null,'Da conta B','','https://example.invalid/lk-other','78020000-0000-0000-0000-000000000001');
reset role;

-- Lookup por id: a própria conta encontra a sua, sem paginar.
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000001',true);
set local role authenticated;
select is(
 (select jsonb_agg(x->>'ad_id') from jsonb_array_elements(public.get_advertising_campaigns((select(value#>>'{}')::uuid from lk_results where name='account_a'),null,null,'78010000-0000-0000-0000-000000000002')) x),
 jsonb_build_array('78010000-0000-0000-0000-000000000002'),
 'lookup por id devolve só a campanha pedida, sem paginar');

-- Lookup por um id de OUTRA conta: lista vazia, nunca vaza o registro de outra conta.
select is(
 public.get_advertising_campaigns((select(value#>>'{}')::uuid from lk_results where name='account_a'),null,null,'78020000-0000-0000-0000-000000000001'),
 '[]'::jsonb,
 'lookup por id de outra conta nao retorna nada (isolamento preservado)');

-- Bucket 'pending': rascunho + reprovada + aprovada-sem-contratar, nunca a de outra conta.
select is(
 (select array_agg(x->>'ad_id' order by x->>'ad_id') from jsonb_array_elements(public.get_advertising_campaigns((select(value#>>'{}')::uuid from lk_results where name='account_a'),null,'pending')) x),
 array[
  '78010000-0000-0000-0000-000000000001',
  '78010000-0000-0000-0000-000000000002',
  '78010000-0000-0000-0000-000000000003'
 ],
 'pending agrupa rascunho, reprovada e aprovada-sem-contratar');

-- Resumo compacto conta o mesmo cluster 'pending'.
select is((public.advertising_campaigns_summary((select(value#>>'{}')::uuid from lk_results where name='account_a'))->>'pending')::integer,3,'resumo conta as 3 pendencias da conta A');

-- Campanha da conta B ainda não foi submetida: continua 'draft', que também é 'pending'.
-- require_advertising_editor exige que o chamador seja dono/membro da PRÓPRIA conta B --
-- troca de identidade obrigatória (ainda estávamos autenticados como a conta A).
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000002',true);
set local role authenticated;
select is((public.advertising_campaigns_summary((select(value#>>'{}')::uuid from lk_results where name='account_b'))->>'pending')::integer,1,'conta B conta o proprio rascunho como pendencia, nunca as pendencias da conta A');

reset role;

-- O lookup superadmin (p_account null) também funciona por id, sem exigir conta.
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000003',true);
set local role authenticated;
select is(
 (select jsonb_agg(x->>'ad_id') from jsonb_array_elements(public.get_advertising_campaigns(null,null,null,'78020000-0000-0000-0000-000000000001')) x),
 jsonb_build_array('78020000-0000-0000-0000-000000000001'),
 'lookup por id do superadmin enxerga qualquer conta');

-- Daqui para baixo os testes voltam a assumir o ponto de vista da própria conta A (não mais
-- do superadmin do bloco anterior) -- sem a troca, require_advertising_editor rejeitaria a
-- chamada antes mesmo de chegar na validação de p_status, mascarando o que estes dois
-- casos realmente verificam.
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000001',true);
set local role authenticated;

-- O filtro continua recusando um bucket inexistente.
select throws_ok(
 $$select public.get_advertising_campaigns((select(value#>>'{}')::uuid from lk_results where name='account_a'),null,'nao-existe')$$,
 'INVALID_STATUS_FILTER','valor de filtro desconhecido continua sendo rejeitado');

-- Chamadas antigas (sem p_ad_id) continuam funcionando -- nenhum chamador existente quebra.
select is(
 jsonb_array_length(public.get_advertising_campaigns((select(value#>>'{}')::uuid from lk_results where name='account_a'))),
 3,
 'chamada antiga sem p_ad_id continua listando normalmente'
);

-- A tarifa/revisão de preço aparece na leitura de inventário, pronta para "Editar preço".
reset role;
select pg_temp.set_test_user('78000000-0000-0000-0000-000000000003',true);
set local role authenticated;
select ok(
 (select (p->'tariff'->>'revision') is not null from jsonb_array_elements(public.admin_advertising_inventory()->'placements') p where p->>'code'='home_banner'),
 'inventario de publicidade expoe a revisao do preco vigente para reaproveitar admin_publish_commercial_price'
);

select * from finish();
rollback;
