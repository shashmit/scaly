#!/usr/bin/env bash
#
# Cut production over to the Convex PROD deployment and a Clerk PRODUCTION instance.
#
# Why this exists: until 2026-09-04 www.scaly.site ran against the Convex dev
# deployment (grandiose-grouse-424) and Clerk development keys. This script
# performs the one-time switch. Every step is idempotent, so it can be re-run
# after fixing whatever it reports.
#
# Run from the repo root, in a terminal where these are already logged in:
#   bunx clerk@latest whoami      (clerk auth login)
#   vercel whoami                 (vercel login; project is linked)
#   bunx convex deploy --help     (convex login)
#
#   bash scripts/cutover-prod.sh
#
set -euo pipefail

CLERK_APP_ID="app_39Ts1EtyI9WKmeC2NVyScUTD2uN"
CLERK_DEV_INSTANCE_ID="ins_39Ts1DTZexAmiaD3884Ezg9uInM"
ROOT_DOMAIN="scaly.site"
CLERK_ISSUER="https://clerk.${ROOT_DOMAIN}"
CONVEX_PROD_URL="https://outgoing-tiger-142.convex.cloud"
CONVEX_PROD_SITE="https://outgoing-tiger-142.convex.site"

clerk() { bunx clerk@latest "$@"; }

