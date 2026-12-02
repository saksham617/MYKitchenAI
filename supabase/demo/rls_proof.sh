#!/usr/bin/env bash
# DEMO: read-only proof that row-level security keeps households apart.
# Run:  bash supabase/demo/rls_proof.sh
#
# It logs in as each test account the same way the app does (test OTP 123456),
# then ONLY reads (HTTP GET, plus the read-only my_cook_households() call).
# It writes nothing. It never logs in as 214 or 215, so those stay untouched.
# Tokens are never printed. Needs: curl, python3.

set -u
URL="https://luaqawqbwfzjpqeuspmx.supabase.co"
KEY="sb_publishable_iUE_kbjocEztkl2X1l8AEA_w2LX3EOR"   # publishable key: safe to use
OTP="123456"

bold() { printf '\n\033[1m%s\033[0m\n' "$1"; }
ok()   { printf '  \033[32mPASS\033[0m  %s\n' "$1"; PASS=$((PASS+1)); }
bad()  { printf '  \033[31mFAIL\033[0m  %s\n' "$1"; FAIL=$((FAIL+1)); }
PASS=0; FAIL=0

login() { # $1 = last digits of the phone, e.g. 210 -> prints an access token
  local phone="+919876543${1}"
  curl -s -X POST "$URL/auth/v1/otp" -H "apikey: $KEY" -H "Content-Type: application/json" \
       -d "{\"phone\":\"$phone\"}" >/dev/null
  curl -s -X POST "$URL/auth/v1/verify" -H "apikey: $KEY" -H "Content-Type: application/json" \
       -d "{\"type\":\"sms\",\"phone\":\"$phone\",\"token\":\"$OTP\"}" \
    | python3 -I -c 'import sys,json; print(json.load(sys.stdin).get("access_token",""))'
}

# get TOKEN PATH  -> JSON body.  (TOKEN empty = not logged in, anon.)
get() {
  local auth="$KEY"; [ -n "$1" ] && auth="$1"
  curl -s "$URL/rest/v1/$2" -H "apikey: $KEY" -H "Authorization: Bearer $auth"
}
rpc() { # TOKEN FUNCTION
  curl -s -X POST "$URL/rest/v1/rpc/$2" -H "apikey: $KEY" -H "Authorization: Bearer $1" \
       -H "Content-Type: application/json" -d '{}'
}
count() { python3 -I -c 'import sys,json; d=json.load(sys.stdin); print(len(d) if isinstance(d,list) else "ERR")'; }
names() { python3 -I -c 'import sys,json; d=json.load(sys.stdin); print(", ".join(sorted(str(x.get("name")) for x in d)) if isinstance(d,list) else "ERR")'; }

expect_count() { # label actual expected
  if [ "$2" = "$3" ]; then ok "$1 -> $2 (expected $3)"; else bad "$1 -> $2 (expected $3)"; fi
}

bold "0. Not logged in at all (anonymous)"
for t in household person inventory_item storage_zone invite; do
  R=$(get '' "$t?select=id")
  if echo "$R" | grep -q '"42501"'; then ok "anon reads $t -> permission denied (blocked outright)"
  else expect_count "anon reads $t" "$(echo "$R" | count)" 0; fi
done

bold "1. Account 210 (admin of Flat 402)"
T210=$(login 210); [ -z "$T210" ] && { echo "login failed for 210"; exit 1; }
echo "  household: $(get "$T210" 'household?select=name' | names)"
expect_count "210 sees households" "$(get "$T210" 'household?select=id' | count)" 1
expect_count "210 sees household members (person)" "$(get "$T210" 'person?select=id' | count)" 2
expect_count "210 sees storage spots" "$(get "$T210" 'storage_zone?select=id' | count)" 4
echo "  inventory items: $(get "$T210" 'inventory_item?select=id' | count)  (Flat 402 only)"

bold "2. Account 211 (family member of Flat 402)"
T211=$(login 211)
echo "  household: $(get "$T211" 'household?select=name' | names)"
expect_count "211 sees the same household as 210" "$(get "$T211" 'household?select=id' | count)" 1
expect_count "211 sees the same members" "$(get "$T211" 'person?select=id' | count)" 2

bold "3. Account 213 (a DIFFERENT household, Tower 5 1101)"
T213=$(login 213)
echo "  household: $(get "$T213" 'household?select=name' | names)"
expect_count "213 sees only its own household" "$(get "$T213" 'household?select=id' | count)" 1
expect_count "213 asks for Flat 402 by name" "$(get "$T213" 'household?select=id&name=eq.Flat%20402' | count)" 0
expect_count "213 sees members (own household only)" "$(get "$T213" 'person?select=id' | count)" 1
expect_count "213 sees Flat 402's inventory" "$(get "$T213" 'inventory_item?select=id' | count)" 0
expect_count "213 sees Flat 402's invite codes" "$(get "$T213" 'invite?select=code&status=eq.active&limit=5' | python3 -I -c 'import sys,json; d=json.load(sys.stdin); print(len([x for x in d if x.get("code") in ("NMQ4MY","ZVD33K")]))')" 0
RECIPES=$(get "$T213" 'recipe?select=id' | count)
echo "  shared recipe catalog is readable by everyone logged in: $RECIPES dishes"
[ "$RECIPES" -gt 100 ] 2>/dev/null && ok "213 can read the shared catalog (118 expected)" || bad "catalog not readable ($RECIPES)"

bold "4. Account 212 (the cook, Sunita)"
T212=$(login 212)
expect_count "cook reads household table directly" "$(get "$T212" 'household?select=id' | count)" 0
expect_count "cook reads person table directly" "$(get "$T212" 'person?select=id' | count)" 0
expect_count "cook reads inventory directly" "$(get "$T212" 'inventory_item?select=id' | count)" 0
echo "  what the cook CAN see (my_cook_households), only these fields:"
rpc "$T212" my_cook_households | python3 -I -c '
import sys,json
d=json.load(sys.stdin)
for r in d:
    print("   ", sorted(r.keys()))
    print("    household:", r["household_name"], "| arrivals:", r["arrivals"], "| restrictions:", r["dietary_restrictions"])
'
KEYS=$(rpc "$T212" my_cook_households | python3 -I -c 'import sys,json; print(",".join(sorted(json.load(sys.stdin)[0].keys())))')
[ "$KEYS" = "arrivals,dietary_restrictions,household_id,household_name" ] \
  && ok "cook sees exactly 4 fields (no health mode, budget, members, inventory)" \
  || bad "cook function returns unexpected fields: $KEYS"

bold "RESULT: $PASS passed, $FAIL failed"
[ "$FAIL" -eq 0 ]
