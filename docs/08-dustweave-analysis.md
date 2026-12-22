# 08 · Dustweave（织尘）拆解报告与对 bd2-autoRowaxis 的启示

> 调研日期：2026-12-22。对象：https://cnb.cool/dustweave/Dustweave（本地克隆 `E:/备份/workbuddy/Work/逆向/_ref_Dustweave`，HEAD `3f0a42f`，`release: Dustweave 1.10.4`，2026-12-22 01:03 +0800）。
> 目的：弄清这个软件到底是什么、怎么读号/怎么算战斗/怎么搜索，和我们「魔兽追踪者 box 驱动自动排轴」的关系，以及能学什么、不能碰什么。

---

## 0. 一句话结论

**Dustweave 是 BrownDust II 的 Windows 多账号日常自动化+内置工具箱，不是魔兽追踪者排轴工具。** 它和排轴最相关的是内置的 **末日之书（TotalWar / Last Night）配装优化器**：一套「逐项面板编译 → 技能图编译 → 原生战斗内核 → 固定种子实机对账 → Beam + HiGHS 求解」的完整工程，**0 游戏连接也能离线跑**。它没有魔兽追踪者（Monster Hunt）的排轴/伤害模拟；魔兽项只有「选最高级 → 快速战斗 → 校验奖励」的日常脚本。

**对我们的核心启示不是抄代码（许可证也禁止），而是它验证数值的方法论**：我们昨天被反复打回（主 C 选错、伤害量级差 60~100 倍、属性/弱点/血气/连锁漏项），根因是**一直在用近似公式猜，没有做「客户端语义 → 完整技能图 → 逐阶段截断伤害 → 实机对账」这一整套**。Dustweave 的末日之书优化器正是按这套标准做出来的，虽然玩法不同，但工程范式可直接借鉴（独立实现）。

---

## 1. 仓库基本盘

| 项 | 内容 |
| --- | --- |
| 定位 | 免费、源码公开的 BD2 多账号日常助手 + 内置工具箱（官方声明不卖激活码/会员） |
| 形态 | Windows x64 桌面应用（WPF），内置 .NET 8 运行时（Portable）或依赖系统 .NET 8（Lite） |
| 技术栈 | C# / .NET 8 / WPF；内嵌 Harmony、Mono.Cecil、Roslyn、SharpMonoInjector、HiGHS（MILP 求解器）、原生 C++/C DLL（末日之书核） |
| 规模 | `src/**/*.cs` 约 **1,046** 个；`tests/` 约 **265** 个文件；仓库 92MB；CHANGELOG 119KB，持续高频更新（截止 2026-12-22 仍在发版） |
| 许可 | **Dustweave Source-Available Non-Commercial License v1.0**：允许个人学习/研究/本地修改，允许免费原样转发完整官方包；**禁止商用、付费墙、改包公开分发、移除声明**；1.9.3 及更早才是 MIT。→ **不是 OSI 开源，不能复制代码/资源进我们项目** |
| 仓库不含 | 游戏程序集、账号会话、抓包库存、回放数据、Python/ok-bd2 源码（明示） |
| 语言 | 简中 / 繁中 / EN，浅色/深色/跟随系统 |
| 依赖来源 | CNB Releases / 夸克网盘；单源维护（原本独立小工具已并入） |

---

## 2. 它实际干什么（模块地图）

`src/` 顶层模块：

