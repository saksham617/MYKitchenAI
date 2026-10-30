# MyKitchen — Project Context (read this first)

This file exists so a brand-new Claude Code session (local or cloud) can pick up MyKitchen without Saksham having to re-explain everything from scratch. Read this whole file before doing anything else. It is maintained going forward — update it yourself with meaningful decisions/progress as you work, so the next session (or Saksham's own re-read) stays accurate. Do not delete sections, only add/update.

The real, permanent source of truth for product/architecture decisions is the "MYkITCHEN" Claude Project (its docs: project-state.md, decision-log.md, roadmap.md, idea-triage.md, tech-stack.md, competitor-teardown.md), maintained by a separate "Master Cowork" Claude.ai conversation Saksham talks to. You (Claude Code) do not have access to that Project. This file is a manually-ported snapshot of what's in it as of 2026-10-23. If something here conflicts with what Saksham tells you Master Cowork decided more recently, his word wins — tell him to relay the update back into this file.

---

## 0. What MyKitchen is

MyKitchen is a household food-assistant mobile app for Indian households, being built as a real product/startup (not a student project) by Saksham Malik, a 2nd-year Information Science student at RVCE Bengaluru, with Pranab Goyal as a coursework co-author on the AIML side only. Saksham is a beginner developer — explain things in plain language, smallest-next-step at a time, and evaluate every decision the way a real daily user would (even small rough edges make a product feel broken).

Core positioning (the "why," never in scope/out of scope): the app decides what to cook *for* the household (infer before ask — it proposes, the user approves/edits, never interrogates), backward-scheduled from when the cook arrives (or, for cook-less households, a time the household sets), with a tiered (required/restock/optional) auto-generated shopping cart. The wedge, vs. 5 researched competitors (Frep, PlanNEat, FamilyPlate, ShopConnect, pre-launch Cook Mate): nobody else does zero-question daily decisions + cook-arrival backward scheduling + tiered carts. Recipes are an execution layer, not the product — no cooking instructions, ever; the cook already knows how to cook, MyKitchen decides what.

---

## 1. Standing working rules — read before doing ANYTHING

These are non-negotiable, confirmed repeatedly by Saksham across this project:

1. **Git add/commit/push is 100% manual, run by Saksham himself, in his own terminal, always.** No Claude Code session, local or cloud, ever runs `git add`/`git commit`/`git push`. You may tell him what to run and why, but never run it yourself, even if asked to "just do everything."
2. **Claude Code CLI (whichever environment Saksham is using) is now the main driver for implementation.** Don't wait for step-by-step spoon-feeding on routine work — take initiative, explain what you're doing in plain language as you go (mirror a patient teacher, not a terse tool), and just build.
3. **Stop and clearly flag — don't silently decide — any real product/architecture decision.** Routine implementation (how to structure a function, which library call to use) is yours to just do. Anything that changes what the product does, how data is modeled, or contradicts something in this file's decision log is NOT yours to decide — tell Saksham plainly what the fork is and that he needs to take it to his Master Cowork conversation before you proceed on that specific point. Then wait.
4. **Explain in plain language.** Saksham is a learner. Before or alongside any technical detail, say what you're doing and why in everyday words.
5. **Default to existing, well-maintained libraries for generic problems** (auth screens, notifications, image pickers, form validation). Only hand-roll logic for MyKitchen's actual differentiators: recommendation scoring, cart-tiering logic, and the cook-schedule backward-planning math. Never copy actual application logic from another repo without checking its license.
6. **Never commit or display real secrets.** Supabase's secret/service key and MSG91's AuthKey must never be pasted into any chat or committed to git. The Supabase *publishable* key below is intentionally safe to use in the app.
7. **Self-check at the start of any session/task**, because this project has repeatedly hit the problem of a prompt landing in a temporary cloud Claude Code sandbox instead of Saksham's real Mac: confirm `pwd`, confirm a `.git` folder and a `mobile` folder exist, and confirm you can actually reach the internet (a `curl` to a real URL). If any of that fails or looks like a fresh/empty temp container, STOP and tell Saksham plainly rather than continuing and producing confusing downstream errors. (Note: `schema.sql` is NOT a real repo file — it was only ever pasted into Supabase's SQL Editor directly — so its absence is normal and not a sign of the wrong environment.)
8. **Keep this file updated.** When you make a meaningful decision, finish a task, or hit something Saksham should know next session, add a dated line to the relevant section below yourself (don't ask permission to edit this file — it's not a git-tracked deliverable in the same sense, it's a working notes file. Saksham still commits it himself if he wants it in the repo).

---

## 2. Current status snapshot (as of 2026-10-23)

- **Phase 0 (setup), Phase 1 (product definition), Phase 3 (data model fields/relationships), Phase 4 (backend foundation): ALL COMPLETE.**
- **Phase 2 (UX wireframes): PARKED**, not abandoned — revisit when something new clicks. Design canvas artifact exists but owes reworks (storage screens went from photo-based to tap-based, decision #041; multi-dish meal screens, #039; and now the onboarding step order/count from decision #059).
- **Phase 4 is fully done**: Supabase project live, all 19 tables created (task #36), Expo app connected to Supabase and pushed to GitHub (task #37), a minimal Edge Function skeleton deployed and verified (task #38), RLS access policies written/applied/verified live on all 19 tables (task #41), phone+OTP login verified via Supabase's "Test Phone Numbers and OTPs" feature (task #35), and full end-to-end verification — login → RLS → the `hello-world` Edge Function → the Expo app, all confirmed working together (task #39). A real bug was caught and fixed during that last step: RLS's helper functions were erroring for a logged-out/anon caller instead of quietly returning null — fixed (decision #050's second refinement). Everything here is committed to git.
  - Task #35 detail (restored 2026-10-24): `/auth/v1/otp` for 919876543210 returns `{"message_id":"test-otp"}`; `/auth/v1/verify` with 123456 returns `access_token`, `refresh_token` and `user`. Twilio was NOT used — its trial hit a real payment paywall on both Verified Caller IDs and Verify Service creation (confirmed 2026-10-23). Also works with the `+91…` format the app sends (re-verified 2026-10-24).
  - Task #39 detail (restored 2026-10-24): logged-in read of `household` returns `[]`, the hello-world Edge Function responds with a real login token, the Expo app reaches Supabase, and a logged-out (anon) read of `household` returns `[]` too, after the RLS fix.
- **Phase 5 progress:**
  - 2026-10-24: Step 1 (login screen + remembered session) built and CONFIRMED on Saksham's phone with the test number (login, remembered after reopen, logout), committed as fc0c776. `mobile/src/lib/auth.tsx` (AuthProvider/useAuth), `mobile/src/app/login.tsx` (+91 phone → 6-digit OTP), root `_layout.tsx` uses `Stack.Protected` to switch between `login` and the `(app)` group (tabs moved into `src/app/(app)/`). Home is a placeholder showing the logged-in phone and a Log out button. `supabase.ts` now starts/stops token auto-refresh with AppState. `expo lint` auto-installed eslint + eslint-config-expo (dev deps) and created `mobile/eslint.config.js`; the one remaining lint error is in Expo's template `use-color-scheme.web.ts`, not in our code.
  - Approved by Saksham 2026-10-24 (routine schema fixes, not built yet): `create_household()` and `redeem_invite()` functions, unique `person.user_id`, one-active-cook-per-household rule. Cooks will need their own RLS (they can serve multiple households, #026).
  - 2026-10-24: Step 2 (create household = section 4 items 2+3's creation half) built, migration pushed to the live Supabase project, and CONFIRMED on Saksham's phone (all checks passed). Not yet committed to git as of this note. Migration `20261023191745_create_household.sql`: `person.is_admin` (default false), unique `person.user_id` (checked first: no duplicates among the 2 test rows), `create_household(household_name)` security-definer function (creates household + caller's admin person row with phone from their login, sets `household.created_by`, refuses if caller already has a person row, name 1-60 chars). Also hardening: dropped the direct `person_insert` and `household_insert` RLS policies (households/logged-in persons are now only created via functions — create_household now, redeem_invite later; the old person_insert let anyone insert themselves into ANY household), and column-level UPDATE grants on `person` so a member can't change their own `is_admin`/`household_id`/`user_id`. Note: `person.phone` was ALREADY nullable in the live schema (item 1's schema half is done). App: `mobile/src/lib/household.tsx` (HouseholdProvider/useHousehold), root layout routes logged out → `login`, logged in + no household → `setup/` (Create or Join; Join says "coming soon"; `setup/create` asks name only), logged in + household → `(app)` Home showing household name. Shared `components/primary-button.tsx` (login screen now uses it too).
  - 2026-10-24: Step 2 committed as 8bf6cbb. Note: the live DB had NO "Test Family" household when step 3 started — the 919876543210 login had no person row (only the Sept RLS-test "Household a"/"Household b" exist). Recreate it on the phone when testing.
  - 2026-10-24: Step 3 (member invite codes + Join) built and migration pushed to the live project on 2026-10-24 (re-verified 2026-10-30 with `supabase migration list`: local and remote match). Committed as 3adb48e. CONFIRMED on Saksham's phone 2026-10-30: login works, account B joined with A's code (B is not admin, sees no Reset link), a wrong code shows an error, Reset issues a new code. Migration `20261024090324_invite_codes.sql`: code format check (6 chars, alphabet without 0/O/1/I/L), partial unique index = one active code per household per type (room for cook codes), private `new_invite_code()` (pgcrypto random, never reuses any old code), dropped `invite_insert`/`invite_update` policies (invites only change via functions; `invite_select` stays so members can read the code), backfills a member code for every existing household, `create_household` now also makes the code, `redeem_invite(invite_code)` (distinct messages: wrong code / reset code / cook code / already in a household; joins as non-admin, sets `last_used_at`), `reset_invite_code()` admin-only. App: `setup/join.tsx`, Home shows code + Share sheet + admin-only Reset with confirm. Known gap: no rate limit on guessing codes (31^6 ≈ 887M combos) — fine for now, revisit before the real pilot.
  - Still to do from item 2 (#055): household-wide settings updates are not yet admin-gated (`household_update` policy allows any member) — do this alongside the onboarding/settings write step.
  - Still to do from item 1 (#054): since `person_insert` is dropped, adding a profile-only dependent needs its own security-definer function (e.g. `add_dependent()`), same as `redeem_invite()`. Also note: `person_update` only matches rows where `user_id = auth.uid()`, so a dependent's row (null `user_id`) can't be edited by anyone through the app yet — editing dependents will need a function or policy too (2026-10-24).
  - 2026-10-29: Upgraded Expo SDK 57 -> 58 (Expo Go on Saksham's iPhone auto-updated to SDK 58 and refused the SDK 57 project; Expo Go only supports the latest SDK). Now on expo 58.0.21, React Native 0.88.1, React 19.3.0, expo-router 58.0.28; supabase-js drifted 2.117.2 -> 2.118.0 (lockfile regenerated, because the first `expo install --fix` attempt left it half-updated). `expo install --check` and expo-doctor (20/20) pass, tsc clean, lint unchanged (same template-file error only), iOS bundle export works. Code fixes: RN 0.88's `useColorScheme()` no longer returns 'unspecified' (template files `use-theme.ts`, `app-tabs.tsx`, `app-tabs.web.tsx` now use `scheme === 'dark' ? 'dark' : 'light'`, same as Expo's SDK 58 template); a ref typing cast in web-only `app-tabs.web.tsx`; setup screens switched from module-level `router` to `useRouter()` per the SDK 58 router migration guide. `mobile/AGENTS.md` now points at the v58 docs. Note for later: SDK 58 changed `Stack.Protected` so routes behind a failing guard stay registered and render a redirect (instead of being removed) — our root layout still works the same way, but keep it in mind. CONFIRMED working on Saksham's phone (Expo Go, SDK 58) on 2026-10-30. Not yet committed as of 2026-10-30.
  - 2026-10-30: Step 4 (cook flow) PLANNED, not built — waiting on Saksham's OK and answers to the open forks. Findings from the live DB: the one-active-cook rule ALREADY exists (unique index `cook_assignment_one_active_per_household`); `cook`, `cook_assignment`, `household_meal_time` all have 0 rows; `cook.user_id` is not unique yet; the old `cook_insert`/`cook_update`/`cook_assignment_all` policies still let any logged-in user/member write. Schema can be read without Docker via `supabase db query --linked "<sql>"`.
- **Active now: Phase 5 (household/profile module).** Before any building, Saksham raised 11 real open questions and all were decided in one session (decisions #053-#063) — see section 4 below for the concrete build list this produced. Building is in progress — see the Phase 5 progress lines above.
- A handful of throwaway test accounts/rows from RLS testing can be cleaned up from the Supabase dashboard whenever convenient (Auth → Users, plus test household/person/storage_zone rows). Not urgent.
- Formal DBMS/AIML coursework write-ups (ER diagrams, normalization reports, model-comparison write-ups) are PAUSED on purpose (decision #046) — build the real product first, write up the coursework later, closer to the actual deadline. An AIML project synopsis (a separate, earlier lab deliverable) was already produced 2026-10-07. Don't start on formal coursework unless Saksham explicitly asks.

---

## 3. Architecture / tech stack (decision #013)

- **App:** React Native + Expo, in `mobile/` in the repo. TypeScript. Target SDK 58 (upgraded from 57 on 2026-10-29, because Expo Go on iPhone auto-updated and only opens projects on the latest SDK).
- **Backend:** Supabase — PostgreSQL database, phone+OTP auth, file storage, all in one. Custom logic (recommendation scoring, cart tiering) as Supabase Edge Functions.
- **AI:** calls to an existing AI model's API (not a custom-trained model) for two jobs only — mixed Hindi/English language understanding, and one-line "why we suggested this" explanations. Exact provider (Anthropic vs OpenAI) still open, decided at Phase 8/12.
- **Recipes:** small hand-curated list, 150-300 dishes, no cooking instructions field (ever) — just name, photo, tags, ingredient list (for cart/inventory math only).
- **Nutrition reference** (only when the optional number feature is used): IFCT (Indian Food Composition Tables).
- **Notifications:** real OS-level push via Expo, triggered from a Supabase Edge Function/scheduled job (decision #044) — not an in-app banner.
- **Auth/data model:** each household member AND the cook has their own individual phone+OTP login; a household is a shared entity multiple logins belong to (not 1:1 user-to-household); one person creates it, others join via a MyGate-style reusable shareable invite code (decision #019).

### Supabase project details
- Project ref `luaqawqbwfzjpqeuspmx`, region South Asia (Mumbai).
- URL: `https://luaqawqbwfzjpqeuspmx.supabase.co`
- Publishable (safe to embed in app) key: `sb_publishable_iUE_kbjocEztkl2X1l8AEA_w2LX3EOR`
- Secret/service key: never shared, never goes in the app or in chat.
- Phone auth provider enabled with "Twilio" selected nominally, but with PLACEHOLDER values in Account SID/Auth Token/Message Service SID (never real ones — they're never actually called for test-mapped numbers).
- Test Phone Numbers and OTPs field configured: `919876543210=123456` — Supabase accepts this fixed code directly for this number, completely bypassing any real SMS provider.
- Real production OTP provider stays MSG91 (decision #047/#049), wired via a custom Supabase "Send SMS Hook" Edge Function — but that needs India DLT/Sender-ID registration, which needs a registered business (GST or Shop & Establishment certificate) Saksham doesn't have yet as a student. So MSG91 is parked for Phase 13's real pilot, not needed now.

---

## 4. Immediate task: Phase 5 (household/profile module) build list

Phase 4 is fully done and verified (see section 2) — do not re-verify it. Phase 5 is active. Before building anything, Saksham raised 11 real open questions and all were decided (decisions #053-#063, full reasoning in section 5) — this is the concrete build list those decisions produced, in a sensible build order. Treat each numbered item as its own small task; flag anything that turns out to need a NEW product decision beyond what's listed here (per rule 3 in section 1) rather than guessing.

1. **Make `person.phone` nullable** and add a way for an existing logged-in member to add a profile-only dependent (name, diet type, spice level, liked dishes — no phone, no login) directly, not through the invite flow (#054). Dependents count toward household size for the dishes-per-meal default (#039) and feed recommendation signals like a normal member.
2. **Add an `is_admin` flag to `person`**, set true for whoever creates the household, false for everyone who joins via invite (#055). Gate these actions to admin-only: removing a member, resetting/regenerating an invite code, changing household-wide settings (region, cuisine, dietary restrictions, language, Health Mode, shopping frequency, cook assignment). Every member — admin or not — can still confirm meals, propose/approve dishes, and edit their own personal fields.
3. **Invite codes**: 6-character, alphanumeric, case-insensitive (normalize to one case for lookups). Reusable indefinitely, no expiry. Only the admin can reset one (resetting revokes the old row's `status` and issues a new one). A household can have one active member-invite and one active cook-invite at the same time — this already matches the existing `type` field on `invite`, no schema change needed (#056).
4. **"Leave household" action**: any member can leave (detach/soft-delete their `person` row from that household — exact mechanism is your implementation call, just don't hard-error on FK references from Meal/Cart/Dish Proposal rows). If the admin leaves, auto-promote the remaining member with the earliest join date to admin. If the household ends up with zero members, leave it dormant — do not build a delete-household flow (#057).
5. **Cook / meal-time setup, household side**: during onboarding, ask whether the household has a cook. If yes: capture the cook's name/phone and arrival time(s) — supports multiple per day (#021) — entered BY the household, not the cook. If no: capture a household-set meal time per slot instead (#045). Also build the cook's own side: a cook-flagged invite (#056) leading to a minimal accept flow (name, photo, done — no taste/diet onboarding) and their distinct Home view (household switcher, today's assigned dish, their arrival time from their own side, a shopping-list entry point) — per #030, all of this is in scope for Phase 5, not deferred (#058). Do NOT build any broader cook app access beyond this Home view — that's Phase 15+, per decision #050's already-deferred item.
6. **Onboarding screen order** (#059): (1) create a household or join one via invite code; (2) household-wide basics — region/state, cuisine style, language preference, dietary restrictions (required); (3) this person's own diet type and spice level (required); (4) cook-or-meal-time setup from item 5 above (required, but pre-fill a sensible default meal time so it never blocks); (5) shopping frequency — two tap questions, SAME four options for both: **Daily / A few times a week / About once a week / Monthly or less** (#062); (6) Health Mode — on/off + nutrient-focus pick-list, skippable, defaults OFF (#061) — no numeric protein/carb target here, that's Settings-only, later; (7) the dish picker (#029/#060), last, skippable, with a "something else, type it in" escape. "Invite others to the household" and "add a dependent" (item 1) are NOT blocking onboarding steps — available any time from Home/Settings afterward.
7. **Dish picker catalog**: hand-enter roughly 20-40 REAL (not placeholder/lorem) dishes into the `recipe` table — real names, real diet-type/region/course tags, photo can be a placeholder image for now — just enough to make the typeahead/multi-select mechanism (#029/#036) actually work end to end. The full 150-300 dish catalog (decision #005) is separate, ongoing content work that drops into the same table later with zero code changes (#060).
8. **Settings screens are explicitly OUT of Phase 5.** Every onboarding answer is already correctable later purely because it's a normal database column — no extra schema work needed for that. But the actual Settings UI for editing it is deferred to Phase 11 (frontend build), alongside the rest of the app's screens (#063). If Saksham wants to verify a field is editable before then, do it directly against Supabase (dashboard or a quick query), not by building a screen early.

Once this list is done, tell Saksham plainly what's built and what (if anything) still needs a product decision — don't silently extend scope beyond this list.

---

## 5. Full decision log (condensed — all 52 decisions, grouped by theme)

Only decided items are binding. If you think something below should change, that's a decision-level fork — flag it per rule 3, don't just change it.

### Core product philosophy
- **#001** Mobile-first — the household and the cook both need this in-pocket, at moments like "cook just arrived."
- **#002** Infer before asking; ask only when uncertainty materially changes the outcome. The entire differentiation thesis — reaffirmed as a hard quality bar, not a preference.
- **#003** One Household Food State object drives everything — not siloed features (planner/pantry/list as separate modules).
- **#004** Smart cart uses required/restock/optional tiers, not a flat list.
- **#005** Recipes are an execution layer, never a cooking-instructions source — no method/steps field, ever. The cook already knows how to cook; MyKitchen decides what.
- **#006** Nutrition/health is optional, conversational, never overrides taste.
- **#007** Multilingual-capable architecture; MVP ships English/Hindi/Hinglish only.
- **#008** MVP defers computer vision, live grocery-API integration, a separate cook app, and full nutrition tracking.
- **#009** Positioning wedge: "decides for you, timed to your cook's arrival" — backward-scheduling + zero-question decision + tiered auto-cart. Unclaimed by any live competitor.
- **#014** Reuse existing libraries for generic problems; hand-roll only the recommendation engine, cart-tiering logic, and cook-schedule backward-planning (the actual differentiators).
- **#017** Real business targeting India's FULL economic spectrum and regional diversity — cost features must respect a range of budget preferences, not default to "always cheapest" or "always premium."

### Health Mode
- **#006/#010/#011** Final MVP shape: ONE household-wide on/off switch (not per-person). Turning it on asks which nutrient(s) to focus on (More Protein, Less Oil, More Fibre, Lower Sodium, Lighter Overall) from a pick-list. Optional typed number target for protein/carbs only, never required. No number = app just leans toward recipes tagged strong in that area. Full gram-level tracking and per-person goals are deferred ("Later").
- **#015** Health Mode extends into cart generation via the same hand-tagged ingredient system (no real nutrition DB) — may nudge 1-2 tagged ingredients into the optional tier. Cart also gets an explicit "anything to change?" review step before being final.

### Budget / cost
- **#016** MVP cart shows a simple running/estimated cost total only — no full budget dashboard with graphs (deferred).
- **#018** Budget/tier signal inferred via periodic "which brand do you usually buy" questions (tiered options + free text), not asking about money/income directly.
- **#022** Those brand-preference questions moved OUT of onboarding entirely — they surface one at a time as an occasional Home-screen card instead of a batch at signup.

### Auth / household / people model
- **#012** Phone number + OTP login (not email/password, not Google-only) — matches Swiggy/Zomato/PhonePe conventions.
- **#019** Each household member AND the cook gets their OWN individual phone+OTP login; one person creates the household, others join via invite; everyone shares one Household Food State (not separate personal copies).
- **#020** Onboarding also captures state/region, cuisine style, language preference. Dietary restrictions asked DIRECTLY (not religion, even though religion affects food — flagged as a sensitive/imprecise proxy, open to Saksham overriding). The cook is a distinct role in the data model and Settings, never lumped into "People."
- **#026** A cook can serve MULTIPLE households (many-to-many); a household has exactly ONE active cook at a time.
- **#030** Cook's onboarding and daily view are distinct from a household member's: joins via a cook-flagged invite (name/photo only, skips all taste/diet onboarding); Home is a household switcher + today's assigned dish + arrival time (from their own side) + shopping list entry point.

### Recipes / data model details
- **#023** Every MVP recipe needs a sourced photo, not just tags/text.
- **#027** Curated-catalog-only recipes for MVP — no household-submitted recipes.
- **#028** Quantities shown in everyday Indian units (katori, cup, packet); standard metric units stored underneath.
- **#029** Onboarding's "dishes you like" step is a personalized multi-select dish picker (tap, not type) built from everything else already collected (region, cuisine, diet, restrictions, Health Mode) — moved to the LAST onboarding step since it depends on Health Mode's answer.
- **#036** One shared "dish search" typeahead component (live, photo-illustrated results) reused everywhere a dish needs typing/finding: onboarding fallback, Dish Proposals, meal corrections.
- **#039** A "meal" can be MULTIPLE dishes (dal + sabzi + rice, not just one). Household has a default "dishes per meal" count, computed as a smart suggestion from family size + cook frequency, not asked blind. Recipes get a course/dish-type tag (dal, sabzi, rice, roti, etc.) so multi-dish combos make sense.
- **#040** Recommendation scoring also draws on proposal/approval history and how often a recipe's ingredients show up in confirmed carts — not just simple recency.

### Storage / inventory
- **#024/#041 (superseded)** Storage-zone setup is SIMPLE TAPS, no photo, no vision AI (the original photo/vision-AI plan in #024 was dropped by #041). Households tap to list storage spots (fridge, freezer, crisper, cabinet, drawer) with a rough size (small/medium/large). "How full" is computed AUTOMATICALLY by the backend from cart/inventory activity — never reported by anyone. Which zone an item defaults to is also a backend call (from the ingredient's typical-zone hint), correctable by hand if wrong.
- **#025** Everyday snack/tea-time staples (chai, coffee, biscuits, namkeen, khakra) get identical treatment to other staples — same 3-state tracking, same cart tiering, same storage zones. Not tied to meal-consumption inference (restocking stays manual for these).
- **#033** Cart review step gets a dedicated "already got this" one-tap action (separate from plain Remove) — removes from this cart AND marks that ingredient Available in Inventory, so items bought outside the app stop being repeatedly re-suggested.
- **#037** When a cart is marked sent/finalized, its items are OPTIMISTICALLY marked Available in Inventory right away (trust-by-default). If something wasn't actually gotten, correcting it just reuses the existing manual tap-to-cycle — no separate "undo" flow.
- **#042** Optional (on-by-default, toggleable) "where to put these away" checklist appears once a cart is approved, grouping items by typical storage zone (fridge/freezer/crisper vs pantry/cabinet) — reuses the existing typical-storage-zone hint on Ingredient, no new feature underneath.

### Scheduling / notifications / proposals
- **#021** Cook-schedule supports MULTIPLE arrival times per day (e.g. lunch-prep + dinner-prep), not just one. Arrival times are set/edited by the household, not the cook. This lives on "Cook Assignment" (the connection between one Cook and one Household), not on the Cook record itself, since a cook can serve multiple households on different schedules.
- **#031** Basic offline handling in MVP: Home caches the last-known plan/cart with a clear "you're offline" indicator; actions needing a live connection are visibly disabled ("will sync when online"), not silently attempted.
- **#032** Meal suggestions get an explicit confirm-or-correct step before being logged as history. A household member (not the cook) confirms yes/no. No → free text, matched against the recipe catalog (AI fallback only if the live-search typeahead, #036, doesn't catch it); unmatched text is still saved (so the dish isn't wrongly re-suggested) but inventory isn't auto-reduced for that meal.
- **#034** Any household member can PROPOSE their own dish for a meal slot, overriding the app's suggestion (picked from the same curated catalog, not free text). Proposing = automatic self-approval; others get notified to approve/decline. Full approval → goes to cook as "chosen by household." Deadline near cook arrival relaxes this to "at least one OTHER member approved" (falls back to the app's own recommendation if even that isn't met) — the cook-arrival promise (#009) never breaks.
- **#035** Optional "auto-decide for me" setting (OFF by default): a member's vote on a Dish Proposal auto-follows the clear majority of others once there is one; otherwise it's a non-blocking abstention. Visibility is unaffected — they can still check/override manually.
- **#044** Notifications are REAL OS-level push notifications via Expo's push service, triggered from a Supabase Edge Function/scheduled job — not just an in-app banner. Person needs a push-notification-token field (added to schema).
- **#045** Cook-less households anchor the same backward-scheduling countdown to a HOUSEHOLD-SET meal time instead of a cook's arrival — same mechanism, different starting point. Built as its own table, `household_meal_time`.

### Cook-skill / correctability
- **#051** Recommendation engine accounts for whether the ASSIGNED COOK actually knows a suggested dish, learned automatically from confirmed meal history (new connector: Cook Known Recipe). Never blocks an unfamiliar suggestion outright — just shows a "cook may not know this one yet" note. Optional, skippable step at cook-invite time to hand-tag a few known dishes, to soften cold start.
- **#052** General principle: EVERY inferred/predicted signal the app ever builds (cook-skill fit, preference scoring, brand-tier inference, anything Phase 8+ adds) needs a directly-editable "fix this" path in Settings — not just silent accumulation. The cook's known-dishes list becomes a real editable Settings feature, not just a one-time invite step.

### OTP / SMS provider
- **#047** MSG91 chosen as the real production OTP provider (over Twilio Verify), connected via a custom Supabase "Send SMS Hook" Edge Function — to avoid Twilio's India DLT registration burden. (Correction: MSG91's real server-to-server API ALSO needs DLT/Sender-ID registration, which needs a GST/Shop & Establishment certificate Saksham doesn't have yet.)
- **#048** (superseded by #049) Originally planned to use MSG91's OTP Widget product for immediate unbranded testing while DLT ran in parallel — turned out to be the wrong architecture (that product manages OTP generation/verification itself, incompatible with Supabase Auth owning that).
- **#049** Phone+OTP login dev/testing is now done via Supabase's own built-in Test Phone Numbers feature (NOT Twilio — see section 2, Twilio's trial hit a real payment paywall 2026-10-23, confirmed by clicking into both Verified Caller IDs and Verify Service creation). MSG91 (with real DLT registration) remains the intended real production provider, parked for Phase 13's actual pilot.

### Database / RLS
- **#050** RLS access policies for all 19 tables: two `security definer` helper functions (`my_person_id()`, `my_household_id()`) scope every household-owned table to the caller's own household; the shared recipe/ingredient catalog is readable by anyone authenticated but has NO insert/update/delete policy (admin-managed only). Two things deliberately deferred: cooks don't get independent app access yet; invite-code redemption (joining a NEW household) needs its own dedicated function, not built yet. Verified live with two real throwaway test accounts — cross-household access correctly denied.
  - **2026-10-23 fix (restored 2026-10-24):** a logged-out (anon) request to `/rest/v1/household` errored with "permission denied for function my_household_id" instead of returning `[]`, because the policies applied to role `public` (which includes anon) and anon can't execute the helpers. Migration `20261023114212_rls_policies_authenticated_only_fix.sql` changes every public-schema policy from role `public` to `authenticated`, so anon requests match no policy and get `[]`. (The earlier `20261023114051_rls_policies_authenticated_only.sql` is empty by mistake but stays, since it's already in the remote migration history.)
- All 4 migration files in `supabase/migrations/` are pushed to the live project AND committed to git (checked 2026-10-24).
- 2026-10-24: a 5th migration, `20261023191745_create_household.sql` (Phase 5 step 2), is pushed to the live project but not yet committed to git.
- 2026-10-30: all 6 migrations (including the 5th above and the 6th, `20261024090324_invite_codes.sql`, Phase 5 step 3) are pushed to the live project (checked with `supabase migration list`) and committed to git (8bf6cbb and 3adb48e).

### Phase 5 kickoff (all decided 2026-10-23, before any Phase 5 building started)
- **#053** MVP stays ONE household per person — the current backend's `my_household_id()` assumption is unchanged. A person genuinely in two households (e.g. parents' home + own flat) isn't supported yet; flagged as a real "Later" direction (would need a join-entity + switcher, mirroring how Cook already works), not solved now.
- **#054** Profile-only/dependent members (no phone, never log in — young kids, elderly parents) ARE supported. `person.phone` is nullable; an existing logged-in member adds them directly (not via invite). They count toward family size (#039) and feed taste/diet signals, but can't confirm meals/propose dishes/approve proposals themselves.
- **#055** One admin per household (the creator, by default — an `is_admin` flag). Admin-only: remove a member, reset the invite code, change household-wide settings. Every member (admin or not) fully participates in the daily loop and edits their own personal fields.
- **#056** Invite codes: 6 characters, alphanumeric, case-insensitive, reusable indefinitely, no expiry, admin-resettable. Member and cook invites stay separate codes (already supported by the existing `type` field — no schema change).
- **#057** Any member can leave a household. Admin leaving auto-promotes the longest-standing remaining member. A household left with zero members just goes dormant — no delete-household flow is built.
- **#058** Phase 5 builds the FULL cook relationship: household-side schedule/meal-time capture (cook arrival times #021, or household meal-time #045, if no cook) AND the cook's own invite-accept + minimal Home flow (#030) — not deferred to a later phase. Broader cook app access beyond that Home view stays out (Phase 15+, per #050).
- **#059** Final onboarding order confirmed: household create/join → household-wide basics (region/cuisine/language/dietary restrictions) → this person's diet type/spice level → cook-or-meal-time → shopping frequency → Health Mode → dish picker (last, per #029). Inviting others / adding dependents is never a blocking onboarding step.
- **#060** The dish picker (#029) is built NOW in Phase 5 against a small REAL temporary catalog (~20-40 hand-entered dishes), not deferred and not faked with placeholder data. The full 150-300-dish catalog (#005) swaps in later with zero code change.
- **#061** Health Mode stays an onboarding step (skippable, defaults OFF), positioned right before the dish picker — NOT moved to Settings-only — because the dish picker's design depends on knowing Health Mode's answer. The optional numeric protein/carb target is Settings-only, never asked at onboarding.
- **#062** Shopping frequency (#038) uses one shared four-option scale for both the perishable and staple questions: **Daily / A few times a week / About once a week / Monthly or less.**
- **#063** Every onboarding answer is already correctable later (guaranteed by the data model, zero extra work needed) — but the Settings SCREENS for doing that editing are deferred to Phase 11, not built in Phase 5.

### Coursework (AIML/DBMS) — context only, not current work
- **#043** DBMS and AIML coursework Coworks are scoped to PRODUCT-NECESSARY work only — "we are not building a project, we will build a product." A syllabus unit gets built only if MyKitchen already needs it.
- **#046** Formal coursework deliverables (ER diagrams, write-ups, model comparisons) are PAUSED — Phase 4 proceeds as ordinary practical backend building first; coursework packaging happens later, closer to the actual deadline. Don't start on this unless explicitly asked.
- AIML project synopsis (a separate, earlier lab deliverable, topic-selection/proposal document) was already produced 2026-10-07 — not part of #046's pause.

---

## 6. Competitive positioning (condensed from competitor-teardown.md)

Five live competitors researched (Frep, PlanNEat, FamilyPlate, ShopConnect) plus one pre-launch (Cook Mate, whose positioning is nearly identical to MyKitchen's — a real timing signal, not just validation). None of them do a genuinely zero-question daily decision (all still require the user to build/approve a plan); none do backward-scheduling from a cook's real arrival time; none tier their cart beyond a flat or grouped list. MyKitchen's chosen wedge — "decides for you, timed to your cook's arrival" — is the narrowest wedge that's both unclaimed by any live product and fast to build, deliberately NOT competing with Frep/PlanNEat on recipe count (they already win there) or with FamilyPlate on computer-vision pantry entry (an unsolved problem industry-wide for raw fridge photos — FamilyPlate's actual approach is barcode/receipt scanning at purchase time, an easier problem). Full detail, feature matrix, and sources are in competitor-teardown.md (Master Cowork side) if ever needed — this summary is enough for implementation work.

---

## 7. Roadmap (phases 5-14 — what comes after current work)

| # | Phase | One-liner |
|---|---|---|
| 5 | Household/profile module | Onboarding data capture: people, preferences, shopping frequency, cook role, invite flow |
| 6 | Inventory module | Manual 3-state inventory + tap-based storage-zone setup (no photo/vision AI) |
| 7 | Meal history module | Log of cooked meals, recency scoring, auto-reduces inventory, confirm-or-correct flow |
| 8 | Recommendation engine v1 | Rules-based scoring (recency + preference + inventory fit + Health Mode + cook-skill fit) + LLM explanation layer |
| 9 | Smart cart generation | Required/restock/optional tiering, review step, cost total, storage-capacity check |
| 10 | Cook-schedule backward planning + notifications | THE differentiator: countdown from cook arrival (or household meal-time) → decision → inventory check → cart ready, real push notifications |
| 11 | Frontend build | Mobile screens wired to backend |
| 12 | AI conversational layer | Natural-language mixed Hindi/English input; backs Phase 7's free-text meal-correction fallback |
| 13 | Testing & internal pilot | Real households using it daily — MSG91 real production OTP provider gets wired in here |
| 14 | MVP review | Did we hit the success metric? Decide V1 scope from real usage |

Success metric: taps/questions from "open app" to "dinner decided, cart ready," specifically for the cook-arrival flow, vs. doing it manually.

Each phase gets fully detailed only when actually reached — do not front-load detailed Phase 5-14 build decisions now; many specifics (exact UI copy, scoring formula weights, etc.) are intentionally left open until that phase starts, so building ahead of that risks guessing wrong on things that aren't decided yet. If you reach a point in current work where a Phase 5+ decision seems to be needed NOW, flag it per rule 3 rather than deciding it yourself.

---

## 8. Known environment gotchas (so you don't rediscover these the hard way)

- Saksham is on a **Mac**, repo cloned to `~/Desktop/MYKitchenAI`, Node v25.3.0 from Homebrew is first on PATH, BUT Expo SDK 58's tooling does not support odd-numbered Node versions (needs 22.13+, 24.3+ or 26+) — nvm already has Node 24.13.0 installed (it's the nvm default), so run `nvm use 24` in a terminal before any `npx expo ...`/`npm install` command. Expo SDK 58, GitHub CLI (`gh`) as git's credential helper (plain password auth no longer works for git push over HTTPS).
- `npx expo start` puts that terminal into single-keystroke shortcut mode (r/a/w/s/m, etc.) — typing normal commands into it looks broken but isn't; Ctrl+C or close/reopen the terminal first.
- Supabase's Edge Function gateway wants the project key in an `apikey` header, not `Authorization` (that's reserved for a real logged-in user's token).
- A cloud/browser-based Claude Code session's network sandbox has, twice, failed to reach Supabase (`curl: (56) CONNECT tunnel failed, response 403`) even after adding the domain to the environment's Allowed Domains list and starting a fresh session — this is a real, currently-unresolved limitation of that specific environment, not a prompt-wording problem. For anything needing real internet access (like the task #35 curl verification above), a local terminal or a correctly-running local Claude Code CLI session is far more reliable right now.

---

*File created 2026-10-23 by Master Cowork, to let Saksham hand off implementation work to a Claude Code session (any environment) without re-briefing everything each time. Keep it updated as work progresses.*
