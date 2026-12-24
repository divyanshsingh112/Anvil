require('dotenv').config({ path: '.env.local' });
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
  
  console.log(`Logging in to ${PROD_URL}...`);
  const auth = await loginUser(PROD_URL, email, pwd);
  console.log('Logged in successfully.');

  console.log('\n--- MEASURING SEQUENTIAL GET /api/user/stats ---');
  for (let i = 1; i <= 5; i++) {
    const t0 = performance.now();
    const res = await fetch(`${PROD_URL}/api/user/stats`, {
      headers: { Cookie: auth.cookies }
    });
    const data = await res.json();
    const t1 = performance.now();
    console.log(`Request #${i}: ${(t1 - t0).toFixed(2)} ms (Status: ${res.status}, streak: ${data.streak}, score: ${data.consistencyScore})`);
  }

  console.log('\n--- MEASURING PARALLEL (2x simultaneous) GET /api/user/stats ---');
  const t0p = performance.now();
  const [res1, res2] = await Promise.all([
    fetch(`${PROD_URL}/api/user/stats`, { headers: { Cookie: auth.cookies } }).then(r => r.json()),
    fetch(`${PROD_URL}/api/user/stats`, { headers: { Cookie: auth.cookies } }).then(r => r.json()),
  ]);
  const t1p = performance.now();
  console.log(`Parallel 2x requests took: ${(t1p - t0p).toFixed(2)} ms`);
}

run().catch(console.error);
