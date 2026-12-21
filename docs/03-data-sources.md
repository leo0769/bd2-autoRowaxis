# 03 · 数据源笔记

> 原则：**任何 Cookie / Token / 账号凭据都不进仓库**。请求凭据一律用环境变量注入（如 `GK_COOKIE`），示例中只出现占位符。

## 1. GameKee

### 1.1 通用请求约定

`www.gamekee.com` 的 `/v1/*` 接口对非浏览器请求要求以下头（缺 `game-alias` 会 403「缺少游戏信息」）：

```http
game-alias: zsca2          # 棕色尘埃2 分区；www 主站用 www
Lang: zh-cn
device-num: 1              # 1=桌面浏览器
Referer: https://www.gamekee.com/zsca2/
# 需要登录态的接口再加 Cookie（本地环境变量注入，禁止入库）
```

### 1.2 已验证可用的图鉴接口（无需登录）

```http
GET /v1/bdRoster/query-role-list?uid={uid}&serverId=12
→ { "code": 0, "data": { "role": [ { "star": "5星", "children": [ {角色对象}, ... ] } ], "pet": [...] } }

GET /v1/bdRoster/query-role-list-json?uid={uid}
→ { "code": 0, "data": { "json_url": "//api-cdn.gamekee.com/wiki2.0/pro/50118/bd2roles/data.json?v=..." } }
```

- 两种方式返回同一份**全量图鉴字典**（`50118` 为 BD2 的 game_id；88 个角色），结构：`{role:[{star, children:[...]}], pet:[...]}`。
- 角色对象字段（节选）：`id`、`game_id`、`content_id`、`name`、`star`、`attr`、`damage`（物理/魔法）、`position`、`icon/icon_1`、`is_having`、`skin[]`。
- `skin[]` 字段（节选）：`id`、`name`、`name_code`、`icon`、`skill_name`、`skills`（JSON 字符串，含 `potential[]` 潜力文案、倍率描述等）、`burst`（JSON 字符串，爆发文案）、`t_live`（梯度评级）、`cqbq`（抽取标签）、`qdbq`（适用场景标签）、`qdms`、`star`、`attr`、`is_having` 等。
- **`is_having` 全为 `false`：这是字典不是个人 box**。字段是中文文案与图片 URL，数值不全（倍率写在文案里），适合做名称/图标/评级/攻略标签，不适合作为战斗数值源。

### 1.3 练度（个人 box）页面

- 页面：`https://www.gamekee.com/user/zs/index/{uid}.html`（路由名 `wikiUserZsIndex`，标题「英雄数据 / 游戏数据」）。
- 页面内导航（来自路由定义与 SSR 文本）：练度 / 抽卡 / 阵容 / 更新数据 / 角色管理 / 我的保存 / 创建阵容。社区截图还能看到「总战斗力 / UID / 练度评级 / 超过玩家 %」。
- 说明：平台确实存有玩家维护的 personal box（支持页面内「角色管理」编辑，以及游戏内辅助上传）。**理论上可作为我们的 box 数据源。**

**尚未定位：读取个人练度的接口。** 已确认：
- 页面为 Nuxt/Webpack SPA；PC 版对应懒加载 chunk `8463` / `8508`，wap 版对应 `3908` / `5969`（`cdnstatic.gamekee.com/wiki/spa/apps/{web,wap}/client/dist/js/` 下按 runtime 映射的 hash 文件名拉取均 404，未能取得源码）。
- 已穷举 `/v1/bdRoster/*`、`/v1/user*`、`/v1/zs*`、`/v1/bdUser*` 等 60+ 候选路径，除上述 3 个外全部 404。
- 无头浏览器（Edge headless）在本机环境下无法启动，故未能抓实际请求。

**下一步（人工 1 分钟）**：浏览器打开练度页 → F12 → Network → Fetch/XHR → 刷新 → 找到返回练度数据的请求，把 URL、方法、请求头、响应样例（脱敏）贴到 issue；之后把它写进 `src/data/gamekee.ts` 适配器。

### 1.4 其它 GameKee 内容接口（备查）

- `GET /v1/content/detail/{content_id}` → `data.content_cdn` 等字段，再拉 CDN JSON；《bd2-assistant》的 `scraper/fetch_all.py` 即此路线抓角色/服装/推荐阵容/装备图鉴。

## 2. 棕塵模擬器数据集（bd2-simulator.xcz.app / cn-bd2-simulator.xcz.app）

### 2.1 入口

