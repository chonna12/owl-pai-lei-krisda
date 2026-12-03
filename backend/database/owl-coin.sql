-- Demo wallet ledger. One coin equals one THB in the existing order calculation.
BEGIN;
SET LOCAL search_path TO owl, public;

CREATE TABLE IF NOT EXISTS owl_coin_entries (
  entry_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  user_id bigint NOT NULL REFERENCES users,
  kind text NOT NULL CHECK (kind IN ('deposit','withdrawal','purchase','sale','refund')),
  amount numeric(14,2) NOT NULL,
  reference text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, kind, reference),
  CHECK ((kind IN ('withdrawal','purchase') AND amount < 0)
    OR (kind IN ('deposit','sale','refund') AND amount > 0))
);

CREATE OR REPLACE FUNCTION owl_coin_move(p_user bigint, p_kind text, p_amount numeric, p_ref text)
RETURNS void LANGUAGE plpgsql SET search_path = owl, pg_temp AS $$
DECLARE
  balance numeric;
  existing numeric;
BEGIN
  PERFORM pg_advisory_xact_lock(hashtextextended('owl-coin:' || p_user, 0));
  SELECT amount INTO existing FROM owl_coin_entries
  WHERE user_id=p_user AND kind=p_kind AND reference=p_ref;
  IF FOUND THEN
    IF p_amount IS NOT NULL AND existing IS DISTINCT FROM p_amount THEN
      RAISE EXCEPTION 'This transaction reference already has a different amount';
    END IF;
    RETURN;
  END IF;

  IF p_kind = 'withdrawal' THEN PERFORM require_role(p_user, 'seller'); END IF;
  IF p_kind = 'withdrawal' OR p_amount < 0 THEN
    SELECT coalesce(sum(amount),0) INTO balance FROM owl_coin_entries WHERE user_id=p_user;
    IF p_kind = 'withdrawal' AND p_amount IS NULL THEN
      IF balance <= 0 THEN RAISE EXCEPTION 'No Owl Coin available to withdraw'; END IF;
      p_amount := -balance;
    ELSIF balance + p_amount < 0 THEN
      IF p_kind = 'withdrawal' THEN RAISE EXCEPTION 'Withdrawal exceeds your Owl Coin balance'; END IF;
      RAISE EXCEPTION 'Insufficient Owl Coin. Top up from your wallet.';
    END IF;
  END IF;

  IF p_amount <> 0 THEN
    INSERT INTO owl_coin_entries (user_id, kind, amount, reference)
    VALUES (p_user, p_kind, p_amount, p_ref);
  END IF;
END;
$$;

CREATE OR REPLACE FUNCTION owl_coin_checkout(p_user bigint, p_order bigint)
RETURNS void LANGUAGE plpgsql SET search_path = owl, pg_temp AS $$
DECLARE
  admin_key bigint;
  payment_key bigint;
  captured payments;
  reference text := 'owl-coin-order-' || p_order;
BEGIN
  PERFORM require_role(p_user, 'buyer');
  IF NOT EXISTS (SELECT FROM orders WHERE order_id=p_order AND buyer_id=p_user) THEN
    RAISE EXCEPTION 'Order not found';
  END IF;
  SELECT user_id INTO admin_key FROM users
  WHERE has_role(user_id, 'admin') ORDER BY user_id LIMIT 1;
  IF admin_key IS NULL THEN RAISE EXCEPTION 'Payment verifier is unavailable'; END IF;

  -- Use the existing inventory and queue transaction, then debit its captured amount.
  payment_key := confirm_payment(admin_key,p_order,reference,'owl_coin');
  SELECT * INTO STRICT captured FROM payments WHERE payment_id=payment_key;
  IF EXISTS (SELECT FROM orders WHERE order_id=p_order AND cancellation_status='pending') THEN
    RAISE EXCEPTION 'Cancellation review is pending';
  END IF;
  PERFORM owl_coin_move(p_user,'purchase',-captured.amount,reference);
END;
$$;

