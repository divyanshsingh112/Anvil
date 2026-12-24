require('dotenv').config({ path: '.env.local' });
const { PrismaClient } = require('@prisma/client');
const { PrismaPg } = require('@prisma/adapter-pg');
const { Pool } = require('pg');

const pool = new Pool({ connectionString: process.env.DATABASE_URL });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function timeOperation(name, fn) {
  const start = performance.now();
  const res = await fn();
  const end = performance.now();
  const duration = end - start;
  console.log(`[TIMING] ${name.padEnd(50)}: ${duration.toFixed(2)} ms`);
  return { res, duration };
}

async function run() {
  console.log('--- DIAGNOSING /api/user/stats SUB-STEPS ---');

  // Find a test user with habits/completions
  const usersWithHabits = await prisma.user.findMany({
    where: {
      habits: { some: {} }
    },
    take: 3,
    select: { id: true, email: true }
  });

  const testUser = usersWithHabits[0] || (await prisma.user.findFirst({ select: { id: true, email: true } }));
  if (!testUser) {
    console.log('No user found');
    return;
  }
  const userId = testUser.id;
  console.log(`Testing with userId: ${userId} (${testUser.email})`);

  // Baseline 1: Single raw ping / roundtrip to DB
  await timeOperation('Baseline: Simple prisma.$queryRaw `SELECT 1`', async () => {
    return await prisma.$queryRaw`SELECT 1`;
  });
  await timeOperation('Baseline: Simple prisma.$queryRaw `SELECT 1` (warm)', async () => {
    return await prisma.$queryRaw`SELECT 1`;
  });

  // Step 1: Transaction (Streak Decay + UserStats)
  console.log('\n--- 1. TRANSACTION STEP BREAKDOWN ---');
  let txTotal = 0;
  await timeOperation('Full prisma.$transaction (Streak Decay + Stats)', async () => {
    return await prisma.$transaction(async (tx) => {
      // Step 1a: findUnique User
      const t1 = performance.now();
      const u = await tx.user.findUnique({ where: { id: userId } });
      const t2 = performance.now();
      console.log(`    -> tx.user.findUnique: ${(t2 - t1).toFixed(2)} ms`);

      // Step 1b: today completions count
      const now = new Date();
      const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
      const yesterday = new Date(today.getTime() - 24 * 60 * 60 * 1000);
      
      const t3 = performance.now();
      const todayCount = await tx.completion.count({ where: { userId, date: today } });
      const t4 = performance.now();
      console.log(`    -> tx.completion.count(today): ${(t4 - t3).toFixed(2)} ms`);

      if (todayCount === 0) {
        const t5 = performance.now();
        const activeHabitsYesterday = await tx.habit.findMany({
          where: {
            userId,
            archivedAt: null,
            createdAt: { lte: yesterday },
          },
          select: { scheduledDays: true },
        });
        const t6 = performance.now();
        console.log(`    -> tx.habit.findMany(yesterday): ${(t6 - t5).toFixed(2)} ms`);

        const t7 = performance.now();
        const yesterdayCount = await tx.completion.count({ where: { userId, date: yesterday } });
        const t8 = performance.now();
        console.log(`    -> tx.completion.count(yesterday): ${(t8 - t7).toFixed(2)} ms`);
      }

      // Step 1c: findUnique UserStats
      const t9 = performance.now();
      const s = await tx.userStats.findUnique({ where: { userId } });
      const t10 = performance.now();
      console.log(`    -> tx.userStats.findUnique: ${(t10 - t9).toFixed(2)} ms`);

      return [u, s];
    });
  });

  // Step 2: Consistency Score Step Breakdown
  console.log('\n--- 2. CONSISTENCY SCORE STEP BREAKDOWN ---');
  await timeOperation('Full calculateConsistencyScore', async () => {
    const targetDate = new Date();
    const start29DaysAgo = new Date(targetDate.getTime() - 29 * 24 * 60 * 60 * 1000);
    start29DaysAgo.setUTCHours(0, 0, 0, 0);

    const t1 = performance.now();
    const habits = await prisma.habit.findMany({
      where: {
        userId,
        OR: [
          { archivedAt: null },
          { archivedAt: { gte: start29DaysAgo } },
        ],
      },
      select: {
        id: true,
        createdAt: true,
        archivedAt: true,
        scheduledDays: true,
      },
    });
    const t2 = performance.now();
    console.log(`    -> db.habit.findMany (30-day): ${(t2 - t1).toFixed(2)} ms`);

    const t3 = performance.now();
    const completions = await prisma.completion.findMany({
      where: {
        userId,
        date: {
          gte: start29DaysAgo,
          lte: targetDate,
        },
      },
      select: {
        date: true,
        habitId: true,
      },
    });
    const t4 = performance.now();
    console.log(`    -> db.completion.findMany (30-day): ${(t4 - t3).toFixed(2)} ms`);

    // In-memory 30-day loop
    const t5 = performance.now();
    let totalScheduledSlots = 0;
    let completedScheduledSlots = 0;

    for (let i = 0; i < 30; i++) {
      const checkDay = new Date(start29DaysAgo.getTime() + i * 24 * 60 * 60 * 1000);
      const dayOfWeek = (checkDay.getUTCDay() + 5) % 7; // approximate IST dow
      const dateStr = `${checkDay.getUTCFullYear()}-${String(checkDay.getUTCMonth() + 1).padStart(2, "0")}-${String(checkDay.getUTCDate()).padStart(2, "0")}`;

      for (const h of habits) {
        const created = new Date(h.createdAt);
        const archived = h.archivedAt ? new Date(h.archivedAt) : null;

        if (created <= checkDay && (!archived || archived > checkDay)) {
          const days = (h.scheduledDays && h.scheduledDays.length > 0) ? h.scheduledDays : [0, 1, 2, 3, 4, 5, 6];

          if (days.includes(dayOfWeek)) {
            totalScheduledSlots++;

            const hasCompletion = completions.some((c) => {
              if (c.habitId !== h.id) return false;
              const cDate = new Date(c.date);
              const cStr = `${cDate.getUTCFullYear()}-${String(cDate.getUTCMonth() + 1).padStart(2, "0")}-${String(cDate.getUTCDate()).padStart(2, "0")}`;
              return cStr === dateStr;
            });

            if (hasCompletion) {
              completedScheduledSlots++;
            }
          }
        }
      }
    }
    const t6 = performance.now();
    console.log(`    -> In-memory 30-day loop compute: ${(t6 - t5).toFixed(2)} ms`);
    return { habits: habits.length, completions: completions.length };
  });

  // Step 3: Run full end-to-end multiple times (warm)
  console.log('\n--- 3. END-TO-END MULTIPLE WARM RUNS ---');
  for (let runIdx = 1; runIdx <= 3; runIdx++) {
    const tStart = performance.now();

    // 1. Transaction
    const [user, stats] = await prisma.$transaction(async (tx) => {
      const u = await tx.user.findUnique({ where: { id: userId } });
      const s = await tx.userStats.findUnique({ where: { userId } });
      return [u, s];
    });

    // 2. Consistency score
    const targetDate = new Date();
    const start29DaysAgo = new Date(targetDate.getTime() - 29 * 24 * 60 * 60 * 1000);
    start29DaysAgo.setUTCHours(0, 0, 0, 0);

    const habits = await prisma.habit.findMany({
      where: {
        userId,
        OR: [
          { archivedAt: null },
          { archivedAt: { gte: start29DaysAgo } },
        ],
      },
      select: { id: true, createdAt: true, archivedAt: true, scheduledDays: true },
    });

    const completions = await prisma.completion.findMany({
      where: {
        userId,
        date: { gte: start29DaysAgo, lte: targetDate },
      },
      select: { date: true, habitId: true },
    });

    const tEnd = performance.now();
    console.log(`Warm Run #${runIdx} total time: ${(tEnd - tStart).toFixed(2)} ms`);
  }

  await pool.end();
}

run().catch(console.error);
