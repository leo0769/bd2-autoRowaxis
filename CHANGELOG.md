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
