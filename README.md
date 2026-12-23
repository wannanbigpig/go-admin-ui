# X-L-Admin-Vue3

<div align="center">

![Vue 3](https://img.shields.io/badge/Vue-3.5.42-4FC08D?style=flat-square&logo=vue.js)
![Vite](https://img.shields.io/badge/Vite-8.3.7-646CFF?style=flat-square&logo=vite)
![Element Plus](https://img.shields.io/badge/Element%20Plus-2.14.5-409EFF?style=flat-square&logo=element)
![Vitest](https://img.shields.io/badge/Vitest-5.0.3-6E9F18?style=flat-square&logo=vitest)

基于 Vue 3、Vite 和 Element Plus 的管理端，内置个人工作台、权限管理、工单审批和可视化流程设计器。

[下载 v0.12.0](https://github.com/wannanbigpig/go-admin-ui/releases/tag/v0.12.0) · [在线演示](https://x-l-admin.wannanbigpig.com/) · [后端项目](https://github.com/wannanbigpig/gin-layout) · [API 文档](https://wannanbigpig.apifox.cn/)

</div>

![工作台示例，展示今日概览、访问趋势、待办和请求诊断](docs/images/home.png)

> **版本配套**　管理端和 [gin-layout 后端](https://github.com/wannanbigpig/gin-layout/releases/tag/v0.12.0) 的兼容范围均为 `>=0.12.0 <0.13.0`。本版后端需要空库初始化，已有 v0.11.x 数据库无法原地升级。部署前请阅读[升级与回滚说明](docs/upgrades/0.12.0.md)。

## 可视化审批流程

在「工单管理 → 流程管理」新建流程，依次完成**流程配置、申请表单、流程设计**。表单字段可拖动排序。保存草稿后，选择申请部门预览每个节点的候选经办人，确认后发布。

下图以费用报销为例。绿色实线表示通过，红色虚线表示拒绝。财务复核拒绝时回到部门主管审批，主管拒绝时回到申请表单补充材料。

![费用报销流程设计，右侧显示财务复核的通过和拒绝去向](docs/images/workflow.png)

| 操作 | 使用方式 |
| --- | --- |
| 移动节点 | 拖动节点内部，或点击「自动排列」重新布局。 |
| 创建连线 | 从审批节点任意一条边拖向目标，出现吸附提示后松开，选择「通过」或「拒绝」。 |
| 调整去向 | 在节点属性中选择目标，或重新拉线替换同一用途的连线。拒绝连到「结束」或不连线时，工单以拒绝状态办结。 |
| 删除与撤销 | 选中连线按 <kbd>Delete</kbd> 或 <kbd>Backspace</kbd> 删除。按 <kbd>Ctrl</kbd> + <kbd>Z</kbd> 撤销连线操作，macOS 也支持 <kbd>⌘</kbd> + <kbd>Z</kbd>。 |

系统预置的请假、报销、采购和通用协作流程不可删除。拥有 `workFlow:delete` 权限的用户可以删除没有流转中或退回补充工单的自建流程。已办结工单仍可查看。

两张截图均来自本版管理端，使用模拟数据。实际菜单、按钮和可见数据由后端授权决定。

## 当前功能范围

管理端根据后端返回的菜单树生成业务路由，并按权限显示操作按钮。登录支持验证码和令牌静默刷新。用户可切换中英文和明暗主题。

- 个人工作台提供首页仪表盘、我的待办、关于页和个人中心。
- 权限管理涵盖管理员、部门、岗位、角色、菜单和 API 授权。
- 工单中心支持发起申请、认领、指派、转派、审批、补充材料及查看办理历史。
- 文章管理支持分类、标签、写作、审核、发布和站内阅读。
- 日志中心提供登录日志、请求日志和在线会话查询。
- 系统中心管理系统参数、字典、文件、通知和任务，并提供任务统计。点击顶部的「我的导出」可查看个人导出记录。
- 产品示例演示 DataScope 和标准 CRUD，可替换为自己的业务模块。
- 静态辅助页包括登录、404、iframe 和 refresh。

开发时可复用请求封装、Mock 数据、全局错误处理，以及列表、表单、上传和字典加载组件。

### 工作台与日常操作

- 文件中心支持目录树、分类筛选、网格/表格双视图、文件上传、目录上传、拖拽移动、批量操作、回收站、引用明细和导出。
- 任务中心通过 `definition`、`run`、`cron` 三个 Tab 管理任务定义、运行记录和 Cron 状态；“我的导出”独立展示当前登录用户的导出记录和下载入口，不展示任务运行 ID、队列及原始执行错误。
- 通知中心由 Pinia + WebSocket 驱动，带未读数、频道订阅、心跳保活和断线重连。
- 首页始终展示当前用户可见的登录信息、个人摘要、最近操作和待办卡片；全局运营指标与服务器监控仍按后端权限独立显示，没有全局权限时也不会出现空白工作台。
- 登录页采用聚焦表单的居中玻璃卡片，并与项目文档站首页统一细网格和视差圆环的动效语言；鼠标会更明显地推动低强度 Canvas 色团、网格和圆环，但不生成追随光标的独立光斑，卡片本身保持稳定。保留原验证码和认证协议，并完整适配浅色/深色主题、触屏设备、减少动态效果偏好、验证码加载/失败和登录失败状态。
- 个人日志默认隐藏查询日志页面自身产生的记录，可通过“日志查询记录”范围或操作名称重新筛出；普通用户看到自然语言变更摘要和 IP / 终端信息，管理员日志保留结构化详情。
- 待办表示“当前用户仍需完成的事项”，通知表示“需要知晓的信息”，任务中心表示“后台执行过程”。手工待办可直接管理；业务待办只提供站内业务跳转，状态由来源业务关闭，避免前端自行完成后与订单或审批状态不一致。

## 技术栈

- `Vue 3.5` + TypeScript 6
- `Vite 8` + Rolldown / Oxc
- `Vue Router 5`
- `Pinia 4` + `pinia-plugin-persistedstate 4`
- `Element Plus 2.14` + `@vue-flow/core 1.48`
- `Axios 1.20`
- `Vue I18n 11`
- `Vitest 5` + `jsdom 30`

## 目录结构

```text
src
├── api
├── components
├── composables
├── directives
├── layout
├── locales
├── mock
├── modules
├── router
├── stores
├── types
├── utils
└── views
```

更细的模块和页面映射见：

- [docs/project-overview.md](docs/project-overview.md)
- [docs/runtime-guide.md](docs/runtime-guide.md)

## 环境要求

- `Node.js ^22.22.2、^24.15.0 或 >= 26.0.0`
- `pnpm 12.10.0`（由 `packageManager` 固定）

项目只维护 `pnpm-lock.yaml`，并统一使用 TypeScript 6 稳定版，确保与 Vue、`vue-tsc` 和 ESLint 工具链保持在同一条受支持链路上。

## 快速开始

### 1. 安装依赖

```bash
# Node.js 25 起不附带 Corepack，首次使用时安装
command -v corepack >/dev/null || npm install -g corepack
corepack pnpm install --frozen-lockfile
# 首次启动时创建本地配置，保留已有设置
test -f .env || cp .env.example .env
```

### 2. 启动开发环境

```bash
corepack pnpm run dev
```

可选启动方式：

```bash
# 读取 .env.location
corepack pnpm run local

# 使用 production mode 启动 Vite
corepack pnpm run prod
```

### 3. 构建

```bash
corepack pnpm run build:dev
corepack pnpm run build:production
corepack pnpm run preview
```

### 4. 校验与测试

```bash
corepack pnpm run type-check
corepack pnpm run lint
corepack pnpm run test:run
corepack pnpm run test:coverage
```

## 环境变量重点

仓库提供 `.env.example`，本地先复制为 `.env`，再按需创建 `.env.development`、`.env.location`、`.env.production` 覆盖各环境；这些环境文件不提交到 Git。CI 和 Release 构建使用 `.env.example` 的公开默认值。当前代码实际使用的关键变量包括：

- `VITE_APP_TITLE`
- `VITE_ENABLE_I18N`
- `VITE_DEFAULT_LOCALE`
- `VITE_APP_BASE`
- `VITE_BASE_URL`
- `VITE_BASE_API`
- `VITE_BASE_STATIC`
- `VITE_PROXY_TARGET`
- `VITE_USE_PROXY`
- `AUTO_OPEN_BROWSER`

代码中还支持以下可选变量：

- `VITE_ENABLE_MOCK`
- `VITE_ENABLE_MOCK_FALLBACK`
- `VITE_NOTIFICATION_WS_URL`
- `VITE_IFRAME_ALLOWED_ORIGINS`
- `VITE_DEV_USERNAME`
- `VITE_DEV_PASSWORD`

使用 Nginx 样例并启用外部 iframe 时，将相同的来源写入 `VITE_IFRAME_ALLOWED_ORIGINS` 和 Nginx 的 CSP。

详细说明见 [docs/runtime-guide.md](docs/runtime-guide.md)。

## 运行机制摘要

- `src/router/guard.ts` 负责登录态校验、静默刷新 token、动态路由注入和页面标题更新。
- `src/router/dynamicRoutes.ts` 负责把后端菜单树转换成前端路由，并过滤按钮节点。
- `src/stores/auth.ts` 负责用户信息、菜单树、按钮权限和 token 生命周期；退出或切换账号时会同时失效 API 缓存与旧异步请求。
- `src/utils/request.ts` 负责请求封装、响应标准化、401 刷新和开发期 Mock。
- `src/stores/notification.ts` 负责通知列表、未读数、WebSocket 心跳和重连，并通过连接代次丢弃旧会话的异步结果。

Vite 开发服务器会在启动期预构建当前 Element Plus 的组件样式入口，避免首次访问懒加载菜单时因补做 dependency optimization 触发整页刷新；生产环境使用预构建产物，不走该开发期优化器。

## 文档导航

- [项目总览](docs/project-overview.md)
- [运行机制说明](docs/runtime-guide.md)
- [前后端兼容与版本策略](docs/compatibility.md)
- [贡献指南](CONTRIBUTING.md)
- [安全策略](SECURITY.md)
- [变更记录](CHANGELOG.md)
- [路线图](ROADMAP.md)

## 版本与发布

版本号在 `package.json` 维护，兼容范围和升级指南入口见 [docs/release.json](docs/release.json)。发布前运行 `corepack pnpm run check:release` 和 `corepack pnpm run test:release`。正式构建生成的 `build-info.json` 可用于核对部署版本和提交。

## 许可证

[MIT](LICENSE)
