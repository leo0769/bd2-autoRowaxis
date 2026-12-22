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

### Phase 2/3 原型：规则引擎 v0 + 基于 box 的自动排轴（v0 估算）
- 新增 `src/engine/units.ts`：Box 角色 → 引擎单位（服装按突破取 `skills[groupId][level]` 变体；每段系数取 buffId 中 `/Damage/` 类最大 `buffValue`；`damagePerHit = attack × (1+critChance×critDamage) × (1+elementDamage)`；普攻=1 段系数 1.0、0SP 无冷却）。
- 新增 `src/engine/battle.ts`：确定性事件模拟（SP start/turn/cap、冷却每回合 -1、行动顺序、非法动作记录 errors 不生效、逐回合与逐动作日志）；`basicOnlyPlan` / `greedyPlan` 基线。
- 新增 `src/engine/solver.ts`：Top5 选队（最高单次技能伤害，0 伤害角色不入队）+ 每单位 [普攻 + 伤害前 2 可用技能] DFS 枚举 + `(sp,cds)` 状态去重 + Beam(40) + 结果复算。
- 新增 `src/engine/engine.test.ts`（8 项）：SP/冷却/重复行动/SP 不足校验、样例 box 数值对齐、真实数据集求解、确定性、不劣于基线、**小规模穷举对照（beam=全局最优）**、选队规则。全套 19 项通过。
- 新增 `src/AutoPlanner.tsx`：页面「5. 魔兽追踪者 · 自动排轴」（选魔兽默认 #79、回合数、SP 上限；输出队伍、求解器/贪心/纯普攻对比、逐回合轴表）。`scripts/solve-fiend.ts`：CLI `npm run solve -- <box.json> [huntId] [rounds] [spCap] [beam]`。
- **用真实 box.json（75 角色/123 服装）实测**（v0 估算，10 回合，SP 上限 30，beam 40，0 约束错误）：
  - 当期魔兽 #79 GNR-GH01（暗，SP 15/+5）：求解器 855,393 ｜贪心 851,708 ｜纯普攻 357,409（较纯普攻 +139.3%）；队伍 神圣悠丝缇亚/伊柯利普斯/鲁/帕莱特/斐杰；神圣悠丝缇亚占伤害 66%+。
  - 魔兽 #1 暗食鬼（SP 20/+5）：求解器 885,608 ｜贪心 867,568 ｜纯普攻 357,409（+147.8%）。
- 文档：`docs/02-architecture.md` 新增 §8（v0 假设清单与代码结构）、`docs/04-roadmap.md` Phase 2/3 更新、`docs/05-decisions.md` 新增 D-010（v0 透明估算模型）与 D-011（求解器设计），Open Question 4 结论写入、新增 Open Question 8（待校准项：真实公式/SP 上限/冷却语义/系数口径/战报）。
- 注意：v0 未建模 buff/debuff、连锁、属性克制（只用自身 elementDamage）、站位命中、首领部位/阶段与机制，数字仅用于同模型横向比较。