- **桌面与宿主**：`Desktop`（WPF UI/主题/多语言/窗口协调）、`Core`（日常任务状态机/调度/恢复/存储/插件契约）、`Accounts`（账号身份、受保护会话存储）、`Bootstrap`/`Launcher`/`Updater`/`Packaging`。
- **游戏连接与运行时**：`Connection`、`Compatibility`、`Runtime`、`Shared/Ipc`。证据：
  - `src/Runtime/Loader.cs`：内置 `BD2Daily.Harmony.dll`，`AppDomain.CurrentDomain.AssemblyResolve` + Harmony；
  - `src/Runtime/GuildRuntime.cs`：`Harmony.Patch(info/response)` 拦截协议响应；
  - `src/Connection/Bridge.cs`：Unity/Mono 进程内的 `Bridge`，反射访问 `MonsterHuntUI`、`BattleResultUI` 等，读 UI 组件、字段、点击目标；
  - `THIRD_PARTY_NOTICES.md`：**SharpMonoInjector**（内联源码，注入 Mono 进程）、Harmony、Mono.Cecil、Roslyn；
  - `docs/ARCHITECTURE.md`：`src/Runtime` 是「按用户本机客户端动态编译」的源码输入，桌面 .NET 8 不能直接注入游戏，靠 `Shared/Ipc` 命名管道共享契约。
  - ⇒ 本质是 **代码注入 + 运行时补丁 + 反射/内存读状态 + 模拟 UI 点击**，带账号封禁/条款风险，作者也有免责声明。
- **日常任务**：签到、小屋、经营餐厅、亲密度、免费抽、装备分解/精炼/制作、狩猎、派遣、镜中之战、活动战斗、救赎之塔扫荡、任务/通行证、邮箱、跑商、地图采集、周常、多账号轮换/Sandboxie 多开、定时队列等。
- **内置工具（约 15 个）**：末日之书配装优化器（LastNight）、定时镜中之战、自动钓鱼、领地自动化、装备助手、技能练习、死魂之盘规划、连连看、音游、使徒运气防守、SECRET VISION、恶魔猎人：怒火边缘（`FiendHunter`，是迷你游戏不是魔兽）、无限抽抽乐、MANSION RUNAWAY、潘多拉大逃脱。
- **插件系统**：通用插件契约 API 4（`ToolPluginApi`、`ToolHost`），侧栏「插件」市场可装「战术教材」等（插件本体不在本仓库）。
- **魔兽追踪者（Monster Hunt）**：`src/Core/DailyMonsterHunt.cs` —— **只做日常快速战斗**：读 `MonsterHuntUI` 状态（Season/MonsterHuntId/Level/DailyHighestDamage/LevelRecord/Practice），选最高级 → 点快速战斗按钮 → 用服务端响应与缓存核对结算与奖励，`Run()` 甚至已标记 `feature_removed` 的兼容路径。**没有排轴/编队/伤害模拟/技能顺序**。

---

## 3. 重点：末日之书优化器（LastNight）拆解

文档：`docs/LAST_NIGHT_OPTIMIZER.md`；代码：`src/Core/LastNight/`（30 个 C# 文件，共约 6,782 行）+ `src/LastNight/assets/dustweave-lastnight.dll`（原生核，文档提到的 `native/bd2arena-core/include/last_night.h` 源码不在本仓库）；另 `src/Soul/native/` 是死魂之盘的原生 C++ 源码，同样风格。

### 3.1 产品目标与约束

1. 用宿主租约读当前账号已持有服装、成长、潜能、实体装备、当前末日之书配置；
2. **独立于应援倍率**优化前排：编成、行动顺序、模式内潜能绑定 `ConnectPotentialCostume`、同角色共享装备；明确「**绝不以面板攻击或倍率之和替代战斗模拟排序**」；
3. 保持前排伤害不降的前提下，释放无战斗影响装备，再优化后排应援装备（HiGHS 整数规划）；空槽合法、不假设武器/防御槽无关；
4. 展示基线→结果（纯前排战斗伤害、应援倍率、最终结算分、逐角色换装清单、计算上限与输入状态）；
5. **计算不自动保存、保存不自动战斗**；
6. 失败/中断可续算；保存与服务端对账（对手动修改保留冲突）。

### 3.2 数值栈（我们最该学的部分）

