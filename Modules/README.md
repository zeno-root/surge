# Surge iOS 本地模块

2026-12-12 从 iPhone 当前启用的本地模块整理。按需安装，安装前请备份同名文件。保留配置目录下的 `Modules/` 路径，脚本通过相对路径加载。请勿用仓库副本覆盖已配置的 DMIT 面板。

| 模块 | 文件与依赖 | 使用范围 |
| --- | --- | --- |
| YouTube iPhone AdBlock 0.1.9 | [模块](YouTube-iPhone-AdBlock.sgmodule) 和 [v019 脚本](YouTube-iPhone-Response-v019.js) | 播放、首页、播放页推荐。需要脚本、URL Rewrite 和相应主机的 MITM。未知结构可能漏拦。 |
| Amap Aggressive AdBlock 1.0.0 | [模块](Amap-Aggressive-AdBlock.sgmodule) | 激进规则，含共享域名、关键词和 IP，影响范围超过文件描述中的三个主机，可能干扰其他应用、地图加载、搜索和算路。 |
| Lexus App AdBlock | [模块](eLexusClub-AdBlock.sgmodule) | 屏蔽社区及购车相关服务，可能影响正常功能。文件描述中提到的 elcdmswaf 整域规则在正文中已注释。 |
| DMIT Traffic 2.0.0 | [模块](DMIT-Traffic.sgmodule) 和 [面板模板](DMIT-Panel.js) | 需要独立的计量服务。按键或 Surge 的 auto-interval 触发读取。未配置节点不会发出请求。 |

## DMIT 本地配置

将两个文件复制到仓库外的 Surge 配置目录下的 `Modules/`。仅在该副本的 nodes 数组中填写各节点主机名和令牌。每行依次为服务端节点 ID、主机名（不含协议及路径）、Bearer 令牌值、十进制 GB 配额。请勿把配置后的脚本提交到 Git。

面板使用 HTTPS POST 请求各主机的 `/dmit-meter/v2`。响应 JSON 包含 name、quota 和 used（字节）、start、time 和 reset（Unix 秒）及 gap（数据缺失标记）。服务端采样逻辑不包含在本目录中。面板显示的是当期估算值。

YouTube 脚本修改自 [Maasea/sgmodule](https://github.com/Maasea/sgmodule/tree/65075cdb388fc5e3094afd7e7314c67b243f3525)，保留 [Apache 2.0 许可证](YouTube-iPhone-LICENSE.txt)。
