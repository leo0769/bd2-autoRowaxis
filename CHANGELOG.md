# Changelog

记录项目每一天的实质进展（调研、决策、代码、数据、修正）。

## 2026-12-21

### 立项
- 正式立项 `bd2-autoRowaxis`：面向《棕色尘埃 2》PVE 活动（公会联合战 / 魔兽追踪者）的 box 驱动排轴工具。
- 写入立项说明（`docs/00-charter.md`）、架构草案（`docs/02-architecture.md`）、路线图（`docs/04-roadmap.md`）、决策记录（`docs/05-decisions.md`）。

### 调研
- GitHub 检索：确认无「读 box → 自动 PVE 排轴」成品。记录 3 个直接相关项目：`accleracter/Browndust2-battletools`（MIT，纯离线排轴，需手填面板）、`secondt732-source/bd2-assistant`（box → 配队/分装，逐回合流程来自 GameKee 攻略）、`automachete/bd2-tactical-sim`（Rust 模拟 + MCTS，开发中）。排除 PVP/攻略浮窗/练级等无关仓库。详见 `docs/01-landscape.md`。
- 剖析棕塵模擬器（`bd2-simulator.xcz.app` 及国内镜像 `cn-bd2-simulator.xcz.app`）：抓取 `<base>/data/game.json`（26.3MB，`gameVersion 2.41.12`，47 键）并整理数据字典、`account`（box）schema、`bd2sim-formation` 排轴格式（含 `replayCrit` 等字段）、Worker + 签名 wasm 引擎与功能范围。
- 验证 GameKee：带 `game-alias: zsca2` 等头可调用 `/v1/bdRoster/query-role-list`、`/v1/bdRoster/query-role-list-json`，返回全量图鉴字典（非个人 box）。确认个人练度页 `https://www.gamekee.com/user/zs/index/{uid}.html` 存在；个人 box 接口待抓包确认（`docs/03-data-sources.md` 1.3 节）。
- 调研开源私服数据表来源：`yoncodes/BD2PS`（420 张表，版本陈旧）、`Flechazo098/bd2`（活跃）、C# 服务端仓库等。

### 决策
- D-001 ~ D-006 见 `docs/05-decisions.md`：PVE 排轴定位、自建版本化数据集、box 来源优先级、自研引擎、借鉴排轴存档格式、纯静态 + Worker。

### GameKee 个人 box 接口打通（同日追加）
- 确认 `POST /v1/userBindGameUser/getOtherGameUserInfoByGameUid`（公开，body `{game_uid, game_id:50118}`）只返回总战斗力、收藏率与 2 个展示位角色，不够排轴。
- 打通需登录态（`Access-Token: <userToken>`）的完整 box 接口：
  - `POST /v1/protected/userBindGameUser/myRoleList` → 75 角色 / 123 套服装（含角色等级、服装突破 `level 0~5`、`potentialNum`/`skill_potential_num`、`extra_info.awakeInfo` 刻印觉醒、`extra_info.equipmentList` 装备词条、最终面板 `physicalDamage` 等）；
  - `roleInfo`（按 `id` 查详情）、`myBattleList`（游戏内保存阵容，含 `name_code/level/sequence`）、`myGameUserList`、`refresh`、`info`；`myEquipment` 本账号返回 null。
- 写入 `docs/03-data-sources.md` 1.3 节（认证、接口表、`Role`/`extra_info` 字段说明、产品侧凭据注意事项），新增脱敏样例 `samples/gamekee-roster.sample.json`；更新 `docs/01-landscape.md`、`docs/04-roadmap.md`、`docs/05-decisions.md`（D-003 更新、Open Question 1 已解决并新增映射表问题）与 README。
- 遗留：潜能只有数量无具体节点；`role_id`/`name_code` 与原始数据表的映射待建；token 本地保管与过期方案待定。

### 决策落定：魔兽追踪者优先 + Box 走 JSON 导入
- D-007：首个目标玩法定为**魔兽追踪者**（3×4 棋盘、5 行动位；Phase 1–3 不做公会联合战）。
- D-008：box 入口定为 **JSON 导入**（GameKee `myRoleList` 响应文件/粘贴文本）；GameKee token 直连拉取后置为可选增强。
- 更新 `docs/04-roadmap.md`（Phase 1 进行中清单）、`docs/05-decisions.md`（D-007/D-008、Open Questions 1/2 关闭）、`docs/03-data-sources.md` 1.3.5 节（GameKee id ↔ 原始数据表 id 抽样验证：`costumeList[].id == costumes.id`，`uniqueCharId` 经服装反查，`role_id` 不直接对齐）。