| 层 | 文件 | 关键做法 |
| --- | --- | --- |
| 面板编译 | `LastNightPanels.cs` (542 行) | 从客户端表 `CharTable / CharGrowthTable / CharLevelTable / CostumeNodeTable / CostumeNodeGroupTable / CharAwakeTable / CharAwakeGrowthTable / CharImprintTable / EquipmentOptionTable / BattleDefaultTable / WorldBuffTable` 逐项算 9 维面板（生命/物攻/魔攻/物防/魔防/暴击/暴伤/属伤/属抗）；基础×成长、(装备、账号累计、潜能、觉醒刻印) 分项贡献；保留 `decimal`/`double` 与截断口径（`Truncate(value,4)` 等）；按元素/角色/可换词条分桶；一次编译、后续评估不再解析 JSON |
| 技能图编译 | `LastNightSkills.cs` (202 行) | 编译服装技能 + 潜能节点 + 爆发：`SkillTable`/`CostumeBurstTable`；节点 type-4 改基础技能、type-3 按位序插效果；**跨同角色服装按原生顺序取首个匹配 Buff ID**；`AddBuffId` / `conditionAddBuffId` 子 buff 递归；`modifyBuff*` 字段叠加；爆发按已解锁等级降序、`float32` 累加后一次叠加；效果数值含 `buffValue/magicValue/buffTurn/overLapCount/overLapRedeucePerTurn/overLapMax` |
| 伤害结算 | `LastNightDamage.cs` | 明确区分 **Normal / Pure / True** 三类伤害，各阶段 `Truncate` 顺序不同；Normal：基础截断 → 暴击（非 True 才暴击）→ 防御 `round(max(0,1-Def),4)` → 承伤 → `Truncate(value*round(Amp,4))`；Pure 暴击后再截断、不吃防御/承伤；True 不暴击不吃防御；之后乘连锁、附加连锁（非 True 且>0）、特殊目标加成（Normal 截断 / 其他乘）、True 的最终乘区；**应援 cheer 在每一跳内部生效、不是最后统一乘**；最后 `max(value, MinimumDamage)`；**double→decimal→Truncate**，避免二进制浮点边界差异（例如 0.1 类边界） |
| 原生战斗核 | `LastNightNativeKernel.cs` (328 行) + dll | ABI 3；20 行动者；无限连击；敌方不死；事件/回调：伤害回调（`LastNightResolvedHit`）、面板/增益回调、取消回调；`prefix` 恢复/续算；批量 `EvalCatalog`；**固定 128 随机种子**，仅当所有随机分支经浮点桶证明唯一确定才走确定性单次捷径；`-O3` 且禁用 fast-math 保位级一致 |
| 应援整数规划 | `LastNightSupportOptimizer.cs` | 按可互换物品分组 + 佩戴者约束 → HiGHS 整数模型；`truncate(growth*0.001,2)%` 的单套贡献、5 槽合算余数显式建模；不证最优就不标「最优」 |
| 搜索 | `LastNightFrontlineSearch.cs` (1014 行) | 确定性可续算 Beam（宽 1..64）；邻域：编成/顺序/潜能绑定/换装；记忆化候选（32..200000）；`Next/Parent/Neighbor` 游标可持久化断点续算；时间片调度；自适应两阶段（前排无提升 30/120/300s → 收缩前排、放大后排预算） |
| 评估器 | `LastNightSettlementEvaluator.cs` (540 行) | 固定 128 种子、前排独立目标、结构锁 + 后排分配 + 逐跳应援最终结算；测试用人工评估器绝不暴露给用户 |
| 离线/导入导出 | `LastNightOffline.cs` | 捕获账号 → 立即释放游戏租约 → 离线计算；`.dustweave-lastnight` 便携文件（同级临时文件原子写，不含凭据/待决保存/缓存/远端游标）；导入重校验账号与库存并用本地内核重算 |
| 存读导航 | `LastNightSave.cs` / `LastNightNavigation.cs` | 组合读写 `TotalWarDeckSaveRequest` 一次保存并读回核对；避免旧包装的自动默认保存；部分写回中间态自动续完同一目标；冲突保留用户手动修改 |

### 3.3 它们的验证规模（文档自述，可作标准参考）

