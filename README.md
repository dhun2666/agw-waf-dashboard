# Proxy Lens — Azure AGW / WAF + NPMplus

[![CI](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4de3c1.svg)](LICENSE)

An open-source observability dashboard with two data sources:

1. **Azure Application Gateway + WAF** — platform metrics, Log Analytics access/WAF logs, and WAF custom block rules.
2. **NPMplus** — Nginx Proxy Manager Plus access/error logs on MS-01, parsed into the same request/status/latency shape as an Application Gateway access log, with a global IP deny action.

It is not affiliated with Microsoft or NPMplus.

| Azure AGW / WAF | NPMplus on MS-01 |
| --- | --- |
| ![Azure dashboard](docs/screenshot.png) | ![NPMplus dashboard](docs/npmplus.png) |

## What it shows

### NPMplus

- Access log table: time, host, client IP, method, URI, status, request time, bytes.
- Error log table: time, level, client, server, message.
- Metrics derived from the access log: request count, 5xx rate, average request time, active hosts, bytes sent.
- Request-volume chart, status mix (2xx/3xx/4xx/5xx), top hosts and top URIs.
- IP/CIDR deny rules written to `server_proxy.conf` (global to all NPMplus proxy hosts), with optional automatic Nginx reload.

### Azure Application Gateway / WAF

- Application Gateway metrics from Azure Monitor: requests, failed requests, total time, healthy/unhealthy hosts, bytes, connections.
- WAF metrics: total requests, blocked requests, managed-rule matches and custom-rule matches.
- Access logs from Log Analytics: client IP, method, URI, status, latency, backend.
- WAF logs: client IP, URI, rule ID, action, message, details, policy.
- WAF custom rules: IP/CIDR, URI or header match; list and delete dashboard-created rules.

## Stack

- Next.js 15 App Router + React 19 + TypeScript
- Azure SDK for JavaScript:
  - `@azure/monitor-query-metrics` for platform metrics
  - `@azure/monitor-query-logs` for Log Analytics
  - `@azure/arm-network` for WAF policy custom rules
  - `@azure/identity` for `DefaultAzureCredential` / service principal auth
- No UI framework or chart dependency; charts are hand-built SVG.
- NPMplus source reads local log files; no NPMplus API token required.

## Quick start

```bash
git clone https://github.com/dhun2666/agw-waf-dashboard.git
cd agw-waf-dashboard
npm install
cp .env.example .env.local
npm run dev
```

- With `NPMPLUS_LOG_DIR` set, `/` redirects to `/npmplus`.
- With Azure identifiers set, `/azure` shows the Azure dashboard.
- With neither configured, the Azure dashboard runs in **demo mode**.

## NPMplus setup (MS-01)

The NPMplus container on MS-01 writes:

- `/data/nginx/logs/access.log`
- `/data/nginx/logs/error.log`
- custom includes under `/data/custom_nginx/` (including `server_proxy.conf`)

Set in `.env.local`:

```bash
NPMPLUS_LOG_DIR=/data/nginx/logs
NPMPLUS_BLOCK_FILE=/data/custom_nginx/server_proxy.conf
NPMPLUS_RELOAD_COMMAND=docker exec NPMplus nginx -s reload
AGW_DASHBOARD_TIMEZONE=Asia/Seoul
```

For Docker on MS-01, use the provided compose file:

```bash
docker compose -f docker-compose.npmplus.yml up --build -d
```

It mounts the NPMplus logs read-only and `custom_nginx` read-write, and exposes the dashboard on `:3020`.

The block file default is `server_proxy.conf` because NPMplus includes it inside **every** proxy-host server block. A `deny 203.0.113.42;` line there is a **global IP deny** across all NPMplus proxy hosts. The dashboard writes/removes only lines matching `deny <address>;` and leaves the rest of the file untouched.

If `NPMPLUS_RELOAD_COMMAND` is not set, rules are written but you must reload NPMplus yourself:

```bash
docker exec NPMplus nginx -t
docker exec NPMplus nginx -s reload
```

> NPMplus `error.log` is parsed as **Asia/Seoul** local time (`+09:00`) by default. Access log timestamps carry their own offset and are parsed exactly.