| 路径 | 内容 |
| --- | --- |
| `/data/game.json` | 26.3MB，47 键，见 01 文档 2.2 节；`gameVersion=2.41.12`，`version=2026-12-17T07:22:30Z` |
| `/data/account.json` | 404（默认存档不公开） |
| `/api/game-accounts` | 需登录：账号（box）云同步（PUT/DELETE/列表，带数量上限，`exportedAt` 合并策略） |
| `/api/formations` | 阵容/排轴分享 |
| `/api/pvp/lineup-index`、`/api/pvp/lineup-data` | PVP 阵容池 |
| `/api/engine/wasm/{name}` + `/api/engine/license` + `/api/engine/ticket-batch` | 签名 wasm 引擎与授权（**不可复用**） |

### 2.2 `game.json` 结构速查

见 [01-landscape.md](01-landscape.md) 2.2 节表格。补充要点：

- 所有表以游戏内部 id 相连：`chars.defaultCostumeId → costumes.id → costumes.skillGroupId → skills[groupId][variant]`，`skills.buffId[] → buffs[id]`。
- `skills` 是对象 `{ "<groupId>": [ {spReqCount, cooldown, attackRange, attackRangeCount, attackType, repeatCount, buffId[], skillUseRate, ...} ] }`，同一 group 多个变体（突破/等级档）。
- `costumeBursts`：`{groupId, id, spReqCount, modifyValue[], valueType[], buffOrder[], burstBuff[], burstText[]}`。
- `hunts[i]` 示例字段：`{id, packId, deckId, partsGroupId, bossCharId, maxLevel, levelUp:[...], stage2Level, stage2Ratio, stage3Level, stage3Ratio, spStart, spTurn, fixCriticalChain, levelAdds}`。
- `raids[i]` 示例字段：`{groupId, name, deckId, partsGroupId, bossCharId, fixCriticalChain, levels:[[...],...]}`。
- `bossParts[id]`：`[{costumeId, charId, name, weak, body, icon}]`。
- `battleDefault` 数值常量（节选）：`spStartPvECount=15`、`spStartGuildRaidCount=15`、`spTurnAddGuildRaidCount=6`、`spGuildRaidMaxCount=30`、`spStartPvPBLUECount=5`、`spStartPvPREDCount=6`、`spTurnAddPvPCount=6`、`spMaxCount=20`、`chainDamageValue=0.1`、`chainMaxCount=100`、`CriRatio=6`、`CriMax=1`、`CriDMax=100`、`DefMax=0.9`、`AtkMax=100000`、`HpMaxLimit=50000`、`SpReductionMax=30`、`SpReductionMin=-30`、`strongElementEffect=1`、`deathTimeStartTurnPvE=11`、`changeCountMax=5`。
- `versions[]`：历史版本列表，含每版 `version`、`date`、`tactics`、`overlay.set.battleDefault` 等差异 —— 说明上游做了版本快照。

### 2.3 Box（account）与排轴（formation）schema

见 [01-landscape.md](01-landscape.md) 2.3 / 2.4 节。注意：**这是模拟器的内部格式，可作为设计参考与导入格式之一，但不要依赖它作为唯一格式**。

## 3. 开源私服/研究仓库（数据表备选来源）

| 仓库 | 语言 | 说明 |
| --- | --- | --- |
| [yoncodes/BD2PS](https://github.com/yoncodes/BD2PS) | Rust | `data/tables/*.json` 含 420 张原始设计表（`BattleDefaultTable`、`BattleDeckTable`、`BuffConditionTable` 等）；无 License，最后更新 2025-10，**版本落后** |
| [Flechazo098/bd2](https://github.com/Flechazo098/bd2) | Go | 2026-12 仍在更新；含 `go/seed/v2_40_16/*` 与 proto 定义，可参考表结构 |
| [angleyanalbedo/BrownDust2-Community-Server](https://github.com/angleyanalbedo/BrownDust2-Community-Server)、[qinfyy/Bd2.Server](https://github.com/qinfyy/Bd2.Server) | C# | 由 proto 生成的 Table 类（`BattleDefaultTable` 等），字段命名可对照 |
| [xjz6626/BD2-PyFlow](https://github.com/xjz6626/BD2-PyFlow) | Python | 协议流自动化；`backend/battle_engine/stats.py` 有 `battleDefault` 使用 |

**结论**：这些仓库证明了「原始表 JSON 化」路线的可行性；但都带 License/版本问题，正式数据管线要么从客户端资源自行导出、要么与开源项目协作，不直接搬运第三方整包。

## 4. 采集注意事项

- GameKee：控制频率、带 UA/Referer；Cookie 仅本地环境变量；不把 token 写进日志/截图/提交记录。
- 模拟器站点：CSP 与 Cloudflare 启用；`data/game.json` 是对方打包产物，**只作学习样本**，不整包分发。
- 任何外部抓取都要做 schema 校验 + 版本记录 + 失败告警。