- 离线：**219,436 项面板公式对照**、**1,584 项实机运行态面板对照**、**4,118 项技能图用例**、1,537,344 次共享状态缓存与 225,153 项持有者索引断言、8,192 候选单/16 线程等价核验、613 项导航/保存/工作流回归、252 项 UI 检查。
- 实机（2026-11-23 授权验收）：同一账号成长下，原配置预测 `21,506,651,628`、优化配置预测 `23,741,009,530`（**+10.39%**），两场真实战斗总分与 20/20 逐服装分**精确一致**；联合保存/读回/恢复通过。
- 边界声明：不保证“全局最优”，只证已测账号配置下的口径一致；原生核是实验性 ABI；不宣称对所有未来机制普适。

### 3.4 它明确不做/不适合我们的地方

- **不建模魔兽追踪者**：没有 Boss 部位/弱点/`weakDmg`/`armorBreak`/`fixCriticalChain`/Boss 条件技能/团灭换队/多队 1→2→3 机制；其核是 TotalWar 定制（20 行动者、无限连锁、敌方不死、不套用普通属性克制乘区）。
- **数据依赖注入读号**：面板/技能库存来自运行中客户端内存与表；我们坚持离线/合规路线（GameKee box JSON + 自建数据表），只能借结构，不借管线。
- **原生核闭源**：最核心的 `last_night.h`/战斗事件顺序未在仓库公开（只有 C# 桥接与 ABI 结构体），所以「学它的数值细节」能拿到的是 C# 层的面板/伤害/技能图与文档声明的语义，拿不到原生核全部事件循环。

---

## 4. 与 bd2-autoRowaxis 对比

| 维度 | Dustweave（织尘） | bd2-autoRowaxis（我们） |
| --- | --- | --- |
| 目标 | BD2 多账号日常自动化 + 16 工具（末日之书配装优化是最强项） | 魔兽追踪者 PVE：box → 排轴/测伤 → 自动轴 |
| 数据来源 | 注入/Harmony 读运行中客户端状态 + 客户端表 | GameKee `myRoleList` box JSON；自建魔兽数据集（原始表抽的 6.7~7.1MB 子集） |
| 数值模型 | 面板编译 + 完整技能图 + 三型伤害逐阶段截断 + 原生事件核 + 固定种子 | TypeScript 近似公式：攻击×暴击期望×属性×增幅×易伤×连锁×段数×系数×部位倍率；DOT/血气/爆发后补 |
| 已覆盖机制 | 末日之书规则（潜能绑定/觉醒/刻印/世界效果/应援结算/三型伤害/Pressure） | 属性克制、DOT/血气叠层（近似）、部位命中×弱点（近似最优站位）、连锁、爆发、SP/冷却、多队换队、领域/易伤/增伤、10 回合 |
| 未覆盖/近似 | 魔兽 Boss 机制与部位/弱点/出血 | **Boss 流血削弱 `armorBreak`、Boss 条件技能与团灭、防御/减抗公式、潜能节点、真实精准截断、真实站位/攻击目标规则、固定种子随机模拟、实机对账** |
| 求解 | 前排 Beam 搜索 + 邻域（编成/顺序/潜能/装备）+ HiGHS 应援；全基于真实模拟评估 | 启发式定位分队 + 候选主 C（循环估算前 4 名逐个建队 beam）+ 逐回合 DFS/beam（8~32） |
| 验证 | 20 万+ 断言、实机逐件对账、固定种子 | 45 项 Vitest；仅 1 项需真实 box；**无实机战报对齐** |
| 工程形态 | C#/WPF 桌面、1,046 源文件、IPC/插件/多开/恢复/多语言/OTA | Vite+React+TS 静态网页 + CLI，约 2,000 行核心 |
| 许可 | 源码公开非商业许可 v1.0（限制多） | 尚未定 License（Open Question） |
| 合规 | 注入+运行时补丁+反射操作 UI 自动执行（有条款/封号风险） | 离线、只读第三方 Json、不注入不读内存不自动点击 |

