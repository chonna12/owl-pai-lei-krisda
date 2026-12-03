// Buyer API routes: wishlist, addresses, orders, demo payments, cancellation, and receipt confirmation.

const isId = (value) => /^[1-9][0-9]{0,17}$/.test(String(value));
const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const fail = (res, status, error) => res.status(status).json({ error });
const addressFields = {
  recipientName: ['recipient_name', 100],
  phone: ['phone', 30],
  addressLine: ['address_line', 500],
  district: ['district', 100],
  province: ['province', 100],
  postalCode: ['postal_code', 15],
};
const addressColumns =
  'address_id,recipient_name,phone,address_line,district,province,postal_code,is_default';

// Register buyer API routes with account authentication middleware.

export function mountBuyerRoutes(app, pool, account) {
  const buyer = [
    account,
    async (req, res, next) => {
      const { rows } = await pool.query("SELECT has_role($1,'buyer') AS allowed", [
        req.seller.user_id,
      ]);
      if (!rows[0].allowed) return fail(res, 403, 'Buyer role required');
      next();
    },
  ];
  const userId = (req) => req.seller.user_id;

  // Read or add the buyer's saved products in the database.

  app.get('/api/wishlist', buyer, async (req, res) => {
    const { rows } = await pool.query(
      `
      SELECT p.product_id,p.name,p.brand_name,w.added_at
      FROM wishlist_items w JOIN products p USING(product_id)
      WHERE w.user_id=$1 AND p.active ORDER BY w.added_at DESC,p.product_id
    `,
      [userId(req)],
    );
    res.json({ items: rows });
  });

  // Read or add the buyer's saved products in the database.

  app.post('/api/wishlist', buyer, async (req, res) => {
    const productId = req.body?.productId;
    if (!isId(productId)) return fail(res, 400, 'Invalid product ID');
    const result = await pool.query(
      `
      INSERT INTO wishlist_items(user_id,product_id)
      SELECT $1,product_id FROM products WHERE product_id=$2 AND active
      ON CONFLICT DO NOTHING
    `,
      [userId(req), productId],
    );
    if (!result.rowCount) {
      const existing = await pool.query(
        'SELECT 1 FROM wishlist_items WHERE user_id=$1 AND product_id=$2',
        [userId(req), productId],
      );
      if (!existing.rowCount) return fail(res, 404, 'Product not found');
    }
    res.json({ ok: true });
  });

  // Remove a saved product owned by this buyer.

  app.delete('/api/wishlist/:id', buyer, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid product ID');
    await pool.query('DELETE FROM wishlist_items WHERE user_id=$1 AND product_id=$2', [
      userId(req),
      req.params.id,
    ]);
    res.json({ ok: true });
  });

  // Insert or update an address owned by the signed-in user.

  async function saveAddress(req, res) {
    const id = req.params.id;
    if (id && !isId(id)) return fail(res, 400, 'Invalid address ID');
    const b = req.body || {};
    const fields = Object.entries(addressFields).filter(([key]) => !id || Object.hasOwn(b, key));
    const values = fields.map(([key]) => clean(b[key]));
    if (!fields.length || fields.some(([, [, max]], i) => !values[i] || values[i].length > max)) {
      return fail(res, 400, 'Enter valid shipping address details');
    }
    const names = fields.map(([, [column]]) => column);
    const placeholders = values.map((_, i) => '$' + (i + 1));
    values.push(userId(req));
    let sql =
      'INSERT INTO addresses(' +
      names.join(',') +
      ',user_id) VALUES(' +
      placeholders.join(',') +
      ',$' +
      values.length +
      ')';
    if (id) {
      sql =
        'UPDATE addresses SET ' +
        names.map((name, i) => name + '=' + placeholders[i]).join(',') +
        ' WHERE user_id=$' +
        values.length +
        ' AND address_id=$' +
        (values.length + 1) +
        ' AND NOT archived';
      values.push(id);
    }
    const { rows } = await pool.query(sql + ' RETURNING ' + addressColumns, values);
    if (!rows.length) return fail(res, 404, 'Address not found');
    res.status(id ? 200 : 201).json({ address: rows[0] });
  }

  // Read or create addresses for the current account.

  app.post('/api/addresses', buyer, saveAddress);
  // Edit or archive an address owned by this account.

  app.patch('/api/addresses/:id', buyer, saveAddress);
  // Edit or archive an address owned by this account.

  app.delete('/api/addresses/:id', buyer, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid address ID');
    const result = await pool.query(
      'UPDATE addresses SET archived=true WHERE user_id=$1 AND address_id=$2 AND NOT archived',
      [userId(req), req.params.id],
    );
    if (!result.rowCount) return fail(res, 404, 'Address not found');
    res.json({ ok: true });
  });

  // GET reads purchase history; POST creates an order for the selected offer.

  app.get('/api/orders', buyer, async (req, res) => {
    const { rows } = await pool.query(
      `
      SELECT b.*,CASE WHEN o.cancellation_status IS NOT NULL THEN o.order_id END AS cancellation_request_id,o.cancellation_status,
             s.tracking_number,s.carrier,s.status AS shipment_status, r.status AS refund_status, r.amount AS refund_amount, rp.method AS refund_method
      FROM buyer_orders b JOIN orders o USING(order_id)
      LEFT JOIN shipments s ON s.order_id=o.order_id AND s.leg='hub_to_buyer'
      LEFT JOIN refunds r ON r.order_id=o.order_id
      LEFT JOIN payments rp ON rp.payment_id=r.payment_id
      WHERE b.buyer_id=$1 ORDER BY b.order_id DESC
    `,
      [userId(req)],
    );
    res.json({ orders: rows });
  });

  // Pay from the buyer's Owl Coin balance.
  app.post('/api/orders/:id/owl-coin-payment', buyer, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid order ID');
    await pool.query('SELECT owl_coin_checkout($1,$2)', [userId(req), req.params.id]);
    res.json({ ok: true });
  });

  // Request cancellation with a reason.

  app.post('/api/orders/:id/cancel', buyer, async (req, res) => {
    const reason = clean(req.body?.reason);
    if (!isId(req.params.id) || !reason || reason.length > 500)
      return fail(res, 400, 'Enter an order ID and cancellation reason');
    try {
      const { rows } = await pool.query('SELECT request_cancellation($1,$2,$3) AS request_id', [
        userId(req),
        req.params.id,
        reason,
      ]);
      res.status(201).json({ requestId: rows[0].request_id, status: 'pending' });
    } catch (error) {
      if (error.code === '23505') return fail(res, 409, 'Cancellation was already requested');
      throw error;
    }
  });

  // Confirm delivery through the confirm_receipt database function.

  app.post('/api/orders/:id/receipt', buyer, async (req, res) => {
    if (!isId(req.params.id)) return fail(res, 400, 'Invalid order ID');
    await pool.query('SELECT confirm_receipt($1,$2)', [userId(req), req.params.id]);
    res.json({ ok: true, status: 'completed' });
  });
}
