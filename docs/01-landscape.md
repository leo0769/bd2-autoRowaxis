# 01 · 竞品与生态调研

> 调研日期：2026-12-21。检索范围：GitHub（多组中/英/日关键词、topic:browndust2、README 全文、代码搜索）+ 棕塵模擬器站点剖析 + GameKee 接口验证。

## 1. GitHub 上有哪些相关项目

| 项目 | ★ | 语言/形态 | 定位 | 与"box→PVE 排轴"的差距 |
| --- | --- | --- | --- | --- |
| [accleracter/Browndust2-battletools](https://github.com/accleracter/Browndust2-battletools)「潮汐」 | 4 | 纯静态 HTML + Node 构建，MIT，2026-12-20 建仓 | **唯一真正的多轮排轴工具**：公会联合战 5×5 / 魔兽追踪者 3×4；T1–T20；服装/爆发/待机；SP、冷却、站位冲突检查；首领覆盖 / 回合参数；伤害估算；试填普攻位、试排两人互换；JSON 导入导出；16 条历史代表轴；单元测试 | 明确「没有捆绑游戏数据库、玩家存档」：面板与技能模板要手填，**不读 box**；求解只有局部试探；自由模式是通用估算，首领专项需按版本写模型（`history/models/v31~v41.js` 每个 25–48KB） |
| [secondt732-source/bd2-assistant](https://github.com/secondt732-source/bd2-assistant)（fork：[yolo1018/bd2-assistant](https://github.com/yolo1018/bd2-assistant)） | 0 | TypeScript/React 静态站，GitHub Pages 在线（两个 fork 的 Pages 均 200） | **按 box 配队**：录入已有服装（含突破/潜能）+ 共享装备库 → 按玩法（推图/塔、魔物追踪者、镜中之战、末日之书、公会战）算最佳阵容 + 5 部位自动分装 + 队内出手顺序（增伤/暴率拐 → 易伤/连锁 → 主C）；有魔物追踪者逐回合流程页（3×4 站位 + 切皮顺序） | 逐回合流程**抓自 GameKee 推荐攻略**，不是按 box 重算 SP/冷却生成的轴；无自动搜索；仓库无 License，12 月新建，个人项目 |
| [automachete/bd2-tactical-sim](https://github.com/automachete/bd2-tactical-sim) | 3 | Rust + 浏览器 GUI，日文，开发中（2026-09 后未更新） | 确定性战斗模拟核心；SQLite 管理服装/装备/成长值；MCTS 与 Gymnasium/TorchRL 环境 | 研究向，没有面向玩家的排轴/box 体验；但架构上最接近"输入 box → 搜索动作序列" |

**调研过但不相关（排除）**

- [MCP2001Hw/bd2-arena-tool](https://github.com/MCP2001Hw/bd2-arena-tool)：黄金竞技场（PVP）阵容模拟与搜索。
- [prprDog/BDGuide](https://github.com/prprDog/BDGuide)：外置攻略浮窗，OCR 跟随游戏界面显示 GameKee 战术教材卡片，不读 box 不排轴。
- [explooosion/browndust-share](https://github.com/explooosion/browndust-share)：老一代阵型分享图。
- [Aionrahm/BD2Planner](https://github.com/Aionrahm/BD2Planner)：练级规划（Leveling planner）。
- [Jinwooooo/csci4140-project](https://github.com/Jinwooooo/csci4140-project)：课程项目模拟器。
- 其余高星 BD2 仓库（MFABD2、YES-BD2、ok-bd2、Mod 管理器、L2D Viewer 等）均为自动化脚本 / Mod / 资源类，与排轴无关。

**结论：`box × 逐回合排轴 × 自动搜索` 三者交集为空。**

## 2. 棕塵模擬器（bd2-simulator.xcz.app）

国内镜像 `https://cn-bd2-simulator.xcz.app` 与上游返回**字节级一致**（26,326,522 字节的 `/data/game.json` 相同）。

### 2.1 形态与路由

- Nuxt 3 SPA（`ssr:false`），nginx + Cloudflare；CSP：`connect-src 'self' http://127.0.0.1:* http://localhost:*`（为本地助手留口）。
- 路由（页面名）：`/` 主模拟、`/data` 图鉴、`/estate` 领地配置、`/arena` `/arena-auto` `/arena-ranking` 黄金竞技场、`/pvp-ranking`、`/raid-ranking` 公会战榜、`/hunt-ranking` 魔兽榜、`/ranking-stats`、`/guild-search`、`/player-search`、`/account` 账号、`/tool` 棕塵助手下載、`/tutorial`、`/announcements`、`/changelog`、`/terms`、`/admin/*`（运营后台）。
- 数据用 etag 条件请求 + 本地缓存；`/data/game.json` 数据版本 `2026-12-17T07:22:30Z`，`gameVersion=2.41.12`，`versions` 里保留 7 个历史版本带 overlay 差异。

### 2.2 数据文件 `/data/game.json`（26.3MB，47 个顶级键）

| 键 | 量级 | 说明 |
| --- | --- | --- |
| `battleDefault` | 34 常量 | 全局规则：`spStartPvECount:15`、`spTurnAddGuildRaidCount:6`、`spStartGuildRaidCount:15`、`spGuildRaidMaxCount:30`、`spMaxCount:20`、`chainDamageValue:0.1`、`chainMaxCount:100`、`CriRatio:6`、`CriMax:1`、`CriDMax:100`、`DefMax:0.9`、`AtkMax:100000`、`HpMaxLimit:50000`、`SpReductionMax:30`、`SpReductionMin:-30`、`deathTimeStartTurnPvE:11`、`turnPassSec:0.01` 等 |
| `chars` | 3728 | 角色（含 `uniqueCharId`、`element`、`defaultCostumeId`、`criticalChanceValue`、`criticalDamageRateValue` 等） |
| `costumes` | 4425 | 服装（`skillGroupId`、`maxLevel`、`growthGroupId`、普攻/技能文本 id 等） |
| `skills` | 4418 | 技能（`spReqCount`、`cooldown`、`attackRange`、`attackRangeCount`、`repeatCount`、`buffId[]`、`skillUseRate` 等） |
| `buffs` / `buffConditions` / `buffImmuneGroups` / `battleFieldBuffs` | 10203 / 72 / 27 / 52 | 效果与条件 |
| `equipments` / `equipOptions` / `equipRanks` / `equipBook` | 1797 / 2588 / 24 / 439 | 装备、词条、品质 |
| `costumeNodes` / `costumeNodeGroups` / `costumeBursts` | 194 / 207 / 97 | 潜能节点、爆发档位（`spReqCount`、`modifyValue`、`valueType`） |
| `charAwake` / `charAwakeGrowth` / `charImprint` / `talentSkills` | 88 / 216 / 18 / 576 | 觉醒、刻印、天赋 |
| `hunts` | 79 | 魔兽追踪者：每项 `bossCharId`、`deckId`、`maxLevel`、`levelUp`、`stage2Level/2Ratio`、`stage3Level/3Ratio`、`spStart`、`spTurn`、`fixCriticalChain` |
| `raids` | 31 | 公会联合战：每项 `groupId`、`name`、`deckId`、`bossCharId`、`levels[]`（多档位） |
| `bossParts` / `bossPartRows` | 110 / 110 | 首领部位（`weak`、`body`、costumeId） |
| `battleDecks` | 8270 | 敌人/首领编队：`charId[]`、`costumeId[]`、`level[]`、`position[]`、`sequence[]` 等 |
| `raidGolem` / `totalWar` / `tactics` / `tacticsGroups` | — / — / 159 / 11 | 其他玩法与战术教材 |
| `texts` | 5 语言 | 繁/简/英/日/韩 |
| `playable` / `playableCostumes` | 88 / 194 | 可玩角色与服装 |

**要点**：这是从游戏设计表导出的原始数据，含全部数值、buff 与首领编队；`battleDefault` 直接给出战斗规则常量。缺点：**只有数据没有规则代码**——先手、目标选择、buff 结算顺序、首领 AI 条件等都硬编码在引擎里。

### 2.3 Box（站内称「账号数据」）

```jsonc
{
  "exportedAt": "ISO 时间",
  "chars": [{ "invenIndex": "c10", "id": 0, "level": 100, "useCostume": "m101",
              "talentLevel": 0, "connectPotentialCostume": 101 }],
  "costumes": [{ "invenIndex": "m101", "id": 101, "level": 5, "useChar": "c10",
                 "potentialId": [/* 已点亮节点 */], "potentialLockId": [],
                 "burstLevel": 0, "designId": 0 }],
  "equips": [ /* 装备实例：部位、词条、精炼等 */ ],
  "awake": [{ "uniqueCharId": 1, "imprintSlot1Level": 10, "imprintSlot2Level": 10,
              "imprintSlot3Level": 10, "isAwake": true }],
  "pictorial": [{ "statType": "HEALTH_PERCENT", "statValue": 0.8 }],
  "talentSkills": [], "decks": []
}
```

- 存储：localStorage 为主；登录后云同步 `/api/game-accounts`（PUT/DELETE，有数量上限，按 `exportedAt` 取舍）。
- **获取途径**：① 本机「棕塵助手」（页面通过配对 token 访问 `http://127.0.0.1:47831`，读取游戏当前登录账号与游戏内队伍；有 `走/raid` 搜索端口 47832）；② 上传游戏截图识别阵容；③ 在「角色数据 / 装备」页签手动编辑。默认存档 `/data/account.json` 未公开（404）。
- 结论：**box 来自账号侧，而不是 GameKee 图鉴**。

### 2.4 排轴 JSON 格式 `bd2sim-formation` v1

```jsonc
{
  "format": "bd2sim-formation", "version": 1, "exportedAt": "...",
  "enemy": { /* 关卡类型 hunt/raid 等 */ },
  "startSp": 15, "turnSp": 6, "seed": 0,
  "teams": [ [ /* 队员：服装、等级、潜能、爆发、装备等 */ ] ],
  "activeTeam": 0,
  "plans": [ /* 逐轮动作 */ ],
  "switches": [ /* 换队/换阵轮次 */ ],
  "teamPlans": [], "teamSwitch": [], "practice": false,
  "cheerBonus": 0, "pictorial": [],
  "provenance": null,
  "replayCrit": "never" // never | blue | always | random
}
```

值得借鉴：把**暴击假设**显式写进存档（`replayCrit`），并有 `practice`（练习模式）与来源标记。

### 2.5 引擎与功能范围

- 战斗与 AI 在 Worker 中跑：`aiBattle.worker`（1.5MB）、`aiPolicyRunner/Loader`、`aiRuntimeLoader`；wasm 通过 `/api/engine/wasm` + `/api/engine/license` + `/api/engine/ticket-batch` 签发与计量，**有授权/签名保护**。
- 文案体现的功能：自动组队（"模拟 {n} 场，找到 {f} 种打法"）、套用账号数据到队伍、"镜中之战自动组队"、PVP 阵容库（`/api/pvp/lineup-index|data`）、阵容分享（`/api/formations`）、排行榜、社区帖（`/api/posts` 等）。
- 其他接口：`/api/auth/*`、`/api/announcements`、`/api/hit`（埋点）、`/api/errors`。

### 2.6 对我们的意义

- 它已经把「box + 模拟 + 自动配队 + 排轴存档 + 分享」跑通，正面做通用版是重复造轮子。
- 未覆盖或薄弱：PVE 活动的**逐回合排轴求解与对比**、低配 box 的过关路线、可解释性、离线轻量分享。
- 不能复用它的 wasm 引擎；**可以借鉴格式与 box 模型**。

## 3. GameKee 能提供什么

### 3.1 图鉴与攻略

- 内容接口：`https://www.gamekee.com/v1/content/detail/{content_id}` + CDN JSON（「bd2-assistant」抓取器即用此方式，抓角色/服装/推荐阵容/装备）。
- 数据结构偏"文章 + 人工表"，字段不全、格式多变，不如原始数据表可靠。**图鉴数据不作为首选数据源。**

### 3.2 练度（box）查看

- 页面存在：`https://www.gamekee.com/user/zs/index/{uid}.html`（标题「英雄数据 / 游戏数据」，路由名 `wikiUserZsIndex`）。
- 页面内含：练度 / 抽卡 / 阵容 / 更新数据 / 角色管理 / 我的保存 / 创建阵容；社区分享图可见「总战斗力 / UID / 练度评级 / 超过玩家 %」。说明 **GameKee 确实保存了玩家的练度数据并由用户维护**（也可由游戏内辅助角色上传）。
- 已打通的接口（严格按请求头，缺 `game-alias` 会返回 403「缺少游戏信息」）：

```http
GET https://www.gamekee.com/v1/bdRoster/query-role-list?uid={uid}&serverId=12
Header: game-alias: zsca2
Header: Lang: zh-cn
Header: device-num: 1
Header: Referer: https://www.gamekee.com/zsca2/

GET https://www.gamekee.com/v1/bdRoster/query-role-list-json?uid={uid}
→ { "json_url": "//api-cdn.gamekee.com/wiki2.0/pro/50118/bd2roles/data.json?v=..." }
```

- 返回的是**全量图鉴字典**（`{role:[{star,children:[...]},{...}], pet:[...]}`，88 个 `role`，每个带 `skin[]`，`skin` 含技能、潜力、爆发文案、评级等），`is_having` 全为 `false` —— **不是个人持有数据**（字典用途，不是 box）。
- **个人 box 接口已打通**（2026-12-21，详见 03 文档 1.3 节）：
  - 公开总览：`POST /v1/userBindGameUser/getOtherGameUserInfoByGameUid`（body `{game_uid, game_id:50118}`）→ 总战斗力、收藏率、两个展示位角色；不够排轴。
  - 本人完整 box：`POST /v1/protected/userBindGameUser/myRoleList`（带 `Access-Token: <userToken>` 登录态）→ 75 个角色 / 123 套服装，含角色等级、服装突破 `level(0~5)`、潜能数量、`awakeInfo` 刻印觉醒、`equipmentList` 装备词条与最终面板；另有 `roleInfo`、`myBattleList`（游戏内保存阵容）、`myGameUserList`、`refresh` 等。
  - 结论：**GameKee 练度可以作为排轴工具的 box 输入源**，但完整明细需要用户提供自己的 GameKee 登录 token（JWT，会过期），且属于第三方非官方接口，需要在产品上做合规提示与降级方案（手动编辑 / JSON 导入）。
