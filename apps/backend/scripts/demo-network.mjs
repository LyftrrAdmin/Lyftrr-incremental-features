// LOCAL ONLY. Adds (or removes) fictional people so the "people to connect with" column has something to show.
//   node apps/backend/scripts/demo-network.mjs add <your-email>
//   node apps/backend/scripts/demo-network.mjs remove
// Reads DATABASE_URL / REDIS_URL from apps/backend/.env (or the environment).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import pg from 'pg';
import Redis from 'ioredis';

dotenv.config({ path: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '.env') });

const [action, email] = process.argv.slice(2);
const dbUrl = process.env.DATABASE_URL ?? '';
if (!['localhost', '127.0.0.1'].includes(new URL(dbUrl).hostname)) {
  throw new Error('Refusing to run: DATABASE_URL is not a local database.');
}
if (action !== 'remove' && !(action === 'add' && email)) {
  throw new Error('Usage: demo-network.mjs add <your-email> | remove');
}

const DOMAIN = '@demo.invalid';
// [name, type, role, company, experience, skills, attends your webinar]
const PEOPLE = [
  ['Aanya Kulkarni', 'riser', 'Data Scientist', 'Northwind Labs', '3-5', ['python', 'machine_learning', 'data_analysis'], true],
  ['Rohan Deshpande', 'riser', 'Analytics Engineer', 'BluePeak Analytics', '3-5', ['python', 'data_analysis', 'sql'], true],
  ['Sneha Iyer', 'riser', 'Product Analyst', 'Kestrel Systems', '0-2', ['data_analysis', 'sql'], true],
  ['Vikram Nair', 'riser', 'Frontend Developer', 'Lumen Works', '6-10', ['javascript', 'python'], true],
  ['Priya Menon', 'riser', 'ML Engineer', 'Orbit Cloud', '6-10', ['machine_learning', 'python', 'javascript'], false],
  ['Kabir Sharma', 'riser', 'Business Analyst', 'Harbor Finance', '3-5', ['data_analysis'], false],
  ['Ishita Rao', 'riser', 'Software Engineer', 'Fernway Tech', '0-2', ['javascript', 'python'], false],
];
// Accepted connections between demo people, so the cards show real counts.
const LINKS = [[0, 1], [0, 2], [0, 4], [1, 4], [2, 5], [3, 6], [4, 6]];

const db = new pg.Client({ connectionString: dbUrl });
await db.connect();
try {
  await db.query('BEGIN');
  const demo = `SELECT id FROM users WHERE email LIKE '%${DOMAIN}'`;

  if (action === 'remove') {
    await db.query(
      `UPDATE webinars w SET registered_count = GREATEST(0, registered_count - d.n)
       FROM (SELECT webinar_id, count(*)::int n FROM webinar_registrations WHERE user_id IN (${demo}) AND status = 'registered' GROUP BY 1) d
       WHERE w.id = d.webinar_id`,
    );
    await db.query(`DELETE FROM webinar_registrations WHERE user_id IN (${demo})`);
    await db.query(`DELETE FROM peer_connect_requests WHERE requester_id IN (${demo}) OR recipient_id IN (${demo})`);
    const gone = await db.query(`DELETE FROM users WHERE email LIKE '%${DOMAIN}'`);
    console.log(`Removed ${gone.rowCount} demo people.`);
  } else {
    const me = (await db.query('SELECT id FROM users WHERE lower(email) = lower($1)', [email])).rows[0];
    if (!me) throw new Error('No local user with that email. Sign in to the app once first.');
    const webinar = (await db.query(
      `SELECT id FROM webinars WHERE host_id = $1 AND status = 'published' AND starts_at > now() ORDER BY starts_at LIMIT 1`,
      [me.id],
    )).rows[0];

    const ids = [];
    for (const [i, [name, type, role, company, experience, skills, attends]] of PEOPLE.entries()) {
      const address = `demo-${i}${DOMAIN}`;
      const { id } = (await db.query(
        `INSERT INTO users (clerk_id, email, name, user_type) VALUES ($1, $2, $3, $4)
         ON CONFLICT (clerk_id) DO UPDATE SET name = EXCLUDED.name RETURNING id`,
        [`demo-network-${i}`, address, name, type],
      )).rows[0];
      ids.push(id);
      await db.query(
        `INSERT INTO profiles (user_id, "current_role", current_company, years_experience, skills, industry, bio)
         VALUES ($1, $2, $3, $4, $5, 'TECH', 'Demo profile for local testing.')
         ON CONFLICT (user_id) DO NOTHING`,
        [id, role, company, experience, JSON.stringify(skills)],
      );
      if (attends && webinar) {
        const added = await db.query(
          `INSERT INTO webinar_registrations (webinar_id, user_id, email, name, join_token) VALUES ($1, $2, $3, $4, gen_random_uuid()::text)
           ON CONFLICT DO NOTHING`,
          [webinar.id, id, address, name],
        );
        if (added.rowCount) await db.query('UPDATE webinars SET registered_count = registered_count + 1 WHERE id = $1', [webinar.id]);
      }
    }
    for (const [a, b] of LINKS) {
      await db.query(
        `INSERT INTO peer_connect_requests (requester_id, recipient_id, status)
         SELECT $1, $2, 'accepted' WHERE NOT EXISTS (SELECT 1 FROM peer_connect_requests WHERE requester_id = $1 AND recipient_id = $2)`,
        [ids[a], ids[b]],
      );
    }
    console.log(`Added ${ids.length} demo people${webinar ? '' : ' (no upcoming webinar of yours, so none registered)'}.`);
  }
  await db.query('COMMIT');

  // The cached peer ranking predates these people; drop just those keys so it is rebuilt.
  const redis = new Redis(process.env.REDIS_URL ?? 'redis://127.0.0.1:6379');
  const keys = await redis.keys('riser:*:peer_scores');
  if (keys.length) await redis.del(...keys);
  redis.disconnect();
} catch (err) {
  await db.query('ROLLBACK').catch(() => undefined);
  throw err;
} finally {
  await db.end();
}
