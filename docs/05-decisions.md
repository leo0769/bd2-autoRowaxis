# 05 · 决策记录与待决问题

> 轻量 ADR：每条含背景、决定、理由、影响。推翻请追加新条目并标注取代关系，不删旧记录。

## D-001 项目定位：PVE 活动的 box 驱动排轴

- **背景**：GitHub 上无同类成品；棕塵模擬器覆盖了 box + 自动配队 + PVP 阵容。
- **决定**：只做 PVE（公会联合战、魔兽追踪者优先）的逐回合排轴（手动 + 自动）与解释；不做 PVP 阵容搜索、不做抽卡规划、不做通用配队站。
- **影响**：范围收窄，成功标准聚焦"给定 box 出可执行轴 + 误差可控"。

## D-002 数据层：自建版本化数据集，不整包搬运第三方文件

- **背景**：模拟器 `data/game.json` 字段完整；开源私服有原始表 JSON；GameKee 图鉴以文案为主。
- **决定**：以游戏原始数据表为蓝本自建数据集与提取/校验管线；开源项目仅作 schema 对照；模拟器 `game.json` 只做调研样本，不入库、不随产品分发。
- **影响**：需要一段数据工程投入；换取版本可控与合规。

## D-003 Box 来源优先级

- **背景**：box 属于玩家账号侧数据，来源选项：GameKee 练度页 / 手动录入 / JSON 导入 / 截图 OCR / 本机读游戏助手。
- **决定**：优先级 ① GameKee 练度（**已确认可行**，2026-12-21：`/v1/protected/userBindGameUser/myRoleList` 等，需用户本人 `Access-Token`）→ ② 手动编辑 & JSON 导入导出 → ③ 截图 OCR；**不做**本机读内存/注入式助手。
- **理由**：合规与安全优先；本机读取存在封号与条款风险，且与"纯静态离线"原则冲突。GameKee 是玩家自己授权的第三方平台数据，用户可自主决定是否提供 token。
- **影响**：MVP 的 box 导入以「GameKee token 拉取 + 结果缓存/导出 JSON」为主，手动编辑兜底。用户 token 只存本地（浏览器内存或可选 localStorage）、不上传我方服务器、不进日志/仓库；token 过期要给出明确提示与重取入口。GameKee 接口非官方、可能变更/限流，适配器必须可降级（无法拉取时退回 JSON 导入/手动编辑）。
- **已知缺口**：GameKee 只给潜能**数量**（`potentialNum` / `skill_potential_num`），不给具体点亮了哪几个节点；排轴若需精确节点，要么让用户补选，要么按"最优/常见点法"假设并显式标注。

## D-004 引擎自研，不复用授权 wasm

- **背景**：模拟器战斗引擎为签名 wasm，经 license/ticket 下发。
- **决定**：自研事件型确定性规则引擎（TypeScript），以数据表驱动参数；不复用、不逆向其 wasm。
- **影响**：初期精度需靠回放校准；但长期可维护、可测试、合规。

## D-005 排轴存档格式：兼容借鉴现有格式

- **背景**：`bd2sim-formation` v1 与本项目需求相近；`Browndust2-battletools` 也有 JSON 导入导出。
- **决定**：内部格式以版本化 JSON 为主，字段设计借鉴两者（尤其把暴击等随机假设显式写入存档）；提供双向转换器。
- **影响**：可与现有工具互通，便于用户迁移。

## D-006 技术形态：纯静态 + Web Worker，无后端

- **决定**：Vite + TypeScript，全静态部署；计算放 Worker；首版不设云端账号。
- **理由**：无运维、隐私友好、可离线单文件打包；分享用 URL/JSON 即可。
- **影响**：跨设备同步不可用；分享功能需另行设计（如 gist / 压缩链接）。

## D-007 首个目标玩法：魔兽追踪者（Fiend Hunt）

- **决定**（2026-12-21，用户拍板）：Phase 1–3 先做魔兽追踪者；公会联合战放到 Phase 4。
- **理由**：3×4 棋盘、最多 5 个行动位、回合短（`spStart:20 / spTurn:5` 等字段在 `hunts` 表），社区教程多、验证样本多，适合先跑通「数据 → 规则 → 排轴」闭环。
- **影响**：数据集先抽 `chars / costumes / skills / buffs / costumeBursts / costumeNodes / hunts / bossParts / battleDecks` 的魔兽追踪者子集；引擎/求解器先只支持 3×4 棋盘。

