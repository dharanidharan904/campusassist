const path = require('path');
const fs = require('fs');
const cds = require('@sap/cds');

async function ensureSqliteDeployedAndServe() {
  const dbPath = path.resolve(process.env.CAMPUSASSIST_DB_PATH || path.join(__dirname, '..', 'db', 'campusassist.sqlite'));
  const dbDir = path.dirname(dbPath);
  if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
  }

  cds.env.requires.db = {
    kind: 'sqlite',
    credentials: { url: dbPath }
  };

  let needsDeploy = !fs.existsSync(dbPath);
  if (!needsDeploy) {
    try {
      const Database = require('better-sqlite3');
      const raw = new Database(dbPath, { readonly: true });
      const row = raw.prepare("SELECT name FROM sqlite_master WHERE type='table' AND name='campusassist_db_Users'").get();
      raw.close();
      if (!row) needsDeploy = true;
    } catch {
      needsDeploy = true;
    }
  }

  if (needsDeploy) {
    const model = await cds.load('*');
    const db = await cds.connect.to('db');
    await cds.deploy(model).to(db);
    cds.log('campusassist').info(`Deployed SQLite schema to ${dbPath}`);
  }

  require('./server.js');
  await cds.server();
}

ensureSqliteDeployedAndServe().catch((err) => {
  console.error('Failed to start CampusAssist cloud server:', err);
  process.exit(1);
});
