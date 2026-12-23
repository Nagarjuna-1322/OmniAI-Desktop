create schema if not exists omni_private;
revoke all on schema omni_private from public, anon, authenticated;
create table omni_private.request_counts(
  day_utc date primary key,
  minute_utc timestamptz not null,
  requests integer not null,
  bursts integer not null
);
alter table omni_private.request_counts enable row level security;
revoke all on omni_private.request_counts from public, anon, authenticated;
grant usage on schema omni_private to service_role;
grant select,insert,update on omni_private.request_counts to service_role;

create function public.omniai_take_slot() returns boolean
language plpgsql security invoker set search_path = '' as $$
declare
  bucket timestamptz := date_trunc('minute', now());
  accepted integer;
begin
  insert into omni_private.request_counts as c values
    ((now() at time zone 'UTC')::date,bucket,1,1)
  on conflict (day_utc) do update
    set requests=c.requests+1,
        minute_utc=bucket,
        bursts=case when c.minute_utc=bucket then c.bursts+1 else 1 end
    where c.requests < 100 and (c.minute_utc<>bucket or c.bursts<12)
  returning requests into accepted;
  return accepted is not null;
end;
$$;
revoke execute on function public.omniai_take_slot() from public, anon, authenticated;
grant execute on function public.omniai_take_slot() to service_role;
