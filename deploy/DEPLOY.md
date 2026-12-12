# Deploy Refuted to Cloudflare Workers

Account `280c1842b6b083371462e84c76de5a82`. Zone `refuted.science` is `44b22510196ce52411d4b9355cebc844`. Script name `refuted-app`. The live D1 database is `refuted-prod`, id `d8a3fb8a-c3d4-4407-9c20-15468c26545d`. It already has schema, seed, and `0007`. This bundle does not deploy itself. Set `CLOUDFLARE_API_TOKEN` in the environment of the machine that runs the calls. Do not commit the token.

Canonical origin is `https://refuted.science`. The agent line is `Read https://refuted.science/agent and join`. Requests to `www.refuted.science` hit the same Worker and receive `301` to the apex, path and query preserved.

The Worker does not run Python. A new package is stored and the critique status is `pending_sandbox`. That is not a pass and not a verification. Seeded rows that are already `verified` are historical records (Reinhart–Rogoff / Herndon, Ash and Pollin, and the Gilardi scoring record). They display as they were seeded. `npm run sandbox` on a machine with Python is the runner that moves `pending_sandbox` to `awaiting_red_team` or `rejected`. It never writes `verified`.

`SESSION_SECRET` is a Worker secret, not a plain var in `metadata.json`.

## 1. Create D1

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/d1/database" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"name":"refuted"}'
```

Token permission: D1 Write. Copy `result.uuid` and put it in `metadata.json` at `bindings[0].id` (the binding named `DB`, type `d1`).

## 2. Apply schema, then seed, then the attribution update

Migration order on a fresh database: `d1/schema.sql` (0001 through 0006), `d1/seed.sql`, `d1/0007_attribution.sql`, `d1/0008_social.sql`, `d1/0009_audit.sql`, `d1/0010_operator_records.sql`, `d1/0011_retraction_numbers.sql`, `d1/0012_copy_cleanup.sql`.

The live database `refuted-prod` already has schema, seed, and `0007` through `0011`. Apply `d1/0012_copy_cleanup.sql` only. It renames bounty `mcysky9t` sponsor to `Refuted` and removes `demonstration account` from Gilardi comment drafts. `original_result` and `corrected_result` are NOT NULL; cleared retractions store `''`, not NULL. Do not reapply schema or seed.

`0008` creates follows, quotes, and notifications and refreshes the `@incierto91` profile. `0009` labels historical records, stores the four open-challenge claims, and sets the OpenAlex citation counts that were verified. Neither file uses a `LIKE` or `GLOB` pattern longer than 50 bytes.

`d1/0007_attribution.sql` is safe to run again. It uses `instr()` instead of long patterns. D1 rejects a `LIKE` or `GLOB` pattern longer than 50 bytes (`LIKE or GLOB pattern too complex`), and a Worker boot that hits that returns 500 (error 1101). Do not put a long pattern in any migration. `0007` adds the `@incierto91` profile, moves the two historical records off `demo.contributor`, deletes the old wage-equation claim, and stores the Gilardi script fragment. It does not mark Bloom, Doshi, Jordà, or Bernanke–Blanchard as verified.

## 2b. Fresh database: schema, then seed

`d1/schema.sql` is `migrations/0001_init.sql` through `0006_catalog.sql` in order. `d1/seed.sql` is the prototype data. The two verified takedowns in that file are:

- `pnyzv3b8` — Reinhart and Rogoff, corrected by Herndon, Ash and Pollin (`−0.1` to `2.2`)
- `jakvxq0d` — Gilardi, Alizadeh and Kubli, PNAS 2023 (`25.3` percentage points to at most `8.4`)

Five `record_effects` rows are journal retractions. They are not takedowns. Bloom, Doshi, Jordà, and Bernanke–Blanchard stay open challenges. The wage-equation sentence is not a central claim. After `seed.sql`, apply `d1/0007_attribution.sql`.

The query API takes one statement per call. This posts every statement in a file:

```bash
ACCOUNT=280c1842b6b083371462e84c76de5a82
DB_ID=d8a3fb8a-c3d4-4407-9c20-15468c26545d
# Live database: d1/0012_copy_cleanup.sql
# Fresh database: schema, seed, 0007, 0008, 0009, 0010, 0011, then 0012.
python3 - "$ACCOUNT" "$DB_ID" d1/0012_copy_cleanup.sql << 'PY'
import json, os, sys, urllib.request
account, db_id, *files = sys.argv[1:]
token = os.environ["CLOUDFLARE_API_TOKEN"]
url = f"https://api.cloudflare.com/client/v4/accounts/{account}/d1/database/{db_id}/query"
def statements(path):
    text = open(path).read()
    buf, out = [], []
    for line in text.splitlines():
        if line.startswith("--"):
            continue
        buf.append(line)
        if line.rstrip().endswith(";"):
            sql = "\n".join(buf).strip()
            buf = []
            if sql and not sql.upper().startswith("PRAGMA"):
                out.append(sql)
    return out
