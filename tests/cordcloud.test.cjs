// Run with node --test tests/cordcloud.test.cjs. No network or real Surge storage.
const test = require("node:test");
const assert = require("node:assert/strict");
const vm = require("node:vm");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "../Modules/CordCloud.js"), "utf8");

function device() {
  const store = new Map([["CordCloud3.session", "test=offline"]]);
  const notifications = [];
  const calls = [];
  async function run({ auto = false, button = false, signed = false, confirm = true,
                       reply = "", date = "2030-01-03" } = {}) {
    const now = Date.parse(date + "T09:05:00+08:00");
    class Clock extends Date {
      constructor(t) { super(t ?? now); }
      static now() { return now; }
    }
    const results = [];
    const context = {
      Date: Clock,
      $script: { name: auto ? "CCAuto3" : "CCView3" },
      $persistentStore: {
        read: k => store.get(k) ?? null,
        write: (v, k) => { store.set(k, v); return true; }
      },
      $httpClient: {
        get(o, cb) {
          const status = signed ? '上次：' + date + ' 09:05:02 已签到' : '<button id="checkin">签到</button>';
          cb(null, { status: 200 }, '今日已用 1GB 过去已用 5GB 剩余流量 4GB 每日签到 ' + status);
        },
        post(o, cb) {
          calls.push(date);
          signed = confirm;
          cb(null, { status: 200 }, reply);
        }
      },
      $notification: { post: (title, subtitle, message) => notifications.push(message) },
      $done: result => results.push(result)
    };
    if (auto) context.$cronexp = "5 9,14,20 * * *";
    else {
      context.$input = { purpose: "panel", panelName: "CCDaily" };
      context.$trigger = button ? "button" : "auto-interval";
    }
    await vm.runInNewContext(source, context);
    assert.equal(results.length, 1);
    return results[0]?.content;
  }
  return { run, store, calls, notifications };
}

test("定时签到的奖励可在面板重新打开时读取，不保存原始响应", async () => {
  const d = device();
  await d.run({ auto: true, reply: JSON.stringify({ msg: "签到成功！获得了 <b>128.5</b>&nbsp;MB 流量", extra: "discard-me" }) });
  assert.match(d.notifications[0], /128.5 MB/);
  assert.match(await d.run({ signed: true, button: true }), /今日奖励：128.5 MB/);
  assert.equal(d.calls.length, 1);
  const saved = d.store.get("CordCloud3.receipt");
  assert(!saved.includes("discard-me"));
  assert.equal(JSON.parse(saved).confirmedAt, "2030-01-03 09:05:02");
  assert.equal(d.store.get("CordCloud3.autoRun"), "2030-01-03T09:05:00+08:00");
});

test("手动签到支持纯文本，跨日不复用昨天的奖励", async () => {
  const d = device();
  assert.match(await d.run({ button: true, reply: "恭喜您获得 1,024 MiB 流量" }), /1,024 MiB/);
  const date = "2030-01-04";
  assert.doesNotMatch(await d.run({ date }), /1,024/);
  assert.match(await d.run({ date, signed: true }), /今日奖励：未记录/);
});

test("未确认不提前展示，稍后确认时读取回执且不重复提交", async () => {
  const d = device();
  const pending = await d.run({ button: true, reply: '{"data":{"reward":"25 MB"}}', confirm: false });
  assert.doesNotMatch(pending, /25 MB/);
  assert.match(await d.run({ signed: true }), /今日奖励：25 MB/);
  assert.equal(d.calls.length, 1);
});

test("忽略重复签到、失败消息、无单位数字和套餐余量", async () => {
  for (const reply of ["您已签到，奖励 512 MB", '{"ret":0,"msg":"获得 30 MB"}',
    "签到成功！剩余流量 1.61 TB", "获得 50 积分", "签到成功", '{"reward":200}']) {
    const d = device();
    assert.match(await d.run({ button: true, reply }), /今日奖励：未记录/);
  }
});
