# Anvil - Project Context for Claude

Anvil is a full-stack, gamified habit tracker that converts daily habit consistency into an RPG-style progression system with 1v1 social duels and machine learning / AI behavioral analytics.

- **Live URL**: [https://anvilapp.online](https://anvilapp.online)
- **Author**: Divyansh Singh

---

## 1. Tech Stack

- **Framework**: Next.js 14 (App Router, Server Components & Route Handlers), React 18, TypeScript
- **Database & ORM**: PostgreSQL (Supabase) via Prisma 7 (`@prisma/adapter-pg` connection pooler)
- **Authentication**: NextAuth.js (JWT strategy, Credentials + Google OAuth)
- **Styling**: Tailwind CSS + dynamic runtime CSS variables for custom themes
- **State Management**: Zustand (`useHabitStore`, `useShopStore`, `useUserStore`)
- **AI & Analytics**: Google Gemini 3.6 Flash (`@google/genai`) for Habit Autopsy + custom mathematical models (temporal centroids, exponential decay)
- **UI & Visualization**: Recharts, Lucide React
- **Deployment**: Vercel

---

## 2. Directory Structure

```text
src/
├── app/
│   ├── (auth)/             # Login, Register, Onboarding
│   ├── (dashboard)/        # Main app layouts & pages
│   │   ├── dashboard/      # Daily overview & momentum
│   │   ├── habits/         # Monthly grid & habit management
│   │   ├── rivals/         # 1v1 habit duels
│   │   ├── journal/        # Daily check-in & micro-notes
│   │   ├── leaderboard/    # Global user rankings
│   │   ├── shop/           # Cosmetics, themes, streak freezes
│   │   ├── profile/        # Radar stats, ML fingerprint, achievements
│   │   ├── year/           # Annual heatmap overview
│   │   ├── settings/       # Account, themes, privacy consent
│   │   └── admin/          # Role-based admin portal & audit logs
│   └── api/                # Route handlers (habits, completions, ai, rivals, boss, etc.)
├── components/             # Reusable UI, dashboard, habits, gamification, modals
├── config/                 # Feature flags (trial toggles, app constants)
├── hooks/                  # Custom React hooks
├── lib/                    # Core business logic & calculators
│   ├── gemini-client.ts    # Single call site for Gemini 3.6 Flash
│   ├── momentum-calculator.ts          # 0–100 decay-weighted momentum score
│   ├── procrastination-calculator.ts   # Centroid window, avoidance detection
│   ├── archetype-classifier.ts         # Behavioral archetypes
│   ├── adaptive-difficulty-evaluator.ts# Auto difficulty upgrade/downgrade nudges
│   ├── streak-calculator.ts & streak-decay.ts
│   ├── attribute-calculator.ts         # STR / INT / WIS / CHA radar scores
│   ├── achievement-checker.ts          # Milestone unlock evaluator
│   └── prisma.ts           # Prisma client singleton with PG adapter
├── store/                  # Client Zustand stores
└── types/                  # TypeScript interfaces (Habit, Completion, UserGamification)
prisma/
├── schema.prisma           # Complete schema definitions
└── seed.js                 # Seed shop items and achievements
```

---

## 3. Core Mechanics & Gamification

### Habit Architecture
- **Classes**:
  - `Warrior` (Physical / Fitness) -> builds **STR**
  - `Mage` (Mental / Learning / Focus) -> builds **INT**
  - `Rogue` (Mindfulness / Agility / Routine) -> builds **WIS**
  - Overall consistency, balanced days & duel victories -> builds **CHA**
- **Difficulty Tiers**: `Novice` (easy), `Adept` (medium), `Master` (hard) — scales XP and coin payouts.
- **Completion Logging**: Tracks completion date, timestamp, `timeBucket` (`morning`, `afternoon`, `evening`, `night`), `timeAccuracy`, and optional micro-journal notes.

### Progression & Economy
- **XP & Levels**: Check-offs grant XP; leveling up unlocks shop tiers, badges, and titles.
- **Gold Coins**: Earned via completions, perfect days, and boss battles; spent in the Shop.
- **Streaks & Protection**:
  - Uncompleted scheduled days reset streaks.
  - **Streak Freezes** (purchased in shop) automatically absorb missed days.
  - **Streak Shields** offer progressive buffer charges for high-level users.
- **Quest Chains (Habit Stacking)**: Grouping related habits (e.g. morning routine). Completing all in one day grants bonus XP.
- **Boss Battles**: Weekly procedural challenges granting bonus rewards upon completion.
- **Terminology Themes (Flavors)**: Switchable runtime jargon:
  - *RPG*: Quests, XP, Bosses, Duels, Classes
  - *Racing*: Laps, Horsepower, Pit Stops, Rivals
  - *Sports*: Drills, Conditioning, Matchups, Training
  - *Plain/Minimalist*: Habits, Points, Streaks, Categories

### 1v1 Rival Duels
- Direct user-vs-user competitions over 7 or 14 days on specific habits.
- Tracks head-to-head score, win/loss/tie records, and custom victory/defeat messages.

---

## 4. Behavioral Analytics & AI Insights

1. **Momentum Score (0–100)**: A non-punitive, decay-weighted score showing actual consistency momentum rather than fragile binary streaks.
2. **Procrastination Fingerprint**:
   - **Average Execution Window**: Temporal centroid math ($\sum (\text{hour} \times \text{count}) / \sum \text{count}$).
   - **Late-Night Rate**: Percentage of completions logged after 10:00 PM.
   - **Avoidance Patterns**: Detects if completing one class regularly correlates with skipping another.
3. **Habit Autopsy (Google Gemini)**:
   - When a habit experiences persistent friction, calls Google Gemini 3.6 Flash (`gemini-3.6-flash`).
   - Returns structured JSON: `{ summaryText, actionableTip }`. Direct, supportive, non-clinical tone under 100 words.
4. **Adaptive Difficulty Engine**: Detects chronic under/over-performance and suggests difficulty tier adjustments protected by cooldown timers.
5. **Month Forecast**: Projects month-end completion percentage based on rolling 30-day velocity.

---

## 5. Primary Database Models (Prisma)

- `User`: Profile, XP, level, coins, streaks, momentum score, active theme, hero class, role (`USER`/`ADMIN`), streak protections, privacy consent.
- `Habit`: User relation, name, class, difficulty, year/month, scheduled days `[0-6]`, difficulty suggestion cooldowns.
- `Completion`: Habit & user relation, date (`Date`), timeBucket, timeAccuracy, note. Unique on `[userId, habitId, date]`.
- `UserStats`: Cumulative completions, perfect days, rival records, STR/INT/WIS/CHA attributes.
- `Rival`: Challenger vs. Rival, habit tracked, start/end dates, duel counts, status (`pending`, `active`, `completed`), winnerId.
- `QuestChain`: Grouping of habit UUIDs, bonus XP reward, last completed date.
- `ShopItem` & `Inventory`: Consumables (freezes), themes (CSS variable bundles), cosmetics.
- `BossBattle`: Weekly challenge quest, boss class, reward coins/XP, status.
- `MlUserProfile`: Computed archetype, danger zone hours, best time bucket, procrastination metrics.
- `HabitAutopsy`: Cached Gemini outputs per habit and date.

---

## 6. Development Workflow & Commands

- **Start Dev Server**: `npm run dev` (Runs on `http://localhost:3000`)
- **Build / Lint**: `npm run build` / `npm run lint`
- **Database Migrations**: `npx prisma migrate dev`
- **Prisma Client Generation**: `npx prisma generate`
- **Seed Data**: `node prisma/seed.js`

### Key Environment Variables (`.env.local`)
- `DATABASE_URL`: Supabase connection pooler URL (Transaction mode, port 6543)
- `DIRECT_URL`: Supabase direct connection URL (Session mode, port 5432)
- `NEXTAUTH_URL` & `NEXTAUTH_SECRET`: Auth configuration
- `GOOGLE_CLIENT_ID` & `GOOGLE_CLIENT_SECRET`: Optional OAuth
- `GEMINI_API_KEY`: Google GenAI API key for Habit Autopsies
- `CRON_SECRET` & `ANON_SYSTEM_SECRET`: Scheduled jobs & data anonymization
