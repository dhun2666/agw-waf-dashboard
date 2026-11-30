# Security

## Reporting

Please report a vulnerability privately to the maintainers rather than opening a public issue. Include the affected route, reproduction steps and impact.

## Deployment guidance

This dashboard can create and delete WAF custom rules through Azure Resource Manager. Treat it as an administrative tool:

- Put it behind SSO, a reverse proxy, or a private network.
- Use a least-privilege service principal:
  - Monitoring Reader on the subscription
  - Log Analytics Reader on the workspace
  - Network Contributor on the WAF policy resource group
- Do not expose `/api/block` publicly without authentication.
- Demo mode never writes to Azure; custom rules live in process memory.

## Secrets

Use `.env.local` or a secret manager. Do not commit client secrets. The `.gitignore` excludes `.env*` local files.
