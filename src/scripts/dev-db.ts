/**
 * Local development database without Atlas: an in-memory MongoDB on port 27999,
 * seeded with the demo data. Run `npm run dev:db`, then start the API with
 * DATABASE_URL=mongodb://127.0.0.1:27999/krishihaat. Data is lost when it stops.
 */
import { execFileSync } from 'node:child_process';
import { MongoMemoryServer } from 'mongodb-memory-server';

MongoMemoryServer.create({ instance: { port: 27999, dbName: 'krishihaat' } }).then((mongo) => {
  const uri = mongo.getUri('krishihaat');
  execFileSync(process.execPath, ['--import', 'tsx', 'src/scripts/seed.ts'], {
    env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: uri, CLIENT_URLS: process.env.CLIENT_URLS ?? 'http://localhost:3000' },
    stdio: 'inherit',
  });
  console.log(`Dev database ready at ${uri} (Ctrl+C to stop)`);
});