---

## 5. 从 Dustweave 反观：我们为什么一直「不对味」

对照它的做法，我们之前的问题不是“公式差一点”，而是**工程层级缺失**：

1. **没有权威语义来源**：属性伤害只克制生效、连锁每段 10%、弱点 ×2、`armorBreak`、血气两池 20+40、爆发「伤害量/出血伤害量」分流……每一条都是被打回后临时查资料补。Dustweave 是把客户端表字段、技能图、效果顺序、截断点全部当成一等公民编译出来，并用 20 万+ 样本钉死。
2. **面板口径混淆**：我们直接吃 GameKee 的 `physicalDamage/magicDamage` 当作最终面板（box 里神圣悠丝缇亚 2,967、斐杰 811），没有自己从 `CharTable/成长/装备/觉醒/潜能/领域` 重算，也不清楚 GameKee 是否含某些加成；Dustweave 从零编译并逐项对账。
3. **技能不是「一个系数+buff列表」**：它有潜能节点改基础技能/插效果、跨服装同角色首个匹配 Buff、`AddBuffId/conditionAddBuffId` 子效果、效果顺序（前置减抗/后置）、爆发多档累加、冷却/SP 递减、`overLap` 叠层上限、条件触发；我们只用 `buffId` 第一层 + `buffValue` 近似，所以斐杰“双皮互叠、血气 20+40”要等被打回才补。
4. **随机与截断不严谨**：我们用暴击期望粗略乘，未对齐固定种子与逐阶段 `Truncate`（double→decimal）；结算差几个百分点就足以翻转主 C。
5. **没有实机黄金样本**：Dustweave 敢宣称 20/20 逐服装分精确一致；我们的估算模型连量级都差 60~100 倍，且没做过一场实机逐回合对账。
6. **求解建立在估算分数上**：它的搜索评估器就是真实战斗核；我们的 beam 用近似伤害，所以“选主 C / 配队”本身是错的前提。

---

## 6. 建议我们采纳的做法（合规前提：只学方法，不抄代码/数据）

### P0 · 数值内核重建（最高优先级）

1. **建立自有数据集版本化管线**（已有雏形 `scripts/build-dataset.mjs`）→ 补全 `CharTable/CharGrowthTable/CharLevelTable/CostumeNodeTable/CostumeNodeGroupTable/CostumeBurstTable/CharAwakeTable/CharAwakeGrowthTable/CharImprintTable/EquipmentTable/EquipmentOptionTable/BattleDefaultTable/MonsterHunt*Table` 字段清单（可读客户端原始表；不照搬 Dustweave 私有导出）。
2. **写「面板编译器」**：从 box 的服装/突破/潜能/觉醒/刻印/装备词条逐项重建 9 维面板与最终值，和 GameKee 展示值做对照回归（允许差异要有解释）。
3. **写「技能图编译器」**：服装变体 × 潜能节点 × 爆发档（降序 float 累加）× buff 递归（AddBuffId/condAddBuffId）× 效果顺序 × 叠层上限；产出不可变 `SkillGraph`，求解时零 JSON 解析。
4. **逐击伤害函数**：Normal/Pure/True 分流吗（魔兽至少先做普通+固伤）、逐个乘区顺序与 `Truncate` 到小数点后 4 位、连锁/部位/弱点/属性克制/增伤/易伤、DOT 结算时点、血气池独立；用「固定场景金样例」逐项断言。
5. **求解器只吃模拟结果**：主 C/分队/轴全部用模拟值打分，删掉启发式近似评分；固定随机种子（暴击按种子模拟或按策划是否可必暴选择期望模式并明示）。

### P1 · 魔兽专属机制补齐（按 hunt 逐个上）

