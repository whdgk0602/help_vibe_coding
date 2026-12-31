-- 승객과 운전자 둘 다 취소할 수 있어야 하는데 UPDATE 정책으로는 복잡해서 함수로 처리
create or replace function public.cancel_booking(p_booking_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if not exists (select 1 from bookings where id = p_booking_id and status = 'booked') then
    raise exception '취소할 수 없는 예약입니다';
  end if;

  update bookings set status = 'cancelled' where id = p_booking_id;
end;
$$;