## D-008 Box 导入：先做 JSON 导入，GameKee token 拉取后置

- **决定**（2026-12-21，用户拍板）：MVP-1 的 box 入口是「导入 JSON」——用户把 GameKee `myRoleList` 接口响应保存成 `.json`（或直接粘贴文本）导入；解析在本机浏览器完成，不上传。GameKee `Access-Token` 直连拉取作为后续可选增强（快捷模式），不是前置条件。
- **理由**：零凭据托管、最安全、实现简单；GameKee 接口非官方，不把产品可用性绑在它上面。
- **实现**：`src/box/types.ts`（内部模型）、`src/box/gamekee.ts`（解析 `{code,msg,data:Role[]}` / `Role[]` / 单条 `Role` / 已规范化 Box，`extra_info` 字符串解包，`costumeList` 缺省回退 `costume_items`）、`src/App.tsx`（导入/概览/筛选/角色卡片/导出规范化 JSON）。
- **验收**：`npm test`（7 项单测）通过；`npm run build` 通过；浏览器加载脱敏样例可展示角色/服装/突破/潜能数量/刻印/装备/面板。

## D-009 数据层：`scripts/build-dataset.mjs` 自建魔兽子集，原始表不入库

- **决定**（2026-12-21）：用脚本从原始 `game.json` 抽取魔兽追踪者子集（白名单裁剪 + 外键校验），输出 `public/dataset/<gameVersion>.json` 并提交到仓库（当前 6.70MB，`2.41.12`）；原始 26MB `game.json` 不入库。
- **范围**：`hunts`(79) / `bossParts`(79 组, h* 键) / `decks`(仅 hunt 引用的 79 个) / `chars`+`costumes`（白名单字段）/ `skills`+`buffs`（全量）/ `costumeBursts`+`costumeNodes`+`costumeNodeGroups` / `charAwake`+`charImprint`+`talentSkills` / `texts.cn`（仅名称类）/ `battleDefault`；不含装备表、`skillText`、公会战数据。
- **校验**：构建时写 `validation.errors/warnings`；外键（hunt→deck/bossChar/bossParts、deck 服装 ⊆ costumes、playableCostumes ⊆ costumes）必须 0 error。
- **影响**：每次版本更新重新跑脚本即可；体积随版本增长（~7MB/版），后续可考虑按需拆表或压缩。

## D-010 v0 伤害模型：透明估算，不冒充实战

- **背景**：数据表里没有现成的官方伤害公式（技能描述是带占位符的模板，倍率只在 `buffs` 的 `DotDamage/EnhancedDamage.buffValue` 里能拿到近似每段系数；buff 系统、连锁、站位等 v0 未解析）。
- **决定**（2026-12-21）：v0 采用可解释的简化公式：`damagePerHit = attack × (1 + critChance×critDamage) × (1 + elementDamage)`，技能伤害 = `damagePerHit × repeatCount × 每段系数`，普攻 = `1 段 × 系数 1.0`；面板直接用 GameKee 结算值；SP 上限缺省 30（猜测）；只算直接伤害，忽略 buff/debuff、连锁、站位命中、首领机制、部位与阶段。
- **影响**：数字只用于**同一模型内的横向比较**（选队/排轴/与贪心基线对比），界面与文档必须标注「v0 估算，非实战伤害」；任何对外自称"最优"之前必须接入真实战报校准（误差 ≤2% 目标）。

## D-011 自动排轴 v0：Top5 选队 + Beam Search

- **决定**：选队按「最高单次技能伤害」取前 5（无伤害技能角色不入队）；每回合每单位在 [普攻 + 伤害最高的前 2 个可用技能] 中做 DFS 枚举，以 `(sp, cds)` 做状态去重，Beam 宽度 40 按累计伤害截断；输出前用 `simulateBattle` 复算，errors 必须为 0。
- **验证**：小规模穷举对照测试证明可拿到全局最优；真实 box（75 角色/123 服装）跑 10 回合 <0.5 秒（tsx 启动除外）。

## D-012 第二轮修正（2026-12-21）：规则常量校正 + 等级测伤 + 可视化轴