### 第二轮修正：等级测伤 + 可视化轴 + 普攻回SP + 多队结构（v0.2）
- 数据集扩展：`chars` 增加基础属性（healthValue/physicalPowerValue/magicPowerValue/防御/属性等），新增 `charGrowth`、`charLevels`；重建 `public/dataset/2.41.12.json`（7.13MB，errors 0）。
- 新增 `src/engine/boss.ts`：`computeBossHp`（客户端等级血量公式，含 3 位有效数字与 `levelAdds`）、`huntMaxLevel`、`defaultHuntConfig`（rounds=10 ← deathTimeStartTurnPvE−1；spCap=20 ← battleDefault.spMaxCount；spStart/spTurn 取 hunt；basicSpGain=1）。
- 引擎：`BattleConfig.basicSpGain`（普攻 +1 SP，模拟/贪心/DFS 同步）；`ActionLog` 增加 `spDelta`、`burst`（v0=0 预留）；`solveMultiTeam`（1→2→3 队、队员不重复、每队独立 10 回合）。
- 页面 `AutoPlanner` 重做：删除「回合数 / SP 上限」输入，改为「魔兽 + 等级(1..maxLevel) + 队伍数(1~3)」；上方显示 Boss 血量与测伤结论（可击杀/第几队 T 几 / 剩余%）；轴改为网格：列=出手顺序 1~5（角色/属性/单段），行=回合（SP 起止、本轮、累计），格=「技/普」徽标 + 服装名+突破 + SP + 伤害 + 「爆 0」位；支持队伍 1/2/3 页签。
- CLI 更新：`npm run solve -- <box.json> [huntId=79] [level=1] [teamCount=1] [beam=40]`。
- 测试：新增 `src/engine/boss.test.ts` 8 项（3位有效数字、#79 Lv1~5 血量 772000/16911200/172011600/2070012300/9000000013200、#1 多级血量与单调性、defaultHuntConfig、普攻回 SP/上限、多队不重复与合计）；全套 **27 项通过**。
- 真实 box 实测（v0 估算）：
  - #79 GNR-GH01（暗）Lv.1：Boss 血量 772,000；1 队 10 回合伤害 1,004,421 → **可击杀（第 1 队 T8）**；贪心 950,239 / 纯普攻 357,409。
  - #79 Lv.4：Boss 血量 2,070,012,300；3 队合计 1,301,787（仅 0.06%）→ 未击杀 —— 暴露 v0 数值远低于实战，需校准。
- 多队说明：按官方规则「最多 3 队、1→2→3 顺序、替换过的队不可再用」做结构近似；v0 未建模换队限制/场上残留领域/阵亡/Boss 机制，仅供参考。

### 研究：爬技能 + 本期魔兽机制与标准轴拆解（v0.3 准备）
- 新增 `scripts/build-skillbook.mjs` → `public/dataset/skillbook.json`（194 套可玩服装，153KB）：从原始 `skills/buffs` 结构化解析 SP/冷却/段数/每段系数/效果（StatBuff→属性位、SkillPointBuff、EnhancedDamage、Vulnerable、Aura、Chain*、CoolTimeChange、Barrier/Heal 等）并打定位标签；文案取 `texts.cn.skillText`。标签统计：输出145、生存51、攻击增益21、持续伤害20、SP充能17、减益13、暴伤拐10、易伤9、暴击拐9、伤害增幅8、属性增伤4、连锁4、领域3、召唤3、冷却调整2。
- 新增 `src/Skillbook.tsx`：页面「6. 服装技能图鉴 · 定位标签」，可按角色/服装/标签搜索筛选，显示 SP/CD/段数/系数/效果/标签。
- 新增 `docs/07-skill-and-mechanics.md`：本期魔兽 GNR-GH01(暗) 机制（3 队替换规则、条件技能连锁≥8 团灭、领域跨队残留、多格 Boss、致命伤 fixCriticalChain、等级 5 档/旧 30 档、SP 15/+5）；文章 740834（本期魔兽·光）标准轴/三队轴/低保轴拆解（14保1、双皮互叠、队伍代码、爆发分配、潜能刚需、SP 对齐）；关键辅助数值表（海伦娜/黎维塔/芮彼泰雅/黛安娜/克蕾西亚等）；Why Top5 战力选队错；v1 模型升级清单（buff/领域/连锁/SP充能/爆发/多队/站位/校准）。
- 新增 `src/data/skillbook.test.ts` 3 项（194 条、标签识别、系数/段数/变体）；全套 30 项通过，构建通过。
- 注：GameKee 文章中「队伍代码」是游戏内战术设置分享码，无法离线解码；文章仅给出阵容/配置/分工描述，逐回合步骤在游戏内导入后查看。

