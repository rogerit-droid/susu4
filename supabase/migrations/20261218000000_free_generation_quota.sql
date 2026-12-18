-- Free-tier quota for self-hosted ACE-Step generation.
-- Run in Supabase SQL editor (Production and Preview as needed).

create table if not exists public.free_generation_usage (
  user_id uuid not null,
  period_start timestamptz not null,
  used integer not null default 0,
  primary key (user_id, period_start)
);

grant select, insert, update on public.free_generation_usage to service_role;

create or replace function public.consume_free_generation(
  p_user_id uuid,
  p_limit integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
  v_period timestamptz := date_trunc('month', now());
  v_used integer;
begin
  insert into public.free_generation_usage (user_id, period_start, used)
  values (p_user_id, v_period, 1)
  on conflict (user_id, period_start)
  do update set used = public.free_generation_usage.used + 1
  returning used into v_used;

  return jsonb_build_object(
    'allowed', v_used <= p_limit,
    'used', v_used,
    'limit', p_limit,
    'remaining', greatest(p_limit - v_used, 0),
    'period_start', v_period
  );
end;
$$;

revoke all on function public.consume_free_generation(uuid, integer) from public, anon, authenticated;
grant execute on function public.consume_free_generation(uuid, integer) to service_role;
