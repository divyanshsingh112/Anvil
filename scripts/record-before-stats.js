require('dotenv').config({ path: '.env.local' });
const fs = require('fs');
const PROD_URL = 'https://anvilapp.online';

function extractCookies(res) {
  const raw = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get('set-cookie')].filter(Boolean);
  return raw.map(c => c.split(';')[0]).join('; ');
}

async function loginUser(baseUrl, email, password) {
  const csrfRes = await fetch(`${baseUrl}/api/auth/csrf`);
  const { csrfToken } = await csrfRes.json();
  const csrfCookies = extractCookies(csrfRes);

  const res = await fetch(`${baseUrl}/api/auth/callback/credentials`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/x-www-form-urlencoded',
      Cookie: csrfCookies,
    },
    body: new URLSearchParams({
      email,
      password,
      csrfToken,
      json: 'true',
    }),
  });

  const sessionCookies = extractCookies(res);
  return { status: res.status, cookies: sessionCookies, ok: res.status < 400 };
}

async function run() {
  const email = 'sdivyansh110205@gmail.com';
  const pwd = 'ForgingHabits2026!';
  const auth = await loginUser(PROD_URL, email, pwd);

  const times = [];
  let lastPayload = null;
  for (let i = 1; i <= 5; i++) {
    const t0 = performance.now();
    const res = await fetch(`${PROD_URL}/api/user/stats`, {
      headers: { Cookie: auth.cookies }
    });
    const data = await res.json();
    const t1 = performance.now();
    times.push(t1 - t0);
    lastPayload = data;
    console.log(`Run #${i}: ${(t1 - t0).toFixed(2)} ms`);
  }
  const avg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`BEFORE Average Latency: ${avg.toFixed(2)} ms`);
  console.log('BEFORE Response Payload:');
  console.log(JSON.stringify(lastPayload, null, 2));

  fs.writeFileSync('scripts/baseline_stats_payload.json', JSON.stringify(lastPayload, null, 2));
  fs.writeFileSync('scripts/baseline_stats_latency.json', JSON.stringify({ times, avg }, null, 2));
}

run().catch(console.error);