### 自动排轴 v1：按定位分队（1 垫队 / 2 主队 / 3 补伤）+ 增益/易伤/领域/SP 充能入模
- 新增 `src/engine/v1/model.ts`：解析 skill buffs → 结构化效果（StatBuff 物攻/魔法/暴击/暴伤/属性伤害/增伤，按 buffApplyType 分 全体/自身/下一名友军；Vulnerable 物理/魔法/全易伤；Aura 领域取 AddBuffId 数值；SkillPointBuff SP 回升）；`buildTeamsV1` 定位分队（先锁主队拐 → 垫队取剩余跨队收益者（领域/易伤/SP 充能）→ 补伤取剩余最高伤害）。
- 新增 `src/engine/v1/solver.ts`：全局 T1..T10 时间线；换队仅能向后、旧队不再出场；切队保留领域/Boss 易伤；增益按回合递减、同名刷新不叠加、易伤按攻击类型取最高；Beam(16) 在「留队/换队 × 5 槽位动作（普攻+最强伤害技+前 2 辅助技）」上搜最大伤害；`replayV1` 确定性回放并校验；动作带 effectSummary。
- 新增 `src/engine/v1/v1.test.ts` 5 项（黎维塔/海伦娜/黛安娜/莱维亚效果解析、分队规则、垫队 T1 开领域/易伤→主队接手、确定性、时间线单调与 SP 约束）；全套 **35 项通过**。
- 页面 AutoPlanner 改用 v1：队员定位分队页签（垫队/主队/补伤）、回合走向条、格子显示施加的配合效果（增益/易伤/领域/SP 充能）、未出场队伍说明；CLI 同步 `npm run solve -- <box.json> 79 1 16`。
- 真实 box 实测（#79 Lv1，~0.2s）：1 队 黛安娜/杰尼斯/米卡艾拉/墨菲亚/索尼娅（T1 4,208）→ 2 队 黎维塔/阿里内斯/鲁/海伦娜/神圣悠丝缇亚（T2 单回合 179 万，累计 864.7 万，可击杀 T2）→ 3 队补伤未出场（无阵亡模型下主队打满更高）。Lv4（20.7 亿）仍未击杀。

### 自动排轴 v1.2 / v1.3：DOT + 爆发 + 属性克制 + 主 C 候选实测（2026-12-21）
- **DOT 入模**：`SkillV1.dots`（`DotDamage` 且 `buffTurn>0`：每回合按施放者面板算，持续 `buffTurn` 回合）；求解器/回放在**回合末**统一结算 DOT 并对 Boss 保留（换队不清），日志逐回合 `dotDamage` 与「持续伤害 X%/回合」标注；单测覆盖斐杰双皮（禁忌圣诞 200%×6、叛夜 300%×4）。
- **爆发入模**：`parseBurst` 解析 `costumeBursts`（`valueType=10` 为「伤害量+X%」，已核对 `burstText`）；取最优档位（3502 纯白圣诞 +150%×1SP → ×2.5；68002 禁忌圣诞 +100%×1SP → ×2.0）。求解器为最强伤害技能增加「开爆发」选项（额外 SP 换倍率），日志带 `burst` 与「爆发×N」；UI「爆 0」徽标改为实际显示。
- **属性克制**：`elementAdvantage`（水克火、火克风、风克水、光暗互克；克制时属性伤害 +50%，未克制 0），贯穿 `capabilities/estimateCycleDamage/unitDamage`；Boss 属性来自 `bossChar.element`，AutoPlanner 与 CLI 传入 `enemyElement`。CLI 缺省魔兽改为 **#80 量產型聖誕機器人（光，当期）**。
- **主 C 判定升级**：旧口径「单次直伤最高」→ `estimateCycleDamage`（10 回合循环：SP 供给含 4 队友普攻回 SP、冷却、爆发、DOT、克制）+ **候选实测** `solveFiendAutoMain`（取循环前 4 名候选，逐个按定位建队并模拟，取队伍总伤最高者为主 C）。
- **实测（真实 box 75 角色，box.json 不入库）**：
  - #80（光）Lv.1：主 C 候选快评 神圣悠丝缇亚=724.1万 ｜ 伊柯利普斯=687.7万 ｜ 斐杰=442.3万 ｜ 鲁=231.2万 → 仍选神圣悠丝缇亚；最终总伤 **1153.0万**（旧 v1 在 #79 为 864.7万；DOT/爆发/克制后 #79 Lv.1 为 1219.8万），垫队 1 回合 + 主队 T2 起，可击杀（Boss 267.1万）。
  - 把斐杰双皮突破调到 +5 再测：仍是她（730.4万 vs 569.2万）；原因在于该 box 她的实际配装（+5 满潜满觉醒、面板 2967、5 物理拐齐全）显著强于斐杰（+1、811）。若想按攻略「14 保 1 斐杰」走，需要用高配斐杰的 box 或引入连锁/命中格数/真实乘区校准后重评。
