#!/usr/bin/env bash
set -euo pipefail
# Run after docker compose up --build --wait. No external credentials required.
docker compose exec -T frontend node --input-type=module <<'JS'
import assert from "node:assert/strict";
assert.notEqual(process.getuid(), 0, "Frontend must run as non-root");
const base = "http://127.0.0.1:3000";
for (const path of ["/healthz", "/readyz", "/demo"]) {
  const response = await fetch(base + path, { signal: AbortSignal.timeout(15000) });
  assert.equal(response.status, 200, path);
}
const privateResponse = await fetch(base + "/api/transactions");
assert.equal(privateResponse.status, 401, "Private API must remain authenticated");
const backend = await fetch(process.env.API_BASE_URL + "/healthz");
assert.equal(backend.status, 200);
assert.equal((await backend.json()).status, "ok");
console.log("Frontend, backend, service DNS, readiness and authentication guard passed");
JS
docker compose exec -T backend python -c 'import os, pathlib; assert os.getuid() != 0; p=pathlib.Path("data/.container-smoke"); p.write_text("ok"); assert p.read_text()=="ok"; p.unlink()'
