-- Used by the dashboard: how much does each client still owe?
create view public.client_balances as
select
  c.id as client_id,
  c.user_id,
  c.name,
  c.email,
  count(i.id) filter (where i.status = 'sent') as open_invoices,
  coalesce(sum(i.total_cents) filter (where i.status = 'sent'), 0) as outstanding_cents
from public.clients c
left join public.invoices i on i.client_id = c.id
group by c.id, c.user_id, c.name, c.email;