- 测试新增 6 项（DOT 解析/爆发档位/新主C口径/求解器 DOT 逐回合/克制关系与光Boss加成），全套 **41 项通过**；`tsc --noEmit` 与 `vite build` 通过。
- 仍未建模：连锁（chainDamageValue）、站位命中格数、Boss 条件技能与阵亡/换队强制、潜能节点（GameKee 仅给数量）、真实伤害公式校准。

### 自动排轴 v1.4：属性伤害仅在克制生效 + 出血/血气/连锁入模（2026-12-21 复盘修正）
用户指出「属性、技能数值与魔兽没互联」。复查机制后修正 4 处硬规则：
- **属性伤害只在属性克制时生效**（原先无条件吃面板 90% 属性伤害+领域，严重高估非克制角色）：克制时 属性伤害 = 面板 + 领域/增益 + 50%（GameKee 机制：属性伤害只在克制时生效，克制 +50%）。光/暗互克：打当期 #80（光），光属性神圣悠丝缇亚 0 属性伤害，暗属性斐杰吃满（面板 95.6% + 黛安娜领域 + 克制 50%）。
- **持续伤害（出血/DOT）按施放者当前面板+buff 每回合重算**（不再施放时快照）：重复施放刷新不叠加、不同服装共存、换队保留但前队 buff 已清；DOT 不吃连锁。`unitDamage` 拆为单段 `perHitDamage`，DOT 结算走 `dotTickDamage`。
- **血气叠层（dotAmp）**：解析 `EnhancedDamage subType=16` + `overLapCount/overLapMax`。叛夜 68001：每次 +3 层/上限 20，每层持续伤害 +5%，**直伤按血气层数放大**（`bloodScale`，施放前层数 + 本次自身叠加层数）；禁忌圣诞 68002：`HitTargetBuffGroupCountAddBuff` 吸收敌人身上的持续伤害效果，每个（按 Boss 部位数×现存 DOT 实例）叠 1 层、上限 40，每层 +5% 持续伤害。每场可叠约 60 层 → +300% 持续伤害。
- **连锁**：每段命中叠 1 层，每层 +10% 伤害（`battleDefault.chainDamageValue`），当回合内逐段累加、回合末归零、DOT 不吃；多段技能/队伍顺序现在有收益。
- 结果（真实 box，**#80 光 Boss** Lv.1）：主 C 候选实测 **斐杰=934.5万** ｜ 伊柯利普斯=853.3万 ｜ 神圣悠丝缇亚=473.1万 ｜ 鲁=208.2万 → **主 C 翻转为斐杰**；最终 10 回合 **1002.4万**（T5 击杀 Lv.1）；主队 海伦娜/厄尔比斯/黎维塔/鲁/斐杰，垫队 黛安娜/杰尼斯/米卡艾拉/墨菲亚/索尼娅。对照 #79 暗 Boss Lv.1：光属性神圣悠丝缇亚 吃克制+领域 → 1555.6万，重新成为主 C（说明属性互联生效）。
- 测试新增 3 项（血气解析/属性伤害仅克制/真实 box #80 回归主 C=斐杰），**全套 44 项通过**；tsc / build 通过。
- 仍未建模：**弱点部位倍率与技能命中范围（缺攻击范围网格表 / 站位模型）、潜能节点、防御减伤公式、爆发分流（出血 vs 伤害量文案）、真实战报校准**。


