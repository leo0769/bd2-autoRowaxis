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

### 1.3 练度（个人 box）—— 已打通 ✅（2026-12-21 确认）

页面：`https://www.gamekee.com/user/zs/index/{uid}.html`。练度数据由 GameKee 账号体系托管，**本人**的完整明细需要带登录态（见 1.3.3 认证）；**他人**公开可见的只有总览（见 1.3.2）。

#### 1.3.1 认证与请求头

- 登录态：请求头 `Access-Token: <userToken>`（同时带 Cookie `userToken`）；`userToken` 是 JWT，有 `exp`，会过期。
- 通用头：`game-alias: zsca2`、`Lang: zh-cn`、`device-num: 1`、`Content-Type: application/json`、`Referer: https://www.gamekee.com/zsca2/`。
- 完整数据（潜力、刻印、装备词条等）依赖绑定状态：`myGameUserList[].token_state = 1` 表示已绑定游戏侧 token（由 GameKee 小助手/游戏内辅助上传）。`token_state = 0` 时部分字段为空 / 为 0。

#### 1.3.2 公开总览（无需登录）

```http
POST https://www.gamekee.com/v1/userBindGameUser/getOtherGameUserInfoByGameUid
Content-Type: application/json
(game-alias: zsca2 等通用头)

{ "game_uid": "<游戏内 UID>", "game_id": 50118 }
```

返回 `data`：

| 字段 | 说明 |
| --- | --- |
| `game_uid` / `game_user_name` / `union_name` | 游戏 UID、昵称、公会名 |
| `role_avatar` / `icon_flow` / `icon_upper` / `title_icon` | 头像 / 公会徽章 / 称号图标 |
| `total_battle_power` | 总战斗力 |
| `character_collection_rate` / `fashion_collection_rate` | 角色/服装收藏率（未登录访问时为 0） |
| `character_num` / `character_total_num` / `fashion_num` / `fashion_total_num` / `full_of_broken` | 持有计数（未登录时为 0；`*_total_num` 仍返回 89 / 194） |
| `updated_at` | Unix 秒 |
| `character[]` | 仅**公开展示位**（固定 2 个）：`{id, avatar, proficiency, proficiency_score, proficiency_score_format, proficiency_percentile, proficiency_rating, proficiency_rating_format, element}` |
| `token_state` | 0=未绑定，1=已绑定游戏侧 token |

> 结论：公开接口只够做「总战力 + 展示角色 + 收藏率（登录后）」，**不够排轴**。

#### 1.3.3 本人完整 box（需 Access-Token）—— 关键接口

```http
POST https://www.gamekee.com/v1/protected/userBindGameUser/myRoleList    body: {}
→ data: [ Role ]           // 每个角色一条，含练度明细（示例账号 75 条、123 套服装）
POST https://www.gamekee.com/v1/protected/userBindGameUser/roleInfo      body: { "id": <Role.id> }
→ data: Role               // 单个角色详情
POST https://www.gamekee.com/v1/protected/userBindGameUser/myBattleList  body: {}
→ data: [ { id, type, team: [[{name_code, avatar, level, attr, damage, sequence}]], boss_name, boss_attr, level, statistics_info, updated_at } ]   // 游戏内保存的阵容
POST https://www.gamekee.com/v1/protected/userBindGameUser/myGameUserList body: {}
→ data: [{ game_uid, game_user_name, role_avatar, title_icon, token_state }]
POST https://www.gamekee.com/v1/protected/userBindGameUser/myEquipment   body: {}
→ data: { equipmentList: [...] | null }   // 本账号实测为 null（装备随角色在 extra_info.equipmentList 里）
POST https://www.gamekee.com/v1/protected/userBindGameUser/refresh       body: {}
→ data: null   // 触发 GameKee 从绑定的游戏侧刷新数据
POST https://www.gamekee.com/v1/protected/userBindGameUser/info          body: {}
→ data: 同公开总览（本人视角，含收藏率）
```

**`Role` 对象（`myRoleList` 的元素）**

