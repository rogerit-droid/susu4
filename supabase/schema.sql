create table profiles(user_id uuid primary key references auth.users on delete cascade, trial_ends_at timestamptz, premium_until timestamptz);
create table trial_claims(email text primary key);
create table orders(code text primary key, user_id uuid not null references auth.users on delete cascade, amount bigint not null, status text not null default 'pending', created_at timestamptz default now());
create table payments(txid text primary key, code text not null, amount bigint not null, created_at timestamptz default now());
alter table profiles enable row level security;
alter table trial_claims enable row level security;
alter table orders enable row level security;
alter table payments enable row level security;
-- Trình duyệt không có policy ghi/đọc; mọi truy cập đi qua server (service role).

create function on_user_confirmed() returns trigger language plpgsql security definer set search_path=public as $$
declare n int;
begin
  if new.email_confirmed_at is null then return new; end if;
  if exists(select 1 from profiles where user_id=new.id) then return new; end if;
  insert into trial_claims values(lower(new.email)) on conflict do nothing;
  get diagnostics n = row_count;
  insert into profiles(user_id,trial_ends_at) values(new.id, case when n=1 then now()+interval '30 days' end);
  return new;
end $$;
create trigger user_confirmed after insert or update of email_confirmed_at on auth.users for each row execute function on_user_confirmed();

create function apply_payment(p_txid text,p_code text,p_amount bigint) returns text language plpgsql security definer set search_path=public as $$
declare o orders;
begin
  select * into o from orders where code=p_code for update;
  if not found or o.amount<>p_amount then return 'ignored'; end if;
  insert into payments(txid,code,amount) values(p_txid,p_code,p_amount) on conflict do nothing;
  if not found or o.status<>'pending' then return 'duplicate'; end if;
  update orders set status='paid' where code=p_code;
  update profiles set premium_until=greatest(now(),coalesce(premium_until,now()),coalesce(trial_ends_at,now()))+interval '30 days' where user_id=o.user_id;
  return 'paid';
end $$;
revoke execute on function apply_payment from public, anon, authenticated;
-- The webhook calls this RPC with the Supabase service-role key.
grant execute on function apply_payment(text,text,bigint) to service_role;
