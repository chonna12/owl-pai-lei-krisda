-- Add photographed sample products, sizes and opening stock in one transaction.
SET LOCAL search_path TO owl, public;

DO $$
DECLARE
  item record;
  admin_id bigint;
  owner_id bigint;
  product_key bigint;
  variant_key bigint;
  listing_key bigint;
  item_size text;
BEGIN
  SELECT user_id INTO STRICT admin_id FROM users WHERE email = 'admin@owl.test';
  SELECT user_id INTO STRICT owner_id FROM users WHERE email = 'seller1@owl.test';

  FOR item IN SELECT * FROM (VALUES
    ('Cream Court Sneakers', 'Shoes', 'Cream', 'cream-court', 2290),
    ('Slate Runner Sneakers', 'Shoes', 'Charcoal', 'slate-runner', 2590),
    ('Rust Canvas High Tops', 'Shoes', 'Rust', 'rust-high-top', 1990),
    ('Cobalt Pullover Hoodie', 'Clothing', 'Cobalt', 'cobalt-hoodie', 1290),
    ('Cloud Cotton Tee', 'Clothing', 'White', 'sand-tee', 590),
    ('Forest Pique Polo', 'Clothing', 'Forest', 'forest-polo', 890)
  ) AS items(name, category, color, slug, price)
  LOOP
    INSERT INTO products (name, category, brand_name, description, created_by)
    VALUES (item.name, item.category, 'Owl Studio', 'Owl Studio collection', admin_id)
    ON CONFLICT (name) DO UPDATE SET active = true
    RETURNING product_id INTO product_key;

    INSERT INTO assets (product_id, file_reference, caption)
    SELECT product_key, image, item.name FROM catalog_images WHERE slug = item.slug
    ON CONFLICT DO NOTHING;

    FOREACH item_size IN ARRAY (
      CASE WHEN item.category = 'Shoes' THEN ARRAY['7', '8', '9', '10', '11']
        ELSE ARRAY['S', 'M', 'L', 'XL'] END
    ) LOOP
      INSERT INTO product_variants (product_id, size, color, sku)
      VALUES (product_key, item_size, item.color, 'OWL-STUDIO-' || upper(item.slug) || '-' || item_size)
      ON CONFLICT (product_id, size, color) DO UPDATE SET active = true
      RETURNING variant_id INTO variant_key;

      IF NOT EXISTS (
        SELECT 1 FROM seller_offers WHERE variant_id = variant_key
          AND seller_id = owner_id AND condition_notes = 'Owl Studio opening stock'
      ) THEN
        listing_key := create_offer(owner_id, variant_key, 'new', item.price, 5, '', 'Owl Studio opening stock');
        PERFORM review_offer(admin_id, listing_key, 'approve', 'Owl Studio opening stock');
      END IF;
    END LOOP;
  END LOOP;
END;
$$;
