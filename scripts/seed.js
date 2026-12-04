import { loadConfig } from '../src/config.js';
import { openDatabase } from '../src/db/connection.js';
import { seedDatabase } from '../src/db/seed.js';

const reset = process.argv.includes('--reset');
const config = loadConfig();
const db = openDatabase(config.dbFile);

try {
  const result = seedDatabase(db, { reset });

  if (result.inserted > 0) {
    const suffix = reset ? ' (existing documents were replaced)' : '';
    console.log(`Seeded ${result.inserted} documents${suffix} into ${config.dbFile}`);
  } else {
    console.log(
      `Database already contains ${result.total} documents — nothing to do. ` +
        'Run "npm run seed:reset" to wipe and reseed.',
    );
  }
} catch (error) {
  console.error('Seeding failed:', error.message);
  process.exitCode = 1;
} finally {
  db.close();
}
