-- orders have no INSERT policy, this is the only way to create one
CREATE FUNCTION public.place_order(p_product_id integer, p_quantity integer, p_address text)
RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_user uuid := auth.uid();
  v_price integer;
  v_order_id uuid;
BEGIN
  IF v_user IS NULL THEN
    RAISE EXCEPTION 'login required';
  END IF;
  IF p_quantity IS NULL OR p_quantity < 1 THEN
    RAISE EXCEPTION 'invalid quantity';
  END IF;

  UPDATE public.products
  SET stock = stock - p_quantity
  WHERE id = p_product_id AND is_active AND stock >= p_quantity
  RETURNING price_cents INTO v_price;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'out of stock';
  END IF;

  INSERT INTO public.orders (customer_id, product_id, quantity, total_cents, shipping_address)
  VALUES (v_user, p_product_id, p_quantity, v_price * p_quantity, p_address)
  RETURNING id INTO v_order_id;
  RETURN v_order_id;
END;
$$;

REVOKE ALL ON FUNCTION public.place_order(integer, integer, text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.place_order(integer, integer, text) TO authenticated;
