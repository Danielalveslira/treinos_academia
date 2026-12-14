\ir _helpers/auth_session.sql
begin;
create extension if not exists pgtap with schema extensions;
set local search_path = public, extensions, pg_temp;
select no_plan();

insert into auth.users(id,aud,role,email,email_confirmed_at,raw_app_meta_data,raw_user_meta_data,created_at,updated_at)
values ('a9a00000-0000-0000-0000-000000000001','authenticated','authenticated',
  'receipt-guard@example.invalid',now(),'{}','{}',now(),now());
insert into public.exercise_catalog(id,provider,provider_exercise_id,name,primary_muscle,muscles,category,instructions,status)
values ('a9c00000-0000-0000-0000-000000000001','evolutus_dataset','receipt-guard','Supino','peito',array['peito'],'forca',array['Empurre'],'published');
insert into public.exercises(id,user_id,name,muscle_group,source,provider,provider_exercise_id,type)
values ('a9e00000-0000-0000-0000-000000000001','a9a00000-0000-0000-0000-000000000001',
  'Supino','Peito','catalog','evolutus_dataset','receipt-guard','strength');
select pg_temp.set_test_user('a9a00000-0000-0000-0000-000000000001',true);

create temp table payloads as select
  jsonb_build_object('exercise_id','a9e00000-0000-0000-0000-000000000001',
    'date',current_date,'type','strength','set_details','[{"weight":20,"reps":10}]'::jsonb,
    'sets',1,'note','') as original,
  jsonb_build_object('exercise_id','a9e00000-0000-0000-0000-000000000001',
    'date',current_date,'type','strength','set_details','[{"weight":40,"reps":10}]'::jsonb,
    'sets',1,'note','') as changed;

create temp table first_result as select public.sync_workout_mutations(jsonb_build_array(
  jsonb_build_object('mutation_id','a9b00000-0000-0000-0000-000000000001',
    'operation','workout.create','entity_id','a9f00000-0000-0000-0000-000000000001',
    'payload',(select original from payloads)))) as result;
select is((select result->'results'->0->>'status' from first_result),'applied',
  'primeiro envio cria o treino');
select ok((select request_hash is not null from public.offline_mutation_receipts
  where mutation_id='a9b00000-0000-0000-0000-000000000001'),
  'recibo novo registra o conteúdo enviado');

select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000001','operation','workout.create',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'payload',(select changed from payloads))))->'results'->0->>'code'),
  'RECEIPT_CONTENT_CONFLICT','outro conteúdo sob o mesmo mutation_id exige nova identidade');
select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000001','operation','workout.update',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'payload',(select changed from payloads))))->'results'->0->>'code'),
  'MUTATION_ID_REUSED','reuso do id com outra operação é recusado');
select is((select set_details->0->>'weight' from public.workouts
  where id='a9f00000-0000-0000-0000-000000000001'), '20',
  'reuso não altera o treino');

-- Simula um recibo gravado antes da coluna request_hash existir.
update public.offline_mutation_receipts set request_hash=null
  where mutation_id='a9b00000-0000-0000-0000-000000000001';
select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000001','operation','workout.create',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'payload',(select original from payloads))))->'results'->0->>'status'),
  'already_applied','recibo antigo com conteúdo equivalente continua idempotente');
select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000001','operation','workout.create',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'payload',(select changed from payloads))))->'results'->0->>'status'),
  'conflict','recibo antigo não confirma uma edição posterior diferente');
select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000001','operation','workout.create',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'payload',(select changed from payloads))))->'results'->0->>'code'),
  'RECEIPT_CONTENT_CONFLICT','recibo antigo sinaliza que a recuperação precisa de nova identidade');
update public.offline_mutation_receipts
  set request_hash=md5((select original::text from payloads))
  where mutation_id='a9b00000-0000-0000-0000-000000000001';

select pg_sleep(0.002);
update public.workouts set set_details='[{"weight":30,"reps":10}]'::jsonb
  where id='a9f00000-0000-0000-0000-000000000001';
create temp table replay as select public.sync_workout_mutations(jsonb_build_array(
  jsonb_build_object('mutation_id','a9b00000-0000-0000-0000-000000000001',
    'operation','workout.create','entity_id','a9f00000-0000-0000-0000-000000000001',
    'payload',(select original from payloads)))) as result;
select is((select result->'results'->0->>'status' from replay),'already_applied',
  'reenvio idempotente permanece confirmado');
select is((select (result->'results'->0->>'server_updated_at')::timestamptz from replay),
  (select server_updated_at from public.offline_mutation_receipts
   where mutation_id='a9b00000-0000-0000-0000-000000000001'),
  'replay devolve a versão original do recibo');
select isnt((select (result->'results'->0->>'server_updated_at')::timestamptz from replay),
  (select updated_at from public.workouts where id='a9f00000-0000-0000-0000-000000000001'),
  'versão posterior de outro dispositivo não vira base implícita');

select is((public.sync_workout_mutations(jsonb_build_array(jsonb_build_object(
  'mutation_id','a9b00000-0000-0000-0000-000000000002','operation','workout.update',
  'entity_id','a9f00000-0000-0000-0000-000000000001',
  'base_updated_at',(select server_updated_at from public.offline_mutation_receipts
    where mutation_id='a9b00000-0000-0000-0000-000000000001'),
  'payload',(select changed from payloads))))->'results'->0->>'status'), 'conflict',
  'segunda edição preserva conflito real entre dispositivos');
select * from finish();
rollback;
