// 官网的三个流量数字属于同一账户，不能用订阅累计量推算今日用量。
const CordCloud = (() => {
  const root = "https://cordcloud.biz";
  const names = ["今日已用", "过去已用", "剩余流量"];
  const text = html => html.replace(/<!--[^]*?-->/g, " ")
    .replace(/<(script|style)\b[^>]*>[^]*?<\/\1\s*>/gi, " ")
    .replace(/<[^>]*>/g, " ").replace(/&nbsp;|&#160;|\s+/gi, " ").replace(/\s+/g, " ");
  function parse(html) {
    const page = text(html);
    const start = page.indexOf("今日已用");
    const section = page.slice(start, start + 600);
    if (start < 0 || !section.includes("剩余流量")) throw Error("请先登录 CordCloud 用户中心");
    const rows = names.map(name => {
      const m = section.match(new RegExp(name + "\\s*[:：]?\\s*([0-9]+(?:\\.[0-9]+)?)\\s*([KMGTPE]?i?B)", "i"));
      if (!m) throw Error("无法识别流量数据，请查看官网");
      const unit = m[2].toUpperCase().replace("I", "");
      const bytes = Number(m[1]) * 1024 ** ["B","KB","MB","GB","TB","PB","EB"].indexOf(unit);
      return { name, value: m[1] + unit, bytes };
    });
    const total = rows.reduce((sum, r) => sum + r.bytes, 0);
    if (!Number.isFinite(total) || total <= 0) throw Error("套餐总量无效，请查看官网");
    rows.forEach(r => r.percent = 100 * r.bytes / total);
    const last = section.match(/每日签到.{0,60}?上次\s*[:：]\s*(\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2})/);
    const today = dayKey();
    const done = !!(last && last[1].startsWith(today)) || /每日签到.{0,100}?已签到/.test(section);
    const available = /<button\b(?![^>]*\sdisabled\b)[^>]*\sid\s*=\s*["']checkin["']/i.test(html);
    const expiry = page.match(/到期\s*[:：]\s*(\d{4}-\d{2}-\d{2})/);
    return { rows, last: last ? last[1] : "暂无记录", done, can: available && !done,
      expiry: expiry ? expiry[1] : "" };
  }

  // 只保留明确的奖励数额，不把账户余额或套餐总量当成签到奖励。
  function parseReceipt(body) {
    let msg = body;
    let explicit = "";
    try {
      const obj = JSON.parse(body);
      if (obj && typeof obj === "object") {
        if (obj.success === false || obj.ret === 0 || obj.ret === "0") return { reward: null };
        msg = obj.msg || obj.message || obj.data?.msg || obj.data?.message || obj.data || "";
        explicit = obj.reward || obj.data?.reward || "";
      } else if (typeof obj === "string") msg = obj;
    } catch (_) {} // 官网也可能返回纯文本。
    msg = text(String(msg)).trim();
    const duplicate = /已经?签到|已签过|签到过了|重复签到|already checked/i.test(msg);
    if (duplicate || /失败|未获得|未领取|未成功|错误|failed/i.test(msg)) {
      return { duplicate, reward: null };
    }
    const quantity = /^((?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?)\s*([KMGT]i?B|[KMGT]|字节|bytes?)(?![a-z])/i;
    const label = /(?:获得|获取|奖励|赠送|送给你|领取|获赠|得到|拿到|增加|加送|签到成功|received|reward|gained)(?:了|您|你|本次|签到|额外|的|流量|为|是|共计|随机|[\s:：+，,！!。])*/i;
    const match = String(explicit).trim().match(quantity) ||
      msg.split(label).slice(1).map(part => part.match(quantity)).find(Boolean);
    return { duplicate, reward: match ? match[1] + " " + match[2] : null };
  }

  return { root, parse, parseReceipt };
})();

function dayKey() {
  return new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 10);
}

(async () => {
  const auto = typeof $script !== "undefined" && $script.name === "CCAuto3" &&
    typeof $cronexp === "string" && typeof $trigger === "undefined";
  const panel = typeof $input !== "undefined" && $input.purpose === "panel";
  const daily = panel && $input.panelName === "CCDaily";
  const button = panel && typeof $trigger !== "undefined" && $trigger === "button";
  const setup = panel && typeof $argument === "string" ? $argument.trim() : "off";
  const title = daily ? "每日签到" : "CordCloud · 流量使用情况";
  const read = k => $persistentStore.read("CordCloud3." + k);
  const write = (k, v) => $persistentStore.write(v, "CordCloud3." + k);
  const day = dayKey();
  const home = CordCloud.root + "/user";
  const sessionKey = "session";
  let state = read(sessionKey);
  let posted = false;
  let receipt;
  try { receipt = JSON.parse(read("receipt")); } catch (_) {}
  if (receipt?.day !== day) receipt = null;

  function finish(content, color = "#6970EA", notify = false) {
    if (auto) {
      if (notify && read("notice") !== day + content) {
        $notification.post("CordCloud", "每日签到", content, { url: home });
        write("notice", day + content);
      }
      return $done();
    }
    return $done({ title, content, icon: daily ? "checkmark.circle" : "chart.pie.fill", "icon-color": color });
  }
  const error = msg => finish(msg, "#DF514B", true);
  if (!panel && !auto) return $done();
  if (setup === "clear") {
    if (!button || daily) return finish("请手动刷新流量卡以清除授权");
    if (state && !write(sessionKey, null)) return error("清除失败，请检查本地存储");
    write("receipt", null);
    return finish("已清除本地会话，请将 setup 改回 off");
  }
  const importing = !!setup && setup !== "off";
  if (importing && (!button || daily)) return finish("请刷新流量卡验证授权，再将 setup 改回 off");
  if (auto && read("autoRun")?.slice(0, 10) !== day) {
    write("autoRun", new Date(Date.now() + 8 * 3600000).toISOString().slice(0, 19) + "+08:00");
  }
  if (auto && read("confirmed") === day) return $done();
  if (!importing && !state) return error("请登录 CordCloud 并在本机重新授权");
  let cookie = importing ? setup : state;
  if (!cookie.includes("=") || /[\r\n]/.test(cookie) || /^cookie:/i.test(cookie)) {
    return error("登录信息格式有误，请仅填写会话值");
  }

  // 仅维护用户已经授权的本站 Cookie。只接受官网在本次 HTTPS 请求中返回的更新。
  function renew(fields) {
    if (!Array.isArray(fields)) return;
    const jar = new Map();
    for (const part of cookie.split(";")) {
      const pos = part.indexOf("=");
      if (pos > 0) jar.set(part.slice(0, pos).trim(), part.slice(pos + 1).trim());
    }
    for (const h of fields) {
      if (String(h.field).toLowerCase() !== "set-cookie" || /[\r\n]/.test(h.value)) continue;
      const [pair, ...attrs] = h.value.split(";").map(x => x.trim());
      const eq = pair.indexOf("=");
      const key = pair.slice(0, eq), value = pair.slice(eq + 1);
      if (eq < 1 || !jar.has(key)) continue;
      const flags = {};
      for (const a of attrs) {
        const i = a.indexOf("=");
        if (i > 0) flags[a.slice(0, i).toLowerCase()] = a.slice(i + 1);
      }
      if (flags.domain && !/^\.?cordcloud\.biz$/i.test(flags.domain)) continue;
      if (flags.path && !["/", "/user"].includes(flags.path)) continue;
      const expired = flags["max-age"] !== undefined ? +flags["max-age"] <= 0 :
        Date.parse(flags.expires || "") <= Date.now();
      if (expired || !value) jar.delete(key);
      else jar.set(key, value);
    }
    cookie = Array.from(jar, ([k,v]) => k + "=" + v).join("; ");
  }

  function request(post = false) {
    return new Promise((resolve, reject) => {
      const headers = { Cookie: cookie, Referer: home };
      const options = { url: post ? home + "/checkin" : home, headers, timeout: 6,
        "auto-redirect": false, "auto-cookie": false, "full-header-mode": true };
      if (post) {
        headers.Origin = CordCloud.root;
        headers["X-Requested-With"] = "XMLHttpRequest";
        headers["Content-Type"] = "application/x-www-form-urlencoded";
        options.body = "";
      }
      $httpClient[post ? "post" : "get"](options, (err, res, body) => {
        if (err || !res) return reject(Error("network"));
        if (res.status !== 200) return reject(Error("http"));
        renew(res.headers);
        resolve(String(body || ""));
      });
    });
  }

  function persist() {
    if (read(sessionKey) !== state) throw Error("changed");
    if (!cookie || (cookie !== state && !write(sessionKey, cookie))) throw Error("store");
    state = cookie;
  }

  try {
    let data = CordCloud.parse(await request());
    persist();
    if (importing) return finish("授权成功，请将 setup 改回 off", "#23BC86");
    if ((auto || (daily && button)) && !data.done) {
      if (!data.can) return error("官网未显示可用签到按钮，请到用户中心核对");
      if (read("submitted") === day) return error("今天已发起签到，暂未确认，请在官网核对");
      if (dayKey() !== day || !write("submitted", day)) return error("未能记录签到日期，已取消提交");
      posted = true;
      // 提交后立即保留回执，复查超时也不会丢失。展示前仍需官网确认。
      const submittedAt = new Date().toISOString();
      const reply = await request(true);
      receipt = { day, auto, submittedAt, ...CordCloud.parseReceipt(reply) };
      write("receipt", JSON.stringify(receipt));
      persist();
      data = CordCloud.parse(await request());
      persist();
      if (!data.done) return error("官网尚未确认签到，请在用户中心核对");
    }
    if (data.done && dayKey() === day) {
      write("confirmed", day);
      if (receipt && !receipt.confirmedAt && data.last.startsWith(day)) {
        receipt.confirmedAt = data.last;
        write("receipt", JSON.stringify(receipt));
      }
    }
    const reward = data.done && dayKey() === day && receipt?.reward;
    const rewardLine = reward ? "今日奖励：" + reward : "今日奖励：未记录";
    if (auto) return finish("官网已确认今日签到" + (reward ? "，获得 " + reward : ""), "#23BC86", posted);
    if (daily) {
      const status = data.done ? "今日已签到" : read("submitted") === day ? "已提交，等待官网确认" :
        data.can ? "每日自动签到 · 点刷新可提前签到" : "请在官网核对";
      const content = ["上次：" + data.last, status];
      if (data.done) content.push(rewardLine);
      return finish(content.join("\n"), data.done ? "#23BC86" : "#6970EA");
    }
    const dots = ["🟠", "🔵", "🟢"];
    const lines = data.rows.map((row, i) => {
      const n = Math.round(row.percent / 10);
      return dots[i] + " " + row.name + "  " + "▰".repeat(n) + "▱".repeat(10 - n) + "  " + row.value;
    });
    if (data.expiry) lines.push("到期：" + data.expiry);
    return finish(lines.join("\n"), data.rows[2].percent < 20 ? "#EB8921" : "#6970EA");
  } catch (e) {
    if (posted) return error("未确认签到结果，今日不再提交，请到官网核对");
    if (e.message === "network") return error("无法连接官网，将在下一时段补查");
    if (e.message === "changed") return finish("登录信息已更新，请刷新");
    if (e.message === "store") return error("未能保存会话，请重新授权");
    return error("登录失效或页面已变化，请在官网核对后重新授权");
  }
})();