- `armorBreak`（本期「流血达标后 Boss 逐步削弱」）——先查清字段语义（`count/rate/target/type/value/throttle`），从公告/实测推规则并写单测。
- `bossParts/bossPartRows`：`weakDmg` 真实倍率（客户端弱字段是布尔，服务端表 `weakDmgValue` 可为 1~9；先用公开资料核对再实现）、每部位独立血量/弱点。
- 攻击范围形状（已移植 `range.ts`）接入**真实站位**（角色 3×4 格位、阵型顺序/前后排）与目标选择规则，而非“最优站位”上界。
- Boss 条件技能/换队规则/团灭/虚脱/阵亡与敌方回合伤害；多队 1→2→3 时间线；Boss 阶段血线阈值与 `fixCriticalChain` 致命伤。
- 潜能节点与技能潜能（GameKee 只给数量 → 要么用户补选、要么在 box JSON 导入时用 OCR/导出补；**不能默认全满**）。

### P2 · 验证与求解工程

- **战报黄金集**：至少 3 组「同 box + 同轴 + 实机每回合伤害/总伤」样本；目标误差 ≤2%；每次改公式跑回归。
- 求解：固定种子批量评估 + beam/邻域（编成/顺序/技能/爆发档/换队回合）+ 状态去重 + 可恢复计算游标；浏览器侧放 Web Worker。
- 输出：可复现轴 JSON（每回合每槽动作、爆发档、SP 前后、冷却、DOT 池/血气层、累计伤害）、导入导出、和参考轴（battletools / `bd2sim-formation`）对比。

### 不做什么（边界）

- **不要**学习它的 SharpMonoInjector/Harmony/反射读内存/模拟点击；我们坚持离线、只读用户主动导入的 box JSON 与公开表。
- **不要**拷贝 Dustweave 任何源码/资源/导出数据进仓库；它的许可仅限个人学习，且其原生核本身未开源。
- 可借鉴的仅为公开文档中的**设计原则与已验证的客户端语义结论**；具体实现独立写、并用我们自己的对照样本验证。

---

## 7. 证据索引（本地克隆 `_ref_Dustweave`）

| 主题 | 文件 |
| --- | --- |
| 产品/功能清单 | `README.md` |
| 架构与边界 | `docs/ARCHITECTURE.md` |
| 末日之书设计规范（最详细） | `docs/LAST_NIGHT_OPTIMIZER.md` |
| 伤害三段与截断 | `src/Core/LastNight/LastNightDamage.cs` |
| 面板编译 | `src/Core/LastNight/LastNightPanels.cs` |
| 技能图编译 | `src/Core/LastNight/LastNightSkills.cs` |
| 原生核桥接/ABI/回调 | `src/Core/LastNight/LastNightNativeKernel.cs` |
| 前排 Beam 搜索 | `src/Core/LastNight/LastNightFrontlineSearch.cs` |
|  settles/应援评估 | `src/Core/LastNight/LastNightSettlementEvaluator.cs` |
| 注入与运行时 | `src/Runtime/Loader.cs`、`src/Runtime/GuildRuntime.cs`、`src/Connection/Bridge.cs` |
| 魔兽日常脚本（非排轴） | `src/Core/DailyMonsterHunt.cs` |
| 许可 | `LICENSE`、`THIRD_PARTY_NOTICES.md` |
| 依赖/版本 | `global.json`、`Directory.Build.props`、`source-manifest.json` |

---

## 8. 给项目决策的两条硬结论

1. **Dustweave 不解决我们的魔兽排轴问题，也不能替我们算魔兽。** 但它是目前见过最严谨的 BD2 数值工程样本：我们要达到“实战对得上”必须补齐 **面板编译器 + 技能图 + 逐阶段伤害 + 固定种子模拟 + 实机对账**，而不是继续往近似公式里打补丁。
2. **下一步里程碑应该改成**：先做「一个 Boss（#80 光）+ 一套 box + 一条已知轴」的**闭环数值复现**（模型每回合伤害≈实机），通过后再谈自动排轴质量；否则求解器再花哨也是放大误差。

---

## 9. 使用审计：作用、方式、封号风险、是否改服务器数据（2026-12-22 追加）

