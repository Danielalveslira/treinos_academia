-- A receipt identifies the exact operation sent by the client. Replays return the version
-- produced by that operation, not a newer version written by another device. The wrapper keeps
-- the existing RPC and payload contract for deployed clients.
set local lock_timeout = '5s';

alter table public.offline_mutation_receipts
  add column if not exists request_hash text;

alter function private.apply_workout_mutation(uuid, jsonb)
  rename to apply_workout_mutation_previous;

create function private.apply_workout_mutation(p_uid uuid, p_item jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_mid uuid;
  v_eid uuid;
  v_receipt public.offline_mutation_receipts%rowtype;
  v_row public.workouts%rowtype;
  v_result jsonb;
  v_hash text;
begin
  -- Let the existing validator report malformed input using its established error codes.
  if jsonb_typeof(p_item) <> 'object'
    or coalesce(p_item->>'mutation_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
    or coalesce(p_item->>'entity_id', '') !~* '^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$'
  then
    return private.apply_workout_mutation_previous(p_uid, p_item);
  end if;

  v_mid := (p_item->>'mutation_id')::uuid;
  v_eid := (p_item->>'entity_id')::uuid;
  v_hash := md5(coalesce(p_item->'payload', 'null'::jsonb)::text);
  perform pg_advisory_xact_lock(hashtextextended(p_uid::text || ':' || v_mid::text, 0));

  select * into v_receipt from public.offline_mutation_receipts
    where user_id = p_uid and mutation_id = v_mid;
  if found then
    if v_receipt.operation is distinct from p_item->>'operation'
      or v_receipt.entity_id is distinct from v_eid
    then
      return jsonb_build_object('mutation_id', v_mid, 'entity_id', v_eid,
        'status', 'rejected', 'code', 'MUTATION_ID_REUSED');
    end if;
    select * into v_row from public.workouts where id = v_eid and user_id = p_uid;
    if p_item ? 'payload' and v_receipt.request_hash is not null
      and v_receipt.request_hash <> v_hash
    then
      return jsonb_build_object('mutation_id', v_mid, 'entity_id', v_eid,
        'status', 'conflict', 'code', 'RECEIPT_CONTENT_CONFLICT',
        'server_row', case when found then to_jsonb(v_row) end);
    end if;
    -- Old receipts have no payload hash. Confirm them only when the current row still
    -- matches every field sent by the client. A changed payload then remains a visible
    -- conflict instead of being silently ACKed and lost on an older PWA installation.
    if v_receipt.request_hash is null and p_item ? 'payload'
      and v_receipt.operation <> 'workout.delete'
      and (jsonb_typeof(p_item->'payload') is distinct from 'object' or not found or exists (
        select 1 from jsonb_each(case when jsonb_typeof(p_item->'payload') = 'object'
          then p_item->'payload' else '{}'::jsonb end) as field(key, value)
        where to_jsonb(v_row)->field.key is distinct from field.value
      ))
    then
      return jsonb_build_object('mutation_id', v_mid, 'entity_id', v_eid,
        'status', 'conflict', 'code', 'RECEIPT_CONTENT_CONFLICT',
        'server_row', case when found then to_jsonb(v_row) end);
    end if;
    return jsonb_build_object('mutation_id', v_mid, 'entity_id', v_eid,
      'status', 'already_applied', 'server_updated_at', v_receipt.server_updated_at,
      'row', case when found then to_jsonb(v_row) end);
  end if;

  v_result := private.apply_workout_mutation_previous(p_uid, p_item);
  if v_result->>'status' in ('applied', 'already_applied') then
    update public.offline_mutation_receipts
      set request_hash = v_hash
      where user_id = p_uid and mutation_id = v_mid and request_hash is null;
  end if;
  return v_result;
end;
$$;

revoke all on function private.apply_workout_mutation(uuid, jsonb),
  private.apply_workout_mutation_previous(uuid, jsonb)
  from public, anon, authenticated, service_role;
