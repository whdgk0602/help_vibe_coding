create view public.upcoming_appointments
with (security_invoker = true) as
select a.id, a.starts_at, a.status, d.name as doctor_name, d.department
from public.appointments a
join public.doctors d on d.id = a.doctor_id
where a.starts_at > now() and a.status <> 'cancelled';