> 基于 `_ref_Dustweave`（HEAD `3f0a42f`）静态代码审阅，未启动该软件、未实机联网运行；结论为“代码暴露了什么能力”，不等于运行时全部被触发。

### 9.1 使用它能得到什么

- **多账号日常自动化**：版本更新/领取、签到、免费抽取、邮箱、派遣、狩猎、周常收集、活动战斗（仅免费次数、普通/已三星关扫荡）、救赎之塔免费钥匙扫荡、跑商/采集、装备分解/精炼/制作、技能练习、领地、钓鱼、小游戏自动化；最多 8 个 Sandboxie 实例并行（顺序轮换不需要沙盒）。
- **定时镜中之战**：原生 PvP 匹配自动打，每批 ≤10 场、1 倍速；付费票默认关闭需显式勾选；会消耗真实票/影响排名。
- **末日之书配装优化器**（唯一强计算工具）：离线算前排编成/顺序/潜能绑定/装备共享与后排应援分配，给换装清单；**计算不自动保存、保存不自动打**。
- **魔兽追踪者**：仅“选最高级 → 原生快速战斗 → 核对服务端奖励”的日常；**没有排轴/编队/伤害模拟**。

### 9.2 它怎么做到的（技术方式）

1. **注入进程**：`src/Runtime/Loader.cs` + `THIRD_PARTY_NOTICES.md` 确认依赖 **SharpMonoInjector**（Mono 注入），内置 Harmony；游戏进程内运行托管 DLL。
2. **按本机客户端动态编译**：`src/Runtime` 是随用户本机客户端动态编译的源码输入（Roslyn + Mono.Cecil），避免写死混淆后的类名/字段名；`NetworkGuard` 等按签名适配。
3. **补丁读状态**：Harmony 对 `UnityWebRequest.SendWebRequest`（网络遥测计数）、`Guild.Info`/`Guild.Response`（`BeforeInfo`/`AfterResponse`）、场地受击事件、UI 交互方法等加前缀/后缀；实测代码里这些补丁**只读采样/记录回执，没有改写请求体或响应体**。
4. **反射读 UI + 模拟点击**：`src/Connection/Bridge.cs` 用 `FindObjectsOfType<UIBase>()` 遍历活动 MonoBehaviour，生成 `$pointer` 目标、读字段/文本，然后按目标点击或直接调用原生方法（如 `field.SetPlayerMoveState(...)`、`EquipmentForgeSelector.OpenBoxItem`、`_buttonSkipBattle`、`PVP` 自动设置弹窗等）。
5. **跨进程通信**：`Shared/Ipc` 命名管道，桌面 .NET 8 与游戏内 .NET/Mono 桥接；`Accounts` 用 **Windows DPAPI（当前用户）** 保护会话（`DpapiProtector`/`SessionVault`），不能跨 Windows 用户/机器直接搬运。
6. **离线计算**：LastNight 读取账号捕获后释放游戏租约，用 C# 面板/技能图编译器 + 原生 DLL 内核 + 固定种子模拟 + Beam/HiGHS 计算；`.dustweave-lastnight` 文件不含凭据/在途状态。
7. **联网面**：代码出现的域名为更新/插件市场/通知：`bd2.madsam.work`（updates/plugins catalog）、`cnb.cool`/`7caiyun.com` CDN（OTA/插件包）、`bots.qq.com`/`api.sgroup.qq.com`（可选 QQ 通知 token）、`neonapi.com` ping。**未见把账号库存/凭据上传到作者服务器的代码路径**；插件为外部代码包，由用户自行安装，属额外信任面。

### 9.3 封号 / 合规风险（实打实）

