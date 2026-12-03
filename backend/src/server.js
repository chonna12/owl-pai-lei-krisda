// Backend entry point: API routes, access checks, PostgreSQL queries, and built frontend files.
import { mountStaffRoutes } from './staff.js';
import { mountBuyerRoutes } from './buyer.js';
import { mountWalletRoutes } from './wallet.js';
import express from 'express';
import pg from 'pg';
import { hashPassword, verifyPassword, newToken, tokenHash, readToken } from './security.js';
import { validatePhotos, savePhotos } from './photos.js';
import { fileURLToPath } from 'node:url';
import { access } from 'node:fs/promises';

// Reuse PostgreSQL connections through a pool instead of reconnecting for every query.
const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  options: '-c search_path=owl,public',
  connectionTimeoutMillis: 5000,
});
// The current 21-table schema stores roles on users and category text on products.
const productCategory = 'p.category';
const productCatalogFrom = 'products p';
const loginRoleFilter = '(u.is_seller OR u.is_buyer OR u.is_admin OR u.is_qc)';
const app = express();
if (process.env.RENDER) app.set('trust proxy', 1);
app.disable('x-powered-by');
app.use(express.json({ limit: '9mb' }));
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader(
    'Content-Security-Policy',
    "default-src 'self'; img-src 'self' data:; style-src 'self'; script-src 'self'; frame-ancestors 'none'",
  );
  const expectedOrigin = process.env.RENDER_EXTERNAL_URL || `${req.protocol}://${req.headers.host}`;
  if (
    !['GET', 'HEAD', 'OPTIONS'].includes(req.method) &&
    req.headers.origin &&
    req.headers.origin !== expectedOrigin
  )
    return res.status(403).json({ error: 'Cross-origin request rejected' });
  if (req.path.startsWith('/api/')) res.setHeader('Cache-Control', 'no-store');
  next();
});
// Development reads source files; normal starts and Render serve the built dist files.
const frontendDirectory = fileURLToPath(
  new URL(
    process.argv.includes('--frontend-source') ? '../../frontend/' : '../../dist/',
    import.meta.url,
  ),
);
try {
  await access(frontendDirectory + 'index.html');
} catch {
  throw new Error('Frontend build missing. Run npm run build before starting the server.');
}
app.use(express.static(frontendDirectory));
const attempts = new Map();
// Sign in: verify the password, create a session, and return a cookie.

app.post('/api/login', async (req, res) => {
  const key = req.ip,
    now = Date.now();
  let attempt = attempts.get(key);
  if (!attempt || attempt.until < now) {
    attempt = { count: 0, until: now + 300000 };
    attempts.set(key, attempt);
  }
  if (attempt.count >= 15)
    return res.status(429).json({ error: 'Too many attempts. Try again in five minutes.' });
  attempt.count++;
  if (
    typeof req.body?.email !== 'string' ||
    typeof req.body?.password !== 'string' ||
    !req.body.email.trim() ||
    !req.body.password ||
    req.body.password.length > 200
  )
    return res.status(400).json({ error: 'Enter your email and password' });
  const { rows } = await pool.query(
    `SELECT u.* FROM users u WHERE email=$1 AND status='active'
    AND ${loginRoleFilter}`,
    [req.body.email.trim().toLowerCase()],
  );
  const user = rows[0];
  if (!user || !verifyPassword(req.body.password, user.password_hash))
    return res
      .status(401)
      .json({ error: 'Email or password is incorrect, or this account is not active.' });
  const token = newToken();
  await pool.query(
    "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '8 hours')",
    [user.user_id, tokenHash(token)],
  );
  res.cookie('owl_session', token, {
    httpOnly: true,
    secure: Boolean(process.env.RENDER),
    sameSite: 'strict',
    maxAge: 8 * 3600000,
    path: '/',
  });
  attempts.delete(key);
  res.json({
    user: {
      name: user.full_name,
      email: user.email,
      canSell: user.is_seller && user.seller_status === 'active',
      isAdmin: user.is_admin,
      isQc: user.is_qc,
    },
  });
});
// Register: save the account, address, and session in one transaction.

