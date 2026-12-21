# 06 · Box 导入指南（GameKee → bd2-autoRowaxis）

> 适用于 Phase 1 原型：box 入口为「导入 JSON」，不要求提供 GameKee 密码或 token 给本工具。
> GameKee 网页上没有「导出 box」按钮，所以需要借浏览器开发者工具（F12）把练度接口的响应取出来，再粘贴 / 保存为文件导入。

## 前提

1. 已登录 GameKee（www.gamekee.com），打开自己的练度页：`https://www.gamekee.com/user/zs/index/{你的uid}.html`，确认能看到自己的角色/练度。
2. 启动本工具：`npm run dev` 后打开 `http://localhost:5173`。

## 方法 A：控制台一行取数（推荐，最快）

在**练度页**按 `F12` → 切到 **Console（控制台）**，粘贴下面整段并回车：

```js
(async () => {
  const token = decodeURIComponent((document.cookie.match(/(?:^|;\s*)userToken=([^;]+)/) || [])[1] || '');
  const res = await fetch('/v1/protected/userBindGameUser/myRoleList', {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'game-alias': 'zsca2',
      'Lang': 'zh-cn',
      'device-num': '1',
      'Access-Token': token,
    },
    body: '{}',
    credentials: 'include',
  });
  const text = await res.text();
  copy(text);
  console.log('已复制到剪贴板，长度', text.length);
})();
```

- 首次在控制台粘贴代码时，浏览器可能要求先手动输入 `allow pasting`（或「允许粘贴」）再回车。
- 看到「已复制到剪贴板，长度 xxxxxx」后，回到本工具页面，把内容粘贴到「1. 导入 box」下方文本框 → 点「**解析下方文本**」。
- 想留档：粘贴到记事本另存为 `box.json`（UTF-8），下次用「**选择 JSON 文件**」导入。

## 方法 B：Network 面板手动复制（不想用控制台时）

1. 在练度页按 `F12` → **Network（网络）** → 筛选 `Fetch/XHR`。
2. 刷新页面（或点页面里的「更新数据」）。
3. 在列表中找到 `myRoleList`（POST）→ 点它 → 右侧「**响应 / Response**」→ 右键「复制响应 / Copy response」。
4. 粘贴进本工具文本框点「解析下方文本」，或存为 `box.json` 后用「选择 JSON 文件」。

> 若列表里没有 `myRoleList`，可在筛选框输入 `userBindGameUser` 或点一下页面「角色管理 / 练度」页签触发加载；仍找不到时直接用方法 A。

## 方法 C：curl / 其它工具（可选）

拿到自己登录态的 `userToken` 后（在 Cookie 里），可以用 curl 等工具拉取，**token 属于敏感凭据，不要发给别人、不要提交到仓库**：

```http
POST https://www.gamekee.com/v1/protected/userBindGameUser/myRoleList
Cookie: userToken=<你的 token>
Access-Token: <你的 token>
game-alias: zsca2
Lang: zh-cn
device-num: 1
Content-Type: application/json

{}
```

## 导入后你能看到什么

- 顶部概览：角色数、服装数、+0~+5 突破分布、满破(+5)数、高破(+3 及以上)数、有觉醒/刻印角色数、装备数；
- 角色列表：按名字/服装名搜索，按属性筛选；展开看到面板、服装（突破圆点与潜能/技能潜能数量）、装备词条、刻印、练度值；
- 「导出规范化 box」：把解析结果存成统一模型的 JSON，后续阶段直接复用。

## 常见问题

| 现象 | 原因 / 处理 |
| --- | --- |
| `解析失败：GameKee 返回错误（code=403/401…）` | 未登录或登录已过期，重新登录 GameKee 并刷新练度页后再取数 |
| `解析失败：未找到角色数组…` | 复制错接口或复制到了别的响应；确认是 `myRoleList` 的响应（顶层有 `code`、`msg`、`data` 数组） |
| 控制台粘贴后没反应/被拦截 | 按提示输入 `allow pasting`；或改用方法 B |
| 返回里某些角色没有装备/潜能 | 该账号 `token_state` 为 0（未绑定游戏侧数据）时字段会缺；以 GameKee 页面实际显示为准 |
| 提示部分记录被跳过（warnings） | 个别条目缺 `role_name`/`role_id`，已跳过不影响其它角色；可按提示排查 |

## 安全提醒

- 整个解析在本机浏览器完成，本工具不会上传你的 box。
- `userToken` 等同于你的 GameKee 登录态，任何情况下不要贴给别人或提交到 GitHub；方法 A/B 的产物只有 box 数据本身，不含 token。
