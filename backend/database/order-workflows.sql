BEGIN;
CREATE OR REPLACE FUNCTION owl.shipment_guard () RETURNS trigger LANGUAGE plpgsql
SET
  search_path = owl,
  pg_temp AS $$
  DECLARE i orders;

  BEGIN
  SELECT
    * INTO i
  FROM
    orders
  WHERE
    order_id = NEW.order_id
  FOR UPDATE;

  IF NEW.leg = 'seller_to_hub' THEN PERFORM require_role (NEW.created_by, 'seller');

  IF NEW.created_by <> i.seller_id
  OR i.fulfillment_status <> 'awaiting_seller_shipment' THEN RAISE EXCEPTION 'Only owning seller can ship this item to hub';

  END IF;

  IF i.cancellation_status = 'pending' THEN RAISE EXCEPTION 'Cancellation review is pending';

  END IF;

  ELSIF NEW.leg = 'hub_to_buyer' THEN
  IF NOT has_role (NEW.created_by, 'qc') THEN PERFORM require_role (NEW.created_by, 'admin');

  END IF;

  IF i.fulfillment_status <> 'ready_to_ship'
  OR NOT EXISTS (
    SELECT
      1
    FROM
      qc_inspections
    WHERE
      order_id = i.order_id
      AND result = 'pass'
  ) THEN RAISE EXCEPTION 'Saved QC PASS required before buyer dispatch';

  END IF;

  ELSE PERFORM require_role (NEW.created_by, 'qc');

  IF i.fulfillment_status <> 'qc_failed' THEN RAISE EXCEPTION 'Only QC-failed items can be returned';

  END IF;

  END IF;

  RETURN NEW;

  END;
$$;
CREATE OR REPLACE FUNCTION owl.request_cancellation (p_buyer BIGINT, p_order BIGINT, p_reason TEXT) RETURNS BIGINT LANGUAGE plpgsql
SET
  search_path = owl,
  pg_temp AS $$
  DECLARE v_id BIGINT;

  BEGIN PERFORM require_role (p_buyer, 'buyer');

  IF NOT EXISTS (
    SELECT
      1
    FROM
      orders o
      JOIN orders i USING (order_id)
    WHERE
      o.order_id = p_order
      AND o.buyer_id = p_buyer
      AND i.fulfillment_status IN ('awaiting_payment', 'awaiting_seller_shipment')
  ) THEN RAISE EXCEPTION 'Cancellation request allowed only before seller handover in this prototype';

  END IF;

  IF p_reason IS NULL
  OR length(trim(p_reason)) = 0 THEN RAISE EXCEPTION 'Cancellation reason required';

  END IF;

  UPDATE orders
  SET
    cancellation_reason = p_reason,
    cancellation_status = 'pending',
    cancellation_created_at = now()
  WHERE
    order_id = p_order
    AND buyer_id = p_buyer
    AND cancellation_status IS NULL
    AND fulfillment_status IN ('awaiting_payment', 'awaiting_seller_shipment')
  RETURNING
    order_id INTO v_id;

  IF NOT FOUND THEN RAISE EXCEPTION 'Cancellation was already requested';

  END IF;

  RETURN v_id;

  END;
$$;
COMMIT;
