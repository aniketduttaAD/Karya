import { Pool } from 'pg';
import { adminRoutes } from './composition/admin.js';
import { signInServices } from './composition/services.js';
import { db, port, valkey } from './kernel/config.js';
import { readiness } from './kernel/health.js';
import { serve } from './kernel/http.js';

const adminPool = new Pool(db('erp_admin', 'DB_ADMIN_PASSWORD'));
const [command, email] = process.argv.slice(2);

if (command === 'create-superadmin') {
  const added = await adminPool.query(
    `insert into platform_user (user_id, role) select id, 'super_admin' from app_user where lower(email) = lower($1)
     on conflict do nothing`,
    [email],
  );
  console.log(
    added.rowCount
      ? `${email} is now a super admin`
      : `No new super admin: ${email} must sign up first, or already is one`,
  );
  await adminPool.end();
} else {
  const services = signInServices(process.env.ADMIN_URL ?? 'http://localhost:5174', false);
  await serve({
    port: port(3002),
    ready: readiness(adminPool, valkey()),
    setup: (server) => adminRoutes(server, { ...services, adminPool }),
  });
}
