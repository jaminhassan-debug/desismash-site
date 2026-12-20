-- Run once in the Supabase SQL editor before deploying the Kitchen update.
begin;
create table public.kitchen_costs as
  select id as order_id, 0::integer as pennies from public.orders with no data;
alter table public.kitchen_costs
  add primary key(order_id),
  add foreign key(order_id) references public.orders(id) on delete cascade,
  alter column pennies set not null,
  add check(pennies >= 0);
alter table public.kitchen_costs enable row level security;
revoke all on public.kitchen_costs from public, anon, authenticated;

create function public.kitchen_management() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.staff s join auth.users u
    on lower(trim(s.email))=lower(u.email)
    where u.id=auth.uid() and s.role in ('owner','manager'));
$$;
revoke all on function public.kitchen_management() from public, anon;
grant execute on function public.kitchen_management() to authenticated;
grant select on public.kitchen_costs to authenticated;
create policy cost_read on public.kitchen_costs for select to authenticated
  using ((select public.kitchen_management()));

create function public.kitchen_amend(p jsonb) returns void
language plpgsql security definer set search_path = '' as $$
declare
  ticket public.orders%rowtype;
  previous integer;
  amount integer := (p->>'cost')::integer;
  service_time timestamptz;
begin
  if not public.kitchen_management() then raise exception 'Manager access required'; end if;
  select * into strict ticket from public.orders where id::text=p->>'id' for update;
  select pennies into previous from public.kitchen_costs where order_id=ticket.id;
  if previous is distinct from (p->>'previous')::integer
     or ticket.status is distinct from p->>'status'
     or ticket.slot_at is distinct from (p->>'original')::timestamptz
     or ticket.notes is distinct from p->>'before' then
    raise exception 'Order changed. Close and refresh before editing.';
  end if;
  if p ? 'slot' then
    if ticket.status not in ('new','accepted','cooking','ready') then
      raise exception 'Only open tickets can be amended';
    end if;
    service_time := (p->>'slot')::timestamp at time zone 'Europe/London';
    if service_time is null or length(p->>'notes')>1000 then raise exception 'Check time and notes'; end if;
    update public.orders set slot_at=service_time, notes=p->>'notes' where id=ticket.id;
  end if;
  if amount is null then
    delete from public.kitchen_costs where order_id=ticket.id;
  else
    insert into public.kitchen_costs(order_id,pennies) values(ticket.id,amount)
      on conflict(order_id) do update set pennies=excluded.pennies;
  end if;
end;
$$;
revoke all on function public.kitchen_amend(jsonb) from public, anon;
grant execute on function public.kitchen_amend(jsonb) to authenticated;
commit;
