const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../Modules/OpenRouterUsage.js"), "utf8");
const workspace = "00000000-0000-4000-8000-000000000000";

function device() {
  const state = { OpenRouterPanelV1_auth: "mock", OpenRouterPanelV1_workspace: workspace };
  const notes = [];
  function run(amount, balance, { day = 16, fail = "", cron = false } = {}) {
    const timestamp = Date.parse("2030-12-" + day + "T00:01:00+08:00");
    let panel,
      done = 0,
      calls = 0;
    function request(opt, cb) {
      calls++;
      assert.equal(opt["auto-redirect"], false);
      assert.equal(opt.headers.Authorization, "Bearer mock");
      let result, field;
      if (opt.body) {
        assert.equal(opt.url, "https://openrouter.ai/api/v1/analytics/query");
        const b = JSON.parse(opt.body);
        assert.deepEqual(b.filters, [{ field: "workspace", operator: "eq", value: workspace }]);
        field = b.dimensions.length
          ? "keys"
          : b.time_range.start.startsWith("2030-11-30")
            ? "month"
            : "today";
        if (field === "today")
          assert.equal(b.time_range.start, "2030-12-" + (day - 1) + "T16:00:00.000Z");
        else assert.equal(b.time_range.start, "2030-11-30T16:00:00.000Z");
        result = {
          metadata: { truncated: false },
          data: [
            {
              api_key_id: "Demo",
              total_usage: amount,
              request_count: 12,
              tokens_total: 55,
              cache_hit_rate: 0.2,
            },
          ],
        };
      } else {
        assert.equal(opt.url, "https://openrouter.ai/api/v1/credits");
        field = "balance";
        result = { total_usage: 100 - balance, total_credits: 100 };
      }
      cb(
        null,
        { status: fail === "all" || fail === field ? 403 : 200 },
        JSON.stringify({ data: result }),
      );
    }
    vm.runInNewContext(source, {
      Date: class extends Date {
        static now() {
          return timestamp;
        }
      },
      $script: { type: cron ? "cron" : "generic" },
      $notification: { post: (t, s, m) => notes.push(m) },
      $persistentStore: {
        read: (k) => state[k],
        write: (v, k) => {
          state[k] = v;
          return true;
        },
      },
      $httpClient: { get: request, post: request },
      $done: (p) => {
        panel = p;
        done++;
      },
    });
    assert.equal(done, 1);
    assert.equal(calls, state.OpenRouterPanelV1_auth && state.OpenRouterPanelV1_workspace ? 4 : 0);
    return panel;
  }
  return { run, state, notes };
}
test("missing local settings make no requests", () => {
  const { run, state } = device();
  delete state.OpenRouterPanelV1_auth;
  assert.match(run(0, 0).content, /密钥/);
  delete state.OpenRouterPanelV1_workspace;
  assert.match(run(0, 0).content, /工作区/);
});
test("display balance, spend, per-key usage and cache hits", () => {
  const { run } = device();
  const panel = run(12.34, 56.78);
  assert.match(panel.title, /\$56\.78/);
  assert.match(panel.content, /今日 \$12\.34.*本月 \$12\.34/);
  assert.match(panel.content, /Demo +\$12\.34/);
  assert.match(panel.content, /20\.0%/);
});
test("daily thresholds deduplicate and reset at midnight UTC+8", () => {
  const { run, notes } = device();
  run(19, 20);
  assert.equal(notes.length, 0);
  run(20, 20);
  run(32, 20);
  assert.equal(notes.length, 1);
  run(50, 20);
  run(50, 20, { cron: true });
  assert.equal(notes.length, 2);
  run(110, 19);
  run(110, 18);
  assert.equal(notes.length, 3);
  assert.match(notes[2], /100.*\n.*19.00/);
  run(120, 25);
  run(120, 10);
  assert.equal(notes.length, 4);
  run(21, 70, { day: 17 });
  assert.equal(notes.length, 5);
});
test("partial errors preserve same-day cache and never create false balance alerts", () => {
  const { run, notes } = device();
  run(12, 40);
  const stale = run(0, 0, { fail: "all" });
  assert.match(stale.content, /缓存/);
  assert.match(stale.content, /今日 \$12\.00/);
  assert.doesNotMatch(run(0, 55, { day: 17, fail: "today" }).content, /今日 \$12/);
  run(12, 0, { day: 17, fail: "balance" });
  assert.equal(notes.length, 0);
  run(12, 70, { day: 17, fail: "all", cron: true });
  run(12, 70, { day: 17, fail: "all", cron: true });
  assert.equal(notes.length, 1);
});
