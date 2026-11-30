# Security

## Reporting

Please report a vulnerability privately to the maintainers rather than opening a public issue. Include the affected route, reproduction steps and impact.

## Deployment guidance

This dashboard can write an Nginx `deny` rule and trigger an Nginx reload through the Docker socket. Treat it as an administrative tool:

- Put it behind SSO, a reverse proxy, or a private network.
- Do not expose `/api/npmplus/block` publicly without authentication.
- Mount the NPMplus log directory read-only.
- Mount `custom_nginx` read-write only if you want the block panel to work.
- The optional `/var/run/docker.sock` mount lets the dashboard run `docker exec NPMplus nginx -s reload`; drop it if you prefer a host-side reload command.
- The deny file is global to all NPMplus proxy hosts.

## Secrets

Use `.env.local` or a secret manager. Do not commit credentials. The `.gitignore` excludes local `.env` files.
