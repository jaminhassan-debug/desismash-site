create table public.mail_campaigns(
 id uuid primary key default gen_random_uuid(), subject text not null, body text not null, segment text not null,
 state text default 'draft' not null, updated timestamptz default now() not null,
 accepted int default 0, failed int default 0);
create table public.mail_contacts(email text primary key, token uuid unique not null default gen_random_uuid(), stopped timestamptz);
alter table public.mail_campaigns enable row level security;
alter table public.mail_contacts enable row level security;
revoke all on public.mail_campaigns,public.mail_contacts from public,anon,authenticated;
grant select,insert,update on public.mail_campaigns,public.mail_contacts to service_role;
create function public.mail_audience() returns table(email text, purchases bigint, last_seen timestamptz)
language sql stable security invoker set search_path='' as $$
 select lower(trim(c.email)),sum(c.orders)::bigint,max(c.last_order_at)
 from public.customer_summary c
 where c.marketing_consent and c.marketing_consent_at is not null and trim(c.email) ~ '^[^@[:space:],;<>]+@[^@[:space:],;<>]+[.][^@[:space:],;<>]+$'
 and not exists(select from public.mail_contacts m where m.email=lower(trim(c.email)) and stopped is not null)
 group by 1
$$;
revoke all on function public.mail_audience() from public,anon,authenticated;
grant execute on function public.mail_audience() to service_role;
create function public.stop_mail(k uuid) returns void language plpgsql security invoker set search_path='' as $$
declare address text;
begin
 update public.mail_contacts set stopped=now() where token=k returning email into address;
 if address is null then raise exception 'Invalid link'; end if;
 update public.customers set marketing_consent=false,marketing_consent_at=null where lower(trim(email))=address;
end $$;
revoke all on function public.stop_mail(uuid) from public,anon,authenticated;
grant execute on function public.stop_mail(uuid) to service_role;
create function public.mail_consent_guard() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if new.marketing_consent and (exists(select from public.mail_contacts where email=lower(trim(new.email)) and stopped is not null)
 or (tg_op='UPDATE' and lower(trim(old.email)) is distinct from lower(trim(new.email)) and old.marketing_consent and old.marketing_consent_at is not distinct from new.marketing_consent_at)) then
 new.marketing_consent=false; new.marketing_consent_at=null;
 end if; return new;
end $$;
revoke all on function public.mail_consent_guard() from public,anon,authenticated;
create trigger mail_consent_guard before insert or update of email,marketing_consent on public.customers for each row execute function public.mail_consent_guard();