app.post('/api/register', async (req, res) => {
  const body = req.body || {};
  const fullName = typeof body.full_name === 'string' ? body.full_name.trim() : '';
  const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : '';
  const password = typeof body.password === 'string' ? body.password : '';

  if (!fullName || !email || !password)
    return res.status(400).json({ error: 'Full name, email and password are required.' });
  if (fullName.length > 100)
    return res.status(400).json({ error: 'Full name must be 100 characters or fewer.' });
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email))
    return res.status(400).json({ error: 'Enter a valid email address.' });
  if (password.length < 8)
    return res.status(400).json({ error: 'Password must be at least 8 characters.' });
  if (password.length > 200)
    return res.status(400).json({ error: 'Password must be 200 characters or fewer.' });

  // Save an optional registration address in the same transaction as the account.
  const addressKeys = [
    'recipientName',
    'phone',
    'addressLine',
    'district',
    'province',
    'postalCode',
  ];
  const addressLimits = [100, 30, 500, 100, 100, 15];
  let addressValues;
  if (Object.hasOwn(body, 'address')) {
    const address = body.address;
    if (!address || typeof address !== 'object' || Array.isArray(address))
      return res.status(400).json({ error: 'Enter valid home address details.' });
    addressValues = addressKeys.map((key) =>
      typeof address[key] === 'string' ? address[key].trim() : '',
    );
    if (addressValues.some((value, i) => !value || value.length > addressLimits[i]))
      return res.status(400).json({ error: 'Enter valid home address details.' });
  }

  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query(
      `
      INSERT INTO users(full_name,email,password_hash)
      VALUES($1,$2,$3)
      ON CONFLICT(email) DO NOTHING
      RETURNING user_id,full_name,email,seller_status
    `,
      [fullName, email, hashPassword(password)],
    );
    if (!rows.length) {
      await client.query('ROLLBACK');
      return res.status(409).json({ error: 'An account with this email already exists.' });
    }

    const user = rows[0];
    if (addressValues) {
      await client.query(
        `INSERT INTO addresses
        (recipient_name,phone,address_line,district,province,postal_code,user_id,is_default)
        VALUES($1,$2,$3,$4,$5,$6,$7,true)`,
        [...addressValues, user.user_id],
      );
    }
    const token = newToken();
    await client.query(
      "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '8 hours')",
      [user.user_id, tokenHash(token)],
    );
    await client.query('COMMIT');
    res.cookie('owl_session', token, {
      httpOnly: true,
      secure: Boolean(process.env.RENDER),
      sameSite: 'strict',
      maxAge: 8 * 3600000,
      path: '/',
    });
    res.status(201).json({
      user: { name: user.full_name, email: user.email, canSell: user.seller_status === 'active' },
    });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});
// Require a valid session and active seller permissions.

async function seller(req, res, next) {
  const { rows } = await pool.query(
    `SELECT u.user_id,u.full_name,u.email FROM sessions s JOIN users u USING(user_id)
    WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active' AND u.seller_status='active'
    AND u.is_seller`,
    [tokenHash(readToken(req))],
  );
  if (!rows.length) return res.status(401).json({ error: 'Please sign in with a seller account' });
  req.seller = rows[0];
  next();
}
// Validate the session and attach the current user to the request.

async function account(req, res, next) {
  const { rows } = await pool.query(
    `SELECT u.user_id,u.full_name,u.email,u.seller_status,u.is_seller,u.is_admin,u.is_qc FROM sessions s JOIN users u USING(user_id)
 WHERE s.token_hash=$1 AND s.revoked_at IS NULL AND s.expires_at>now() AND u.status='active'`,
    [tokenHash(readToken(req))],
  );
  if (!rows.length) return res.status(401).json({ error: 'Please log in to continue' });
  req.seller = rows[0];
  next();
}
mountBuyerRoutes(app, pool, account);
mountWalletRoutes(app, pool, account);
mountStaffRoutes(app, pool, account);
// Return the currently signed-in account.

app.get('/api/me', account, (req, res) =>
  res.json({
    user: {
      name: req.seller.full_name,
      email: req.seller.email,
      canSell: req.seller.is_seller && req.seller.seller_status === 'active',
      isAdmin: req.seller.is_admin,
      isQc: req.seller.is_qc,
    },
  }),
);
// Sign out: revoke the database session and clear its cookie.

app.post('/api/logout', account, async (req, res) => {
  await pool.query('UPDATE sessions SET revoked_at=now() WHERE token_hash=$1', [
    tokenHash(readToken(req)),
  ]);
  res.clearCookie('owl_session', { path: '/' });
  res.json({ ok: true });
});
// Seller offers: GET reads listings; POST creates an offer with photos.