## Azure configuration

Create `.env.local` from `.env.example` and fill in:

| Variable | Purpose |
| --- | --- |
| `AZURE_SUBSCRIPTION_ID` | Subscription containing the Application Gateway |
| `AZURE_RESOURCE_GROUP` | Resource group of the Application Gateway |
| `AZURE_APP_GATEWAY_NAME` | Application Gateway name |
| `AZURE_METRICS_ENDPOINT` | Regional metrics endpoint, e.g. `https://koreacentral.metrics.monitor.azure.com` |
| `AZURE_METRICS_NAMESPACE` | `Microsoft.Network/applicationGateways` (default) |
| `AZURE_WAF_POLICY_NAME` | WAF policy attached to the gateway |
| `AZURE_WAF_POLICY_RESOURCE_GROUP` | Resource group of the WAF policy (defaults to the gateway RG) |
| `AZURE_LOG_ANALYTICS_WORKSPACE_ID` | Workspace receiving gateway diagnostics |
| `AZURE_LOG_SCHEMA` | `resource` for `AGWAccessLogs`/`AGWFirewallLogs`, `classic` for `AzureDiagnostics` |
| `AZURE_ACCESS_LOG_TABLE` | Default `AGWAccessLogs` |
| `AZURE_WAF_LOG_TABLE` | Default `AGWFirewallLogs` |
| `AZURE_TENANT_ID` / `AZURE_CLIENT_ID` / `AZURE_CLIENT_SECRET` | Optional service principal; omit to use `DefaultAzureCredential` |
| `AZURE_DEMO_MODE` | `1` forces demo mode |
| `AGW_DASHBOARD_TIMEZONE` | Display timezone, e.g. `Asia/Seoul` |
| `AGW_DASHBOARD_TITLE` | Header title |

### Metrics endpoint

The metrics client uses the **regional** Azure Monitor metrics endpoint. It must match the Application Gateway region:

- Korea Central: `https://koreacentral.metrics.monitor.azure.com`
- East US: `https://eastus.metrics.monitor.azure.com`
- West Europe: `https://westeurope.metrics.monitor.azure.com`