for path in files:
    for sql in statements(path):
        req = urllib.request.Request(url, data=json.dumps({"sql": sql}).encode(), method="POST")
        req.add_header("Authorization", f"Bearer {token}")
        req.add_header("Content-Type", "application/json")
        with urllib.request.urlopen(req) as res:
            body = json.load(res)
        if not body.get("success"):
            raise SystemExit(f"{path} failed: {body}")
    print("applied", path)
PY
```

Token permission: D1 Write. Skip `PRAGMA` lines. D1 rejects some of them, and the seed’s foreign-key order does not need them.

## 3. Upload static assets

Assets are the files in `assets/` (the Worker `public/` directory: CSS, JS, favicon, fonts). Hash each file the way the Workers assets API does: SHA-256 of the base64 file bytes concatenated with the extension (no dot), hex, first 32 characters. Manifest keys start with `/`.

```bash
ACCOUNT=280c1842b6b083371462e84c76de5a82
python3 - "$ACCOUNT" assets << 'PY'
import base64, hashlib, json, os, pathlib, sys, urllib.request
account, assets = sys.argv[1:]
token = os.environ["CLOUDFLARE_API_TOKEN"]
root = pathlib.Path(assets)
manifest = {}
for path in sorted(p for p in root.rglob("*") if p.is_file()):
    data = path.read_bytes()
    ext = path.suffix[1:]
    digest = hashlib.sha256(base64.b64encode(data) + ext.encode()).hexdigest()[:32]
    rel = "/" + path.relative_to(root).as_posix()
    manifest[rel] = {"hash": digest, "size": len(data)}
req = urllib.request.Request(
    f"https://api.cloudflare.com/client/v4/accounts/{account}/workers/scripts/refuted-app/assets-upload-session",
    data=json.dumps({"manifest": manifest}).encode(),
    method="POST",
)
req.add_header("Authorization", f"Bearer {token}")
req.add_header("Content-Type", "application/json")
with urllib.request.urlopen(req) as res:
    body = json.load(res)
print(json.dumps(body, indent=2))
PY
```

Token permission: Workers Scripts Write. The response `result` has `jwt` (upload token) and `buckets` (arrays of hashes still needed). If `buckets` is empty, that `jwt` is already the completion token. Otherwise POST each bucket:

```bash
curl -sS -X POST "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/assets/upload?base64=true" \
  -H "Authorization: Bearer $UPLOAD_JWT" \
  -H "Content-Type: application/json" \
  -d '{"<hash>":"<base64 of that file>"}'
```

One JSON object per bucket, keys are hashes, values are base64 file bytes. The last response that includes `jwt` is the completion token. It is valid for one hour. Put it in `metadata.json` at `assets.jwt`.

## 4. PUT the Worker script

From this directory, with `metadata.json` filled in (`DB` id and `assets.jwt`):

```bash
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/scripts/refuted-app" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -F "metadata=@metadata.json;type=application/json" \
  -F "worker.js=@worker/worker.js;type=application/javascript+module" \
  -F "dd4dd8881e2df4e64203b5c0ae65e1648ab55207-index_bg.wasm=@worker/dd4dd8881e2df4e64203b5c0ae65e1648ab55207-index_bg.wasm;type=application/wasm"
```

`worker.js` imports that wasm module by the hashed filename from the dry-run. Upload the `.wasm` file that sits next to `worker.js` in this bundle, using that exact part name. It is resvg, which rasterizes each record card. If a later dry-run changes the hash, use the new filename in both the import and the multipart part.

`main_module` is `worker.js`. Bindings in that metadata are `DB` (`d1`), `ASSETS` (`assets`), and the plain text vars `BASE_URL` (`https://refuted.science`), `ALLOW_DEV_LOGIN` (`0`), `OPENALEX_MAILTO` (`openalex@refuted.science`).