### 自动排轴 v1.5：命中部位/弱点 + 垫队铺 DOT + 双血气池独立（2026-12-21 再纠偏）
对照实测攻略「12月光魔兽 5 套绝望轴 74E-362E」（巴哈，绝望线 72.7E = 击杀 very hard）与 GameKee 斐杰笔记，补齐「属性/弱点/技能数值互联」的最后几块：
- **攻击范围与命中部位**（移植 BD2-PyFlow `range_indices` 共 37 种形状 → `src/engine/v1/range.ts`）：按 `attackRange/attackRangeCount`、3×4 棋盘上 Boss 部位格（`bossPartRows`）与弱点（`weakDmg>0` ×2）计算最优站位下的命中倍率 `skillPartWeight`（如 h80：純白聖誕 11、伊柯利普斯 11、斐杰 7~8）；直伤与 DOT 同乘命中部位倍率。
- **垫队为斐杰铺持续伤害**：主 C 具备吸收型血气（禁忌圣诞）时，垫队评分优先选持续伤害角色（box 有 14 个 DoT 角色），约 4 个 DOT + 黛安娜领域；T1 铺 DOT → T2 斐杰吸收满 40 层。
- **两个血气池独立**：叛夜（+3 层/上限 20）与禁忌圣诞（吸收/上限 40）分开计层 —— 合计 60 层 = 持续伤害 +300%（此前被合并为单池 40 层，只 +200%）。
- **吸收含本次自身出血**：禁忌圣诞先施加出血再吸收，首回合即可叠层。
- 实测（真实 box，#80 光 Lv.1，10 回合）：主 C 候选 斐杰=1.04 亿（快速评估）/终值 **1.10 亿** ｜ 伊柯利普斯=8393 万 ｜ 神圣悠丝缇亚=4069 万 ｜ 鲁=1887 万 → **主 C=斐杰**；垫队 莉亚特里斯/黛安娜/弗雷德/克莱/泰瑞丝（4 DOT+领域），主队 海伦娜/厄尔比斯/黎维塔/鲁/斐杰，T3 单回合 2468 万。
- 说明：模型伤害量级仍显著低于实战绝望轴（184E 级）；差距来自未建模的 **Boss「流血后逐步削弱」机制（hunt80 `armorBreak`）、潜能节点、高阶暴伤/攻击运营与真实乘区/防御公式**，以及 box 差异（攻略斐杰满破/魔法力 3551 vs 本 box 斐杰 +1/811）。当前结果用于同 box 同模型比较与轴结构输出，不等于实战击杀线。
- 测试新增 range/weak 1 项，全套 44 项通过（+1 需 BD2_BOX_JSON）。

### 竞品拆解：Dustweave（织尘）调研报告（2026-12-22）
- 仓库 `https://cnb.cool/dustweave/Dustweave`（HEAD `3f0a42f`，Dustweave 1.10.4，2026-12-22）本地克隆到 `_ref_Dustweave/` 通读：C#/.NET 8/WPF 多账号日常助手（~1,046 个 C# 源文件 / ~265 测试文件），源码公开非商业许可证 v1.0（非 OSI，禁止拷贝代码/数据）。采用 SharpMonoInjector 注入 + Harmony 补丁 + Mono.Cecil/Roslyn 动态编译 + 反射读 UI/协议；魔兽追踪者仅有日常快速战斗脚本 `DailyMonsterHunt.cs`，**无排轴/伤害模拟**。
- 最有价值参照：内置「末日之书（TotalWar）配装优化器」`src/Core/LastNight/`（约 6.8k 行）+ 原生 `dustweave-lastnight.dll`：面板编译 9 维（逐项装备/成长/潜能/觉醒/刻印，decimal/double 截断口径）、技能图编译（潜能节点 type-3/4、跨服装首个匹配 Buff ID、AddBuffId/conditionAddBuffId、爆发降序 float32 累加、overLap 上限）、三型伤害（Normal/Pure/True）逐阶段截断、固定 128 种子原生模拟、Beam 搜索 + HiGHS 整数应援分配、逐跳应援结算、离线便携 `.dustweave-lastnight`、保存读回对账。文档自述 219,436 项面板断言、1,584 项实机面板对照、4,118 技能图用例、实机两场 20/20 逐服装分精确一致（+10.39%）。
- 结论写入 `docs/08-dustweave-analysis.md`：其方法（面板编译器 + 技能图 + 逐阶段截断 + 固定种子模拟 + 实机黄金样本对账）是我们反复被打回（主C/属性/弱点/血气/连锁/伤害量级）的根本缺口；不采纳其注入读内存与源码许可边界。建议下一步先完成 #80 光 Boss 一条已知轴的逐回合数值复现（误差≤2%），再谈自动排轴质量。
