# NPMplus Edge Lens

[![CI](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4de3c1.svg)](LICENSE)

An open-source observability dashboard for **NPMplus** (Nginx Proxy Manager Plus) on MS-01. It parses the NPMplus nginx access/error logs into request, status, latency and host metrics, and provides a global IP deny action.

![NPMplus dashboard](docs/npmplus.png)

## What it shows

- Access log table: time, host, client IP, method, URI, status, request time, bytes.
- Error log table: time, level, client, server, message.
- Metrics derived from `access.log`: request count, 5xx rate, average request time, active hosts, bytes sent.
- Request-volume chart, status mix (2xx/3xx/4xx/5xx), top hosts and top URIs.
- **All logs** range across the current file and rotated files (`access.log.1`, `.2`, `.3`, optional `.gz`).
- Server-side filters: status class, host, error level, and free-text search across all matching rows.
- Sortable log columns, page size 100/500/1,000/2,000, previous/next pagination, and CSV export of the current page.
- Click a host or top-host row to filter; click a client IP to prefill the global block panel.
- IP/CIDR deny rules written to `server_proxy.conf` (global to all NPMplus proxy hosts), with optional automatic Nginx reload.

No external API token required.

## Stack

- Next.js 15 App Router + React 19 + TypeScript
- NPMplus source reads local log files
- No UI framework or chart dependency; charts are hand-built SVG

## Quick start

```bash
git clone https://github.com/dhun2666/agw-waf-dashboard.git
cd agw-waf-dashboard
npm install
cp .env.example .env.local
npm run dev
```

Set `NPMPLUS_LOG_DIR` to a directory containing `access.log` and `error.log`.

## NPMplus setup (MS-01)

The NPMplus container on MS-01 writes:

- `/data/nginx/logs/access.log`
- `/data/nginx/logs/error.log`
- `/data/nginx/logs/access.log.1` … `.3`, and `error.log.1` … `.3` (rotated files)
- custom includes under `/data/custom_nginx/` (including `server_proxy.conf`)

Set in `.env.local`:

```bash
NPMPLUS_LOG_DIR=/data/nginx/logs
NPMPLUS_BLOCK_FILE=/data/custom_nginx/server_proxy.conf
NPMPLUS_RELOAD_COMMAND=docker exec NPMplus nginx -s reload
NPMPLUS_DASHBOARD_TIMEZONE=Asia/Seoul
```

For Docker on MS-01:

```bash
docker compose up --build -d
```

The compose file mounts the NPMplus logs read-only and `custom_nginx` read-write, and exposes the dashboard on `:3020`.

The block file default is `server_proxy.conf` because NPMplus includes it inside **every** proxy-host server block. A `deny 203.0.113.42;` line there is a **global IP deny** across all NPMplus proxy hosts. The dashboard writes/removes only lines matching `deny <address>;` and leaves the rest of the file untouched.

If `NPMPLUS_RELOAD_COMMAND` is not set, rules are written but you must reload NPMplus yourself:

```bash
docker exec NPMplus nginx -t
docker exec NPMplus nginx -s reload
```

> NPMplus `error.log` is parsed as **Asia/Seoul** local time (`+09:00`) by default. Access log timestamps carry their own offset and are parsed exactly.

## Custom block rules

The **Block an IP** panel writes `deny <IP/CIDR>;` to `server_proxy.conf` and optionally runs `NPMPLUS_RELOAD_COMMAND`. This is a global deny across all proxy hosts. Remove it from the same panel; the API removes only matching `deny` lines.

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/status` | NPMplus source paths and reload configuration |
| `GET` | `/api/npmplus/metrics?range=1h` | Metrics derived from NPMplus access.log; ranges `15m`, `1h`, `6h`, `24h`, `all` |
| `GET` | `/api/npmplus/logs?type=access\|error&range=1h&limit=500&offset=0&status=4xx&host=example.com&level=error&q=search` | NPMplus access or error log rows; `limit` max 2000; filters are optional |
| `GET` | `/api/npmplus/rules` | NPMplus deny rules from the block file |
| `POST` | `/api/npmplus/block` | Add `deny <address>;` |
| `DELETE` | `/api/npmplus/block?address=…` | Remove a deny line |

Examples:

```bash
curl -s http://localhost:3000/api/npmplus/metrics?range=1h | jq '.kpis'
curl -s -X POST http://localhost:3000/api/npmplus/block \
  -H 'Content-Type: application/json' \
  -d '{"address":"203.0.113.99"}'
```

## Deployment

### Node

```bash
npm run build
npm start
```

### Docker

```bash
docker compose up --build -d
```

or:

```bash
docker build -t npmplus-lens .
docker run --rm -p 3020:3000 --env-file .env.local npmplus-lens
```

## Security notes

- The NPMplus API can write an Nginx deny file and trigger a reload. **Put the dashboard behind SSO, a reverse proxy, or a private network** before exposing it.
- Do not expose `/api/npmplus/block` to the public internet without authentication.
- The Docker compose mounts `/var/run/docker.sock` so the reload command can run. Drop the socket and set `NPMPLUS_RELOAD_COMMAND` to a host-side command if you prefer.
- Mount the NPMplus log directory read-only.

## Limitations

- NPMplus metrics are derived from the current and rotated `access.log` files; retention is controlled by NPMplus logrotate (currently four daily files).
- NPMplus `error.log` timestamps are parsed as `+09:00`; adjust `parseErrorTime` if the container TZ changes.
- The NPMplus block is global (`server_proxy.conf`), not per proxy host.
- NPMplus log reads are paginated at 500 rows per page by default; use the page controls or the API `limit`/`offset` parameters (max 2,000 per request).
- No built-in auth; use a reverse proxy/SSO for production.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

## Contributing

Issues and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
