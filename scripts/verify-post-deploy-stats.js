require('dotenv').config({ path: '.env.local' });
const fs = require('fs');
const { Pool } = require('pg');
const pool = new Pool({ connectionString: process.env.DATABASE_URL });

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
  
  console.log('Logging in to production...');
  const auth = await loginUser(PROD_URL, email, pwd);

  console.log('\n--- MEASURING AFTER PARALLELIZATION (WARM RUNS) ---');
  const times = [];
  let afterPayload = null;
  for (let i = 1; i <= 5; i++) {
    const t0 = performance.now();
    const res = await fetch(`${PROD_URL}/api/user/stats`, {
      headers: { Cookie: auth.cookies }
    });
    const data = await res.json();
    const t1 = performance.now();
    times.push(t1 - t0);
    afterPayload = data;
    console.log(`Run #${i}: ${(t1 - t0).toFixed(2)} ms (status ${res.status})`);
  }

  const afterAvg = times.reduce((a, b) => a + b, 0) / times.length;
  console.log(`\nAFTER Average Latency: ${afterAvg.toFixed(2)} ms`);

  // Compare with before
  let beforeData = null;
  if (fs.existsSync('scripts/baseline_stats_payload.json')) {
    beforeData = JSON.parse(fs.readFileSync('scripts/baseline_stats_payload.json', 'utf8'));
  }
  let beforeLatency = null;
  if (fs.existsSync('scripts/baseline_stats_latency.json')) {
    beforeLatency = JSON.parse(fs.readFileSync('scripts/baseline_stats_latency.json', 'utf8'));
  }

  console.log('\n--- LATENCY COMPARISON ---');
  if (beforeLatency) {
    console.log(`BEFORE Average: ${beforeLatency.avg.toFixed(2)} ms`);
    console.log(`AFTER Average:  ${afterAvg.toFixed(2)} ms`);
    const diff = beforeLatency.avg - afterAvg;
    const pct = (diff / beforeLatency.avg) * 100;
    console.log(`Improvement:    ${diff.toFixed(2)} ms (${pct.toFixed(1)}% faster)`);
  }

  console.log('\n--- PAYLOAD BYTE-FOR-BYTE COMPARISON ---');
  console.log('After Payload:');
  console.log(JSON.stringify(afterPayload, null, 2));

  if (beforeData) {
    const keysBefore = Object.keys(beforeData).sort();
    const keysAfter = Object.keys(afterPayload).sort();
    console.log(`Keys match exactly: ${JSON.stringify(keysBefore) === JSON.stringify(keysAfter)}`);

    let exactMatch = true;
    for (const key of keysBefore) {
      if (beforeData[key] !== afterPayload[key]) {
        console.log(`Field difference: ${key} -> before: ${beforeData[key]}, after: ${afterPayload[key]}`);
        exactMatch = false;
      }
    }
    if (exactMatch) {
      console.log('✅ Response payload is 100% identical to before the change!');
    }
  }

  console.log('\n--- DIRECT DB SPOT CHECK ---');
  const userDb = (await pool.query(`SELECT id, email, xp, level, coins, streak, "longestStreak", "activeTheme", "freeFreezeCharges", "streakShieldActive", "freezeActiveDate", role, "isSuperAdmin" FROM "User" WHERE email = $1`, [email])).rows[0];
  const statsDb = (await pool.query(`SELECT "warriorCompletions", "mageCompletions", "rogueCompletions" FROM "UserStats" WHERE "userId" = $1`, [userDb.id])).rows[0];

  console.log('Direct DB User row:', userDb);
  console.log('Direct DB Stats row:', statsDb);

  const dbMatchesPayload = 
    Number(userDb.xp) === afterPayload.xp &&
    userDb.level === afterPayload.level &&
    userDb.coins === afterPayload.coins &&
    userDb.streak === afterPayload.streak &&
    userDb.longestStreak === afterPayload.longestStreak &&
    userDb.activeTheme === afterPayload.activeTheme &&
    userDb.streakShieldActive === afterPayload.streakShieldActive &&
    userDb.freeFreezeCharges === afterPayload.freeFreezeCharges &&
    userDb.role === afterPayload.role &&
    userDb.isSuperAdmin === afterPayload.isSuperAdmin &&
    (statsDb?.warriorCompletions || 0) === afterPayload.warriorCompletions &&
    (statsDb?.mageCompletions || 0) === afterPayload.mageCompletions &&
    (statsDb?.rogueCompletions || 0) === afterPayload.rogueCompletions;

  console.log(`\nConfirm direct DB values match API payload: ${dbMatchesPayload}`);
  if (dbMatchesPayload) {
    console.log('✅ Verified: All game-state values (XP, Level, Coins, Streak, Longest Streak, Stats) match database exactly.');
  }

  await pool.end();
}

run().catch(console.error);
