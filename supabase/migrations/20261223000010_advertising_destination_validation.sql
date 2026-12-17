set local lock_timeout='5s';
set local statement_timeout='30s';
-- Validação na borda persistida: create/edit antigos e novos passam pela tabela privada.
-- NOT VALID preserva rascunhos legados; o CHECK vale imediatamente para escritas novas.
create function private.safe_ad_destination(value text) returns boolean
language sql immutable strict set search_path='' as $$
 select length(value) between 12 and 300
  and value !~ '[[:cntrl:][:space:]]'
  and position(chr(92) in value)=0
  and value !~* '%(0[0-9a-f]|1[0-9a-f]|7f|5c)'
  and position('%' in regexp_replace(value, '%[0-9A-Fa-f]{2}', '', 'g'))=0
  and value ~ '^https://([A-Za-z0-9]+(-[A-Za-z0-9]+)*\.)+[A-Za-z]{2,63}(:[0-9]{1,5})?([/?#][^[:space:]]*)?$'
  and value !~ '@'
  and value !~ '#'
  and (substring(value from '^https://[^/:]+:([0-9]{1,5})') is null
   or substring(value from '^https://[^/:]+:([0-9]{1,5})')::integer between 1 and 65535)
$$;
revoke all on function private.safe_ad_destination(text) from public,anon,authenticated,service_role;
alter table private.advertising_drafts add constraint advertising_drafts_safe_destination
 check (private.safe_ad_destination(destination)) not valid;
