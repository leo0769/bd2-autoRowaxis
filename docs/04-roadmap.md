# 04 · 路线图

> 每个阶段都有可验收产物；前一阶段验收不过不进下一阶段。

## Phase 0 · 立项与调研（已完成，2026-12-21）

- [x] GitHub 生态检索（排轴 / 配队 / 模拟器 / 周边）
- [x] 棕塵模擬器站点剖析（数据、box schema、formation 格式、引擎边界）
- [x] GameKee 能力验证（图鉴接口可用；练度页存在；**个人 box 接口已打通**，见 03 文档 1.3 节）
- [x] 立项文档、架构草案、数据源笔记

**遗留**
- [ ] 确定项目名称、License
- [ ] 设计 GameKee token 的本地保管与过期处理方案（Open Question 1 子问题）

## Phase 1 · 数据层 + Box 导入（MVP-1）

- 数据：构建 `dataset/<gameVersion>.json`（先做 `chars / costumes / skills / buffs / battleDefault / hunts / raids / bossParts / battleDecks` 的必要子集）+ schema 校验脚本
- Box：内部模型 + GameKee 练度适配器（`myRoleList` → 内部模型；`name_code`/`role_id` 与数据表的映射）+ 手动编辑 + JSON 导入导出
- 验收：给定 GameKee token 能拉到 box 并可视化（角色/服装/突破/潜能数量/觉醒/装备/面板）；数据校验 0 报错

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
