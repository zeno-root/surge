// Surge Mac. The custom read-only credential is kept outside the synced profile.
(function () {
  const store = "OpenRouterPanelV1_",
    workspace = ($persistentStore.read(store + "workspace") || "").trim();
  const levels = [20, 50, 100],
    minBalance = 20;
  const cron = $script.type === "cron",
    now = Date.now();
  const local = (t) => new Date(t + 28800000).toISOString();
  const day = local(now).slice(0, 10),
    month = day.slice(0, 7);
  const iso = (d) => new Date(d + "T00:00:00+08:00").toISOString();
  const money = (n) => "$" + n.toFixed(2);
  const count = (n) => String(n).replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const volume = (n) =>
    n >= 1e6 ? (n / 1e6).toFixed(2) + "M" : n >= 1e3 ? (n / 1e3).toFixed(1) + "K" : String(n);
  function read(k) {
    try {
      return JSON.parse($persistentStore.read(store + k)) || {};
    } catch (_) {
      return {};
    }
  }
  function save(k, obj) {
    return $persistentStore.write(JSON.stringify(obj), store + k);
  }
  function notify(sub, msg) {
    $notification.post("OpenRouter · 用量提醒", sub, msg, {
      action: "open-url",
      url: "https://openrouter.ai/workspaces/default/activity",
    });
  }
  function alerts(data) {
    const a = read("alerts"),
      lines = [];
    if (a.day !== day) {
      a.day = day;
      a.level = 0;
    }
    if (data.today) {
      const amount = data.today.cost;
      const level = levels.reduce((v, l) => (amount >= l ? l : v), 0);
      if (level > (a.level || 0)) {
        lines.push("今日已消费 " + money(amount) + "，达到 $" + level + " 提醒线");
        a.level = level;
      }
    }
    if (data.balance !== undefined) {
      if (data.balance < minBalance && !a.low)
        lines.push("账户余额 " + money(data.balance) + "，低于 $" + minBalance);
      a.low = data.balance < minBalance;
    }
    if (lines.length) notify("消费与余额", lines.join("\n"));
    if (!save("alerts", a)) console.log("OpenRouter: alert state write failed");
  }
  function render(cache, errors) {
    const d = cache.day === day && cache.today,
      m = cache.mo === month && cache.month;
    const b = cache.balance,
      stale = errors.length > 0;
    const lines = ["今日 " + (d ? money(d.cost) : "—") + "  ·  本月 " + (m ? money(m.cost) : "—")];
    if (d) lines.push("今日 " + count(d.requests) + " 次  ·  " + volume(d.tokens) + " tokens");
    if (m) lines.push("本月 " + count(m.requests) + " 次  ·  " + volume(m.tokens) + " tokens");
    if (m && m.hit != null) lines.push("本月缓存命中 " + (100 * m.hit).toFixed(1) + "%");
    if (cache.kmo === month && cache.keys && cache.keys.length) {
      const top = cache.keys.slice(0, 4);
      lines.push("本月分 Key");
      top.forEach((k) => lines.push(k.name + "  " + money(k.cost)));
      if (cache.keys.length > top.length)
        lines.push("其他 " + money(cache.keys.slice(4).reduce((sum, k) => sum + k.cost, 0)));
    }
    if (stale && !cache.full && !d && !m && b === undefined)
      lines.splice(0, lines.length, errors.join(" · "));
    else if (stale) lines.push("⚠ " + errors.join(" · ") + "，失败项为缓存或空缺");
    if (cache.full)
      lines.push(
        (stale ? "上次完整更新 " : "更新 ") +
          local(cache.full).slice(5, 16).replace("T", " ") +
          " 北京时间",
      );
    const urgent = (b !== undefined && b < minBalance) || (d && d.cost >= levels[1]);
    const panel = {
      title: "OpenRouter · 余额 " + (b === undefined ? "—" : money(b)),
      content: lines.join("\n"),
      icon: "chart.bar.fill",
      "icon-color": urgent
        ? "#E34848"
        : stale || (d && d.cost >= levels[0])
          ? "#E88B22"
          : "#16A085",
    };
    if (cron) {
      console.log("OpenRouter Monitor: " + (stale ? errors.join(", ") : "OK"));
      $done();
    } else $done(panel);
  }
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(workspace)) {
    render({}, ["请配置本机工作区 ID"]);
    return;
  }
  const token = ($persistentStore.read(store + "auth") || "").trim();
  const cache = read("state");
  if (!token) {
    render({}, ["未配置本机密钥"]);
    return;
  }
  const data = {},
    errors = [];
  let pending = 4;
  function complete() {
    if (--pending) return;
    alerts(data);
    if (data.today) cache.day = day;
    if (data.month) cache.mo = month;
    if (data.keys) cache.kmo = month;
    if (!errors.length) {
      cache.full = now;
      cache.failure = 0;
    } else if (cron && (!cache.failure || now - cache.failure >= 21600000)) {
      notify("用量监控查询失败", errors.join(" · ") + "，请查看面板或检查只读密钥。");
      cache.failure = now;
    }
    Object.assign(cache, data);
    if (!save("state", cache)) errors.push("缓存写入失败");
    render(cache, errors);
  }
  function num(x) {
    if (typeof x !== "number" || !Number.isFinite(x)) throw Error();
    return x;
  }
  function query(name, label, start) {
    const credits = name === "balance",
      keys = name === "keys";
    const opt = {
      url: "https://openrouter.ai/api/v1/" + (credits ? "credits" : "analytics/query"),
      headers: { Authorization: "Bearer " + token, "Content-Type": "application/json" },
      timeout: 16,
      "auto-redirect": false,
      "auto-cookie": false,
    };
    if (!credits)
      opt.body = JSON.stringify({
        metrics: keys
          ? ["total_usage"]
          : ["total_usage", "request_count", "tokens_total", "cache_hit_rate"],
        dimensions: keys ? ["api_key_id"] : [],
        time_range: { start: iso(start), end: new Date(now).toISOString() },
        filters: [{ field: "workspace", operator: "eq", value: workspace }],
      });
    $httpClient[credits ? "get" : "post"](opt, (err, response, raw) => {
      const code = response && response.status;
      try {
        if (err || code !== 200) throw Error();
        const result = JSON.parse(raw).data;
        if (credits) data.balance = num(result.total_credits) - num(result.total_usage);
        else {
          const rows = result.data;
          if (!Array.isArray(rows) || result.metadata.truncated) throw Error();
          if (keys) {
            data.keys = rows
              .map((row) => ({
                name:
                  String(row.api_key_id || "未命名")
                    .replace(/sk-or-\S+/gi, "")
                    .replace(/[\r\n\t]/g, " ")
                    .trim()
                    .slice(0, 28) || "未命名",
                cost: num(row.total_usage),
              }))
              .sort((a, b) => b.cost - a.cost);
          } else {
            if (rows.length > 1) throw Error();
            const r = rows[0];
            data[name] = r
              ? {
                  cost: num(r.total_usage),
                  requests: num(r.request_count),
                  tokens: num(r.tokens_total),
                  hit: r.cache_hit_rate == null ? null : num(r.cache_hit_rate),
                }
              : { cost: 0, requests: 0, tokens: 0, hit: null };
          }
        }
      } catch (_) {
        errors.push(label + (code === 200 ? "数据异常" : code || "连接失败"));
      }
      complete();
    });
  }
  query("balance", "余额");
  query("today", "今日", day);
  query("month", "本月", month + "-01");
  query("keys", "分项", month + "-01");
})();
