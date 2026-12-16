# Surge 本地模块

iOS 模块于 2026-12-12 从 iPhone 当前启用的本地模块整理。按需安装，安装前请备份同名文件。保留配置目录下的 `Modules/` 路径，脚本通过相对路径加载。请勿用仓库副本覆盖已配置的 DMIT 面板。

| 模块 | 文件与依赖 | 使用范围 |
| --- | --- | --- |
| YouTube iPhone AdBlock 0.1.9 | [模块](YouTube-iPhone-AdBlock.sgmodule) 和 [v019 脚本](YouTube-iPhone-Response-v019.js) | 播放、首页、播放页推荐。需要脚本、URL Rewrite 和相应主机的 MITM。未知结构可能漏拦。 |
| Amap Aggressive AdBlock 1.0.0 | [模块](Amap-Aggressive-AdBlock.sgmodule) | 激进规则，含共享域名、关键词和 IP，影响范围超过文件描述中的三个主机，可能干扰其他应用、地图加载、搜索和算路。 |
| Lexus App AdBlock | [模块](eLexusClub-AdBlock.sgmodule) | 屏蔽社区及购车相关服务，可能影响正常功能。文件描述中提到的 elcdmswaf 整域规则在正文中已注释。 |
| DMIT Traffic 2.0.0 | [模块](DMIT-Traffic.sgmodule) 和 [面板模板](DMIT-Panel.js) | 需要独立的计量服务。按键或 Surge 的 auto-interval 触发读取。未配置节点不会发出请求。 |
| CordCloud 3.1.0（Mac） | [模块](CordCloud.sgmodule) 和 [脚本](CordCloud.js) | 显示今日已用、过去已用、剩余流量、签到状态和今日奖励，支持定时和手动签到。首次需手动授权。 |

## CordCloud 本地配置（Surge Mac）

1. 仅在本机使用未同步的配置。将两个文件复制到仓库外的 Surge 配置目录下的 `Modules/`，在 Surge 中导入本地模块并开启脚本功能。无需 HTTPS 解密。
2. 首次授权时，在本机将模块参数 `setup` 临时设为本人 CordCloud 官网的会话 Cookie 值，手动刷新流量卡。看到授权成功后，立即将 `setup` 改回 `off` 并保存。请勿把登录信息写入仓库、分享或同步到云端。
3. 脚本将会话保存在 Surge 本地持久化存储中，该存储并非系统钥匙串。脚本仅更新官网续发的已有 Cookie。会话失效时需重新登录并授权。卸载前可将 `setup` 设为 `clear`，手动刷新流量卡清除本地会话，再改回 `off`。

脚本按 Mac 本地时间在 09:05 尝试签到，14:05、20:05 补查，按北京时间判断签到日期。休眠或 Surge 未运行时可能错过任务。手动刷新签到卡可提前签到，刷新流量卡只查询。提交后若官网未确认，当天仅补查状态，不重复提交。每台设备按单个账号使用。

打开面板时，“每日签到”卡片若已超过 60 秒未更新就会重新查询。官网确认后显示今日奖励，例如“今日奖励：128 MB”。自动和手动签到共用一份本地回执，仅保留最近一次的日期、提交时间、触发方式、重复标记和奖励数额。自动任务另记当天首次运行时间。北京时间跨日后不再显示前一天的数额。若在其他客户端签到、升级前已经签到或官网没有明确返回奖励，面板显示“今日奖励：未记录”。刷新已签到的卡片不会再次提交。

## DMIT 本地配置

将两个文件复制到仓库外的 Surge 配置目录下的 `Modules/`。仅在该副本的 nodes 数组中填写各节点主机名和令牌。每行依次为服务端节点 ID、主机名（不含协议及路径）、Bearer 令牌值、十进制 GB 配额。请勿把配置后的脚本提交到 Git。

面板使用 HTTPS POST 请求各主机的 `/dmit-meter/v2`。响应 JSON 包含 name、quota 和 used（字节）、start、time 和 reset（Unix 秒）及 gap（数据缺失标记）。服务端采样逻辑不包含在本目录中。面板显示的是当期估算值。

YouTube 脚本修改自 [Maasea/sgmodule](https://github.com/Maasea/sgmodule/tree/65075cdb388fc5e3094afd7e7314c67b243f3525)，保留 [Apache 2.0 许可证](YouTube-iPhone-LICENSE.txt)。
