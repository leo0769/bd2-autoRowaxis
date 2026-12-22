# bd2-autoRowaxis

《棕色尘埃 2》（Brown Dust 2）**按 box 自动排轴**的 PVE 工具 —— 立项仓库。

> 输入你的 box（已拥有服装 / 突破 / 潜能 / 觉醒刻印 / 装备 / 图鉴加成）与目标首领，输出逐回合行动轴、伤害预估与差异解释，可导出、可分享。
>
> 当前阶段：**Phase 2/3 原型 v1.4**（属性伤害仅克制生效 + 出血/血气/连锁入模 + 主 C 候选实测；#80 光 Boss 主 C=斐杰，#79 暗 Boss 主 C=神圣悠丝缇亚） —— box JSON 导入、魔兽数据子集、规则引擎 v0、**选魔兽+等级 → 测伤 + 自动排轴**（可视化轴网格、1~3 队结构、普攻回 SP、Boss 等级血量公式）已可用并带 27 项测试；v0 伤害为**透明估算**（未建模爆发/增益/连锁/站位/Boss 机制，数值远低于实战，待校准）。

## 文档

| 文档 | 内容 |
| --- | --- |
| [docs/00-charter.md](docs/00-charter.md) | 立项说明：定位、目标用户、范围、成功标准 |
| [docs/01-landscape.md](docs/01-landscape.md) | 竞品与生态调研：GitHub 项目、棕塵模擬器深度剖析、GameKee 数据能力 |
| [docs/02-architecture.md](docs/02-architecture.md) | 技术架构、模块划分、求解器思路、测试与风险 |
| [docs/03-data-sources.md](docs/03-data-sources.md) | 数据源笔记：GameKee 接口、模拟器数据集结构、box / 排轴 JSON schema |
| [docs/04-roadmap.md](docs/04-roadmap.md) | 分阶段路线图与验收标准 |
| [docs/05-decisions.md](docs/05-decisions.md) | 决策记录与待决问题 |
| [docs/06-box-import-guide.md](docs/06-box-import-guide.md) | **Box 导入指南**：GameKee 练度页取 JSON → 导入本工具 |
| [docs/07-skill-and-mechanics.md](docs/07-skill-and-mechanics.md) | **技能图鉴与机制研究**：194 套服装技能定位、本期魔兽机制、标准轴配合拆解、v1 模型升级清单 |
| [docs/08-dustweave-analysis.md](docs/08-dustweave-analysis.md) | **Dustweave（织尘）拆解报告**：多账号日常助手+末日之书配装优化器的数值工程对照，与我们的缺口/下一步 |
| [CHANGELOG.md](CHANGELOG.md) | 项目进展流水 |

## 快速开始（Box 导入原型）

```bash
npm install
npm run dev      # 打开本地页面，选择/粘贴 GameKee myRoleList 的 JSON，或点「载入脱敏示例」
npm test         # Box 解析器单元测试（Vitest）
npm run build    # 类型检查 + 生产构建
npm run solve -- <box.json> 80 1 16   # 用 box 给当期魔兽 #80(光) Lv.1 自动排轴/测伤（CLI，v1.3 估算）
```

页面里导入 box 后，第 5 节「魔兽追踪者 · 自动排轴 / 测伤」选魔兽 + 等级（+队伍数）即可出轴：显示 Boss 血量、能否击杀（第几队第几回合）、逐回合「出手顺序 1~5」可视化网格（技能/普攻、服装与突破、SP、伤害、爆发位）。v0 口径与假设见 `docs/02-architecture.md` §8。

导入方法：把 GameKee 练度接口 `POST /v1/protected/userBindGameUser/myRoleList` 的响应保存为 `.json`，在页面里选择文件或直接粘贴即可。所有解析都在本地浏览器完成，不上传任何数据。
脱敏结构样例：`samples/gamekee-roster.sample.json`；字段说明见 [docs/03-data-sources.md](docs/03-data-sources.md) 1.3 节。

## 结论先行

- GitHub 上没有现成的「读 box → 自动为 PVE 活动排轴」成品。现有项目要么只做排轴不认 box（[Browndust2-battletools](https://github.com/accleracter/Browndust2-battletools)），要么认 box 但只做配队/分装、逐回合流程靠抓攻略（[bd2-assistant](https://github.com/secondt732-source/bd2-assistant)）。
- [棕塵模擬器](https://bd2-simulator.xcz.app/) 已把 box + 模拟 + 自动配队 + 排轴 + 分享做完，但引擎闭源（签名 wasm）、定位偏 PVP/自动组队；PVE 活动的逐回合排轴、低配 box 过关、可解释对比仍是空档。
- 数据不用爬 GameKee 图鉴：游戏原始数据表可以做成版本化数据集；**GameKee 承担「玩家练度（box）」**——`/v1/protected/userBindGameUser/myRoleList` 已打通（2026-12-21），可返回角色等级、服装突破、潜能数量、刻印觉醒、装备词条与面板，需要用户本人的 GameKee 登录态 token（仅本地保存，见 [docs/03-data-sources.md](docs/03-data-sources.md)）。

## 原则

- 非官方工具，与游戏开发商/发行商无关联。
- 纯离线计算：不读内存、不注入、不模拟点击、不向游戏发送输入。
- 仓库内不存放任何登录凭据 / Cookie / Token；所有示例数据使用占位符。

## 许可

待定（TBD）。
