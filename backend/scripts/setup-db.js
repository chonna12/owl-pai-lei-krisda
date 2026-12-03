// Install a new database once using schema.sql and catalog-expansion.sql.
import pg from 'pg';
import { readFile } from 'node:fs/promises';
const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL });
try {
  const exists = await pool.query(
    "SELECT 1 FROM information_schema.schemata WHERE schema_name='owl'",
  );
  if (exists.rowCount)
    throw Error(
      'Schema owl already exists. Nothing overwritten. Use the existing database or create a new empty database.',
    );
  await pool.query(await readFile(new URL('../database/schema.sql', import.meta.url), 'utf8'));
  await pool.query(
    await readFile(new URL('../database/catalog-expansion.sql', import.meta.url), 'utf8'),
  );
  await pool.query(await readFile(new URL('../database/owl-coin.sql', import.meta.url), 'utf8'));
  console.log('Created the Owl schema, demo catalog and Owl Coin ledger. Run npm start.');
} catch (e) {
  console.error('Setup stopped:', e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
