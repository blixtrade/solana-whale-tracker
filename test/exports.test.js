import test from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import * as api from "../index.js";

test("programmatic entrypoint exports public API", () => {
  assert.ok("findPools" in api, "missing export findPools");
  assert.ok("trendingPools" in api, "missing export trendingPools");
  assert.ok("loadTrades" in api, "missing export loadTrades");
  assert.ok("summarize" in api, "missing export summarize");
  assert.ok("watchSeconds" in api, "missing export watchSeconds");
});
