# Contributing

Thanks for taking a look at NPMplus Edge Lens.

## Local setup

```bash
npm install
npm run dev
```

Point `NPMPLUS_LOG_DIR` at a directory containing real `access.log` / `error.log` files, or mount the MS-01 NPMplus log path.

## Checks before opening a PR

```bash
npm run typecheck
npm run build
```

Please keep changes focused. Document any new environment variable in the README.

## Good first issues

- Merge rotated `access.log` files
- Per-proxy-host deny rules
- Error-log timezone configuration
- Additional access-log columns
- Optional dashboard authentication

## Style

- TypeScript, strict mode.
- NPMplus log parsing lives in `lib/npmplus.ts`; route handlers stay thin.
- UI is plain CSS in `app/globals.css`; no UI framework.
- No secrets in source. Use `.env.local`.

## License

By contributing, you agree that your contributions are licensed under the MIT License.