# Clerk CLI prints bun's install chatter and ANSI colour; keep only the JSON.
json_of() { python3 -c '
import sys, re
raw = sys.stdin.read()
raw = re.sub(r"\x1b\[[0-9;]*m", "", raw)
s = min([i for i in (raw.find("{"), raw.find("[")) if i >= 0] or [-1])
sys.stdout.write(raw[s:] if s >= 0 else raw)
'; }

jq_py() { python3 -c "import sys, json; d = json.load(sys.stdin); $1"; }

step() { printf '\n\033[1;36m==> %s\033[0m\n' "$*"; }

step "Preflight"
clerk whoami --mode agent >/dev/null || { echo "Run: bunx clerk@latest auth login"; exit 1; }
vercel whoami >/dev/null 2>&1 || { echo "Run: vercel login"; exit 1; }
[ -f .vercel/project.json ] || { echo "Run: vercel link"; exit 1; }

# ---------------------------------------------------------------------------
step "1/8  Clerk production instance for ${ROOT_DOMAIN}"
# `deploy status` exits non-zero while production is incomplete; that is not an error here.
status_json=$(clerk deploy status --mode agent 2>/dev/null | json_of || true)
prod_instance=$(echo "$status_json" | jq_py 'print(d.get("productionInstanceId") or "")')

KEYS_FILE=$(mktemp)
trap 'rm -f "$KEYS_FILE"' EXIT
chmod 600 "$KEYS_FILE"

if [ -z "$prod_instance" ]; then
  echo "Creating production instance (cloned from development)…"
  clerk api --platform "/platform/applications/${CLERK_APP_ID}/instances" \
    -X POST --yes --mode agent \
    -d "{\"domain\":\"${ROOT_DOMAIN}\",\"environment_type\":\"production\",\"clone_instance_id\":\"${CLERK_DEV_INSTANCE_ID}\"}" \
    | json_of > "$KEYS_FILE"
  prod_instance=$(jq_py 'print(d["id"])' < "$KEYS_FILE")
  PK=$(jq_py 'print(d["publishable_key"])' < "$KEYS_FILE")
  SK=$(jq_py 'print(d["secret_key"])' < "$KEYS_FILE")
  echo "Created ${prod_instance}"
else
  echo "Production instance already exists: ${prod_instance}. Pulling its keys…"
  clerk env pull --instance prod --file "$KEYS_FILE" --app "$CLERK_APP_ID" >/dev/null
  PK=$(grep -E '^[A-Z_]*PUBLISHABLE_KEY=' "$KEYS_FILE" | head -1 | cut -d= -f2- | tr -d '"')
  SK=$(grep -E '^CLERK_SECRET_KEY=' "$KEYS_FILE" | head -1 | cut -d= -f2- | tr -d '"')
fi
[ -n "$PK" ] && [ -n "$SK" ] || { echo "Could not obtain production keys"; exit 1; }
echo "Publishable key: ${PK:0:12}…  secret key: obtained"

# ---------------------------------------------------------------------------
step "2/8  DNS records for Clerk (zone ${ROOT_DOMAIN} is on Vercel DNS)"
domain_status() {
  clerk api --platform "/platform/applications/${CLERK_APP_ID}/domains/${ROOT_DOMAIN}/status" --mode agent 2>/dev/null | json_of
}
existing_dns=$(vercel dns ls "$ROOT_DOMAIN" 2>/dev/null || true)

domain_status | jq_py '
for name, c in d["dns"]["cnames"].items():
    if not c.get("required", True): continue
    sub = c["from"].removesuffix("." + "'"$ROOT_DOMAIN"'")
    print(sub, c["to"], "ok" if c.get("verified") else "pending")
' | while read -r sub target verified; do
  if echo "$existing_dns" | grep -qE "^\s*[a-z0-9_]+\s+${sub//./\\.}\s+CNAME\s+${target%.}"; then
    echo "  = ${sub}.${ROOT_DOMAIN} CNAME ${target} (exists, ${verified})"
  else
    echo "  + ${sub}.${ROOT_DOMAIN} CNAME ${target}"
    vercel dns add "$ROOT_DOMAIN" "$sub" CNAME "$target" >/dev/null
  fi
done

echo "Asking Clerk to re-check DNS…"
clerk api --platform "/platform/applications/${CLERK_APP_ID}/domains/${ROOT_DOMAIN}/dns_check" \
  -X POST --yes --mode agent -d '{}' >/dev/null 2>&1 || true
for i in $(seq 1 20); do
  s=$(domain_status)
  dns=$(echo "$s" | jq_py 'print(d["dns"]["status"])')
  ssl=$(echo "$s" | jq_py 'print(d["ssl"]["status"])')
  echo "  dns=${dns} ssl=${ssl}"
  [ "$dns" = "complete" ] && break
  sleep 15
done
if [ "$dns" != "complete" ]; then
  echo "DNS not verified yet. That is normal right after adding records; re-run this script later."
  echo "Hints:"; echo "$s" | jq_py '
import json
for name, c in d["dns"]["cnames"].items():
    if not c.get("verified"): print("  ", c["from"], "->", c["to"], "actual:", c.get("actual"), c.get("failure_hints"))
'
fi

# ---------------------------------------------------------------------------
step "3/8  JWT template 'convex' on the production instance"
tmpl=$(clerk api --platform "/platform/applications/${CLERK_APP_ID}/instances/${prod_instance}/jwt_templates" --mode agent | json_of)
if echo "$tmpl" | jq_py 'import sys; sys.exit(0 if any(t.get("name")=="convex" for t in (d if isinstance(d,list) else d.get("data",[]))) else 1)'; then
  echo "  = template exists"
else
  echo "  + creating"
  clerk api --platform "/platform/applications/${CLERK_APP_ID}/instances/${prod_instance}/jwt_templates" \
    -X POST --yes --mode agent \
    -d '{"name":"convex","claims":{"aud":"convex","name":"{{user.full_name}}","email":"{{user.primary_email_address}}","given_name":"{{user.first_name}}","family_name":"{{user.last_name}}"},"lifetime":3600,"allowed_clock_skew":5}' \
    | json_of | jq_py 'print("  created", d.get("id"))'
fi

# ---------------------------------------------------------------------------
step "4/8  Convex prod deployment: env + functions"
bunx convex env set --prod CLERK_JWT_ISSUER_DOMAIN "$CLERK_ISSUER"
bunx convex env set --prod CLERK_SECRET_KEY "$SK"   # users.syncProfile calls the Clerk API from Convex
bunx convex deploy -y

# ---------------------------------------------------------------------------
step "5/8  Vercel production environment variables"
# Current values are shared by Preview+Production. Keep Preview on the dev
# backend: snapshot them, detach production, re-attach preview if the record
# was removed entirely.
PREVIEW_SNAPSHOT=$(mktemp); chmod 600 "$PREVIEW_SNAPSHOT"
vercel env pull "$PREVIEW_SNAPSHOT" --environment preview --yes >/dev/null
set_prod() {
  local name="$1" value="$2" sensitive="${3:-}"
  vercel env rm "$name" production --yes >/dev/null 2>&1 || true
  if ! vercel env ls preview 2>/dev/null | grep -qE "^\s*${name}\s"; then
    local prev; prev=$(grep -E "^${name}=" "$PREVIEW_SNAPSHOT" | cut -d= -f2- | tr -d '"')
    [ -n "$prev" ] && vercel env add "$name" preview --value "$prev" --yes >/dev/null
  fi
  # shellcheck disable=SC2086
  vercel env add "$name" production --value "$value" $sensitive --yes >/dev/null
  echo "  set ${name} (production)"
}
set_prod CONVEX_URL "$CONVEX_PROD_URL"
set_prod CLERK_PUBLISHABLE_KEY "$PK"
set_prod CLERK_SECRET_KEY "$SK" --sensitive
set_prod CLERK_JWT_ISSUER_DOMAIN "$CLERK_ISSUER"
rm -f "$PREVIEW_SNAPSHOT"

# ---------------------------------------------------------------------------
step "6/8  Clerk webhook -> Convex prod"
# The CLI caches instance ids at link time; refresh so `--instance prod` resolves.
clerk link --app "$CLERK_APP_ID" --mode agent >/dev/null 2>&1 || true
clerk api /webhooks/svix -X POST --yes --instance prod --mode agent -d '{}' >/dev/null 2>&1 || true
portal=$( (clerk api /webhooks/svix_url -X POST --yes --instance prod --mode agent -d '{}' 2>/dev/null || true) | json_of | jq_py 'print(d.get("svix_url") or d.get("link") or d.get("url") or d.get("error"))' 2>/dev/null || echo "unavailable")
echo "  Open this Svix portal and add an endpoint:"
echo "    URL:    ${CONVEX_PROD_SITE}/clerk-webhook"
echo "    Events: user.created, user.updated, user.deleted"
echo "    Portal: ${portal}"
echo "  Then copy its signing secret and run:"
echo "    bunx convex env set --prod CLERK_WEBHOOK_SECRET whsec_..."

# ---------------------------------------------------------------------------
step "7/8  Redeploy production (env vars are baked into the web bundle)"
latest=$(vercel ls --prod 2>/dev/null | grep -oE 'https://scaly-[a-z0-9]+-[a-z0-9-]+\.vercel\.app' | head -1)
if [ -n "$latest" ]; then
  vercel redeploy "$latest" --target production
else
  echo "  Could not find the latest production deployment; run: vercel --prod"
fi

# ---------------------------------------------------------------------------
step "8/8  Verify"
echo "  Convex prod functions:"; bunx convex function-spec --prod 2>/dev/null | jq_py 'print("   ", len(d["functions"]), "functions at", d["url"])'
echo "  Clerk deploy status:";  (clerk deploy status --mode agent 2>/dev/null || true) | json_of | jq_py 'print("   ", d.get("state"), "| domain", d.get("domain"), "| dns", (d.get("domainStatus") or {}).get("dns", {}).get("status") if isinstance(d.get("domainStatus"), dict) else d.get("domainStatus"))'
cat <<EOF

Manual checks:
  1. https://www.scaly.site -> sign up with a fresh account (console should show no
     "development keys" warning), save Settings, create an invoice.
  2. https://dashboard.convex.dev/d/outgoing-tiger-142 -> rows appear in users/invoices.
  3. Social login providers, if any, need production OAuth credentials in the Clerk
     dashboard; Clerk's shared dev credentials do not work on production instances.
EOF
