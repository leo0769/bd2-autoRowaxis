# 04 · 路线图

> 每个阶段都有可验收产物；前一阶段验收不过不进下一阶段。

## Phase 0 · 立项与调研（已完成，2026-12-21）

- [x] GitHub 生态检索（排轴 / 配队 / 模拟器 / 周边）
- [x] 棕塵模擬器站点剖析（数据、box schema、formation 格式、引擎边界）
- [x] GameKee 能力验证（图鉴接口可用；练度页存在；**个人 box 接口已打通**，见 03 文档 1.3 节）
- [x] 立项文档、架构草案、数据源笔记

**遗留**
- [ ] 确定项目名称、License
- [x] ~~GameKee token 方案~~ → 已定：先 JSON 导入，token 直连拉取后置为可选增强（D-008）

## Phase 1 · 数据层 + Box 导入（MVP-1，基本完成 · 魔兽追踪者 + JSON 导入）

已定：首个玩法 = 魔兽追踪者（D-007）；box 入口 = JSON 导入，token 拉取后置（D-008）。

**Box 导入（已上线）**
- [x] 工程脚手架：Vite + React + TypeScript + Vitest（`npm run dev` / `npm test` / `npm run build`）
- [x] 内部 Box 模型 `src/box/types.ts`
- [x] GameKee 解析器 `src/box/gamekee.ts`：接受 `{code,msg,data:Role[]}` / `Role[]` / 单条 `Role` / 已规范化 Box；解包 `extra_info`；`costumeList` 缺失回退 `costume_items`；输出 warnings；规范化导出
- [x] 页面 `src/App.tsx`：文件/粘贴/脱敏示例导入，概览（角色/服装/突破分布/满破/高破/觉醒/装备），搜索与属性筛选，角色展开（服装突破与潜能、装备词条、面板、刻印），导出规范化 box JSON
- [x] 单元测试 7 项（`src/box/gamekee.test.ts`）通过；类型检查与生产构建通过
- [ ] 手动编辑（补录潜能节点等）

**数据层（已完成）**
- [x] `scripts/build-dataset.mjs`：从原始 `game.json` 抽魔兽追踪者子集 → `public/dataset/<gameVersion>.json`（当前 `2.41.12`，6.70MB，warnings 1 / errors 0）；含 `hunts` 79、`bossParts` 79 组、`decks` 79、`skills` 4418、`buffs` 10203、`battleDefault` 34 常量等
- [x] 外键校验：hunt→deck/bossChar/bossParts、deck 服装 ⊆ costumes、playableCostumes ⊆ costumes
- [x] `src/data/dataset.ts` 加载器 + 4 项数据集测试；页面新增「4. 魔兽追踪者 · 数据预览」列表
- [x] GameKee ↔ 数据表映射：`costumeList[].id == costumes.id`（已验证）；`uniqueCharId` 由服装 `useUniqueCharId` 反查；`name_code` 映射待建

**验收**：导入 GameKee `myRoleList` JSON 可视化 box（已达成，含真实 75 角色/123 服装回归）；数据集校验 0 报错（已达成）。

## Phase 2 · 规则引擎 + 手动排轴（v0 已完成 · 2026-12-21）

- [x] 规则引擎 v0 `src/engine/battle.ts`：SP（start/turn/cap）、冷却、行动顺序、普攻/技能、非法动作校验、逐回合日志
- [x] Box → 引擎单位 `src/engine/units.ts`（技能变体按突破取下标、伤害系数取 Damage 类 buff、GameKee 面板期望伤害）
- [x] 手动 Plan 结构与校验（`Plan = PlanStep[][]`，`validatePlan`；完整手动编辑 UI 待做）
- [x] 自动求解 v0 `src/engine/solver.ts`：选队 + Beam Search + 贪心/纯普攻基线 + 穷举对照测试
- [x] 页面「5. 魔兽追踪者 · 自动排轴」与 CLI `npm run solve -- box.json 79 10 30 40`
- [ ] 手动编辑轴 UI（拖拽/开关服装）、逐轮回放
- [ ] 单位/规则校验：8 项引擎测试 + 实机战报误差校准（**未做，v0 模型为估算**，见 docs/02 §8）

## Phase 3 · 自动求解（v0 原型已随 Phase 2 落地）

- [x] 候选阵容生成（**v1 定位分队：1 队垫队(领域/易伤/SP充能) → 2 队主队(拐在前主C最后) → 3 队补伤**）+ 全局时间线 Beam + 状态去重
- [x] 增益/易伤/领域/SP 充能/普攻回SP 入模（v1）
- [x] **DOT / 爆发 / 属性克制 +50% 入模；主 C 改为「循环估算前 4 候选逐个建队实测取最高」（v1.3）**
- [x] CLI 缺省当期魔兽 #80（光）；UI 与 CLI 同步
- [ ] 连锁、站位命中、Boss 条件技能、阵亡与换队强制
- [x] 解释输出基础版：逐回合动作/SP/伤害与角色伤害占比（页面 + CLI）
- [ ] 解释增强（为什么选这步、敏感度）、选队更优启发式（SP 效率/冷却/增益）
- [ ] buff/debuff、连锁、站位命中、首领机制接入后再谈"最优"

## Phase 4 · 扩展与社区

- 公会联合战（5×5、多行动位/召唤物、换队）
- 更多首领机制脚本化
- 排轴分享（链接/图片/JSON）、对比视图、攻略作者工作流
- 若需要云端：仅做"无账号的分享码"或轻后端；不存玩家凭据

## 待决问题

见 [05-decisions.md](05-decisions.md) 的 Open Questions。
