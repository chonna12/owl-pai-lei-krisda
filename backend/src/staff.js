import { validatePhotos } from './photos.js';

const validId = (id) => /^[1-9][0-9]{0,17}$/.test(id);
const clean = (value) => (typeof value === 'string' ? value.trim() : '');

export function mountStaffRoutes(app, pool, account) {
  // The session determines the actor. Each workspace checks its own role.
  const allow = (flag) => (req, res, next) => {
    if (!req.seller[flag]) return res.status(403).json({ error: 'Staff role required.' });
    next();
  };
  const admin = [account, allow('is_admin')];
  const qc = [account, allow('is_qc')];

  app.get('/api/seller/identity', account, async (req, res) => {
    const { rows } = await pool.query(
      'SELECT verification_status AS status, verification_review_note AS note FROM users WHERE user_id=$1',
      [req.seller.user_id],
    );
    res.set('Cache-Control', 'no-store').json(rows[0]);
  });

  app.post('/api/seller/identity', account, async (req, res) => {
    const photo = req.body?.photo;
    try {
      validatePhotos([photo]);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    const result = await pool.query(
      `UPDATE users SET id_document_reference=$2, verification_status='pending',
         verification_submitted_at=now(), verification_reviewed_at=NULL,
         verification_reviewer_id=NULL, verification_review_note=NULL
       WHERE user_id=$1 AND NOT (is_admin OR is_qc)
         AND (verification_status IS NULL OR verification_status='rejected')`,
      [req.seller.user_id, photo],
    );
    if (!result.rowCount)
      return res.status(409).json({ error: 'This account cannot submit a new request right now.' });
    res.status(201).json({ status: 'pending' });
  });

  app.get('/api/admin/identity', admin, async (_req, res) => {
    const { rows } = await pool.query(
      `SELECT user_id, full_name, email, verification_submitted_at
       FROM users WHERE verification_status='pending'
       ORDER BY verification_submitted_at, user_id LIMIT 50`,
    );
    res.set('Cache-Control', 'no-store').json({ rows });
  });

  app.get('/api/admin/identity/:id/photo', admin, async (req, res) => {
    if (!validId(req.params.id)) return res.sendStatus(404);
    const { rows } = await pool.query(
      "SELECT id_document_reference FROM users WHERE user_id=$1 AND verification_status='pending'",
      [req.params.id],
    );
    const match = rows[0]?.id_document_reference.match(
      /^data:(image\/(?:png|jpeg|webp));base64,(.+)$/,
    );
    if (!match) return res.sendStatus(404);
    res.set('Cache-Control', 'no-store').type(match[1]).send(Buffer.from(match[2], 'base64'));
  });

  app.post('/api/admin/identity/:id/review', admin, async (req, res) => {
    const { decision, reason: rawReason } = req.body || {};
    const reason = clean(rawReason);
    if (
      !validId(req.params.id) ||
      !['approve', 'reject'].includes(decision) ||
      reason.length > 2000 ||
      (decision === 'reject' && !reason)
    ) {
      return res.status(400).json({ error: 'Choose a decision and give a reason for rejection.' });
    }

    const client = await pool.connect();
    try {
      await client.query('BEGIN');
      const { rowCount } = await client.query(
        "SELECT user_id FROM users WHERE user_id=$1 AND verification_status='pending' FOR UPDATE",
        [req.params.id],
      );
      if (!rowCount) {
        await client.query('ROLLBACK');
        return res.status(409).json({ error: 'This request is no longer pending.' });
      }
      await client.query('SELECT verify_seller($1,$2,$3,$4)', [
        req.seller.user_id,
        req.params.id,
        decision === 'approve',
        reason,
      ]);
      if (decision === 'approve') {
        await client.query(
          `UPDATE users SET is_seller=true,
             seller_display_name=COALESCE(seller_display_name, full_name),
             seller_status=COALESCE(seller_status, 'active'),
             seller_since=COALESCE(seller_since, now())
           WHERE user_id=$1`,
          [req.params.id],
        );
      }
      // Retain the verification decision and remove the uploaded document after review.
      await client.query(
        "UPDATE users SET id_document_reference='reviewed' WHERE user_id=$1 AND id_document_reference LIKE 'data:image/%'",
        [req.params.id],
      );
      await client.query('COMMIT');
      res.json({ ok: true });
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  });

  app.get('/api/admin/offers', admin, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT f.offer_id, f.condition, f.condition_notes, f.defects, f.asking_price,
             f.available_quantity, p.name, v.size, v.color, u.full_name AS seller_name,
             COALESCE((SELECT json_agg(a.file_reference ORDER BY a.sort_order, a.asset_id)
                       FROM assets a WHERE a.offer_id=f.offer_id), '[]'::json) AS photos
      FROM seller_offers f JOIN users u ON u.user_id=f.seller_id
      JOIN product_variants v USING(variant_id) JOIN products p USING(product_id)
      WHERE f.status='pending' ORDER BY f.offer_id LIMIT 50
    `);
    res.json({ rows });
  });

  app.post('/api/admin/offers/:id/review', admin, async (req, res) => {
    const { decision, reason: rawReason } = req.body || {};
    const reason = clean(rawReason);
    if (
      !validId(req.params.id) ||
      !['approve', 'reject'].includes(decision) ||
      reason.length > 2000 ||
      (decision === 'reject' && !reason)
    )
      return res.status(400).json({ error: 'Choose a decision and give a reason for rejection.' });
    await pool.query('SELECT review_offer($1,$2,$3,$4)', [
      req.seller.user_id,
      req.params.id,
      decision,
      reason,
    ]);
    res.json({ ok: true });
  });

  app.get('/api/admin/refunds', admin, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT r.refund_id, r.order_id, r.status, r.amount, r.reason, r.paid_at,
             r.transfer_reference, p.method, o.product_name_snapshot AS name
      FROM refunds r JOIN payments p USING (payment_id) JOIN orders o ON o.order_id=r.order_id
      WHERE p.method IN ('demo', 'owl_coin')
      ORDER BY CASE r.status WHEN 'requested' THEN 0 WHEN 'approved' THEN 1 ELSE 2 END,
               r.refund_id DESC LIMIT 50
    `);
    res.json({ rows, enabled: process.env.DEMO_PAYMENT === 'true' });
  });

  app.post('/api/admin/refunds/:id/review', admin, async (req, res) => {
    if (process.env.DEMO_PAYMENT !== 'true')
      return res.status(404).json({ error: 'Demo refunds are disabled.' });
    const action = req.body?.action;
    if (!validId(req.params.id) || !['approve', 'pay'].includes(action))
      return res.status(400).json({ error: 'Choose Approve or Record demo refund.' });

    const approve = action === 'approve';
    const call = approve
      ? 'approve_refund($1,r.refund_id)'
      : "record_refund_paid($1,r.refund_id,p.method || '-refund-' || r.refund_id)";
    const params = [req.seller.user_id, req.params.id];
    try {
      const { rowCount } = await pool.query(
        `SELECT ${call} FROM refunds r JOIN payments p USING (payment_id)
         WHERE r.refund_id=$2 AND p.method IN ('demo', 'owl_coin')`,
        params,
      );
      if (!rowCount) return res.status(404).json({ error: 'Demo refund not found.' });
    } catch (error) {
      if (error.code === 'P0001') return res.status(409).json({ error: error.message });
      throw error;
    }
    res.json({ ok: true });
  });

  app.get('/api/admin/cancellations', admin, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT order_id, product_name_snapshot AS name, cancellation_reason,
             fulfillment_status
      FROM orders WHERE cancellation_status='pending'
      ORDER BY cancellation_created_at, order_id LIMIT 50
    `);
    res.json({ rows });
  });

  app.post('/api/admin/cancellations/:id/review', admin, async (req, res) => {
    const decision = req.body?.decision;
    if (!validId(req.params.id) || !['approve', 'reject'].includes(decision))
      return res.status(400).json({ error: 'Choose Approve or Reject.' });

    await pool.query('SELECT review_cancellation($1,$2,$3)', [
      req.seller.user_id,
      req.params.id,
      decision === 'approve',
    ]);
    res.json({ ok: true });
  });

  app.post('/api/qc/orders/:id/ship', qc, async (req, res) => {
    const carrier = clean(req.body?.carrier);
    const tracking = clean(req.body?.tracking);
    const direction = req.body?.direction;
    if (
      !validId(req.params.id) ||
      !carrier ||
      carrier.length > 80 ||
      !tracking ||
      tracking.length > 120 ||
      !['buyer', 'seller'].includes(direction)
    ) {
      return res.status(400).json({ error: 'Enter a carrier and tracking number.' });
    }

    const leg = direction === 'buyer' ? 'hub_to_buyer' : 'hub_to_seller';
    try {
      await pool.query('SELECT create_shipment($1,$2,$3,$4,$5)', [
        req.seller.user_id,
        req.params.id,
        leg,
        carrier,
        tracking,
      ]);
    } catch (error) {
      if (error.code === '23505')
        return res.status(409).json({ error: 'This shipment or tracking number already exists.' });
      throw error;
    }
    res.json({ ok: true });
  });

  app.post('/api/qc/orders/:id/return-delivered', qc, async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid order ID.' });
    await pool.query('SELECT confirm_seller_return($1,$2)', [req.seller.user_id, req.params.id]);
    res.json({ ok: true });
  });

  app.get('/api/qc/orders', qc, async (_req, res) => {
    const { rows } = await pool.query(`
      SELECT o.order_id, o.product_name_snapshot AS name, o.size_snapshot AS size,
             o.color_snapshot AS color, o.defects_snapshot AS defects, o.fulfillment_status,
             COALESCE((SELECT json_agg(a.file_reference ORDER BY a.sort_order, a.asset_id)
                       FROM assets a WHERE a.offer_id=o.offer_id), '[]'::json) AS photos
      FROM orders o WHERE o.fulfillment_status IN ('inbound', 'awaiting_qc', 'ready_to_ship', 'qc_failed', 'return_in_transit')
      ORDER BY o.order_id LIMIT 50
    `);
    res.json({ rows });
  });

  app.post('/api/qc/orders/:id/receive', qc, async (req, res) => {
    if (!validId(req.params.id)) return res.status(400).json({ error: 'Invalid order ID.' });
    await pool.query('SELECT receive_at_hub($1,$2)', [req.seller.user_id, req.params.id]);
    res.json({ ok: true });
  });

  app.post('/api/qc/orders/:id/inspect', qc, async (req, res) => {
    const { result, score, photos } = req.body || {};
    const notes = clean(req.body?.notes);
    if (
      !validId(req.params.id) ||
      !['pass', 'fail'].includes(result) ||
      !Number.isInteger(score) ||
      score < 1 ||
      score > 5 ||
      !notes ||
      notes.length > 2000 ||
      !Array.isArray(photos) ||
      !photos.length
    )
      return res.status(400).json({ error: 'Enter the result, score, notes and evidence photos.' });
    try {
      validatePhotos(photos);
    } catch (error) {
      return res.status(400).json({ error: error.message });
    }
    await pool.query('SELECT record_qc($1,$2,$3,$4,$5,$6::text[])', [
      req.seller.user_id,
      req.params.id,
      result,
      score,
      notes,
      photos,
    ]);
    res.json({ ok: true });
  });
}
