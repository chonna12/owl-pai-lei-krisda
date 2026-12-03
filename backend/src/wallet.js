// Owl Coin uses an account-scoped ledger and demo-only cash operations.
export function mountWalletRoutes(app, pool, account) {
  const enabled = () => process.env.DEMO_PAYMENT === 'true';

  app.get('/api/owl-coin', account, async (req, res) => {
    const {
      rows: [wallet],
    } = await pool.query(
      `SELECT coalesce((SELECT sum(amount) FROM owl_coin_entries WHERE user_id=$1),0)::text AS balance,
         coalesce((SELECT json_agg(e ORDER BY e.entry_id DESC) FROM (
           SELECT entry_id, kind, amount::text AS amount, reference, created_at FROM owl_coin_entries
           WHERE user_id=$1 ORDER BY entry_id DESC LIMIT 30
         ) e), '[]'::json) AS entries`,
      [req.seller.user_id],
    );
    res.json({
      ...wallet,
      enabled: enabled(),
      canWithdraw: req.seller.is_seller && req.seller.seller_status === 'active',
    });
  });

  app.post('/api/owl-coin/:action', account, async (req, res) => {
    if (!enabled()) return res.status(404).json({ error: 'Demo wallet operations are disabled.' });
    const { action } = req.params;
    const { amount, reference } = req.body || {};
    if (
      !['deposit', 'withdrawal'].includes(action) ||
      typeof reference !== 'string' ||
      !/^[a-f0-9-]{36}$/i.test(reference)
    ) {
      return res.status(400).json({ error: 'Invalid wallet transaction.' });
    }

    if (
      typeof amount !== 'string' ||
      !/^\d{1,12}(?:\.\d{1,2})?$/.test(amount) ||
      Number(amount) <= 0 ||
      (action === 'deposit' && Number(amount) > 999999.99)
    ) {
      return res
        .status(400)
        .json({ error: 'Enter a positive amount with up to two decimal places.' });
    }
    if (action === 'withdrawal' && (!req.seller.is_seller || req.seller.seller_status !== 'active'))
      return res.status(403).json({ error: 'An active seller account is required to withdraw.' });

    await pool.query('SELECT owl_coin_move($1,$2,$3,$4)', [
      req.seller.user_id,
      action,
      action === 'deposit' ? amount : '-' + amount,
      reference,
    ]);
    res.json({ ok: true });
  });
}
