import crypto from 'crypto';
import { getSql } from './db.js';

export function hashIp(ip) {
  const salt = process.env.RATE_LIMIT_SALT || 'antonov';
  return crypto.createHash('sha256').update(`${ip}:${salt}`).digest('hex').slice(0, 32);
}

export function clientIp(req) {
  const fwd = req.headers['x-forwarded-for'];
  if (fwd) return String(fwd).split(',')[0].trim();
  return req.socket?.remoteAddress || 'unknown';
}

export async function checkRateLimit(key, ip, { maxAttempts = 5, windowMs = 3600000 } = {}) {
  const sql = getSql();
  const ipHash = hashIp(ip);
  const windowSeconds = Math.max(1, Math.round(windowMs / 1000));

  // Uma única consulta atômica (antes eram 2: SELECT + UPDATE/INSERT).
  // Reinicia a janela quando expirou; senão incrementa só até o limite.
  const rows = await sql`
    INSERT INTO form_rate_limits AS r (ip_hash, slug, submit_count, window_start)
    VALUES (${ipHash}, ${key}, 1, NOW())
    ON CONFLICT (ip_hash, slug) DO UPDATE SET
      submit_count = CASE
        WHEN r.window_start < NOW() - make_interval(secs => ${windowSeconds}) THEN 1
        ELSE LEAST(r.submit_count + 1, ${maxAttempts} + 1)
      END,
      window_start = CASE
        WHEN r.window_start < NOW() - make_interval(secs => ${windowSeconds}) THEN NOW()
        ELSE r.window_start
      END
    RETURNING submit_count
  `;

  return Number(rows[0]?.submit_count || 1) <= maxAttempts;
}

// Remove registros antigos (chamado pelo cron diário).
export async function purgeRateLimits(olderThanHours = 48) {
  const sql = getSql();
  await sql`
    DELETE FROM form_rate_limits
    WHERE window_start < NOW() - make_interval(hours => ${olderThanHours})
  `;
}