- **校正**（推翻 D-010 中两处猜测）：SP 上限 = 20（`battleDefault.spMaxCount`，不再猜 30）；回合数 = 10（`deathTimeStartTurnPvE = 11` 第 11 回合进入死亡时间）；**普攻回复 1 SP**（`basicSpGain=1`，原 v0 漏掉）。两者均不再作为用户输入。
- **测伤输入**：页面改为「魔兽 + 等级（1..hunt.maxLevel）+ 队伍数（1~3）」；Boss 血量用客户端公式 `computeBossHp`（社区逆向 BD2-PyFlow `monster_hunt_stats`：baseHp×等级倍率+levelAdds，3 位有效数字），给出可击杀/第几队 T 几/剩余%。
- **多队**：官方规则最多 3 队、1→2→3 顺序出场、替换过的队不可再用；v0 `solveMultiTeam` 做结构近似（队员不重复、每队独立 10 回合），未建模换队限制/场上残留领域/阵亡/Boss 机制。
- **可视化**：轴改为「回合 × 出手顺序 1~5」网格：技能/普攻徽标、服装+突破、SP 消耗/回复、伤害、爆发位（`burst=0` 占位，未建模）；队伍页签切换。
- **提醒**：v0 缺少爆发、buff/debuff、连锁、站位命中、Boss 机制与生存，实测伤害远低于实战（#79 Lv4 三队合计 130 万 vs 血量 20.7 亿），不可当实战伤害。

---

## D-013 主 C 判定改为「循环估算 + 候选实测」，并接入 DOT / 爆发 / 属性克制

- **背景**：旧主 C = 单次直伤最高（神圣悠丝缇亚 86,232）把 DOT/爆发/克制全部忽略，斐杰（DOT 主输出）被压到 6,442；用户质疑主 C 选择不成立。
- **决定**：① DOT（`DotDamage+buffTurn>0`）与爆发（`costumeBursts` valueType 10）入模；② 属性克制 +50% 属性伤害（Boss 属性取 `bossChar.element`）；③ 主 C 改为候选实测：循环估算前 4 名逐个建队模拟，取队伍总伤最高（`solveFiendAutoMain`）。
- **结果（真实 box，当期 #80 光 Lv.1）**：候选快评 神圣悠丝缇亚 724.1万 / 伊柯利普斯 687.7万 / 斐杰 442.3万 / 鲁 231.2万；最终总伤 1153.0万，仍是神圣悠丝缇亚（她 +5 满潜满觉醒 + 5 物理拐）。将斐杰双皮调 +5 后仍是 730.4万 vs 569.2万 —— 结论按 box 成立，与攻略「14 保 1 斐杰」的差异来自 box 配装（斐杰仅 +1/811 面板）。
- **提醒**：估算模型未含连锁、命中格数、Boss 机制与真实乘区，不能当实战值；等有战报校准后再判断「标准轴 vs 自动轴」。

---

## Open Questions（待决）

1. ~~**GameKee 个人练度接口**是什么？~~ **已解决（2026-12-21）**：见 `docs/03-data-sources.md` 1.3 节；`myRoleList` 返回全量 box（角色/服装突破/潜能数量/刻印觉醒/装备词条/面板）。token 方案按 D-008 后置（先 JSON 导入）。
2. ~~首个目标玩法选哪一个？~~ **已决（D-007）**：先做魔兽追踪者。
3. 数据管线走哪条：**已选「从原始表自建子集」（D-009）**；待定的是原始表的更新渠道（客户端解包 / 与开源私服协作 / 手工导出），每逢版本更新跑一次 `scripts/build-dataset.mjs`。
4. ~~暴击与随机目标的默认策略~~ → v0 采用**期望伤害**（D-010）；"必暴/不暴/随机"复现口径留待接入真实战报后一起定。
5. 是否需要兼容导入 `bd2sim-formation` 与 `Browndust2-battletools` 的存档？（倾向：是）
6. License 与项目名：待定。
7. GameKee box 的 `role_id` / `name_code` 与原始数据表 `chars.id` / `costumes.id` 的映射表怎么建与维护？（已确认 `costumeList[].id` 直接等于 `costumes.id`，`uniqueCharId` 可由服装反查；`name_code` 需另建映射，见 03 文档）
8. **待校准项**（阻塞 v0 → 实战可信）：真实伤害公式与乘区顺序、SP 上限（v0 猜 30）、cooldown 语义、每段系数取 `DotDamage.buffValue` 是否成立、buff/debuff 与连锁的数值——需要至少一场实机战报（截图/录像/逐轮伤害）。
