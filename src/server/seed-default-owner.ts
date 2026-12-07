import 'dotenv/config';
import { db, createPool } from '../db/index.ts';
import { seedDefaultOwner } from './default-owner.ts';

try {
  const created = await seedDefaultOwner(db);
  console.log(created
    ? 'Default shop owner created with one month of Pro access. Change the default password before public use.'
    : 'Account already exists; password and subscription were left unchanged.');
} catch {
  console.error('Could not create the default owner. Check your database connection and apply the schema first.');
  process.exitCode = 1;
} finally {
  await createPool().end();
}