See the [regional endpoint list](https://learn.microsoft.com/azure/azure-monitor/essentials/metrics-custom-overview#supported-regions) if your gateway is elsewhere.

### Azure logs

Enable diagnostic settings on the Application Gateway and send:

- `ApplicationGatewayAccessLog`
- `ApplicationGatewayFirewallLog`

to a Log Analytics workspace. Resource-specific tables (`AGWAccessLogs`, `AGWFirewallLogs`) are preferred; the dashboard also supports the classic `AzureDiagnostics` schema with `AZURE_LOG_SCHEMA=classic`.

### Azure authentication

`DefaultAzureCredential` works with:

- Azure CLI (`az login`)
- Managed identity / workload identity
- Environment variables (`AZURE_TENANT_ID`, `AZURE_CLIENT_ID`, `AZURE_CLIENT_SECRET`)

For a service principal, grant:

- **Monitoring Reader** on the subscription (metrics)
- **Log Analytics Reader** on the workspace (logs)
- **Network Contributor** on the WAF policy resource group (custom rules)

Custom blocks write to the WAF policy, so use a principal with `Microsoft.Network/applicationGatewayWebApplicationFirewallPolicies/write`. The dashboard never edits managed rules; it only appends/removes rules prefixed `AGWDashBlock-`.

## Custom block rules

### NPMplus

The **Block an IP** panel writes `deny <IP/CIDR>;` to `server_proxy.conf` and optionally runs `NPMPLUS_RELOAD_COMMAND`. This is a global deny across all proxy hosts. Remove it from the same panel; the API removes only matching `deny` lines.

### Azure WAF

From the **Block requests** panel:

1. Choose **IP / CIDR**, **Request URI** or **Header**.
2. Enter the match value.
3. Optionally set a priority (1–100); otherwise the dashboard picks the lowest free priority.
4. Apply.

The API maps to a WAF custom rule:

```json
{
  "name": "AGWDashBlock-1796004706124",
  "priority": 1,
  "state": "Enabled",
  "ruleType": "MatchRule",
  "matchConditions": [
    {
      "matchVariables": [{ "variableName": "RemoteAddr" }],
      "operator": "IPMatch",
      "matchValues": ["203.0.113.99"],
      "transforms": []
    }
  ],
  "action": "Block"
}
```

Rules are written with `createOrUpdate` on the WAF policy. If the policy is in **Detection** mode, the UI warns that the rule logs matches but does not enforce them. Only rules with the `AGWDashBlock-` prefix can be deleted from the dashboard.

## API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/status` | Demo/live status, configured resource names, missing env vars, NPMplus source paths |
| `GET` | `/api/metrics?range=1h` | Azure metrics and KPIs; ranges `15m`, `1h`, `6h`, `24h` |
| `GET` | `/api/logs?type=access\|waf&range=1h` | Azure access or WAF log rows |
| `GET` | `/api/rules` | Azure WAF custom rules and policy mode |
| `POST` | `/api/block` | Create an Azure WAF block rule |
| `DELETE` | `/api/block?name=AGWDashBlock-…` | Delete a dashboard-created Azure rule |
| `GET` | `/api/npmplus/metrics?range=1h` | Metrics derived from NPMplus access.log |
| `GET` | `/api/npmplus/logs?type=access\|error&range=1h` | NPMplus access or error log rows |
| `GET` | `/api/npmplus/rules` | NPMplus deny rules from the block file |
| `POST` | `/api/npmplus/block` | Add `deny <address>;` |
| `DELETE` | `/api/npmplus/block?address=…` | Remove a deny line |

Examples:

```bash
curl -s http://localhost:3000/api/npmplus/metrics?range=1h | jq '.kpis'
curl -s -X POST http://localhost:3000/api/npmplus/block \
  -H 'Content-Type: application/json' \
  -d '{"address":"203.0.113.99"}'

curl -s http://localhost:3000/api/metrics?range=1h | jq '.kpis'
curl -s -X POST http://localhost:3000/api/block \
  -H 'Content-Type: application/json' \
  -d '{"matchType":"ip","value":"203.0.113.99","note":"scanner"}'
```

## Deployment

### Node

```bash
npm run build
npm start
```

### Docker — NPMplus on MS-01

```bash
docker compose -f docker-compose.npmplus.yml up --build -d
```

### Docker — Azure dashboard

```bash
docker build -t agw-waf-dashboard .
docker run --rm -p 3000:3000 --env-file .env.local agw-waf-dashboard
```

or:

```bash
docker compose up --build
```

## Security notes

- The Azure API can mutate a WAF policy; the NPMplus API can write an Nginx deny file and trigger a reload. **Put the dashboard behind SSO, a reverse proxy, or a private network** before exposing it.
- Do not expose `/api/block` or `/api/npmplus/block` to the public internet without authentication.
- Use a least-privilege Azure service principal; avoid subscription Owner.
- The NPMplus Docker compose mounts `/var/run/docker.sock` so the reload command can run. Drop the socket and set `NPMPLUS_RELOAD_COMMAND` to a host-side command if you prefer.
- Azure demo mode is read-only in Azure terms; rules are stored in memory only.

## Limitations

- NPMplus metrics are derived from the current `access.log`; rotated files are not merged yet.
- NPMplus `error.log` timestamps are parsed as `+09:00`; adjust `parseErrorTime` if the container TZ changes.
- The NPMplus block is global (`server_proxy.conf`), not per proxy host.
- NPMplus log reads are bounded to the latest 200 rows in the UI; the metrics use the whole selected window from the current file.
- Azure is designed for Application Gateway WAF v2 metrics (`Azwaf*`). WAF v1 metrics are not mapped.
- The Azure metrics endpoint must be the gateway's region.
- The Azure dashboard reads a single Application Gateway and a single WAF policy per instance.
- Log Analytics ingestion delay means the newest rows can lag a few minutes.
- Azure custom rules are match rules only; rate-limit rules are not exposed in the UI.
- No built-in auth; use a reverse proxy/SSO for production.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

The Azure view runs in demo mode when core Azure identifiers are missing. The NPMplus view requires a readable access log path.

## Contributing

Issues and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
