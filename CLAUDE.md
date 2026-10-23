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

- **Phase 0 (setup), Phase 1 (product definition), Phase 3 (data model fields/relationships): COMPLETE.**
- **Phase 2 (UX wireframes): PARKED**, not abandoned — revisit when something new clicks. Design canvas artifact exists but owes reworks (storage screens went from photo-based to tap-based, decision #041; multi-dish meal screens, #039).
- **Phase 4 (backend foundation): COMPLETE (2026-10-23).** Done: Supabase project live, all 19 tables created (task #36), Expo app connected to Supabase and pushed to GitHub (task #37), a minimal Edge Function skeleton deployed and verified (task #38), RLS access policies written/applied/verified live on all 19 tables (task #41).
  - **Task #35, phone+OTP login: DONE (2026-10-23)**, verified via Supabase's own built-in "Test Phone Numbers and OTPs" feature (NOT Twilio — Twilio's trial hit a real payment paywall on both Verified Caller IDs and Verify Service creation, confirmed 2026-10-23 by clicking into both). `/auth/v1/otp` for 919876543210 returns `{"message_id":"test-otp"}`; `/auth/v1/verify` with 123456 returns `access_token`, `refresh_token` and `user`.
  - **Task #39, Phase 4 end-to-end verification: DONE (2026-10-23).** Logged-in read of `household` returns `[]`, the hello-world Edge Function responds with a real login token, the Expo app reaches Supabase, and a logged-out (anon) read of `household` now returns `[]` too, after the RLS fix in decision #050.
  - Next: Phase 5 (household/profile module) — NOT started; waiting on Master Cowork's decisions first.
- **The whole `supabase/` folder (4 migration files, all pushed to the live Supabase project) plus this `CLAUDE.md` sit uncommitted in git** — Saksham will `git add`/commit/push them himself, whenever. Not urgent.
- A handful of throwaway test accounts/rows from RLS testing can be cleaned up from the Supabase dashboard whenever convenient (Auth → Users, plus test household/person/storage_zone rows). Not urgent.
- Formal DBMS/AIML coursework write-ups (ER diagrams, normalization reports, model-comparison write-ups) are PAUSED on purpose (decision #046) — build the real product first, write up the coursework later, closer to the actual deadline. An AIML project synopsis (a separate, earlier lab deliverable) was already produced 2026-10-07. Don't start on formal coursework unless Saksham explicitly asks.

---

## 3. Architecture / tech stack (decision #013)

- **App:** React Native + Expo, in `mobile/` in the repo. TypeScript. Target SDK 57.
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

## 4. Immediate task: verify task #35 (phone+OTP login, dev/test mode)

Run these two curl commands (works in a real terminal, or a Claude Code CLI session that has genuine internet access — see the self-check in section 1, rule 7; a cloud Claude Code sandbox has repeatedly failed this with network-proxy 403 errors, so a local terminal/session is strongly preferred for this specific step):

```bash
curl -sS -X POST "https://luaqawqbwfzjpqeuspmx.supabase.co/auth/v1/otp" \
  -H "apikey: sb_publishable_iUE_kbjocEztkl2X1l8AEA_w2LX3EOR" \
  -H "Content-Type: application/json" -d '{"phone":"919876543210"}'

curl -sS -X POST "https://luaqawqbwfzjpqeuspmx.supabase.co/auth/v1/verify" \
  -H "apikey: sb_publishable_iUE_kbjocEztkl2X1l8AEA_w2LX3EOR" \
  -H "Content-Type: application/json" \
  -d '{"type":"sms","phone":"919876543210","token":"123456"}'
```

Success criteria: first call returns `{"message_id":"test-otp"}` (no error). Second call returns a JSON body with `access_token`, `refresh_token`, and a `user` object showing phone `919876543210`.

Once this is confirmed: task #35 is done for dev/testing purposes. Tell Saksham plainly it passed (or what the actual error was, verbatim, if it didn't), then move to verifying Phase 4 end-to-end (task #39) before touching Phase 5. Do NOT start building Phase 5 (household/profile module) speculatively — its specifics aren't finalized until Phase 4 is confirmed done; if you think you're ready to start it, flag that to Saksham first per rule 3 above.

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
  - **2026-10-23 fix:** a logged-out (anon) request to `/rest/v1/household` errored with "permission denied for function my_household_id" instead of returning `[]`, because the policies applied to role `public` (which includes anon) and anon can't execute the helpers. Migration `20261023114212_rls_policies_authenticated_only_fix.sql` changes every public-schema policy from role `public` to `authenticated`, so anon requests match no policy and get `[]`. Applied to the live project; logged-out and logged-in reads both verified to return `[]`. (The earlier `20261023114051_rls_policies_authenticated_only.sql` is empty by mistake but stays, since it's already in the remote migration history.)
- The whole `supabase/` folder (4 migration files, all pushed to the live Supabase project) plus `CLAUDE.md` sit uncommitted in git — Saksham commits them himself whenever.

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

- Saksham is on a **Mac**, repo cloned to `~/Desktop/MYKitchenAI`, Node v25.3.0, Expo SDK 57, GitHub CLI (`gh`) as git's credential helper (plain password auth no longer works for git push over HTTPS).
- `npx expo start` puts that terminal into single-keystroke shortcut mode (r/a/w/s/m, etc.) — typing normal commands into it looks broken but isn't; Ctrl+C or close/reopen the terminal first.
- Supabase's Edge Function gateway wants the project key in an `apikey` header, not `Authorization` (that's reserved for a real logged-in user's token).
- A cloud/browser-based Claude Code session's network sandbox has, twice, failed to reach Supabase (`curl: (56) CONNECT tunnel failed, response 403`) even after adding the domain to the environment's Allowed Domains list and starting a fresh session — this is a real, currently-unresolved limitation of that specific environment, not a prompt-wording problem. For anything needing real internet access (like the task #35 curl verification above), a local terminal or a correctly-running local Claude Code CLI session is far more reliable right now.

---

*File created 2026-10-23 by Master Cowork, to let Saksham hand off implementation work to a Claude Code session (any environment) without re-briefing everything each time. Keep it updated as work progresses.*
