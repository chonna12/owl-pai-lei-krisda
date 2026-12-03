# Owl Pai Lei

Owl Pai Lei is a classroom marketplace for first-hand and second-hand products. Buyers and sellers share the catalog. The current PostgreSQL design has **21 tables** in the **owl** schema. Each order buys one unit.

- Live website: https://owl-pai-lei.onrender.com/
- Repository: https://github.com/chonna12/owl-pai-lei-krisda/tree/fix2
- This README is the single project explanation, including setup, source files, workflows, entities, relationships, and the data dictionary.
- Payments are simulated. There is no real bank transfer, payment gateway, or courier integration.

## Contents

1. [Architecture](#architecture)
2. [Install and run](#install-and-run)
3. [Build and formatting](#build-and-formatting)
4. [Render deployment](#render-deployment)
5. [Where to start reading](#where-to-start-reading)
6. [Source files and pages](#source-files-and-pages)
7. [API routes](#api-routes)
8. [Application workflows](#application-workflows)
9. [Database design and rules](#database-design-and-rules)
10. [Entities](#entities)
11. [Verification and limitations](#verification-and-limitations)
12. [Entity relationships](#entity-relationships)
13. [Data dictionary](#data-dictionary)

## Architecture

```text
Browser
  HTML / CSS / JavaScript from dist
       |
       | same-origin /api requests with a session cookie
       v
Node.js + Express
  server.js: authentication, catalog, seller routes, checkout
  buyer.js: wishlist, addresses, order history, payment and receipt routes
       |
       | parameterized queries through pg.Pool
       v
PostgreSQL 18
  owl schema: 21 tables, constraints, functions, triggers, views, indexes
```

Frontend source lives in `frontend/`. The build writes public files into `dist/`, which Express serves alongside the API. Business workflows such as approval, checkout, payment, inspection, refunds, and payouts use PostgreSQL functions. Table access is through SQL in the backend; the project does not have separate Service or Repository folders.

## Install and run

Requirements: Node.js 22 or later, npm, and PostgreSQL 18 or an existing compatible Render database.

1. Clone this repository and select the branch you need.
2. Install packages from the project root:

```sh
npm ci
```

3. Create `backend/.env` with your own connection settings:

```dotenv
DATABASE_URL=postgresql://YOUR_USER:YOUR_PASSWORD@127.0.0.1:5432/YOUR_DATABASE
PORT=3188
DEMO_PAYMENT=true
```

For a Render database accessed from your computer, use its External Database URL with TLS verification, for example by adding `sslmode=verify-full`. Keep real credentials in environment files or service environment settings, never in this README or Git.

4. For a **new empty database only**, install the schema and sample catalog once:

```sh
npm run db:setup
```

Do not run setup again on an installed database. It refuses to overwrite an existing owl schema. The current project does not include legacy database migration scripts.

5. Start the application:

```sh
npm start
```

The backend prestart step builds dist automatically. Open `http://127.0.0.1:3188/`, or the port configured in your environment. Health endpoint: `/api/health`.

### Seed accounts

For fictional classroom data, use `buyer@owl.test`, `seller1@owl.test`, or `seller2@owl.test` with password `OwlDemo123!`. Use admin@owl.test and qc@owl.test with the same seeded password for the separate staff workspaces.

## Build and formatting

| Command | Purpose |
| --- | --- |
| `npm start` | Build the frontend and start the backend |
| `npm run dev` | Serve frontend source directly and watch backend changes |
| `npm run build` | Generate dist from frontend |
| `npm run format` | Format JavaScript, HTML, CSS, JSON, YAML, and SQL |
| `npm run format:check` | Check formatting without changing files |
| `npm run lint` | Check JavaScript syntax and leftover debugging statements |
| `npm test` | Run unit tests for input limits, images, passwords, and tokens |
| `npm run db:catalog` | Apply sample catalog updates to an existing database |

Code uses two spaces and short English comments. Edit source files in frontend, then rebuild; do not edit generated dist files. The build validates JavaScript, copies public files, and versions asset URLs with content hashes. It does not bundle or minify files. Generated dist and node_modules are not committed.

## Render deployment

The existing web service uses the repository branch fix2 and the same PostgreSQL database as the local backend configuration.

| Setting | Value |
| --- | --- |
| Service type | Node Web Service |
| Root directory | Repository root |
| Build command | `npm ci && npm run build` |
| Start command | `node backend/src/server.js` |
| Database variable | `DATABASE_URL`: Internal Database URL for a database in the same Render region |
| Demo payment variable | `DEMO_PAYMENT=true` |
| Health check | `/api/health` |

Render provides the port. The server binds to 0.0.0.0 on Render, uses the configured public origin, and sets secure session cookies. Deployment builds dist on the server; you do not need to upload the generated folder separately. Free service limits and database retention are controlled by Render.

## Where to start reading

1. Open frontend/index.html to find the main page and page templates.
2. Open the corresponding frontend JavaScript file from the next table.
3. Follow the /api request to backend/src/server.js or backend/src/buyer.js.
4. Follow the SQL function name into backend/database/schema.sql.
5. Use PostgreSQL queries and the unit tests to verify the relevant behavior.

## Source files and pages

| File | Responsibility |
| --- | --- |
| frontend/index.html | Shared HTML, main catalog, sign-in, and reusable page templates |
| frontend/styles.css | Layout, colors, spacing, forms, and responsive styles |
| frontend/catalog.js | Catalog search and category filtering through /api/products |
| frontend/login.js | Sign-in, registration with an address, and session restoration |
| frontend/approve.js | Product details, sell form, seller offers, editing, and withdrawal |
| frontend/buy.js | Size or used-offer selection, order creation, demo payment, and order history |
| frontend/manage.js | Profile dropdown and wishlist page navigation |
| frontend/wishlist.js | Local heart state and product-card heart controls |
| frontend/identity.js | Seller verification form and local browser status |
| backend/src/server.js | Server entry, frontend hosting, authentication, catalog, seller APIs, and checkout |
| backend/src/buyer.js | Buyer wishlist, address, order history, payment, cancellation, and receipt APIs |
| backend/src/security.js | Password hashes, random session tokens, token hashes, and token extraction |
| backend/src/photos.js | Image validation and offer-photo persistence |
| backend/src/validation.js | Input-validation helpers used by unit tests |
| backend/database/schema.sql | Current tables, constraints, functions, triggers, views, and indexes |
| backend/database/catalog-expansion.sql | Sample products, sizes, offers, and inventory |
| backend/scripts/setup-db.js | Install a new empty database |
| backend/scripts/seed-catalog.js | Apply the sample catalog to an existing database |
| backend/scripts/ensure-db.js | Optional deployment initializer; preserves an existing owl schema |
| backend/verify-merge21.mjs | Optional manual database workflow checks using rolled-back transactions |
| scripts/build.js | Build public files into dist |
| scripts/lint.js | Validate JavaScript syntax |
| scripts/format-sql.js | Format supported PostgreSQL statements and function bodies |
| test/suite.test.js | Unit tests for validation and security helpers |

### Configuration files that must remain

package.json and package-lock.json define reproducible package installation. .gitignore protects credentials and generated files. .gitattributes and .editorconfig define text and indentation rules. .prettierrc.json and .prettierignore configure formatting. The workflow YAML stores quality-check configuration. These files are operational configuration rather than separate explanation documents.

## API routes

| Method and path | Responsibility |
| --- | --- |
| POST /api/register | Create an account, optional address, and session in one transaction |
| POST /api/login | Verify credentials and issue a session cookie |
| GET /api/me | Restore the current signed-in user |
| POST /api/logout | Revoke the session and clear the cookie |
| GET /api/products | Search and filter the catalog |
| GET /api/products/:id/variants | Read active product sizes and colors |
| GET /api/products/:id/market | Read buyer-visible offers and prices |
| GET /api/settings | Read platform fees |
| GET /api/seller/offers | Read the signed-in seller's offers |
| POST /api/seller/offers | Create a pending offer with photos |
| PATCH /api/seller/offers/:id | Edit a pending offer owned by the seller |
| POST /api/seller/offers/:id/withdraw | Withdraw an offer |
| GET /api/seller/sales | Read the seller's sales |
| GET / POST /api/addresses | Read or create the current account's addresses |
| PATCH / DELETE /api/addresses/:id | Edit or archive an owned address |
| GET / POST /api/wishlist | Read or add saved products in the buyer API |
| DELETE /api/wishlist/:id | Remove a saved product |
| POST /api/orders | Create an order for one selected item |
| GET /api/orders | Read the signed-in buyer's order history |
| POST /api/orders/:id/demo-payment | Simulate payment and apply database stock/queue changes |
| POST /api/orders/:id/cancel | Request order cancellation |
| POST /api/orders/:id/receipt | Confirm buyer receipt |
| GET /api/health | Check server-to-database connectivity |

## Application workflows

### Registration

index.html -> login.js -> POST /api/register in server.js -> users, addresses, sessions -> session cookie -> signed-in header. Invalid data or a database failure must not leave a partially registered account.

### Seller listing with photos

index.html -> approve.js -> POST /api/seller/offers -> seller middleware -> offerInput -> create_offer in PostgreSQL -> savePhotos in photos.js -> seller_offers and assets -> pending result. The offer and photos share a transaction.

### Approval and marketplace

An administrator calls review_offer in PostgreSQL. Approved in-stock offers enter the market. First-hand purchases use the queue's active seller; used items are shown individually because each item can have different defects and prices. The public_market view provides buyer-facing data.

### Purchase and payment

buy.js -> POST /api/orders -> checkout_selected -> orders with purchase-time snapshots. Demo payment calls confirm_payment, records the payment, updates stock, and rotates the first-hand queue according to the database rules. Repeated payment confirmation must not reduce stock twice.

### Purchase history

buy.js -> GET /api/orders in buyer.js -> buyer_orders joined to orders and outbound shipments -> JSON response -> order history screen. LEFT JOIN keeps orders visible before tracking exists.

### Fulfillment, refunds, and payouts

PostgreSQL functions record seller-to-hub shipment, hub receipt, inspection, dispatch, buyer receipt, returns, refunds, and seller payouts. Shipment and financial guards enforce workflow ordering. Some staff operations are demonstrated with SQL rather than a complete staff UI.

## Database design and rules

- One order purchases one unit. Item details are stored directly on orders; there is no separate order_items table.
- Queue membership is stored on seller_offers as queue_group_id, queue_position, and skips_remaining; there is no separate queue_entries table.
- Catalog products and variants are shared; seller prices, stock, and conditions belong to offers.
- Assets are separate child records so each photo has its own owner, position, and identity.
- User role flags, current seller bank details, and current verification fields are stored on users.
- Category names are text on products. Platform values come from platform_configuration: fee 10%, shipping 50 THB, queue turn 24 hours.
- Prices and stock use CHECK constraints. Foreign keys protect references. Unique constraints prevent duplicate keys and selected duplicate operations.
- New stock can have multiple units. Used offers require defects and allow at most one available unit.
- Reviewed offers and purchase-time snapshots are protected by triggers. Historical logs are append-only.
- Coupon eligibility and usage are checked during checkout. Payment confirmation updates financial state and stock together.
- Orders retain item, price, and address snapshots so later catalog/profile changes do not rewrite purchase history.
- sessions stores hashed tokens and expiration. Passwords use salted scrypt hashes. Parameterized SQL separates user input from query syntax.
- Backend middleware binds operations to the authenticated user. Database workflow actor parameters alone are not authentication, and database-owner credentials remain privileged.

## Entities

| Entity | Purpose |
|---|---|
| users | Identity, roles, seller status, bank details and current verification |
| sessions | Login tokens and expiry |
| addresses | Multiple delivery addresses |
| products | Platform catalog and category names |
| product_variants | Sizes, colors and SKUs |
| seller_offers | Seller price, condition, defects, stock, approval and queue position |
| queue_groups | Queue for each variant and condition |
| wishlist_items | Saved products |
| coupons | Discount rules |
| orders | One purchased offer per order: buyer, seller, variant, immutable item/price/address snapshots, totals, cancellation and fulfillment |
| coupon_redemptions | Usage limits and coupon history |
| payments | Payment records and duplicate protection |
| qc_inspections | QC results and seller scores |
| shipments | Inbound, outbound and return tracking |
| refunds | Buyer refunds |
| seller_charges | Seller costs such as return shipping |
| payouts | Seller settlement batches |
| payout_items | Sales included in each settlement |
| notifications | Workflow messages |
| assets | Catalog, offer and QC images/evidence |
| activity_logs | Audit, order, shipment and queue history |

These are deliberate simplifications for this prototype. Seller bank and verification history are reduced to one current record. An order can have one cancellation request. Categories use text and platform settings are maintained in SQL code.

## Validation

Fresh installation and migration from the prior 30-table schema passed against PostgreSQL 18 using fictional data. Verified registration, role checks, login, catalog, addresses, seller offers/sales, checkout, idempotent demo payment, queue price rotation, QC, receipt, payout, used-item selection, cancellation, refund and seller verification.

## Verification and limitations

Use npm test for the current unit suite and npm run lint for syntax checks. These checks do not prove every browser or database workflow. A release check should also cover registration, sign-in, seller photo submission, order creation, demo payment, and persistence after reload.

For a safe read-only check in pgAdmin:

```sql
SELECT current_database() AS database_name;

SELECT count(*) AS table_count
FROM information_schema.tables
WHERE table_schema = 'owl' AND table_type = 'BASE TABLE';

SELECT order_id, product_name_snapshot, size_snapshot,
       quantity, unit_price, total, status
FROM owl.orders
ORDER BY order_id DESC
LIMIT 10;
```

Current limitations:

- Payments and external shipping are simulated or manually recorded, not integrated with live providers.
- The seller verification screen stores local UI state; it is not a complete database-backed verification submission flow.
- Heart buttons maintain local state; the wishlist page also reads API data. Cross-device synchronization is incomplete.
- Browser order caches are presentation helpers, not the authoritative financial record.
- The staff workspaces cover listing review and hub inspection. Notification and audit display pages are incomplete.
- A single current bank destination and seller verification record are stored per seller. Orders allow one cancellation request under the current design.
- Sample inventory is fictional and is not evidence of real inspection or real sales.

No project license has been selected in this repository. Confirm ownership and licensing with the team before adding one. Dependency licenses remain governed by their own license files.

## Entity relationships

<details>
<summary>Expand the full 21-entity ER diagram</summary>

```mermaid
erDiagram
  activity_logs {
    bigint log_id PK
    character_varying_10_ event_source
    character_varying_60_ event_type
    bigint actor_id FK
    bigint order_id FK
    bigint shipment_id FK
    bigint group_id FK
    bigint offer_id FK
    bigint refund_id FK
    bigint payout_id FK
    bigint verification_id FK
    bigint charge_id FK
    character_varying_40_ status
    character_varying_150_ location
    text note
    jsonb details
    character_varying_40_ entity_type
    bigint entity_id
    bigint source_record_id
    timestamp_with_time_zone created_at
  }
  addresses {
    bigint address_id PK
    bigint user_id FK
    character_varying_100_ recipient_name
    character_varying_30_ phone
    text address_line
    character_varying_100_ district
    character_varying_100_ province
    character_varying_15_ postal_code
    boolean is_default
    boolean archived
  }
  assets {
    bigint asset_id PK
    bigint product_id FK
    bigint offer_id FK
    bigint inspection_id FK
    text file_reference
    text caption
    smallint sort_order
    character_varying_30_ source_table
    bigint source_record_id
  }
  coupon_redemptions {
    bigint redemption_id PK
    bigint coupon_id FK
    bigint user_id FK
    bigint order_id FK
    numeric_12_2_ discount_applied
    timestamp_with_time_zone redeemed_at
  }
  coupons {
    bigint coupon_id PK
    character_varying_40_ code
    character_varying_10_ discount_type
    numeric_12_2_ value
    numeric_12_2_ min_spend
    timestamp_with_time_zone starts_at
    timestamp_with_time_zone expires_at
    integer usage_limit
    boolean active
    bigint created_by FK
  }
  notifications {
    bigint notification_id PK
    bigint user_id FK
    bigint order_id FK
    bigint offer_id FK
    character_varying_40_ type
    text message
    boolean is_read
    timestamp_with_time_zone created_at
  }
  orders {
    bigint order_id PK
    bigint buyer_id FK
    character_varying_20_ status
    numeric_12_2_ item_subtotal
    numeric_12_2_ platform_fee
    numeric_12_2_ discount
    numeric_12_2_ shipping_fee
    numeric_12_2_ total
    bigint coupon_id FK
    timestamp_with_time_zone created_at
    text cancellation_reason
    character_varying_20_ cancellation_status
    bigint cancellation_reviewed_by FK
    timestamp_with_time_zone cancellation_reviewed_at
    timestamp_with_time_zone cancellation_created_at
    timestamp_with_time_zone completed_at
    character_varying_100_ shipping_recipient_name
    character_varying_30_ shipping_phone
    text shipping_address_line
    character_varying_100_ shipping_district
    character_varying_100_ shipping_province
    character_varying_15_ shipping_postal_code
    bigint offer_id FK
    bigint seller_id FK
    bigint variant_id FK
    character_varying_150_ product_name_snapshot
    character_varying_30_ size_snapshot
    character_varying_50_ color_snapshot
    character_varying_10_ condition_snapshot
    text defects_snapshot
    smallint quantity
    numeric_12_2_ unit_price
    character_varying_30_ fulfillment_status
  }
  payments {
    bigint payment_id PK
    bigint order_id FK
    numeric_12_2_ amount
    character_varying_30_ method
    character_varying_20_ status
    character_varying_120_ reference
    bigint verified_by FK
    timestamp_with_time_zone paid_at
  }
  payout_items {
    bigint payout_id PK, FK
    bigint order_id PK, FK
    numeric_12_2_ amount
  }
  payouts {
    bigint payout_id PK
    bigint seller_id FK
    bigint bank_account_id FK
    character_varying_100_ bank_name_snapshot
    character_varying_100_ account_holder_snapshot
    character_varying_50_ account_number_snapshot
    numeric_12_2_ amount
    character_varying_20_ status
    bigint created_by FK
    timestamp_with_time_zone created_at
    bigint approved_by FK
    timestamp_with_time_zone approved_at
    bigint paid_by FK
    timestamp_with_time_zone paid_at
    character_varying_120_ transfer_reference
  }
  product_variants {
    bigint variant_id PK
    bigint product_id FK
    character_varying_30_ size
    character_varying_50_ color
    character_varying_80_ sku
    boolean active
  }
  products {
    bigint product_id PK
    character_varying_100_ category
    character_varying_100_ brand_name
    character_varying_150_ name
    text description
    boolean active
    bigint created_by FK
    timestamp_with_time_zone created_at
  }
  qc_inspections {
    bigint inspection_id PK
    bigint order_id FK
    bigint inspector_id FK
    character_varying_10_ result
    smallint seller_score
    text notes
    timestamp_with_time_zone inspected_at
  }
  queue_groups {
    bigint group_id PK
    bigint variant_id FK
    character_varying_10_ condition
    bigint active_offer_id FK
    timestamp_with_time_zone active_since
    bigint next_position
  }
  refunds {
    bigint refund_id PK
    bigint order_id FK
    bigint payment_id FK
    numeric_12_2_ amount
    text reason
    character_varying_20_ status
    bigint approved_by FK
    timestamp_with_time_zone approved_at
    bigint paid_by FK
    timestamp_with_time_zone paid_at
    character_varying_120_ transfer_reference
  }
  seller_charges {
    bigint charge_id PK
    bigint seller_id FK
    bigint shipment_id FK
    numeric_12_2_ amount
    character_varying_30_ reason
    character_varying_20_ status
    character_varying_120_ payment_reference
    bigint recorded_by FK
    timestamp_with_time_zone paid_at
  }
  seller_offers {
    bigint offer_id PK
    bigint seller_id FK
    bigint variant_id FK
    character_varying_10_ condition
    text condition_notes
    text defects
    numeric_12_2_ asking_price
    integer available_quantity
    character_varying_20_ status
    timestamp_with_time_zone created_at
    character_varying_10_ review_decision
    bigint reviewed_by FK
    text review_reason
    timestamp_with_time_zone reviewed_at
    bigint queue_group_id FK
    bigint queue_position
    smallint skips_remaining
  }
  sessions {
    bigint session_id PK
    bigint user_id FK
    character_64_ token_hash
    timestamp_with_time_zone expires_at
    timestamp_with_time_zone revoked_at
  }
  shipments {
    bigint shipment_id PK
    bigint order_id FK
    character_varying_20_ leg
    character_varying_80_ carrier
    character_varying_120_ tracking_number
    character_varying_20_ status
    numeric_12_2_ shipping_cost
    character_varying_10_ payer
    bigint created_by FK
    timestamp_with_time_zone shipped_at
    timestamp_with_time_zone delivered_at
  }
  users {
    bigint user_id PK
    character_varying_100_ full_name
    character_varying_254_ email
    character_varying_30_ phone
    text password_hash
    character_varying_20_ status
    timestamp_with_time_zone created_at
    boolean is_buyer
    boolean is_seller
    boolean is_admin
    boolean is_qc
    character_varying_100_ bank_name
    character_varying_100_ account_holder
    character_varying_50_ account_number
    boolean bank_verified
    boolean bank_archived
    text id_document_reference
    text bank_document_reference
    character_varying_20_ verification_status
    bigint verification_reviewer_id FK
    text verification_review_note
    timestamp_with_time_zone verification_submitted_at
    timestamp_with_time_zone verification_reviewed_at
    character_varying_100_ seller_display_name
    character_varying_20_ seller_status
    timestamp_with_time_zone seller_since
  }
  wishlist_items {
    bigint user_id PK, FK
    bigint product_id PK, FK
    timestamp_with_time_zone added_at
  }
  users |o--o{ users : "verification_reviewer_id"
  users ||--o{ sessions : "user_id"
  users ||--o{ addresses : "user_id"
  users ||--o{ products : "created_by"
  products ||--o{ product_variants : "product_id"
  seller_offers |o--o{ queue_groups : "active_offer_id"
  users ||--o{ seller_offers : "seller_id"
  product_variants ||--o{ seller_offers : "variant_id"
  users |o--o{ seller_offers : "reviewed_by"
  product_variants ||--o{ queue_groups : "variant_id"
  users ||--o{ wishlist_items : "user_id"
  products ||--o{ wishlist_items : "product_id"
  users ||--o{ coupons : "created_by"
  users |o--o{ orders : "cancellation_reviewed_by"
  users ||--o{ orders : "buyer_id"
  coupons |o--o{ orders : "coupon_id"
  coupons ||--o{ coupon_redemptions : "coupon_id"
  users ||--o{ coupon_redemptions : "user_id"
  orders ||--o| coupon_redemptions : "order_id"
  orders ||--o{ payments : "order_id"
  users |o--o{ payments : "verified_by"
  users ||--o{ qc_inspections : "inspector_id"
  users ||--o{ shipments : "created_by"
  users |o--o{ refunds : "approved_by"
  orders ||--o| refunds : "order_id"
  payments ||--o| refunds : "payment_id"
  users |o--o{ refunds : "paid_by"
  users ||--o{ seller_charges : "seller_id"
  shipments ||--o| seller_charges : "shipment_id"
  users ||--o{ seller_charges : "recorded_by"
  users ||--o{ payouts : "seller_id"
  users ||--o{ payouts : "bank_account_id"
  users ||--o{ payouts : "created_by"
  users |o--o{ payouts : "approved_by"
  users |o--o{ payouts : "paid_by"
  payouts ||--o{ payout_items : "payout_id"
  users ||--o{ notifications : "user_id"
  orders |o--o{ notifications : "order_id"
  seller_offers |o--o{ notifications : "offer_id"
  products |o--o{ assets : "product_id"
  seller_offers |o--o{ assets : "offer_id"
  qc_inspections |o--o{ assets : "inspection_id"
  users |o--o{ activity_logs : "actor_id"
  orders |o--o{ activity_logs : "order_id"
  shipments |o--o{ activity_logs : "shipment_id"
  queue_groups |o--o{ activity_logs : "group_id"
  seller_offers |o--o{ activity_logs : "offer_id"
  refunds |o--o{ activity_logs : "refund_id"
  payouts |o--o{ activity_logs : "payout_id"
  users |o--o{ activity_logs : "verification_id"
  seller_charges |o--o{ activity_logs : "charge_id"
  seller_offers ||--o{ orders : "offer_id"
  users ||--o{ orders : "seller_id"
  product_variants ||--o{ orders : "variant_id"
  queue_groups |o--o{ seller_offers : "queue_group_id"
  orders ||--o| qc_inspections : "order_id"
  orders ||--o{ shipments : "order_id"
  orders ||--o| payout_items : "order_id"
```

</details>

## Data dictionary

The following reference lists the columns and constraints of the current 21-table design. For executable definitions, use backend/database/schema.sql.

<details>
<summary>Expand all table columns and constraints</summary>

## activity_logs

| Column | Type | Required | Keys / target |
|---|---|---|---|
| log_id | bigint | Yes | PK  |
| event_source | character varying(10) | Yes |  |
| event_type | character varying(60) | Yes |  |
| actor_id | bigint | No | FK → users.user_id |
| order_id | bigint | No | FK → orders.order_id |
| shipment_id | bigint | No | FK → shipments.shipment_id |
| group_id | bigint | No | FK → queue_groups.group_id |
| offer_id | bigint | No | FK → seller_offers.offer_id |
| refund_id | bigint | No | FK → refunds.refund_id |
| payout_id | bigint | No | FK → payouts.payout_id |
| verification_id | bigint | No | FK → users.user_id |
| charge_id | bigint | No | FK → seller_charges.charge_id |
| status | character varying(40) | No |  |
| location | character varying(150) | No |  |
| note | text | Yes |  |
| details | jsonb | Yes |  |
| entity_type | character varying(40) | No |  |
| entity_id | bigint | No |  |
| source_record_id | bigint | No |  |
| created_at | timestamp with time zone | Yes |  |

Constraints:

- `activity_logs_event_source_check`: CHECK (((event_source)::text = ANY ((ARRAY['queue'::character varying, 'shipment'::character varying, 'order'::character varying, 'audit'::character varying])::text[])))
- `activity_logs_check`: CHECK (((((event_source)::text = 'queue'::text) AND (group_id IS NOT NULL)) OR (((event_source)::text = 'shipment'::text) AND (shipment_id IS NOT NULL) AND (actor_id IS NOT NULL)) OR (((event_source)::text = 'order'::text) AND (order_id IS NOT NULL) AND (status IS NOT NULL) AND (actor_id IS NOT NULL)) OR (((event_source)::text = 'audit'::text) AND (entity_type IS NOT NULL) AND (entity_id IS NOT NULL) AND (actor_id IS NOT NULL))))
- `activity_logs_log_id_not_null`: NOT NULL log_id
- `activity_logs_event_source_not_null`: NOT NULL event_source
- `activity_logs_event_type_not_null`: NOT NULL event_type
- `activity_logs_note_not_null`: NOT NULL note
- `activity_logs_details_not_null`: NOT NULL details
- `activity_logs_created_at_not_null`: NOT NULL created_at
- `activity_logs_pkey`: PRIMARY KEY (log_id)
- `activity_logs_event_source_source_record_id_key`: UNIQUE (event_source, source_record_id)
- `activity_logs_actor_id_fkey`: FOREIGN KEY (actor_id) REFERENCES owl.users(user_id)
- `activity_logs_order_id_fkey`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)
- `activity_logs_shipment_id_fkey`: FOREIGN KEY (shipment_id) REFERENCES owl.shipments(shipment_id)
- `activity_logs_group_id_fkey`: FOREIGN KEY (group_id) REFERENCES owl.queue_groups(group_id)
- `activity_logs_offer_id_fkey`: FOREIGN KEY (offer_id) REFERENCES owl.seller_offers(offer_id)
- `activity_logs_refund_id_fkey`: FOREIGN KEY (refund_id) REFERENCES owl.refunds(refund_id)
- `activity_logs_payout_id_fkey`: FOREIGN KEY (payout_id) REFERENCES owl.payouts(payout_id)
- `activity_logs_verification_id_fkey`: FOREIGN KEY (verification_id) REFERENCES owl.users(user_id)
- `activity_logs_charge_id_fkey`: FOREIGN KEY (charge_id) REFERENCES owl.seller_charges(charge_id)

## addresses

| Column | Type | Required | Keys / target |
|---|---|---|---|
| address_id | bigint | Yes | PK  |
| user_id | bigint | Yes | FK → users.user_id |
| recipient_name | character varying(100) | Yes |  |
| phone | character varying(30) | Yes |  |
| address_line | text | Yes |  |
| district | character varying(100) | Yes |  |
| province | character varying(100) | Yes |  |
| postal_code | character varying(15) | Yes |  |
| is_default | boolean | Yes |  |
| archived | boolean | Yes |  |

Constraints:

- `addresses_recipient_name_not_null`: NOT NULL recipient_name
- `addresses_phone_not_null`: NOT NULL phone
- `addresses_address_line_not_null`: NOT NULL address_line
- `addresses_district_not_null`: NOT NULL district
- `addresses_address_id_not_null`: NOT NULL address_id
- `addresses_user_id_not_null`: NOT NULL user_id
- `addresses_province_not_null`: NOT NULL province
- `addresses_postal_code_not_null`: NOT NULL postal_code
- `addresses_is_default_not_null`: NOT NULL is_default
- `addresses_archived_not_null`: NOT NULL archived
- `addresses_pkey`: PRIMARY KEY (address_id)
- `addresses_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES owl.users(user_id)

## assets

| Column | Type | Required | Keys / target |
|---|---|---|---|
| asset_id | bigint | Yes | PK  |
| product_id | bigint | No | FK → products.product_id |
| offer_id | bigint | No | FK → seller_offers.offer_id |
| inspection_id | bigint | No | FK → qc_inspections.inspection_id |
| file_reference | text | Yes |  |
| caption | text | Yes |  |
| sort_order | smallint | Yes |  |
| source_table | character varying(30) | No |  |
| source_record_id | bigint | No |  |

Constraints:

- `assets_sort_order_check`: CHECK ((sort_order >= 0))
- `assets_check`: CHECK ((num_nonnulls(product_id, offer_id, inspection_id) = 1))
- `assets_check1`: CHECK (((source_table IS NULL) = (source_record_id IS NULL)))
- `assets_asset_id_not_null`: NOT NULL asset_id
- `assets_file_reference_not_null`: NOT NULL file_reference
- `assets_caption_not_null`: NOT NULL caption
- `assets_sort_order_not_null`: NOT NULL sort_order
- `assets_pkey`: PRIMARY KEY (asset_id)
- `assets_source_table_source_record_id_key`: UNIQUE (source_table, source_record_id)
- `assets_product_id_fkey`: FOREIGN KEY (product_id) REFERENCES owl.products(product_id)
- `assets_offer_id_fkey`: FOREIGN KEY (offer_id) REFERENCES owl.seller_offers(offer_id)
- `assets_inspection_id_fkey`: FOREIGN KEY (inspection_id) REFERENCES owl.qc_inspections(inspection_id)

## coupon_redemptions

| Column | Type | Required | Keys / target |
|---|---|---|---|
| redemption_id | bigint | Yes | PK  |
| coupon_id | bigint | Yes | FK → coupons.coupon_id |
| user_id | bigint | Yes | FK → users.user_id |
| order_id | bigint | Yes | FK → orders.order_id |
| discount_applied | numeric(12,2) | Yes |  |
| redeemed_at | timestamp with time zone | Yes |  |

Constraints:

- `coupon_redemptions_coupon_id_not_null`: NOT NULL coupon_id
- `coupon_redemptions_discount_applied_check`: CHECK ((discount_applied > (0)::numeric))
- `coupon_redemptions_redemption_id_not_null`: NOT NULL redemption_id
- `coupon_redemptions_user_id_not_null`: NOT NULL user_id
- `coupon_redemptions_order_id_not_null`: NOT NULL order_id
- `coupon_redemptions_discount_applied_not_null`: NOT NULL discount_applied
- `coupon_redemptions_redeemed_at_not_null`: NOT NULL redeemed_at
- `coupon_redemptions_pkey`: PRIMARY KEY (redemption_id)
- `coupon_redemptions_order_id_key`: UNIQUE (order_id)
- `coupon_redemptions_coupon_id_user_id_key`: UNIQUE (coupon_id, user_id)
- `coupon_redemptions_coupon_id_fkey`: FOREIGN KEY (coupon_id) REFERENCES owl.coupons(coupon_id)
- `coupon_redemptions_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES owl.users(user_id)
- `coupon_redemptions_order_id_fkey`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)

## coupons

| Column | Type | Required | Keys / target |
|---|---|---|---|
| coupon_id | bigint | Yes | PK  |
| code | character varying(40) | Yes |  |
| discount_type | character varying(10) | Yes |  |
| value | numeric(12,2) | Yes |  |
| min_spend | numeric(12,2) | Yes |  |
| starts_at | timestamp with time zone | Yes |  |
| expires_at | timestamp with time zone | Yes |  |
| usage_limit | integer | Yes |  |
| active | boolean | Yes |  |
| created_by | bigint | Yes | FK → users.user_id |

Constraints:

- `coupons_discount_type_check`: CHECK (((discount_type)::text = ANY ((ARRAY['fixed'::character varying, 'percent'::character varying])::text[])))
- `coupons_value_check`: CHECK ((value > (0)::numeric))
- `coupons_min_spend_check`: CHECK ((min_spend >= (0)::numeric))
- `coupons_usage_limit_check`: CHECK ((usage_limit > 0))
- `coupons_check`: CHECK ((expires_at > starts_at))
- `coupons_check1`: CHECK ((((discount_type)::text <> 'percent'::text) OR (value <= (100)::numeric)))
- `coupons_coupon_id_not_null`: NOT NULL coupon_id
- `coupons_code_not_null`: NOT NULL code
- `coupons_discount_type_not_null`: NOT NULL discount_type
- `coupons_value_not_null`: NOT NULL value
- `coupons_min_spend_not_null`: NOT NULL min_spend
- `coupons_starts_at_not_null`: NOT NULL starts_at
- `coupons_expires_at_not_null`: NOT NULL expires_at
- `coupons_usage_limit_not_null`: NOT NULL usage_limit
- `coupons_active_not_null`: NOT NULL active
- `coupons_created_by_not_null`: NOT NULL created_by
- `coupons_pkey`: PRIMARY KEY (coupon_id)
- `coupons_code_key`: UNIQUE (code)
- `coupons_created_by_fkey`: FOREIGN KEY (created_by) REFERENCES owl.users(user_id)

## notifications

| Column | Type | Required | Keys / target |
|---|---|---|---|
| notification_id | bigint | Yes | PK  |
| user_id | bigint | Yes | FK → users.user_id |
| order_id | bigint | No | FK → orders.order_id |
| offer_id | bigint | No | FK → seller_offers.offer_id |
| type | character varying(40) | Yes |  |
| message | text | Yes |  |
| is_read | boolean | Yes |  |
| created_at | timestamp with time zone | Yes |  |

Constraints:

- `notifications_notification_id_not_null`: NOT NULL notification_id
- `notifications_user_id_not_null`: NOT NULL user_id
- `notifications_type_not_null`: NOT NULL type
- `notifications_message_not_null`: NOT NULL message
- `notifications_is_read_not_null`: NOT NULL is_read
- `notifications_created_at_not_null`: NOT NULL created_at
- `notifications_pkey`: PRIMARY KEY (notification_id)
- `notifications_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES owl.users(user_id)
- `notifications_order_id_fkey`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)
- `notifications_offer_id_fkey`: FOREIGN KEY (offer_id) REFERENCES owl.seller_offers(offer_id)

## orders

| Column | Type | Required | Keys / target |
|---|---|---|---|
| order_id | bigint | Yes | PK  |
| buyer_id | bigint | Yes | FK → users.user_id |
| status | character varying(20) | Yes |  |
| item_subtotal | numeric(12,2) | Yes |  |
| platform_fee | numeric(12,2) | Yes |  |
| discount | numeric(12,2) | Yes |  |
| shipping_fee | numeric(12,2) | Yes |  |
| total | numeric(12,2) | Yes |  |
| coupon_id | bigint | No | FK → coupons.coupon_id |
| created_at | timestamp with time zone | Yes |  |
| cancellation_reason | text | No |  |
| cancellation_status | character varying(20) | No |  |
| cancellation_reviewed_by | bigint | No | FK → users.user_id |
| cancellation_reviewed_at | timestamp with time zone | No |  |
| cancellation_created_at | timestamp with time zone | No |  |
| completed_at | timestamp with time zone | No |  |
| shipping_recipient_name | character varying(100) | No |  |
| shipping_phone | character varying(30) | No |  |
| shipping_address_line | text | No |  |
| shipping_district | character varying(100) | No |  |
| shipping_province | character varying(100) | No |  |
| shipping_postal_code | character varying(15) | No |  |
| offer_id | bigint | Yes | FK → seller_offers.offer_id |
| seller_id | bigint | Yes | FK → users.user_id |
| variant_id | bigint | Yes | FK → product_variants.variant_id |
| product_name_snapshot | character varying(150) | Yes |  |
| size_snapshot | character varying(30) | Yes |  |
| color_snapshot | character varying(50) | Yes |  |
| condition_snapshot | character varying(10) | Yes |  |
| defects_snapshot | text | Yes |  |
| quantity | smallint | Yes |  |
| unit_price | numeric(12,2) | Yes |  |
| fulfillment_status | character varying(30) | Yes |  |

Constraints:

- `orders_status_check`: CHECK (((status)::text = ANY ((ARRAY['awaiting_payment'::character varying, 'processing'::character varying, 'completed'::character varying, 'cancelled'::character varying])::text[])))
- `orders_item_subtotal_check`: CHECK ((item_subtotal > (0)::numeric))
- `orders_platform_fee_check`: CHECK ((platform_fee >= (0)::numeric))
- `orders_discount_check`: CHECK ((discount >= (0)::numeric))
- `orders_shipping_fee_check`: CHECK ((shipping_fee >= (0)::numeric))
- `orders_total_check`: CHECK ((total >= (0)::numeric))
- `orders_cancellation_reviewed_by_fkey`: FOREIGN KEY (cancellation_reviewed_by) REFERENCES owl.users(user_id)
- `orders_cancellation_status_check`: CHECK (((cancellation_status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
- `orders_check`: CHECK ((((cancellation_status IS NULL) AND (cancellation_reason IS NULL) AND (cancellation_created_at IS NULL) AND (cancellation_reviewed_by IS NULL) AND (cancellation_reviewed_at IS NULL)) OR ((cancellation_status IS NOT NULL) AND (length(TRIM(BOTH FROM cancellation_reason)) > 0) AND (cancellation_created_at IS NOT NULL) AND ((((cancellation_status)::text = 'pending'::text) AND (cancellation_reviewed_by IS NULL) AND (cancellation_reviewed_at IS NULL)) OR (((cancellation_status)::text <> 'pending'::text) AND (cancellation_reviewed_by IS NOT NULL) AND (cancellation_reviewed_at IS NOT NULL))))))
- `orders_check1`: CHECK ((discount <= (item_subtotal + platform_fee)))
- `orders_check2`: CHECK ((total = (((item_subtotal + platform_fee) - discount) + shipping_fee)))
- `orders_check3`: CHECK ((((status)::text = 'completed'::text) = (completed_at IS NOT NULL)))
- `orders_order_id_not_null`: NOT NULL order_id
- `orders_buyer_id_not_null`: NOT NULL buyer_id
- `orders_status_not_null`: NOT NULL status
- `orders_item_subtotal_not_null`: NOT NULL item_subtotal
- `orders_platform_fee_not_null`: NOT NULL platform_fee
- `orders_discount_not_null`: NOT NULL discount
- `orders_shipping_fee_not_null`: NOT NULL shipping_fee
- `orders_total_not_null`: NOT NULL total
- `orders_created_at_not_null`: NOT NULL created_at
- `orders_pkey`: PRIMARY KEY (order_id)
- `orders_buyer_id_fkey`: FOREIGN KEY (buyer_id) REFERENCES owl.users(user_id)
- `orders_coupon_id_fkey`: FOREIGN KEY (coupon_id) REFERENCES owl.coupons(coupon_id)
- `orders_offer_id_fkey`: FOREIGN KEY (offer_id) REFERENCES owl.seller_offers(offer_id)
- `orders_seller_id_fkey`: FOREIGN KEY (seller_id) REFERENCES owl.users(user_id)
- `orders_variant_id_fkey`: FOREIGN KEY (variant_id) REFERENCES owl.product_variants(variant_id)
- `orders_condition_snapshot_check`: CHECK (((condition_snapshot)::text = ANY ((ARRAY['new'::character varying, 'used'::character varying])::text[])))
- `orders_quantity_check`: CHECK ((quantity = 1))
- `orders_unit_price_check`: CHECK ((unit_price > (0)::numeric))
- `orders_fulfillment_status_check`: CHECK (((fulfillment_status)::text = ANY ((ARRAY['awaiting_payment'::character varying, 'awaiting_seller_shipment'::character varying, 'inbound'::character varying, 'awaiting_qc'::character varying, 'ready_to_ship'::character varying, 'outbound'::character varying, 'completed'::character varying, 'qc_failed'::character varying, 'return_in_transit'::character varying, 'returned'::character varying, 'cancelled'::character varying])::text[])))
- `orders_offer_id_not_null`: NOT NULL offer_id
- `orders_seller_id_not_null`: NOT NULL seller_id
- `orders_variant_id_not_null`: NOT NULL variant_id
- `orders_product_name_snapshot_not_null`: NOT NULL product_name_snapshot
- `orders_size_snapshot_not_null`: NOT NULL size_snapshot
- `orders_color_snapshot_not_null`: NOT NULL color_snapshot
- `orders_condition_snapshot_not_null`: NOT NULL condition_snapshot
- `orders_defects_snapshot_not_null`: NOT NULL defects_snapshot
- `orders_quantity_not_null`: NOT NULL quantity
- `orders_unit_price_not_null`: NOT NULL unit_price
- `orders_fulfillment_status_not_null`: NOT NULL fulfillment_status
- `address_required`: TRIGGER DEFERRABLE INITIALLY DEFERRED

## payments

| Column | Type | Required | Keys / target |
|---|---|---|---|
| payment_id | bigint | Yes | PK  |
| order_id | bigint | Yes | FK → orders.order_id |
| amount | numeric(12,2) | Yes |  |
| method | character varying(30) | Yes |  |
| status | character varying(20) | Yes |  |
| reference | character varying(120) | Yes |  |
| verified_by | bigint | No | FK → users.user_id |
| paid_at | timestamp with time zone | No |  |

Constraints:

- `payments_amount_check`: CHECK ((amount >= (0)::numeric))
- `payments_status_check`: CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'failed'::character varying, 'captured'::character varying])::text[])))
- `payments_check`: CHECK ((((status)::text = 'captured'::text) = (paid_at IS NOT NULL)))
- `payments_check1`: CHECK ((((status)::text <> 'captured'::text) OR (verified_by IS NOT NULL)))
- `payments_payment_id_not_null`: NOT NULL payment_id
- `payments_order_id_not_null`: NOT NULL order_id
- `payments_amount_not_null`: NOT NULL amount
- `payments_method_not_null`: NOT NULL method
- `payments_status_not_null`: NOT NULL status
- `payments_reference_not_null`: NOT NULL reference
- `payments_pkey`: PRIMARY KEY (payment_id)
- `payments_reference_key`: UNIQUE (reference)
- `payments_order_id_fkey`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)
- `payments_verified_by_fkey`: FOREIGN KEY (verified_by) REFERENCES owl.users(user_id)

## payout_items

| Column | Type | Required | Keys / target |
|---|---|---|---|
| payout_id | bigint | Yes | PK FK → payouts.payout_id |
| order_id | bigint | Yes | PK FK → orders.order_id |
| amount | numeric(12,2) | Yes |  |

Constraints:

- `payout_items_amount_check`: CHECK ((amount > (0)::numeric))
- `payout_items_payout_id_not_null`: NOT NULL payout_id
- `payout_items_order_item_id_not_null`: NOT NULL order_id
- `payout_items_amount_not_null`: NOT NULL amount
- `payout_items_pkey`: PRIMARY KEY (payout_id, order_id)
- `payout_items_order_item_id_key`: UNIQUE (order_id)
- `payout_items_payout_id_fkey`: FOREIGN KEY (payout_id) REFERENCES owl.payouts(payout_id)
- `payout_items_order_fk`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)

## payouts

| Column | Type | Required | Keys / target |
|---|---|---|---|
| payout_id | bigint | Yes | PK  |
| seller_id | bigint | Yes | FK → users.user_id |
| bank_account_id | bigint | Yes | FK → users.user_id |
| bank_name_snapshot | character varying(100) | Yes |  |
| account_holder_snapshot | character varying(100) | Yes |  |
| account_number_snapshot | character varying(50) | Yes |  |
| amount | numeric(12,2) | Yes |  |
| status | character varying(20) | Yes |  |
| created_by | bigint | Yes | FK → users.user_id |
| created_at | timestamp with time zone | Yes |  |
| approved_by | bigint | No | FK → users.user_id |
| approved_at | timestamp with time zone | No |  |
| paid_by | bigint | No | FK → users.user_id |
| paid_at | timestamp with time zone | No |  |
| transfer_reference | character varying(120) | No |  |

Constraints:

- `payouts_check`: CHECK ((bank_account_id = seller_id))
- `payouts_amount_check`: CHECK ((amount > (0)::numeric))
- `payouts_status_check`: CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'paid'::character varying])::text[])))
- `payouts_check1`: CHECK ((((status)::text = ANY ((ARRAY['approved'::character varying, 'paid'::character varying])::text[])) = ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))))
- `payouts_check2`: CHECK ((((status)::text = 'paid'::text) = ((paid_by IS NOT NULL) AND (paid_at IS NOT NULL) AND (transfer_reference IS NOT NULL))))
- `payouts_payout_id_not_null`: NOT NULL payout_id
- `payouts_seller_id_not_null`: NOT NULL seller_id
- `payouts_bank_account_id_not_null`: NOT NULL bank_account_id
- `payouts_bank_name_snapshot_not_null`: NOT NULL bank_name_snapshot
- `payouts_account_holder_snapshot_not_null`: NOT NULL account_holder_snapshot
- `payouts_account_number_snapshot_not_null`: NOT NULL account_number_snapshot
- `payouts_amount_not_null`: NOT NULL amount
- `payouts_status_not_null`: NOT NULL status
- `payouts_created_by_not_null`: NOT NULL created_by
- `payouts_created_at_not_null`: NOT NULL created_at
- `payouts_pkey`: PRIMARY KEY (payout_id)
- `payouts_transfer_reference_key`: UNIQUE (transfer_reference)
- `payouts_seller_id_fkey`: FOREIGN KEY (seller_id) REFERENCES owl.users(user_id)
- `payouts_bank_account_id_fkey`: FOREIGN KEY (bank_account_id) REFERENCES owl.users(user_id)
- `payouts_created_by_fkey`: FOREIGN KEY (created_by) REFERENCES owl.users(user_id)
- `payouts_approved_by_fkey`: FOREIGN KEY (approved_by) REFERENCES owl.users(user_id)
- `payouts_paid_by_fkey`: FOREIGN KEY (paid_by) REFERENCES owl.users(user_id)

## product_variants

| Column | Type | Required | Keys / target |
|---|---|---|---|
| variant_id | bigint | Yes | PK  |
| product_id | bigint | Yes | FK → products.product_id |
| size | character varying(30) | Yes |  |
| color | character varying(50) | Yes |  |
| sku | character varying(80) | Yes |  |
| active | boolean | Yes |  |

Constraints:

- `product_variants_variant_id_not_null`: NOT NULL variant_id
- `product_variants_product_id_not_null`: NOT NULL product_id
- `product_variants_size_not_null`: NOT NULL size
- `product_variants_color_not_null`: NOT NULL color
- `product_variants_sku_not_null`: NOT NULL sku
- `product_variants_active_not_null`: NOT NULL active
- `product_variants_pkey`: PRIMARY KEY (variant_id)
- `product_variants_sku_key`: UNIQUE (sku)
- `product_variants_product_id_size_color_key`: UNIQUE (product_id, size, color)
- `product_variants_product_id_fkey`: FOREIGN KEY (product_id) REFERENCES owl.products(product_id)

## products

| Column | Type | Required | Keys / target |
|---|---|---|---|
| product_id | bigint | Yes | PK  |
| category | character varying(100) | Yes |  |
| brand_name | character varying(100) | Yes |  |
| name | character varying(150) | Yes |  |
| description | text | Yes |  |
| active | boolean | Yes |  |
| created_by | bigint | Yes | FK → users.user_id |
| created_at | timestamp with time zone | Yes |  |

Constraints:

- `products_category_check`: CHECK ((length(TRIM(BOTH FROM category)) > 0))
- `products_product_id_not_null`: NOT NULL product_id
- `products_category_not_null`: NOT NULL category
- `products_brand_name_not_null`: NOT NULL brand_name
- `products_name_not_null`: NOT NULL name
- `products_description_not_null`: NOT NULL description
- `products_active_not_null`: NOT NULL active
- `products_created_by_not_null`: NOT NULL created_by
- `products_created_at_not_null`: NOT NULL created_at
- `products_pkey`: PRIMARY KEY (product_id)
- `products_name_key`: UNIQUE (name)
- `products_created_by_fkey`: FOREIGN KEY (created_by) REFERENCES owl.users(user_id)

## qc_inspections

| Column | Type | Required | Keys / target |
|---|---|---|---|
| inspection_id | bigint | Yes | PK  |
| order_id | bigint | Yes | FK → orders.order_id |
| inspector_id | bigint | Yes | FK → users.user_id |
| result | character varying(10) | Yes |  |
| seller_score | smallint | Yes |  |
| notes | text | Yes |  |
| inspected_at | timestamp with time zone | Yes |  |

Constraints:

- `qc_inspections_result_check`: CHECK (((result)::text = ANY ((ARRAY['pass'::character varying, 'fail'::character varying])::text[])))
- `qc_inspections_seller_score_check`: CHECK (((seller_score >= 1) AND (seller_score <= 5)))
- `qc_inspections_notes_check`: CHECK ((length(TRIM(BOTH FROM notes)) > 0))
- `qc_inspections_inspection_id_not_null`: NOT NULL inspection_id
- `qc_inspections_order_item_id_not_null`: NOT NULL order_id
- `qc_inspections_inspector_id_not_null`: NOT NULL inspector_id
- `qc_inspections_result_not_null`: NOT NULL result
- `qc_inspections_seller_score_not_null`: NOT NULL seller_score
- `qc_inspections_notes_not_null`: NOT NULL notes
- `qc_inspections_inspected_at_not_null`: NOT NULL inspected_at
- `qc_inspections_pkey`: PRIMARY KEY (inspection_id)
- `qc_inspections_order_item_id_key`: UNIQUE (order_id)
- `qc_inspections_inspector_id_fkey`: FOREIGN KEY (inspector_id) REFERENCES owl.users(user_id)
- `qc_inspections_order_fk`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)
- `final_qc_evidence`: TRIGGER DEFERRABLE INITIALLY DEFERRED

## queue_groups

| Column | Type | Required | Keys / target |
|---|---|---|---|
| group_id | bigint | Yes | PK  |
| variant_id | bigint | Yes | FK → product_variants.variant_id |
| condition | character varying(10) | Yes |  |
| active_offer_id | bigint | No | FK → seller_offers.offer_id |
| active_since | timestamp with time zone | No |  |
| next_position | bigint | Yes |  |

Constraints:

- `queue_groups_active_offer_id_fkey`: FOREIGN KEY (active_offer_id) REFERENCES owl.seller_offers(offer_id)
- `queue_groups_condition_check`: CHECK (((condition)::text = ANY ((ARRAY['new'::character varying, 'used'::character varying])::text[])))
- `queue_groups_check`: CHECK (((active_offer_id IS NULL) = (active_since IS NULL)))
- `queue_groups_group_id_not_null`: NOT NULL group_id
- `queue_groups_variant_id_not_null`: NOT NULL variant_id
- `queue_groups_condition_not_null`: NOT NULL condition
- `queue_groups_next_position_not_null`: NOT NULL next_position
- `queue_groups_pkey`: PRIMARY KEY (group_id)
- `queue_groups_variant_id_condition_key`: UNIQUE (variant_id, condition)
- `queue_groups_variant_id_fkey`: FOREIGN KEY (variant_id) REFERENCES owl.product_variants(variant_id)

## refunds

| Column | Type | Required | Keys / target |
|---|---|---|---|
| refund_id | bigint | Yes | PK  |
| order_id | bigint | Yes | FK → orders.order_id |
| payment_id | bigint | Yes | FK → payments.payment_id |
| amount | numeric(12,2) | Yes |  |
| reason | text | Yes |  |
| status | character varying(20) | Yes |  |
| approved_by | bigint | No | FK → users.user_id |
| approved_at | timestamp with time zone | No |  |
| paid_by | bigint | No | FK → users.user_id |
| paid_at | timestamp with time zone | No |  |
| transfer_reference | character varying(120) | No |  |

Constraints:

- `refunds_approved_by_fkey`: FOREIGN KEY (approved_by) REFERENCES owl.users(user_id)
- `refunds_amount_check`: CHECK ((amount >= (0)::numeric))
- `refunds_status_check`: CHECK (((status)::text = ANY ((ARRAY['requested'::character varying, 'approved'::character varying, 'paid'::character varying])::text[])))
- `refunds_check`: CHECK ((((status)::text = ANY ((ARRAY['approved'::character varying, 'paid'::character varying])::text[])) = ((approved_by IS NOT NULL) AND (approved_at IS NOT NULL))))
- `refunds_check1`: CHECK ((((status)::text = 'paid'::text) = ((paid_by IS NOT NULL) AND (paid_at IS NOT NULL) AND (transfer_reference IS NOT NULL))))
- `refunds_refund_id_not_null`: NOT NULL refund_id
- `refunds_order_id_not_null`: NOT NULL order_id
- `refunds_payment_id_not_null`: NOT NULL payment_id
- `refunds_amount_not_null`: NOT NULL amount
- `refunds_reason_not_null`: NOT NULL reason
- `refunds_status_not_null`: NOT NULL status
- `refunds_pkey`: PRIMARY KEY (refund_id)
- `refunds_order_id_key`: UNIQUE (order_id)
- `refunds_payment_id_key`: UNIQUE (payment_id)
- `refunds_transfer_reference_key`: UNIQUE (transfer_reference)
- `refunds_order_id_fkey`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)
- `refunds_payment_id_fkey`: FOREIGN KEY (payment_id) REFERENCES owl.payments(payment_id)
- `refunds_paid_by_fkey`: FOREIGN KEY (paid_by) REFERENCES owl.users(user_id)

## seller_charges

| Column | Type | Required | Keys / target |
|---|---|---|---|
| charge_id | bigint | Yes | PK  |
| seller_id | bigint | Yes | FK → users.user_id |
| shipment_id | bigint | Yes | FK → shipments.shipment_id |
| amount | numeric(12,2) | Yes |  |
| reason | character varying(30) | Yes |  |
| status | character varying(20) | Yes |  |
| payment_reference | character varying(120) | No |  |
| recorded_by | bigint | Yes | FK → users.user_id |
| paid_at | timestamp with time zone | No |  |

Constraints:

- `seller_charges_amount_check`: CHECK ((amount >= (0)::numeric))
- `seller_charges_reason_check`: CHECK (((reason)::text = 'return_shipping'::text))
- `seller_charges_status_check`: CHECK (((status)::text = ANY ((ARRAY['unpaid'::character varying, 'paid'::character varying])::text[])))
- `seller_charges_check`: CHECK ((((status)::text = 'paid'::text) = ((payment_reference IS NOT NULL) AND (paid_at IS NOT NULL))))
- `seller_charges_charge_id_not_null`: NOT NULL charge_id
- `seller_charges_seller_id_not_null`: NOT NULL seller_id
- `seller_charges_shipment_id_not_null`: NOT NULL shipment_id
- `seller_charges_amount_not_null`: NOT NULL amount
- `seller_charges_reason_not_null`: NOT NULL reason
- `seller_charges_status_not_null`: NOT NULL status
- `seller_charges_recorded_by_not_null`: NOT NULL recorded_by
- `seller_charges_pkey`: PRIMARY KEY (charge_id)
- `seller_charges_shipment_id_key`: UNIQUE (shipment_id)
- `seller_charges_seller_id_fkey`: FOREIGN KEY (seller_id) REFERENCES owl.users(user_id)
- `seller_charges_shipment_id_fkey`: FOREIGN KEY (shipment_id) REFERENCES owl.shipments(shipment_id)
- `seller_charges_recorded_by_fkey`: FOREIGN KEY (recorded_by) REFERENCES owl.users(user_id)

## seller_offers

| Column | Type | Required | Keys / target |
|---|---|---|---|
| offer_id | bigint | Yes | PK  |
| seller_id | bigint | Yes | FK → users.user_id |
| variant_id | bigint | Yes | FK → product_variants.variant_id |
| condition | character varying(10) | Yes |  |
| condition_notes | text | Yes |  |
| defects | text | Yes |  |
| asking_price | numeric(12,2) | Yes |  |
| available_quantity | integer | Yes |  |
| status | character varying(20) | Yes |  |
| created_at | timestamp with time zone | Yes |  |
| review_decision | character varying(10) | No |  |
| reviewed_by | bigint | No | FK → users.user_id |
| review_reason | text | No |  |
| reviewed_at | timestamp with time zone | No |  |
| queue_group_id | bigint | No | FK → queue_groups.group_id |
| queue_position | bigint | No |  |
| skips_remaining | smallint | No |  |

Constraints:

- `seller_offers_condition_check`: CHECK (((condition)::text = ANY ((ARRAY['new'::character varying, 'used'::character varying])::text[])))
- `seller_offers_asking_price_check`: CHECK ((asking_price > (0)::numeric))
- `seller_offers_available_quantity_check`: CHECK ((available_quantity >= 0))
- `seller_offers_status_check`: CHECK (((status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying, 'withdrawn'::character varying])::text[])))
- `seller_offers_review_decision_check`: CHECK (((review_decision)::text = ANY ((ARRAY['approve'::character varying, 'reject'::character varying])::text[])))
- `seller_offers_check`: CHECK ((((review_decision IS NULL) AND (reviewed_by IS NULL) AND (reviewed_at IS NULL)) OR ((review_decision IS NOT NULL) AND (reviewed_by IS NOT NULL) AND (reviewed_at IS NOT NULL))))
- `seller_offers_check1`: CHECK ((((review_decision)::text IS DISTINCT FROM 'reject'::text) OR (length(TRIM(BOTH FROM review_reason)) > 0)))
- `seller_offers_check2`: CHECK ((((condition)::text <> 'used'::text) OR ((available_quantity <= 1) AND (length(TRIM(BOTH FROM defects)) > 0))))
- `seller_offers_offer_id_not_null`: NOT NULL offer_id
- `seller_offers_seller_id_not_null`: NOT NULL seller_id
- `seller_offers_variant_id_not_null`: NOT NULL variant_id
- `seller_offers_condition_not_null`: NOT NULL condition
- `seller_offers_condition_notes_not_null`: NOT NULL condition_notes
- `seller_offers_defects_not_null`: NOT NULL defects
- `seller_offers_asking_price_not_null`: NOT NULL asking_price
- `seller_offers_available_quantity_not_null`: NOT NULL available_quantity
- `seller_offers_status_not_null`: NOT NULL status
- `seller_offers_created_at_not_null`: NOT NULL created_at
- `seller_offers_pkey`: PRIMARY KEY (offer_id)
- `seller_offers_seller_id_fkey`: FOREIGN KEY (seller_id) REFERENCES owl.users(user_id)
- `seller_offers_variant_id_fkey`: FOREIGN KEY (variant_id) REFERENCES owl.product_variants(variant_id)
- `seller_offers_reviewed_by_fkey`: FOREIGN KEY (reviewed_by) REFERENCES owl.users(user_id)
- `offer_queue_unique`: UNIQUE (queue_group_id, queue_position)
- `seller_offers_queue_group_id_fkey`: FOREIGN KEY (queue_group_id) REFERENCES owl.queue_groups(group_id)
- `seller_offers_skips_remaining_check`: CHECK (((skips_remaining >= 0) AND (skips_remaining <= 3)))
- `offer_queue_complete`: CHECK ((num_nonnulls(queue_group_id, queue_position, skips_remaining) = ANY (ARRAY[0, 3])))

## sessions

| Column | Type | Required | Keys / target |
|---|---|---|---|
| session_id | bigint | Yes | PK  |
| user_id | bigint | Yes | FK → users.user_id |
| token_hash | character(64) | Yes |  |
| expires_at | timestamp with time zone | Yes |  |
| revoked_at | timestamp with time zone | No |  |

Constraints:

- `sessions_session_id_not_null`: NOT NULL session_id
- `sessions_user_id_not_null`: NOT NULL user_id
- `sessions_token_hash_not_null`: NOT NULL token_hash
- `sessions_expires_at_not_null`: NOT NULL expires_at
- `sessions_pkey`: PRIMARY KEY (session_id)
- `sessions_token_hash_key`: UNIQUE (token_hash)
- `sessions_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES owl.users(user_id)

## shipments

| Column | Type | Required | Keys / target |
|---|---|---|---|
| shipment_id | bigint | Yes | PK  |
| order_id | bigint | Yes | FK → orders.order_id |
| leg | character varying(20) | Yes |  |
| carrier | character varying(80) | Yes |  |
| tracking_number | character varying(120) | Yes |  |
| status | character varying(20) | Yes |  |
| shipping_cost | numeric(12,2) | Yes |  |
| payer | character varying(10) | Yes |  |
| created_by | bigint | Yes | FK → users.user_id |
| shipped_at | timestamp with time zone | Yes |  |
| delivered_at | timestamp with time zone | No |  |

Constraints:

- `shipments_carrier_tracking_number_key`: UNIQUE (carrier, tracking_number)
- `shipments_leg_check`: CHECK (((leg)::text = ANY ((ARRAY['seller_to_hub'::character varying, 'hub_to_buyer'::character varying, 'hub_to_seller'::character varying])::text[])))
- `shipments_created_by_fkey`: FOREIGN KEY (created_by) REFERENCES owl.users(user_id)
- `shipments_status_check`: CHECK (((status)::text = ANY ((ARRAY['in_transit'::character varying, 'delivered'::character varying])::text[])))
- `shipments_shipping_cost_check`: CHECK ((shipping_cost >= (0)::numeric))
- `shipments_payer_check`: CHECK (((payer)::text = ANY ((ARRAY['seller'::character varying, 'buyer'::character varying, 'platform'::character varying])::text[])))
- `shipments_check`: CHECK ((((status)::text = 'delivered'::text) = (delivered_at IS NOT NULL)))
- `shipments_check1`: CHECK ((((leg)::text <> 'hub_to_seller'::text) OR ((payer)::text = 'seller'::text)))
- `shipments_shipment_id_not_null`: NOT NULL shipment_id
- `shipments_order_item_id_not_null`: NOT NULL order_id
- `shipments_leg_not_null`: NOT NULL leg
- `shipments_carrier_not_null`: NOT NULL carrier
- `shipments_tracking_number_not_null`: NOT NULL tracking_number
- `shipments_status_not_null`: NOT NULL status
- `shipments_shipping_cost_not_null`: NOT NULL shipping_cost
- `shipments_payer_not_null`: NOT NULL payer
- `shipments_created_by_not_null`: NOT NULL created_by
- `shipments_shipped_at_not_null`: NOT NULL shipped_at
- `shipments_pkey`: PRIMARY KEY (shipment_id)
- `shipments_order_item_id_leg_key`: UNIQUE (order_id, leg)
- `shipments_order_fk`: FOREIGN KEY (order_id) REFERENCES owl.orders(order_id)

## users

| Column | Type | Required | Keys / target |
|---|---|---|---|
| user_id | bigint | Yes | PK  |
| full_name | character varying(100) | Yes |  |
| email | character varying(254) | Yes |  |
| phone | character varying(30) | No |  |
| password_hash | text | Yes |  |
| status | character varying(20) | Yes |  |
| created_at | timestamp with time zone | Yes |  |
| is_buyer | boolean | Yes |  |
| is_seller | boolean | Yes |  |
| is_admin | boolean | Yes |  |
| is_qc | boolean | Yes |  |
| bank_name | character varying(100) | No |  |
| account_holder | character varying(100) | No |  |
| account_number | character varying(50) | No |  |
| bank_verified | boolean | Yes |  |
| bank_archived | boolean | Yes |  |
| id_document_reference | text | No |  |
| bank_document_reference | text | No |  |
| verification_status | character varying(20) | No |  |
| verification_reviewer_id | bigint | No | FK → users.user_id |
| verification_review_note | text | No |  |
| verification_submitted_at | timestamp with time zone | No |  |
| verification_reviewed_at | timestamp with time zone | No |  |
| seller_display_name | character varying(100) | No |  |
| seller_status | character varying(20) | No |  |
| seller_since | timestamp with time zone | No |  |

Constraints:

- `users_email_check`: CHECK (((email)::text = lower((email)::text)))
- `users_status_check`: CHECK (((status)::text = ANY ((ARRAY['active'::character varying, 'suspended'::character varying, 'closed'::character varying])::text[])))
- `users_verification_status_check`: CHECK (((verification_status)::text = ANY ((ARRAY['pending'::character varying, 'approved'::character varying, 'rejected'::character varying])::text[])))
- `users_check`: CHECK (((NOT bank_verified) OR ((bank_name IS NOT NULL) AND (account_holder IS NOT NULL) AND (account_number IS NOT NULL))))
- `users_check1`: CHECK (((verification_status IS NULL) OR ((id_document_reference IS NOT NULL) AND (bank_document_reference IS NOT NULL) AND (verification_submitted_at IS NOT NULL) AND ((((verification_status)::text = 'pending'::text) AND (verification_reviewer_id IS NULL) AND (verification_reviewed_at IS NULL)) OR (((verification_status)::text <> 'pending'::text) AND (verification_reviewer_id IS NOT NULL) AND (verification_reviewed_at IS NOT NULL))))))
- `users_seller_status_check`: CHECK (((seller_status)::text = ANY ((ARRAY['active'::character varying, 'suspended'::character varying])::text[])))
- `users_check2`: CHECK ((((seller_display_name IS NULL) AND (seller_status IS NULL) AND (seller_since IS NULL)) OR ((seller_display_name IS NOT NULL) AND (seller_status IS NOT NULL) AND (seller_since IS NOT NULL))))
- `users_user_id_not_null`: NOT NULL user_id
- `users_full_name_not_null`: NOT NULL full_name
- `users_email_not_null`: NOT NULL email
- `users_password_hash_not_null`: NOT NULL password_hash
- `users_status_not_null`: NOT NULL status
- `users_created_at_not_null`: NOT NULL created_at
- `users_is_buyer_not_null`: NOT NULL is_buyer
- `users_is_seller_not_null`: NOT NULL is_seller
- `users_is_admin_not_null`: NOT NULL is_admin
- `users_is_qc_not_null`: NOT NULL is_qc
- `users_bank_verified_not_null`: NOT NULL bank_verified
- `users_bank_archived_not_null`: NOT NULL bank_archived
- `users_pkey`: PRIMARY KEY (user_id)
- `users_email_key`: UNIQUE (email)
- `users_verification_reviewer_id_fkey`: FOREIGN KEY (verification_reviewer_id) REFERENCES owl.users(user_id)

## wishlist_items

| Column | Type | Required | Keys / target |
|---|---|---|---|
| user_id | bigint | Yes | PK FK → users.user_id |
| product_id | bigint | Yes | PK FK → products.product_id |
| added_at | timestamp with time zone | Yes |  |

Constraints:

- `wishlist_items_user_id_not_null`: NOT NULL user_id
- `wishlist_items_product_id_not_null`: NOT NULL product_id
- `wishlist_items_added_at_not_null`: NOT NULL added_at
- `wishlist_items_pkey`: PRIMARY KEY (user_id, product_id)
- `wishlist_items_user_id_fkey`: FOREIGN KEY (user_id) REFERENCES owl.users(user_id)
- `wishlist_items_product_id_fkey`: FOREIGN KEY (product_id) REFERENCES owl.products(product_id)

</details>

## License

This project uses the MIT License. See LICENSE for the full terms.
Copyright (c) 2026 Pai, Pat and Peem.
Third-party dependencies keep their own licenses and copyright notices.

## Staff listing and inspection demo

Use separate accounts with the Admin and QC flags respectively. The seeded Admin
signs in at the normal login form and opens the Admin offer review page. Review
the seller photos and choose Approve or Reject. Buyers see the seller photos
and defect notes on each approved and available second-hand offer.

After the buyer pays in the classroom demo, the seller records carrier and
tracking under My sell orders. The QC account opens its own inspection page,
marks the order received at the hub, and records Pass or Fail with a score,
notes, and evidence photos. The app records shipping information without
contacting a delivery provider.