| 行为 | 风险级别 | 说明 |
| --- | --- | --- |
| 向游戏进程注入 DLL + Harmony 补丁 | **高** | 不论补丁是否只读，这属于修改/劫持客户端执行流程；反作弊/完整性校验通常可发现，且明显违反多数游戏 ToS。是最大风险源。 |
| 自动点击 / 自动日常 / 挂机 | 中~高 | 模拟操作自动化，行为特征明显；官方可认定第三方工具。 |
| 定时自动打镜中之战（PvP） | **高** | 消耗真实票、影响其他玩家与排名，被举报/审计的风险高。 |
| Sandboxie 多开（最多 8 实例并行） | 中~高 | 多账号并行会放大流量/行为异常特征；跨账号调度本身也增加关联风险。 |
| 自动打公会/活动/跑商 | 中 | 仍走原生按钮，但高频自动化有风控特征。 |
| 插件（战术教材等第三方包） + OTA 自动更新 | 中（供应链） | 下载执行外部 DLL/包；若 CDN/源被劫持或插件恶意，风险不可控；需自行评估来源与哈希。 |
| 账号凭据存储 | 低~中 | DPAPI 当前用户加密，共享电脑/远控被登入时可能被利用；诊断包含角色信息，勿外传。 |
| 末日之书离线计算器本体 | 较低（但读取账号库存仍依赖注入连接） | 计算离线、不自动保存、不自动战斗；若只看其数据/计算结果，对局公平性影响小，但**抓取账号数据那一步仍通过注入客户端**。 |

**结论**：该软件没有伪装成“纯官方插件”；作者在 README 明确声明独立、非官方、辅助工具可能带来账号/游戏风险，风险自担。**无法保证不封号**，尤其是注入+自动化部分。想降低风险的做法是：只上小号、不开镜战自动 PvP、不多开并行、不装未知插件、不定期挂机；最保守是不使用注入类功能。

### 9.4 是否修改服务器数据 / 异常行为（代码审计结论）

**没发现如下作弊行为**（在本次静态审阅范围内）：
- 没有修改战斗数值/伤害/血量/货币/物品数量/冷却；没有跳过消耗或伪造资源；
- 没有直接构造/重放/篡改游戏服务器协议包（未发现自建 HTTP 直连游戏服务器、改包工具；`Evidence`/`GuildRuntime` 补丁只观察回执），自动化最终都走**客户端原生 UI 点击或原生客户端方法**，结算以服务端回执为准（各模块有请求/响应/服务端状态对账，失败不盲目重发）；
- 没有时间加速（`Time.timeScale` 仅出现在性能诊断字段 `Bridge.Performance` 读取，没有写入）；没有“秒杀/无敌/改经验”等外挂式功能；
- 末日之书优化器只本地计算，显式「计算不自动保存、保存不自动战斗」（写回也走原生 `TotalWarDeckSaveRequest` 并读回核对）。

**但存在以下“擦边/异常”行为，可能被判定违规或异常**：
1. **注入+反射直接调用客户端原生方法**（如开箱 `EquipmentForgeSelector.OpenBoxItem`、地图移动 `SetPlayerMoveState`、跳过战斗按钮）绕过人工操作，属于自动化脚本而非正常玩家操作；
2. **自动化序列可能高频连续发送原生请求**（抽卡、扫荡、匹配、批量开箱、采购等），服务端会看到非人类节奏；
3. **自动 PvP / 多账号并行**（镜战自动、Sandboxie 多开）属于最容易被规则针对的行为；
4. **读本地账号会话/内存态**（虽只用于本人账号、DPAPI 保护）与“绕过正常启动器”的多开方式，可能触及用户协议；
5. **插件市场/热更新下载执行 DLL** 属额外第三方执行面，若来源被篡改可能出现真正恶意行为；
6. 若用户自行安装的第三方插件里含更激进功能（如战斗修改），宿主本身不提供但账号风险会叠加。

### 9.5 对 bd2-autoRowaxis 的落点

- 我们**不采用**任何注入/内存读取/模拟点击/多开方式；继续离线、用户主动导入 box JSON。
- 借鉴只限方法论（面板/技能图/逐阶段截断/固定种子模拟/实机对账），不复制代码或资源；注意其许可为源码公开非商业，且 `last_night` 原生核闭源。
