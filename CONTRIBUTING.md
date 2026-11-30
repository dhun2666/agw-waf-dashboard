# Contributing

Thanks for taking a look at AGW / WAF Command Center.

## Local setup

```bash
npm install
npm run dev
```

The dashboard runs in demo mode until Azure identifiers are present in `.env.local`.

## Checks before opening a PR

```bash
npm run typecheck
npm run build
```

Please keep changes focused. If you add an Azure call, document the exact RBAC permission it needs in the README.

## Good first issues

- WAF v1 metric mapping
- Additional access-log columns
- Per-listener / per-backend filters
- Rate-limit custom rules
- Optional dashboard authentication

## Style

- TypeScript, strict mode.
- Server-side Azure calls live in `lib/azure.ts`; route handlers stay thin.
- UI is plain CSS in `app/globals.css`; no UI framework.
- No secrets in source. Use `.env.local`.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