| 字段 | 说明 |
| --- | --- |
| `id` | 角色记录主键（`roleInfo` 用它查）；`role_id` | 游戏内部角色 id（对应数据表 `chars.id` 系） |
| `role_name` / `avatar` / `element` / `position` | 名称、头像、属性（水/火/风/光/暗）、定位 |
| `physical_damage` / `magic_damage` / `critical_damage` / `element_damage` / `health` | 角色面板值；各自配套 `*_percentile`、`*_enum`（评级/百分位） |
| `proficiency` / `proficiency_score` / `proficiency_rating` / `proficiency_percentile` | 练度值/评分/评级/百分位 |
| `skin_collection_rate` | 该角色服装收藏率 |
| `extra_info` | **JSON 字符串**（需二次 `JSON.parse`），核心字段见下 |
| `costume_items[]` | 扁平服装列表：`{ level(0~5 突破), useChar, nameCn, name_code("内容id-皮肤序号"), icon, image, potential_num, skill_potential_num, levelIcon }` |
| `char_buff` | 羁绊/收藏类加成（`[{isPercent, statType, statValue}]` 或 `null`） |

**`extra_info`（JSON 字符串解析后）**

| 字段 | 说明 |
| --- | --- |
| `charInfo` | `{id, level, name, type, element, grade, growthGrade, inventIndex, avatar, avatarName, elementIcon}` |
| `awakeInfo` | `{imprintSlot1Level, imprintSlot2Level, imprintSlot3Level, isAwake}` |
| `costumeList[]` | 完整服装列表：`{id, designId, inventIndex, level(突破), useChar, nameCn, pickChar, potentialNum, skillPotentialNum, costumeDesign:{name, faceIcon, inventoryIllustIcon}, levelIcon, icon}` |
| `equipmentList[]` | 5 部位装备：`{id, name, slotType(0~4), grade, gradeScore, level, growthRank, growthScore, starNum, equipType, lockFlag, pickupChar, icon, mainOption[], subOption[], privateOption[]}`；每个 option：`{id, groupId, charStatType, charStatValue, charStatValueBase, charStatValueAdd, charStatIsPercent}` |
| `physicalDamage` / `magicDamage` / `physicalDefense` / `magicDefense` / `health` / `criticalChance` / `criticalDamage` / `elementDamage` / `elementResistance` | 结算后的最终面板（数值/小数） |

**可用性评估**

- 覆盖度：角色 → 服装（含突破 `level`、潜能数量 `potentialNum` / `skillPotentialNum`、`useChar` 绑定关系）→ 觉醒/刻印（`awakeInfo`）→ 装备与词条（含百分比/固定值）→ 面板。**足以作为排轴工具的 box 输入**（潜能的「点了哪几个节点」只给数量，不给具体节点；必要时让用户补选或从 `costume_items[].name_code` 映射）。
- 注意：`extra_info`、`char_buff` 等是**字符串套 JSON**；`myRoleList` 返回体约 340KB（75 角色），字段多、命名不统一（`potentialNum` vs `costume_items[].potential_num`）。
- 结构化样例（脱敏、字段齐全）见 [samples/gamekee-roster.sample.json](../samples/gamekee-roster.sample.json)。

**实测口径（2026-12-21，某真实账号）**：`myRoleList` 返回 75 角色 / 123 条 `costume_items` / 86 件装备 / 0 条解析告警；服装突破分布 +0:50、+1:16、+2:10、+3:2、+4:3、+5:42；仅 1 个角色有刻印觉醒（10/10/10）。与公开概览接口同号数据不一致（概览 `character_num=79`、`fashion_num=110`、`full_of_broken=41`），**排轴一律以 `myRoleList` 明细为准**，口径差异待查。

#### 1.3.4 产品侧注意

- **凭据处理**：用户的 `userToken` 只应留在本地（浏览器内存/localStorage 可选），**不上传我们的任何服务器、不进日志、不进仓库**；过期后要求用户重新登录获取。
- 若不想让用户交 token：备选是「手动编辑 + 导入 JSON」模式（把 `myRoleList` 的响应保存为文件导入）。
- GameKee 随时可能变更接口/加验证码/限流：适配器要做降级与明确报错；接口仅用于读取玩家自己的数据。

#### 1.3.5 GameKee ID ↔ 原始数据表 ID（抽样验证）