### Phase 1 代码：Box 导入原型（Vite + React + TypeScript + Vitest）
- 脚手架：`package.json` / `tsconfig.json` / `vite.config.ts` / `index.html` / `src/main.tsx` / `src/styles.css`。
- `src/box/types.ts`：内部 Box 模型（角色/服装/装备/词条/面板/觉醒刻印）与槽位常量。
- `src/box/gamekee.ts`：`parseGameKeeRoster` 解析 `{code,msg,data:Role[]}` / `Role[]` / 单条 `Role` / 已规范化 Box；解包 `extra_info` 字符串；`costumeList` 缺失时回退 `costume_items`；非法条目跳过并记 `warnings`；`summarizeBox` 统计突破分布/满破/高破/觉醒/装备。
- `src/App.tsx`：文件选择 / 粘贴 JSON / 载入脱敏示例；概览 chips 与 +0~+5 分布；角色搜索与属性筛选；角色卡片展开显示面板、服装表（突破 ●○、潜能/技能潜能）、装备词条、刻印；导出规范化 box JSON。全程本地处理。
- 测试：`src/box/gamekee.test.ts` 7 项通过；`tsc --noEmit` 通过；`vite build` 通过（产物 ~234KB JS）。
- 待做：数据层 `build-dataset.mjs`（魔兽追踪者子集）、手动编辑、真实全量 `myRoleList` 回归。

### Box 导入指南
- 新增 `docs/06-box-import-guide.md`：GameKee 练度页 → F12 控制台一行取数（`myRoleList` 响应 `copy()` 到剪贴板）→ 粘贴进工具「解析下方文本」；备选 Network 面板手动复制 / curl；附常见报错与安全提醒。
- 页面「1. 导入 box」内嵌可折叠的「怎么从 GameKee 拿到这段 JSON？」指引；README 文档表加入指南链接。

### 真实 box.json 回归（本地测试，数据不入库）
- 用用户的 GameKee `myRoleList` 导出 `box.json`（`{code:0,msg,data:[...]}`，约 416KB）实测解析：**75 角色 / 123 套服装 / 0 warnings**；
  - 服装突破分布：+0:50、+1:16、+2:10、+3:2、+4:3、+5:42（满破 42、高破 47）；
  - 装备 86 件（55 角色有装备，20 角色无装备）；潜能+技能潜能计数合计 294；
  - 刻印觉醒：1 人 10/10/10，其余 74 人 0/0/0；属性分布 水15 风17 火11 暗17 光15。
- 与 GameKee 概览接口（`getOtherGameUserInfoByGameUid`）口径存在差异：概览 `character_num=79`、`fashion_num=110`、`full_of_broken=41` vs `myRoleList` 的 75 / 123 / 42 —— 待对齐统计口径（可能：概览含未入 myRoleList 的角色、服装计数去重/含图鉴口径不同），排轴以 `myRoleList` 的角色×服装明细为准。

### Phase 1 数据层：魔兽追踪者子集（自建数据集）
- 新增 `scripts/build-dataset.mjs`：从原始 `game.json`（26MB）按白名单抽取魔兽追踪者子集，输出 `public/dataset/<gameVersion>.json` + `index.json`；构建时写 `validation.errors/warnings`。
  - 产物 `public/dataset/2.41.12.json`（6.70MB）：`hunts` 79、`bossParts` 79 组(h*)、`decks` 79（仅 hunt 引用）、`chars` 3728（裁剪字段）、`costumes` 4425（裁剪字段）、`skills` 4418、`buffs` 10203、`buffConditions` 72、`costumeBursts` 97、`costumeNodes` 194、`costumeNodeGroups` 207、`charAwake` 88、`charImprint` 18、`talentSkills` 576、`texts.cn`（名称类）、`battleDefault` 34 常量。
  - 校验：errors 0 / warnings 1（`playable` 为另一套索引，仅 15/88 能与 `chars.id` 直接匹配，不做外键）。
- 新增 `src/data/types.ts`、`src/data/dataset.ts`（`loadHuntDataset` / `huntDisplayName` / `summarizeHunt`）。
- 新增 `src/HuntPreview.tsx`：页面「4. 魔兽追踪者 · 数据预览」列表（首领名、SP 起始/每回合增长、固定连锁、部位数与名称、阶段阈值、筛选）。
- 测试：`src/data/dataset.test.ts` 4 项（meta/统计自洽、battleDefault 常量、79 个魔兽外键完整、展示辅助）；全套 11 项通过；`tsc` 与 `vite build` 通过；dev server `/dataset/index.json`、`/dataset/2.41.12.json` 返回 200。
- 文档：`docs/03-data-sources.md` 新增 2.4 节（自建数据集清单与校验）、`docs/04-roadmap.md` Phase 1 收尾 + Phase 2 清单、`docs/05-decisions.md` 新增 D-009、`README.md` 状态更新。
