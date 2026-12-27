create policy "판매 중인 상품 공개" on public.products
  for select using (on_sale);

create policy "내 배송지" on public.shipping_addresses
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 주문은 서버(관리자 키)에서만 만들고 바꾼다. 회원은 조회만 가능
revoke all on public.orders, public.order_items from anon;
revoke insert, update, delete on public.orders, public.order_items from authenticated;

create policy "내 주문 조회" on public.orders
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy "내 주문 상품 조회" on public.order_items
  for select to authenticated
  using (
    order_id in (select o.id from public.orders o where o.user_id = (select auth.uid()))
  );

create policy "후기 공개" on public.product_reviews
  for select using (true);

-- 결제한 상품에만 후기를 쓸 수 있다
create policy "구매자만 후기 작성" on public.product_reviews
  for insert to authenticated
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1
      from public.orders o
      join public.order_items i on i.order_id = o.id
      where o.user_id = (select auth.uid())
        and o.status in ('paid', 'shipped')
        and i.product_id = product_reviews.product_id
    )
  );

create policy "내 후기 삭제" on public.product_reviews
  for delete to authenticated
  using ((select auth.uid()) = user_id);