- **服装**：GameKee `extra_info.costumeList[].id`（以及 `designId`）**等于**原始数据表 `costumes.id`。验证：GameKee 拉德尔 4 套服装 id `102/104/105/101`（孤独生还者 / 复仇的誓言 / 暗黑骑士 / 草药猎人）对应 `game.json` 的 `costumes` id `102/104/105/101`（孤獨的生存者 / 復仇的誓約 / 暗黑騎士 / 草藥獵人）——**数值 id 一致，名称简繁不同**。
- **角色**：GameKee `role_id` / `extra_info.charInfo.id` 与 `chars.id` 的关系不稳定（示例：席比雅 `role_id=100`，而 `game.json` 中 `chars` id `100..104` 均为席比雅、`uniqueCharId=10`；拉德尔 `role_id=12`，`game.json` 中 `chars` id `10..14`、`uniqueCharId=1`）。**稳妥做法**：由该角色任意一套服装 id → `costumes[id].useUniqueCharId` → `chars.uniqueCharId`，不要直接拿 `role_id` 当 `chars.id`。
- **`costume_items[].name_code`（如 `593531-2`）**：GameKee 的「内容 id-皮肤序号」体系，≠ 游戏 id；需要单独映射表（可用 GameKee 字典 `data.json` 的 `skin[].name_code ↔ skin[].id` 对照，待建）。
- **`char_buff`**：`[{isPercent, statType, statValue}]`，为羁绊/收藏类加成，`statType` 编号与原始表 `statType` 的对应关系待确认。
- **潜能**：只有数量（`potentialNum` / `skill_potential_num`），没有点亮的具体节点 id；要与原始表 `costumeNodes` 对齐需用户补选或做假设。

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

### 2.4 自建数据集：`scripts/build-dataset.mjs`（只抽魔兽追踪者子集）

不直接分发模拟器的 `game.json`，而是用脚本读取原始表，按白名单裁剪并做外键校验，输出到 `public/dataset/<gameVersion>.json`（随仓库提交，供纯静态站直接 `fetch`）。

```bash
node scripts/build-dataset.mjs <path/to/game.json> [outDir=public/dataset]
```

**当前产物**（`public/dataset/2.41.12.json`，6.70MB，`meta.scope = "fiend-hunt"`）：

| 内容 | 量 | 说明 |
| --- | --- | --- |
| `hunts` | 79 | 全部魔兽追踪者；`deckId` / `bossCharId` / `partsGroupId` / `spStart` / `spTurn` / 阶段阈值 / `fixCriticalChain` |
| `bossParts` / `bossPartRows` | 79 组（仅 `h*` 键） | 部位（`weak`、`body`、部位 `costumeId`）与棋盘格位 `grid` / `type` |
| `decks` | 79 | 仅 `hunts[].deckId` 引用到的首领编队（`charId/costumeId/level/position/sequence`） |
| `chars` | 3728 | 白名单字段：`id/uniqueCharId/name/element/defaultCostumeId/暴击基础值/grade/growthgrade/charGrowthId/talentId` |
| `costumes` | 4425 | 白名单字段：`id/name/useUniqueCharId/skillGroupId/maxLevel/growthGroupId/designId/...` |
| `skills` / `buffs` | 4418 / 10203 | 全量（规则引擎核心） |
| `buffConditions` / `buffImmuneGroups` / `battleFieldBuffs` | 72 / 27 / 52 | 全量 |
| `costumeBursts` / `costumeNodes` / `costumeNodeGroups` | 97 / 194 / 207 | 全量（爆发与潜能） |
| `charAwake` / `charImprint` / `talentSkills` | 88 / 18 / 576 | 全量 |
| `texts.cn` | chars/costumes/talents/misc | 仅简中名称类文本（丢弃 `skillText` 等 1.4MB 文案） |
| `battleDefault` | 34 常量 | 全量 |
| `validation` | errors / warnings | 构建时写入校验结果 |

**校验**：`hunts → decks / bossCharId / bossParts[h*]` 外键、`deck.costumeId ⊆ costumes`、`deck` 数组长度对齐、`playableCostumes ⊆ costumes`；`playable` 是另一套索引不做 `chars` 外键（只记 warning）。当前：errors 0、warnings 1。

**映射**：GameKee 服装 `id` = `costumes.id`；`uniqueCharId` 用 `costumes[id].useUniqueCharId` 反查（见 1.3.5）。`playable`（88 项）与 `playableCostumes`（194 项）里 `playableCostumes` 可直接匹配服装表。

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