CREATE OR REPLACE FUNCTION owl_coin_credit_sale()
RETURNS trigger LANGUAGE plpgsql SET search_path = owl, pg_temp AS $$
BEGIN
  IF EXISTS (SELECT FROM payments WHERE order_id=NEW.order_id AND status='captured' AND method='owl_coin') THEN
    PERFORM owl_coin_move(NEW.seller_id,'sale',NEW.unit_price,'order-' || NEW.order_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS owl_coin_sale ON orders;
CREATE TRIGGER owl_coin_sale AFTER UPDATE OF status ON orders
FOR EACH ROW WHEN (NEW.status = 'completed' AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION owl_coin_credit_sale();

CREATE OR REPLACE FUNCTION owl_coin_credit_refund()
RETURNS trigger LANGUAGE plpgsql SET search_path = owl, pg_temp AS $$
DECLARE buyer_key bigint;
BEGIN
  IF EXISTS (SELECT FROM payments WHERE payment_id=NEW.payment_id AND method='owl_coin') THEN
    SELECT buyer_id INTO STRICT buyer_key FROM orders WHERE order_id=NEW.order_id;
    PERFORM owl_coin_move(buyer_key,'refund',NEW.amount,'refund-' || NEW.refund_id);
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS owl_coin_refund ON refunds;
CREATE TRIGGER owl_coin_refund AFTER UPDATE OF status ON refunds
FOR EACH ROW WHEN (NEW.status = 'paid' AND OLD.status IS DISTINCT FROM NEW.status)
EXECUTE FUNCTION owl_coin_credit_refund();
CREATE OR REPLACE FUNCTION create_payout (p_admin BIGINT, p_seller BIGINT, p_bank BIGINT) RETURNS BIGINT LANGUAGE plpgsql
SET
  search_path = owl,
  pg_temp AS $$
  DECLARE b users;

  v_payout BIGINT;

  v_total NUMERIC;

  ids BIGINT[];

  BEGIN PERFORM require_role (p_admin, 'admin');

  -- Serialize settlement batches for the same seller.
  PERFORM 1
  FROM
    users
  WHERE
    user_id = p_seller
    AND seller_status IS NOT NULL
  FOR UPDATE;

  SELECT
    * INTO b
  FROM
    users
  WHERE
    user_id = p_bank
    AND user_id = p_seller
    AND bank_verified
    AND NOT bank_archived;

  IF NOT FOUND THEN RAISE EXCEPTION 'Verified bank account owned by seller required';

  END IF;

  SELECT
    array_agg(i.order_id),
    sum(i.unit_price) INTO ids,
    v_total
  FROM
    orders i
    JOIN orders o USING (order_id)
  WHERE
    i.seller_id = p_seller
    AND o.status = 'completed'
    AND i.fulfillment_status = 'completed'
    AND EXISTS (
      SELECT
        1
      FROM
        payments p
      WHERE
        p.order_id = o.order_id
        AND p.status = 'captured' AND p.method <> 'owl_coin'
    )
    AND NOT EXISTS (
      SELECT
        1
      FROM
        refunds r
      WHERE
        r.order_id = o.order_id
    )
    AND NOT EXISTS (
      SELECT
        1
      FROM
        payout_items pi
      WHERE
        pi.order_id = i.order_id
    );

  IF ids IS NULL THEN RAISE EXCEPTION 'No completed unpaid sales eligible for payout';

  END IF;

  INSERT INTO
    payouts (
      seller_id,
      bank_account_id,
      bank_name_snapshot,
      account_holder_snapshot,
      account_number_snapshot,
      amount,
      created_by
    )
  VALUES
    (
      p_seller,
      p_bank,
      b.bank_name,
      b.account_holder,
      b.account_number,
      v_total,
      p_admin
    )
  RETURNING
    payout_id INTO v_payout;

  INSERT INTO
    payout_items
  SELECT
    v_payout,
    i.order_id,
    i.unit_price
  FROM
    orders i
  WHERE
    i.order_id = ANY (ids);

  PERFORM log_action (p_admin, 'payout_created', 'payout', v_payout);

  RETURN v_payout;

  END;
$$;
COMMIT;