app.get('/api/seller/offers', seller, async (req, res) => {
  const { rows } = await pool.query(
    `SELECT f.*,p.name,p.brand_name,p.category,v.size,v.color,
    (g.active_offer_id=f.offer_id) AS is_active,
    coalesce((SELECT json_agg(a.file_reference ORDER BY a.sort_order,a.asset_id) FROM assets a WHERE a.offer_id=f.offer_id),'[]'::json) AS photos
    FROM seller_offers f JOIN product_variants v USING(variant_id) JOIN products p USING(product_id)
    LEFT JOIN queue_groups g ON g.group_id=f.queue_group_id WHERE f.seller_id=$1 ORDER BY f.created_at DESC,f.offer_id DESC`,
    [req.seller.user_id],
  );
  res.json({ offers: rows });
});
// Validate photos, price, quantity, and listing details before saving.

function offerInput(req, res, next) {
  const b = req.body;
  try {
    validatePhotos(b.photos);
  } catch (e) {
    return res.status(400).json({ error: e.message });
  }
  if (
    !Number.isSafeInteger(b.quantity) ||
    b.quantity < 1 ||
    b.quantity > 100000 ||
    !Number.isFinite(b.price) ||
    b.price <= 0 ||
    b.price > 9999999999 ||
    Math.abs(b.price * 100 - Math.round(b.price * 100)) > 0.0001 ||
    typeof b.defects !== 'string' ||
    b.defects.length > 2000 ||
    typeof b.notes !== 'string' ||
    b.notes.length > 2000
  )
    return res.status(400).json({ error: 'Enter a valid price, quantity and item details' });
  next();
}
// Seller offers: GET reads listings; POST creates an offer with photos.

