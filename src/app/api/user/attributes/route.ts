import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { calculateAttributeScores } from "@/lib/attribute-calculator";
import { calculateCompletionRate } from "@/lib/completion-rate";

export const dynamic = "force-dynamic";

/**
 * GET /api/user/attributes
 * Returns the 4 attribute scores (STR, INT, WIS, CHA) for the session user.
 *
 * Unlike the in-transaction recalculation (which uses a default completion rate
 * for CHA), this endpoint computes the accurate overall completion rate for
 * a more precise CHA value on the radar chart.
 */
export async function GET() {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.id) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const userId = session.user.id;

    // Compute date window upfront so completion rate runs in parallel with stats + user
    const now = new Date();
    const today = new Date(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()));
    const thirtyDaysAgo = new Date(today.getTime() - 29 * 24 * 60 * 60 * 1000);

    // Fetch UserStats, User, and 30-day completion rate in parallel
    const [stats, user, rateResult] = await Promise.all([
      prisma.userStats.findUnique({ where: { userId } }),
      prisma.user.findUnique({
        where: { id: userId },
        select: { streak: true, longestStreak: true, createdAt: true },
      }),
      calculateCompletionRate(prisma, userId, thirtyDaysAgo, today),
    ]);

    if (!stats || !user) {
      // Return zeroed scores for users with no stats yet
      return NextResponse.json({
        strScore: 0,
        intScore: 0,
        wisScore: 0,
        chaScore: 0,
      });
    }

    const scores = calculateAttributeScores({
      warriorCompletions: stats.warriorCompletions,
      mageCompletions: stats.mageCompletions,
      rogueCompletions: stats.rogueCompletions,
      totalCompletions: stats.totalCompletions,
      streak: user.streak,
      longestStreak: user.longestStreak,
      overallCompletionRate: rateResult.percentage,
      rivalWins: stats.rivalWins,
      rivalLosses: stats.rivalLosses,
      rivalTies: stats.rivalTies,
    });

    return NextResponse.json(
      {
        strScore: scores.strScore,
        intScore: scores.intScore,
        wisScore: scores.wisScore,
        chaScore: scores.chaScore,
      },
      {
        headers: {
          "Cache-Control": "private, max-age=30, stale-while-revalidate=60",
        },
      }
    );
  } catch (error) {
    console.error("GET user/attributes error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
