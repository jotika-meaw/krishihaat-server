import { execFileSync } from 'node:child_process'
import { MongoMemoryServer } from 'mongodb-memory-server'
MongoMemoryServer.create({ instance: { port: 27999, dbName: 'krishihaat' } }).then((m) => {
  const uri = m.getUri('krishihaat')
  execFileSync('npx', ['tsx', 'src/scripts/seed.ts'], { env: { ...process.env, NODE_ENV: 'test', DATABASE_URL: uri, CLIENT_URLS: 'http://localhost:3000' }, stdio: 'inherit' })
  console.log('DB READY', uri)
})
