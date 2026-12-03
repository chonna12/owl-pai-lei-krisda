import pg from 'pg';
import { readFile, readdir } from 'node:fs/promises';

const sql = await readFile(
  new URL('../database/photographed-catalog.sql', import.meta.url),
  'utf8',
);
const directory = new URL('../../frontend/products/', import.meta.url);
const images = await Promise.all(
  (await readdir(directory))
    .filter((file) => file.endsWith('.jpg'))
    .map(async (file) => {
      const image = await readFile(new URL(file, directory));
      return [file.slice(0, -4), 'data:image/jpeg;base64,' + image.toString('base64')];
    }),
);

const pool = new pg.Pool({
  connectionString: process.env.DATABASE_URL,
  connectionTimeoutMillis: 5000,
});
try {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      'CREATE TEMP TABLE catalog_images (slug text PRIMARY KEY, image text) ON COMMIT DROP',
    );
    for (const image of images) {
      await client.query('INSERT INTO catalog_images VALUES ($1, $2)', image);
    }
    await client.query(sql);
    await client.query('COMMIT');
    console.log('Photographed catalog is ready.');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
} finally {
  await pool.end();
}
