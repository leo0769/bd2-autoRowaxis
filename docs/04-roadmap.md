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

## Phase 2 · 规则引擎 + 手动排轴（下一步）

- 规则引擎（单魔兽、3×4 棋盘、单队）：SP、冷却、行动顺序、站位与攻击范围、段数倍率、暴击策略、连锁、buff/debuff 回合归属、首领部位与阶段
- 数据映射：GameKee box（角色/服装突破/潜能数量/刻印/装备/面板）→ 引擎角色实例
- 手动排轴 UI：逐轮选动作（服装/爆发/待机），实时显示 SP、冷却、伤害与冲突
- 里程碑：对当期魔兽给出一套可复现的手动轴 + 与战报误差 ≤ 2%

## Phase 2 · 规则引擎 + 手动排轴（MVP-2）

- 事件型确定性模拟器（单玩法：魔兽追踪者优先）
- 手动排轴 UI：选队、站位、逐轮行动、SP/冷却/冲突提示
- 伤害结算与逐事件日志、累计伤害曲线
- 验收：3–5 条公开轴/战报回放误差 ≤ 2%；确定性重放通过；可导出/导入存档

## Phase 3 · 自动求解（MVP-3）

- 候选阵容生成 + Beam Search + 局部搜索
- 解释输出（关键决策归因、敏感性、差多少能过）
- Web Worker、10 秒预算、可中断
- 验收：给定 box 自动出轴且不劣于手动种子；复杂度受控；界面不卡

## Phase 4 · 扩展与社区

- 公会联合战（5×5、多行动位/召唤物、换队）
- 更多首领机制脚本化
- 排轴分享（链接/图片/JSON）、对比视图、攻略作者工作流
- 若需要云端：仅做"无账号的分享码"或轻后端；不存玩家凭据

## 待决问题

见 [05-decisions.md](05-decisions.md) 的 Open Questions。
