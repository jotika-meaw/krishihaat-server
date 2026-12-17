import app from './app';
import { config } from './app/config';
import { connectDB } from './app/lib/db';

async function main() {
  await connectDB();
  app.listen(config.port, () => {
    console.log(`KrishiHaat API listening on http://localhost:${config.port}`);
  });
}

process.on('unhandledRejection', (reason) => {
  console.error('Unhandled rejection:', reason);
  process.exit(1);
});
process.on('uncaughtException', (err) => {
  console.error('Uncaught exception:', err);
  process.exit(1);
});

main().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
