// Removed: apps/api/src/index.ts is the entry point (run via tsx / compiled to dist).
// Repo has no "type": "module", so an ESM .js twin of index.ts is parsed as CJS by vitest
// and breaks suites. index.ts mounts lxpayRoutes and documents API_INDEX.apis.lxpay.
