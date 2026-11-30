# AGW / WAF Command Center

[![CI](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml/badge.svg)](https://github.com/dhun2666/agw-waf-dashboard/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-4de3c1.svg)](LICENSE)

An open-source dashboard for **Azure Application Gateway** and **Web Application Firewall** that puts metrics, logs and custom blocking rules in one place.

Built for Application Gateway **v2** and WAF **v2**. It is not affiliated with Microsoft.

![Dashboard preview](docs/screenshot.png)

## What it shows

- **Application Gateway metrics** from Azure Monitor: requests, failed requests, total time, healthy/unhealthy hosts, bytes, connections.
- **WAF metrics**: total requests, blocked requests, managed-rule matches and custom-rule matches.
- **Access logs** from Log Analytics: client IP, method, URI, status, latency, backend.
- **WAF logs**: client IP, URI, rule ID, action, message, details, policy.
- **Custom block rules**: create an IP/CIDR, URI or header match rule in the WAF policy from the UI; list and delete dashboard-created rules.
- **Demo mode**: deterministic sample data so the dashboard runs before Azure credentials are configured.

## Stack

- Next.js 15 App Router + React 19 + TypeScript
- Azure SDK for JavaScript:
  - `@azure/monitor-query-metrics` for platform metrics
  - `@azure/monitor-query-logs` for Log Analytics
  - `@azure/arm-network` for WAF policy custom rules
  - `@azure/identity` for `DefaultAzureCredential` / service principal auth
- No UI framework or chart dependency; the charts are hand-built SVG.

## Quick start

```bash
git clone https://github.com/dhun2666/agw-waf-dashboard.git
cd agw-waf-dashboard
npm install
cp .env.example .env.local
npm run dev
```

Open <http://localhost:3000>. With no Azure identifiers set, it starts in **demo mode**.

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

### Logs

Enable diagnostic settings on the Application Gateway and send:

- `ApplicationGatewayAccessLog`
- `ApplicationGatewayFirewallLog`

to a Log Analytics workspace. Resource-specific tables (`AGWAccessLogs`, `AGWFirewallLogs`) are preferred; the dashboard also supports the classic `AzureDiagnostics` schema with `AZURE_LOG_SCHEMA=classic`.

### Authentication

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

### API

| Method | Path | Description |
| --- | --- | --- |
| `GET` | `/api/status` | Demo/live status, configured resource names, missing env vars |
| `GET` | `/api/metrics?range=1h` | Metrics and KPIs; ranges `15m`, `1h`, `6h`, `24h` |
| `GET` | `/api/logs?type=access\|waf&range=1h` | Latest access or WAF log rows |
| `GET` | `/api/rules` | Custom rules and policy mode |
| `POST` | `/api/block` | Create a block rule |
| `DELETE` | `/api/block?name=AGWDashBlock-…` | Delete a dashboard-created rule |

Example:

```bash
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

### Docker

```bash
docker build -t agw-waf-dashboard .
docker run --rm -p 3000:3000 --env-file .env.local agw-waf-dashboard
```

or:

```bash
docker compose up --build
```

## Security notes

- The API can mutate a WAF policy. **Put the dashboard behind SSO, a reverse proxy, or a private network** before exposing it.
- Do not expose `/api/block` to the public internet without authentication.
- Use a least-privilege service principal; avoid subscription Owner.
- Demo mode is read-only in Azure terms; rules are stored in memory only.
- Log and metric queries are read-only; the dashboard does not delete WAF policies or managed rules.

## Limitations

- Designed for Application Gateway WAF v2 metrics (`Azwaf*`). WAF v1 metrics are not mapped.
- The metrics endpoint must be the gateway's region.
- The dashboard reads a single Application Gateway and a single WAF policy per instance.
- Log Analytics ingestion delay means the newest rows can lag a few minutes.
- Custom rules are match rules only; rate-limit rules are not exposed in the UI.
- No built-in auth; use a reverse proxy/SSO for production.

## Development

```bash
npm install
npm run dev
npm run typecheck
npm run build
```

The app runs in demo mode when core Azure identifiers are missing, so UI work does not require Azure.

## Contributing

Issues and PRs are welcome. See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

MIT — see [LICENSE](LICENSE).