app.post('/api/seller/offers', seller, offerInput, async (req, res) => {
  const b = req.body;
  if (!/^[1-9][0-9]{0,17}$/.test(String(b.variantId)) || !['new', 'used'].includes(b.condition))
    return res.status(400).json({ error: 'Select a product variant and condition' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const { rows } = await client.query('SELECT create_offer($1,$2,$3,$4,$5,$6,$7) AS offer_id', [
      req.seller.user_id,
      b.variantId,
      b.condition,
      b.price,
      b.quantity,
      b.defects,
      b.notes,
    ]);
    await savePhotos(client, rows[0].offer_id, b.photos);
    await client.query('COMMIT');
    res.status(201).json(rows[0]);
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});
// Update a pending offer and its photos in one transaction.

app.patch('/api/seller/offers/:id', seller, offerInput, async (req, res) => {
  if (!/^[1-9][0-9]{0,17}$/.test(req.params.id))
    return res.status(400).json({ error: 'Invalid offer ID' });
  const b = req.body,
    client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query('SELECT edit_pending_offer($1,$2,$3,$4,$5,$6)', [
      req.seller.user_id,
      req.params.id,
      b.price,
      b.quantity,
      b.defects,
      b.notes,
    ]);
    await savePhotos(client, req.params.id, b.photos);
    await client.query('COMMIT');
    res.json({ ok: true });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});
// Withdraw an offer using the database withdraw_offer function.

app.post('/api/seller/offers/:id/withdraw', seller, async (req, res) => {
  if (!/^[1-9][0-9]{0,17}$/.test(req.params.id))
    return res.status(400).json({ error: 'Invalid offer ID' });
  await pool.query('SELECT withdraw_offer($1,$2)', [req.seller.user_id, req.params.id]);
  res.json({ ok: true });
});
// Read sales belonging to the signed-in seller.

app.post('/api/seller/sales/:id/ship', seller, async (req, res) => {
  const carrier = typeof req.body?.carrier === 'string' ? req.body.carrier.trim() : '';
  const tracking = typeof req.body?.tracking === 'string' ? req.body.tracking.trim() : '';
  if (
    !/^[1-9][0-9]{0,17}$/.test(req.params.id) ||
    !carrier ||
    carrier.length > 80 ||
    !tracking ||
    tracking.length > 120
  )
    return res.status(400).json({ error: 'Enter a carrier and tracking number.' });
  try {
    await pool.query("SELECT create_shipment($1,$2,'seller_to_hub',$3,$4)", [
      req.seller.user_id,
      req.params.id,
      carrier,
      tracking,
    ]);
  } catch (err) {
    if (err.code === '23505')
      return res.status(409).json({ error: 'This shipment or tracking number already exists.' });
    throw err;
  }
  res.json({ ok: true });
});

app.get('/api/seller/sales', seller, async (req, res) => {
  const sales = await pool.query(
    'SELECT * FROM seller_sales WHERE seller_id=$1 ORDER BY order_id DESC',
    [req.seller.user_id],
  );
  const scores = await pool.query('SELECT * FROM seller_qc_scores WHERE seller_id=$1', [
    req.seller.user_id,
  ]);
  const payouts = await pool.query(
    'SELECT payout_id,amount,status,created_at FROM payouts WHERE seller_id=$1 ORDER BY payout_id DESC',
    [req.seller.user_id],
  );
  res.json({ sales: sales.rows, score: scores.rows[0] || null, payouts: payouts.rows });
});
// Read platform fee settings from the database.

app.get('/api/settings', async (req, res) => {
  const { rows } = await pool.query('SELECT platform_fee_percent FROM platform_configuration()');
  res.json(rows[0]);
});
// Read prices and offers visible to buyers.

app.get('/api/products/:id/market', async (req, res) => {
  if (!/^[1-9][0-9]{0,17}$/.test(req.params.id))
    return res.status(400).json({ error: 'Invalid product ID' });
  await pool.query(
    `
    SELECT advance_queue(g.group_id)
    FROM queue_groups g JOIN product_variants v USING(variant_id)
    WHERE v.product_id=$1 AND g.condition='new'
    ORDER BY g.group_id
  `,
    [req.params.id],
  );
  const { rows } = await pool.query(
    `SELECT m.*, CASE WHEN m.condition='used' THEN COALESCE((
      SELECT json_agg(a.file_reference ORDER BY a.sort_order, a.asset_id)
      FROM assets a WHERE a.offer_id=m.offer_id
    ), '[]'::json) ELSE '[]'::json END AS photos,
    (m.condition='new' AND EXISTS (
      SELECT 1 FROM sessions s JOIN users u USING(user_id)
      WHERE s.token_hash=$2 AND s.revoked_at IS NULL AND s.expires_at>now()
        AND u.status='active' AND u.is_seller AND u.user_id=f.seller_id
    )) AS is_own_queue
    FROM public_market m JOIN seller_offers f USING(offer_id) WHERE m.product_id=$1 ORDER BY m.variant_id,m.condition,m.offer_id`,
    [req.params.id, tokenHash(readToken(req))],
  );
  res.json({ listings: rows });
});
// Read or create addresses for the current account.

app.get('/api/addresses', account, async (req, res) => {
  const { rows } = await pool.query(
    'SELECT address_id,recipient_name,phone,address_line,district,province,postal_code FROM addresses WHERE user_id=$1 AND NOT archived ORDER BY is_default DESC,address_id',
    [req.seller.user_id],
  );
  res.json({ addresses: rows });
});
// GET reads purchase history; POST creates an order for the selected offer.

app.post('/api/orders', account, async (req, res) => {
  const b = req.body || {};
  const couponCode = typeof b.couponCode === 'string' ? b.couponCode.trim() : '';
  const offerId = b.condition === 'used' ? b.offerId : null;
  if (b.condition === 'used' && !/^[1-9][0-9]{0,17}$/.test(String(offerId))) {
    return res.status(400).json({ error: 'Choose a specific second-hand item' });
  }
  const expectedPrice = b.expectedDisplayPrice;
  if (expectedPrice != null && !/^\d{1,10}(\.\d{1,2})?$/.test(String(expectedPrice))) {
    return res.status(400).json({ error: 'Invalid displayed price' });
  }
  if (b.couponCode != null && (typeof b.couponCode !== 'string' || couponCode.length > 40)) {
    return res.status(400).json({ error: 'Invalid coupon code' });
  }
  if (
    !/^[1-9][0-9]{0,17}$/.test(String(b.variantId)) ||
    !/^[1-9][0-9]{0,17}$/.test(String(b.addressId)) ||
    !['new', 'used'].includes(b.condition)
  )
    return res.status(400).json({ error: 'Select a size, condition and shipping address' });
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    let couponId = null;
    if (couponCode) {
      const { rows: coupons } = await client.query('SELECT coupon_id FROM coupons WHERE code=$1', [
        couponCode,
      ]);
      if (!coupons.length) {
        await client.query('ROLLBACK');
        return res.status(400).json({ error: 'Coupon unavailable' });
      }
      couponId = coupons[0].coupon_id;
    }
    const { rows } = await client.query('SELECT checkout_selected($1,$2,$3,$4,$5,$6) AS order_id', [
      req.seller.user_id,
      b.variantId,
      b.condition,
      b.addressId,
      couponId,
      offerId,
    ]);
    const { rows: orders } = await client.query(
      'SELECT order_id,total,status,($2::numeric IS NULL OR item_subtotal+platform_fee=$2) AS price_matches FROM orders WHERE order_id=$1',
      [rows[0].order_id, expectedPrice ?? null],
    );
    const { price_matches: priceMatches, ...order } = orders[0];
    if (!priceMatches) {
      await client.query('ROLLBACK');
      return res
        .status(409)
        .json({ error: 'The listing price changed. Reopen the product to see the current price.' });
    }
    await client.query('COMMIT');
    res.status(201).json({ order });
  } catch (e) {
    await client.query('ROLLBACK');
    throw e;
  } finally {
    client.release();
  }
});

// Only public catalog fields are returned. Seller identities remain private.
// Search and filter products using parameterized queries.

app.get('/api/products', async (req, res) => {
  const search = (typeof req.query.q === 'string' ? req.query.q : '').trim().slice(0, 100);
  const category = (typeof req.query.category === 'string' ? req.query.category : '')
    .trim()
    .slice(0, 100);
  const values = [];
  const filters = ['p.active'];

  if (search) {
    const escapedSearch = search.replace(/[!%_]/g, '!$&');
    values.push(`%${escapedSearch}%`);
    const parameter = `$${values.length}`;
    filters.push(
      `(p.name ILIKE ${parameter} ESCAPE '!' OR p.brand_name ILIKE ${parameter} ESCAPE '!' OR ${productCategory} ILIKE ${parameter} ESCAPE '!')`,
    );
  }
  if (category && category.toLowerCase() !== 'all categories') {
    values.push(category);
    filters.push(`lower(${productCategory}) = lower($${values.length})`);
  }

  const { rows } = await pool.query(
    `
    SELECT p.product_id, p.name, p.brand_name, p.description,
          ${productCategory} AS category,
           (SELECT a.file_reference FROM assets a
            WHERE a.product_id=p.product_id ORDER BY a.sort_order,a.asset_id LIMIT 1) AS image
        FROM ${productCatalogFrom}
    WHERE ${filters.join(' AND ')}
    ORDER BY CASE
      WHEN p.name ~ '^Owl Everyday (Sneakers|Shirt|Accessory) [0-9]+$' THEN 2
      WHEN p.name ~ ' Collection [0-9]+$' THEN 1
      ELSE 0
    END, p.product_id
  `,
    values,
  );
  res.json({ count: rows.length, products: rows });
});

// Read active sizes and colors for a product.

app.get('/api/products/:id/variants', async (req, res) => {
  if (!/^[1-9][0-9]{0,17}$/.test(req.params.id)) {
    return res.status(400).json({ error: 'Invalid product ID' });
  }
  const product = await pool.query(
    'SELECT product_id FROM products WHERE product_id=$1 AND active',
    [req.params.id],
  );
  if (!product.rowCount) return res.status(404).json({ error: 'Product not found' });
  const { rows } = await pool.query(
    `
    SELECT variant_id,product_id,size,color,sku FROM product_variants
    WHERE product_id=$1 AND active ORDER BY variant_id
  `,
    [req.params.id],
  );
  res.json({ count: rows.length, variants: rows });
});

// Check database connectivity for the Render health endpoint.

app.get('/api/health', async (req, res) => {
  await pool.query('SELECT 1');
  res.json({ status: 'ok', database: 'connected' });
});

app.use((req, res) => res.status(404).json({ error: 'Route not found' }));
app.use((err, req, res, next) => {
  console.error('Request failed:', err.code || err.name);
  if (err.type === 'entity.too.large')
    return res
      .status(413)
      .json({ error: 'Photos are too large. Use up to 3 images, no larger than 2 MB each.' });
  if (err.type === 'entity.parse.failed') return res.status(400).json({ error: 'Invalid JSON' });
  if (['P0001', '23514', '23503', '22P02', '22003'].includes(err.code))
    return res.status(400).json({
      error:
        err.code === 'P0001'
          ? err.message
          : 'Please check the selected item, quantity and condition details.',
    });
  res.status(500).json({ error: 'Unable to complete request' });
});

await pool.query('SELECT product_id FROM products LIMIT 1');
const server = app.listen(
  Number(process.env.PORT || 3188),
  process.env.RENDER ? '0.0.0.0' : '127.0.0.1',
  () => {
    console.log('Owl Seller Backend ready: http://127.0.0.1:' + Number(process.env.PORT || 3188));
  },
);
// Close the HTTP server and database pool on shutdown.

function stop() {
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.on('SIGINT', stop);
process.on('SIGTERM', stop);
