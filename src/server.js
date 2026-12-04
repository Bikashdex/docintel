import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { openDatabase } from './db/connection.js';
import { seedDatabase } from './db/seed.js';

const config = loadConfig();
const db = openDatabase(config.dbFile);

if (config.autoSeed) {
  try {
    const result = seedDatabase(db);
    if (result.inserted > 0) {
      console.log(`Auto-seeded ${result.inserted} sample documents into the empty database.`);
    }
  } catch (error) {
    console.error('Sample data could not be seeded:', error.message);
    db.close();
    process.exit(1);
  }
}

const app = createApp({ db, config });
const server = app.listen(config.port, () => {
  const { port } = server.address();
  console.log(`DocIntel running at http://localhost:${port}`);
  console.log(`Health check:  http://localhost:${port}/api/health`);
  console.log(`Environment:   ${config.nodeEnv}`);
});

server.on('error', (error) => {
  if (error.code === 'EADDRINUSE') {
    console.error(`Port ${config.port} is already in use. Set PORT=<other port> and retry.`);
  } else {
    console.error('Server failed to start:', error);
  }
  process.exitCode = 1;
  process.exit(1);
});

let shuttingDown = false;

function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n${signal} received — shutting down gracefully.`);

  const forceExit = setTimeout(() => {
    console.error('Shutdown timed out; exiting.');
    process.exit(1);
  }, 5000);
  forceExit.unref();

  server.close(() => {
    try {
      db.close();
    } catch (error) {
      console.error('Error closing database:', error.message);
    }
    console.log('Shutdown complete.');
    process.exit(0);
  });
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('uncaughtException', (error) => {
  console.error('Uncaught exception:', error);
  shutdown('uncaughtException');
});
process.on('unhandledRejection', (reason) => {
  console.error('Unhandled promise rejection:', reason);
});