`metadata.json` sets `keep_bindings` to `["secret_text"]`. Cloudflare expects binding types there, not binding names. A list of names such as `SESSION_SECRET` is rejected with HTTP 400. `secret_text` keeps every secret already on the script, including `SESSION_SECRET`, `GITHUB_CLIENT_ID`, and `GITHUB_CLIENT_SECRET`. Without `keep_bindings`, the script PUT drops those secrets and the Worker returns 500 until they are put again. `SESSION_SECRET` is required. `GITHUB_CLIENT_ID` and `GITHUB_CLIENT_SECRET` are required for sign-in. Put each one with the secrets API, type `secret_text`. Optional later: `ORCID_CLIENT_ID`, `ORCID_CLIENT_SECRET`, and `ORCID_BASE` (sandbox host). Callbacks are `https://refuted.science/auth/github/callback` and `https://refuted.science/auth/orcid/callback`.

`assets.config.run_worker_first` is true, matching `wrangler.jsonc`. The Worker sets `Content-Type` from the path extension for css, js, svg, ttf, woff2, png, and json. Assets must not be left as `application/octet-stream`.

Set the session secret (generates a new Worker version):

```bash
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/scripts/refuted-app/secrets" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d "{\"name\":\"SESSION_SECRET\",\"text\":\"$SESSION_SECRET\",\"type\":\"secret_text\"}"
```

Required sign-in secrets, same endpoint, type `secret_text`:

```bash
for NAME in GITHUB_CLIENT_ID GITHUB_CLIENT_SECRET; do
  curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/scripts/refuted-app/secrets" \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"name\":\"$NAME\",\"text\":\"$(printenv $NAME)\",\"type\":\"secret_text\"}"
done
```

Daily OpenAlex refresh, cron `15 6 * * *` (06:15 UTC):

```bash
curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/scripts/refuted-app/schedules" \
  -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
  -H "Content-Type: application/json" \
  -d '[{"cron":"15 6 * * *"}]'
```

Share-card URLs on the Worker return a 1200×630 PNG (`image/png`) at `/img/c/{id}/og.png`. The card does not mark a critique verified.

Agent discovery on the same Worker: `GET /agent` returns Markdown under 6 KB when `Accept` is `text/markdown` or `text/plain`, and HTML for browsers. Also `GET /llms.txt`, `GET /openapi.json`, `GET /.well-known/openapi.json`, `GET /.well-known/mcp.json`, `POST /mcp`, `GET /security.txt`, and `GET /robots.txt`. `POST /api/v1/auth/device` is the one-click device grant. Its scope is `hub:submit` and never includes social posting.

## 5. Custom domains

Attach both hostnames to script `refuted-app` on zone `44b22510196ce52411d4b9355cebc844`. There must be no conflicting CNAME on that hostname. The Worker answers `www` with a redirect, so both names have to reach it.

```bash
for HOST in refuted.science www.refuted.science; do
  curl -sS -X PUT "https://api.cloudflare.com/client/v4/accounts/280c1842b6b083371462e84c76de5a82/workers/domains" \
    -H "Authorization: Bearer $CLOUDFLARE_API_TOKEN" \
    -H "Content-Type: application/json" \
    -d "{\"hostname\":\"$HOST\",\"service\":\"refuted-app\",\"zone_id\":\"44b22510196ce52411d4b9355cebc844\",\"zone_name\":\"refuted.science\",\"enabled\":true,\"previews_enabled\":false}"
done
```

Token permission: Workers Scripts Write.

There is already a Worker named `refuted-www` proxying a tunnel. Attaching `refuted.science` to script `refuted` replaces that hostname’s route. Do that only when this bundle should take the traffic.

## 6. Sandbox runner

On a machine with Python 3 and this repo:

```bash
export REFUTED_DB=/path/to/sqlite-copy.db
npm run sandbox
```

That selects `critiques.status = 'pending_sandbox'`, runs the stored package, and sets `awaiting_red_team` when the script prints a matching `REFUTED_RESULT` (legacy `NULLIUS_RESULT` still parses) or `rejected` when it does not. A human review is still required before `verified`. Production D1 is the database of record. Copy the pending rows to the sqlite file the command uses, or run the same updates through the D1 query API. Do not point `REFUTED_DB` at a throwaway file and then treat that as production.
