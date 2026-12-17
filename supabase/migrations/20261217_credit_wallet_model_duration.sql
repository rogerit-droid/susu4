-- Suno Like Studio: model + duration based customer Credits wallet.
-- Apply to an isolated Preview Supabase project first. Service-role-only RPCs; no browser policies.

alter table public.orders add column if not exists plan_code text;
alter table public.orders add column if not exists credits bigint;
alter table public.orders add column if not exists duration_days integer not null default 30;

create table if not exists public.credit_lots (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  source_type text not null check (source_type in ('purchase','admin','refund')),
  source_ref text not null,
  plan_code text,
  credits_total bigint not null check (credits_total > 0),
  credits_remaining bigint not null check (credits_remaining >= 0),
  expires_at timestamptz not null,
  created_at timestamptz not null default now(),
  unique(user_id, source_type, source_ref)
);
create index if not exists credit_lots_user_expiry_idx on public.credit_lots(user_id, expires_at, created_at);

create table if not exists public.credit_ledger (
  id bigserial primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  lot_id uuid references public.credit_lots(id),
  event_type text not null check (event_type in ('grant','reserve','consume','refund','expire','adjust')),
  amount bigint not null,
  reference text not null,
  model text,
  duration_seconds integer,
  created_at timestamptz not null default now(),
  unique(user_id, event_type, reference, lot_id)
);
create index if not exists credit_ledger_user_created_idx on public.credit_ledger(user_id, created_at desc);

create table if not exists public.generation_credit_rates (
  id bigserial primary key,
  model text not null,
  min_duration_seconds integer not null check (min_duration_seconds > 0),
  max_duration_seconds integer not null check (max_duration_seconds >= min_duration_seconds),
  credits bigint not null check (credits > 0),
  enabled boolean not null default true,
  updated_at timestamptz not null default now(),
  unique(model, min_duration_seconds, max_duration_seconds)
);

create table if not exists public.credit_reservations (
  id uuid primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  model text not null,
  duration_seconds integer not null,
  credits bigint not null check (credits > 0),
  status text not null check (status in ('reserved','consumed','refunded')),
  created_at timestamptz not null default now(),
  completed_at timestamptz
);

alter table public.credit_lots enable row level security;
alter table public.credit_ledger enable row level security;
alter table public.generation_credit_rates enable row level security;
alter table public.credit_reservations enable row level security;
revoke all on public.credit_lots, public.credit_ledger, public.generation_credit_rates, public.credit_reservations from anon, authenticated;

create or replace function public.reserve_generation_credits(
  p_user_id uuid, p_request_id uuid, p_model text, p_duration_seconds integer
) returns jsonb language plpgsql security definer set search_path=public as $$
declare
  v_rate generation_credit_rates;
  v_existing credit_reservations;
  v_needed bigint;
  v_lot credit_lots;
  v_take bigint;
  v_balance bigint;
begin
  if p_duration_seconds is null or p_duration_seconds < 1 or p_duration_seconds > 3600 then
    raise exception 'Invalid duration';
  end if;
  select * into v_existing from credit_reservations where id=p_request_id;
  if found then
    if v_existing.user_id <> p_user_id then raise exception 'Reservation owner mismatch'; end if;
    return jsonb_build_object('reservation_id',v_existing.id,'credits',v_existing.credits,'status',v_existing.status);
  end if;
  select * into v_rate from generation_credit_rates
    where enabled and upper(model)=upper(p_model)
      and p_duration_seconds between min_duration_seconds and max_duration_seconds
    order by (max_duration_seconds-min_duration_seconds), min_duration_seconds
    limit 1;
  if not found then raise exception 'CREDIT_RATE_NOT_CONFIGURED'; end if;
  v_needed := v_rate.credits;
  select coalesce(sum(credits_remaining),0) into v_balance from credit_lots
    where user_id=p_user_id and expires_at>now() and credits_remaining>0;
  if v_balance < v_needed then raise exception 'INSUFFICIENT_CREDITS'; end if;
  insert into credit_reservations(id,user_id,model,duration_seconds,credits,status)
    values(p_request_id,p_user_id,v_rate.model,p_duration_seconds,v_needed,'reserved');
  for v_lot in select * from credit_lots
    where user_id=p_user_id and expires_at>now() and credits_remaining>0
    order by expires_at,created_at,id for update
  loop
    exit when v_needed=0;
    v_take := least(v_needed,v_lot.credits_remaining);
    update credit_lots set credits_remaining=credits_remaining-v_take where id=v_lot.id;
    insert into credit_ledger(user_id,lot_id,event_type,amount,reference,model,duration_seconds)
      values(p_user_id,v_lot.id,'reserve',-v_take,p_request_id::text,v_rate.model,p_duration_seconds);
    v_needed := v_needed-v_take;
  end loop;
  return jsonb_build_object('reservation_id',p_request_id,'credits',v_rate.credits,'status','reserved');
end $$;

create or replace function public.finish_generation_credits(p_user_id uuid,p_request_id uuid,p_success boolean)
returns text language plpgsql security definer set search_path=public as $$
declare r credit_reservations; l credit_lots;
begin
  select * into r from credit_reservations where id=p_request_id for update;
  if not found or r.user_id<>p_user_id then return 'ignored'; end if;
  if r.status <> 'reserved' then return r.status; end if;
  if p_success then
    update credit_reservations set status='consumed',completed_at=now() where id=p_request_id;
    insert into credit_ledger(user_id,lot_id,event_type,amount,reference,model,duration_seconds)
      values(p_user_id,null,'consume',0,p_request_id::text,r.model,r.duration_seconds)
      on conflict do nothing;
    return 'consumed';
  end if;
  -- Refund as a new 30-day lot, preserving the original amount and an auditable reference.
  insert into credit_lots(user_id,source_type,source_ref,plan_code,credits_total,credits_remaining,expires_at)
    values(p_user_id,'refund',p_request_id::text,null,r.credits,r.credits,now()+interval '30 days')
    on conflict(user_id,source_type,source_ref) do nothing returning * into l;
  if found then
    insert into credit_ledger(user_id,lot_id,event_type,amount,reference,model,duration_seconds)
      values(p_user_id,l.id,'refund',r.credits,p_request_id::text,r.model,r.duration_seconds);
  end if;
  update credit_reservations set status='refunded',completed_at=now() where id=p_request_id;
  return 'refunded';
end $$;

create or replace function public.apply_payment(p_txid text,p_code text,p_amount bigint) returns text
language plpgsql security definer set search_path=public as $$
declare o orders; v_tx bigint;
begin
  select * into o from orders where code=p_code for update;
  if not found or o.amount<>p_amount or o.status<>'pending' or o.credits is null or o.credits<=0 then return 'ignored'; end if;
  insert into payments(txid,code,amount) values(p_txid,p_code,p_amount) on conflict do nothing;
  get diagnostics v_tx = row_count;
  if v_tx=0 then return 'duplicate'; end if;
  update orders set status='paid' where code=p_code;
  update profiles set premium_until=greatest(now(),coalesce(premium_until,now()),coalesce(trial_ends_at,now()))+make_interval(days=>o.duration_days) where user_id=o.user_id;
  insert into credit_lots(user_id,source_type,source_ref,plan_code,credits_total,credits_remaining,expires_at)
    values(o.user_id,'purchase',o.code,o.plan_code,o.credits,o.credits,now()+make_interval(days=>o.duration_days))
    on conflict(user_id,source_type,source_ref) do nothing;
  insert into credit_ledger(user_id,lot_id,event_type,amount,reference)
    select o.user_id,id,'grant',o.credits,o.code from credit_lots where user_id=o.user_id and source_type='purchase' and source_ref=o.code
    on conflict do nothing;
  return 'paid';
end $$;

revoke execute on function public.reserve_generation_credits(uuid,uuid,text,integer) from public,anon,authenticated;
revoke execute on function public.finish_generation_credits(uuid,uuid,boolean) from public,anon,authenticated;
revoke execute on function public.apply_payment(text,text,bigint) from public,anon,authenticated;
grant execute on function public.reserve_generation_credits(uuid,uuid,text,integer) to service_role;
grant execute on function public.finish_generation_credits(uuid,uuid,boolean) to service_role;
grant execute on function public.apply_payment(text,text,bigint) to service_role;
