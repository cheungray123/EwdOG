# og-cards

EdgeOne Pages（Node Functions）上的 Open Graph 卡片服务：

- `GET /card.png` —— 标题、标签、描述、站点、日期 → 1200×630 **PNG**（Twitter/X 只认位图）
- `GET /card.svg` —— 同一张卡的确定性 SVG（~1.9 KB），别名 `/card`
- `GET /og.json` —— 抓公网页面，解析 `og:*` / `twitter:*` / `<title>`
- `GET /` —— 调试页（实时预览 + 元数据检查器）；`GET /health` 健康检查

为什么选 EdgeOne 的 **Node Functions** 而不是边缘函数：边缘函数和 Workers 一样是 V8 沙箱，没有原生模块，`@resvg/resvg-js` 这种 napi 二进制跑不了；Node Functions 是真 Node.js v20 运行时，resvg 原样可用，且免费额度宽（100 万次/月）。

## 渲染管线：先排 SVG，再栅格化

PNG **不是重新排版**：版式是纯函数（`renderCard`），先把内容排成一张精确的 1200×630 SVG——断行、字号阶梯、配色全在这一步，输出确定性字符串，一张约 0.1 ms、1.9 KB；然后 `resvg` 用按卡片字符取来的字体子集把它栅格化成 PNG（~35 KB）。

两条端点的几何、断行、配色逐字节同源，只差字形（PNG 用 Noto，SVG 交给读者系统字体）。布局直接对 SVG 字符串做单测，PNG 路由的 ETag 在跑光栅化之前就能算出来，304 一张卡也不画。

## 版式：双栏

```
┌─────────────────────────────┬─────────────────────┐
│ ▂ TECHNOLOGY                │ ▂                   │
│                             │                     │
│ Create beautiful            │                     │
│ OG images for free.         │   og-cards          │
│                             │                     │
│ Open source tool trusted    │                     │
│ by developers worldwide     │                     │
│                             │                     │
│ Alex Chen · 8 min read      │ 2026-11-24          │
└─────────────────────────────┴─────────────────────┘
```

- **左右两块按 58:42 切**，右块是满高实色（500 px）。缩略图状态下只剩这个色块，就靠它认人。
- **接缝处 6 px accent 竖条**，把两栏钉在一起；顶部两侧各一个 22×3 的 accent 短横，左右同一基线。
- **左栏**：眉标（15 px、字距 3.4）→ 标题 → 引题（25 px）→ 作者 · 阅读时长（mono，底边 566）。
- **标题走字号阶梯 78 / 68 / 58**：先用 78 px 排，三行装不下就降一级，直到不截断；最小号还装不下才出省略号。行高固定为字号的 1.18。
- **断行**落在分词边界与标点之后（`Intl.Segmenter` + 标点粘附），再做一次平衡，避免把词切断、末行只剩一个字。
- **右栏**：站点名 42 px 垂直居中；日期 mono 压在 566，与左栏署名同一基线。
- 左栏文字块在「顶部短横 → 引题上限」之间居中并夹紧，一行标题不会在中间留洞。
- 没有渐变、光晕、网点、圆角胶囊、阴影；accent 只出现在短横、竖条、眉标三处。

两套配色：`paper`（米白 `#f7f4ee` + 近黑右块）、`ink`（近黑底 + 米白右块，accent 转橙）。

## 目录

```
src/                     应用核心（无平台 API）
  routes.ts              路由：手写 dispatch（无框架），/card.png 主力、ETag、缓存头、错误映射
  png.ts                 SVG → PNG（resvg + /tmp 字体子集）
  fonts.ts               按卡片字符向 Google Fonts 取 TTF 子集 + 进程内缓存
  fonts/latin.ts         9 KB Latin 兜底字体（base64 内嵌，不依赖文件系统）
  html.ts                og.json 的 HTML 收集器：单遍标签扫描
  env.ts                 环境变量 → Settings
  app/
    card-response.ts     SVG 强 ETag / 304 / HEAD / Cache-Control
    meta-cache.ts        实例内 TTL Map（og.json 的爆发吸收层）
    cache.ts             FNV-1a 短哈希（缓存键与 ETag）
    errors.ts            AppError + 错误码 → HTTP 状态
    extract.ts           抓页面：手动跟随重定向、体积上限、超时
    guard.ts             防盗链闸门
    landing.ts           内嵌调试页（CSP，无外部依赖）
  domain/
    card.ts              查询参数契约与校验
    svg.ts               版式（纯函数，字体栈可覆盖）
    text.ts              近似字宽、分词换行、平衡断行、截断、XML 转义
    place.ts             目标 URL 白名单（SSRF 防护）
    hotlink.ts           白名单归一化与匹配
    meta.ts              og/twitter/html 三级回退
edgeone/
  handler.ts             整个平台适配层：EventContext → app.fetch，context.env 合并 process.env
  static/.gitkeep        outputDirectory 占位：故意为空，所有路径落到函数
cloud-functions/
  [default].ts           EdgeOne 平台要求的入口（re-export handler）；[default] 单段可选 = /:default?，能收到 /
dev/
  server.ts              本地预览：npm run dev，fetch 桥 + 8787
edgeone.json             externalNodeModules / maxDuration / outputDirectory
```

## 接口

卡片参数（`/card.png` 与 `/card.svg` 共用同一套）：

| 参数 | 必填 | 长度 | 说明 |
| --- | --- | --- | --- |
| `title`（或 `t`） | ✅ | ≤160 | 主标题，最多 3 行，超出行尾加 `…` |
| `description`（或 `desc`） | | ≤300 | 引题，最多 2 行 |
| `eyebrow`（或 `kind`） | | ≤24 | 眉标，如 `ARTICLE` / `NOTE`，自动大写 |
| `author`（或 `by`） | | ≤40 | 左栏底部署名 |
| `read` | | ≤16 | 阅读时长或任何短事实，跟 `author` 用 `·` 连起来 |
| `site` | | ≤60 | 右块里的品牌名，42 px，最多 3 行 |
| `date` | | ≤32 | 右上角日期 |
| `theme` | | | `paper`（默认）/ `ink` |

### `GET /card.png`（别名 `/og.png`）

- `image/png` ~35 KB，`Cache-Control: public, max-age=86400, s-maxage=86400`，强 `ETag`
- `If-None-Match` 命中返回 `304`（不跑光栅化）；`HEAD` 返回同样的头、空 body
- `x-og-font: remote|fallback` 说明字形来源（见下文「字体从哪来」）
- 请求来源不在白名单内返回 `403`（见「防盗链」）；参数错误返回 `{"error":"TITLE_REQUIRED","status":400}`，不渲染半成品图

```
https://<deployment>/card.png?title=标题排到版心，其余留给空白&description=左侧一条实色脊背&eyebrow=ARTICLE&site=og-cards&date=2026-11-24
```

### `GET /card.svg`（别名 `/card`）

- `image/svg+xml; charset=utf-8`，与 PNG 同参、同 ETag 逻辑，~1.9 KB
- Facebook / Slack / Telegram / Discord 一般认 SVG；Twitter/X 不认——它要 `card.png`

### `GET /og.json?url=…`

```json
{
  "url": "https://pages.edgeone.ai/",
  "finalUrl": "https://pages.edgeone.ai/",
  "title": "EdgeOne Pages",
  "description": "Build and deploy full-stack apps…",
  "image": "https://pages.edgeone.ai/og.png?v=…",
  "siteName": "EdgeOne Pages",
  "type": "article",
  "locale": "en",
  "canonical": "https://pages.edgeone.ai/",
  "icon": "https://pages.edgeone.ai/favicon.ico",
  "source": "og",
  "fetchedAt": 1795517684734,
  "warnings": []
}
```

- 优先级 `og:*` → `twitter:*` → 原生 HTML；`source` 说明用了哪一层
- `warnings`：`NO_IMAGE` / `NO_DESCRIPTION` / `TITLE_FALLBACK` / `BODY_TRUNCATED`
- 相对地址按最终 URL 解析；实例内 TTL 缓存 10 分钟（`x-cache: HIT|MISS`）+ CDN `s-maxage`，失败不缓存

### `GET /health`

`{"ok":true,"service":"og-cards","version":"1.0.0","runtime":"edgeone"}`

## 防盗链

卡片的默认姿态是**不给别人用**：`ALLOWED_ORIGINS` 为空时，只有本服务自己的域名能加载（调试页正是这个来源）。要对外提供，就显式列出调用方域名（控制台环境变量或本地 shell）：

```jsonc
"ALLOWED_ORIGINS": "example.com,*.blog.example.com",
"HOTLINK_ALLOW_EMPTY": "false"
```

判定顺序（`Referer` → `Origin`）：

1. Referer/Origin 解析不出来 → `403 REFERER_INVALID`（不静默放行）
2. 两者都没有 → `HOTLINK_ALLOW_EMPTY=false` 时 `403 REFERER_REQUIRED`，`true` 时放行（直接开链接看图的场景）
3. 命中本服务自身域名 → 放行（调试页、同域引用）
4. 命中白名单 → 放行，否则 `403 HOST_NOT_ALLOWED`

白名单写法：

| 条目 | 匹配 |
| --- | --- |
| `example.com` | `example.com` 及其子域 |
| `*.example.com` | 仅子域，不含 apex |
| `*` | 任何来源（公开部署） |

匹配是**按主机名后缀逐段对齐**的，`example.com.evil.net` 不会被 `example.com` 命中；`https://` 前缀、路径、端口、大小写、结尾点都会被归一化掉。`/card.png` 与 `/og.json` 都过同一道闸，且闸门在读缓存之前，被拒的来源不会污染缓存。

**它挡不住什么**：`Referer` 是请求头，`curl -H` 可以随便伪造，服务端渲染的工具也不发这个头。所以这只防「别的网站拿你的图当自己的 `og:image`」，不防脚本刷量。真要硬拦，二选一：EdgeOne 控制台的限流/WAF 规则，或者给链接加 HMAC 签名（`?sig=`），后者需要在环境变量里配 secret。

## 安全

- 协议只允许 `http` / `https`；带 `user:pass@` 的 URL 直接拒
- 主机名拒回环 / 私网 / 链路本地 / ULA / 保留段（含 `2130706433` 十进制 IP、`::ffff:127.0.0.1` 映射）、拒单段主机名与 `.local` `.internal` `.home.arpa` `.test` `.invalid` `.example` `.onion`
- 端口只放行 80 / 443 / 8080 / 8443
- 重定向手动跟随（最多 3 跳），每跳复检
- 体积上限 512 KiB（超了截断并标 `BODY_TRUNCATED`），`Content-Length` 过大直接 413
- 超时 8 s → 504
- 只回错误码，不回上游原文；日志只记错误名与截断后的 message
- 调试页带 CSP、`nosniff`、`no-referrer`
- 无任何 secret、无持久化存储

## 免费额度

EdgeOne Pages 免费版（Node Functions / Cloud Functions）：

| 资源 | 用量 | 免费上限 |
| --- | --- | --- |
| 执行次数 | 每张卡 1 次（CDN/304 命中不计） | 100 万/月 |
| 内存时长 | PNG ~35 ms/张；`og.json` 等上游会烧 | 50 万 GB-s/月 |
| 代码包 | 含 resvg 二进制 + Latin 兜底字体 | 128 MB |
| 单次时长 | `maxDuration: 30`（可配 10–120 s） | — |
| CDN 缓存 | 卡片 1 天、元数据 10 分钟（`s-maxage`） | 免费 |

内存时长按「内存 × 墙钟（含网络等待）」计——`og.json` 抓慢站会烧这个额度；PNG 本身 ~35 ms，无所谓。被刷的话在 EdgeOne 控制台加限流规则，不要在函数里做计数器。

## 本地开发

```powershell
cd D:/workers/og
npm install
npm run dev            # http://127.0.0.1:8787（tsx watch，改码自动重启）
npm test               # 105 passed（含 1 个默认跳过的联网用例）
npm run typecheck      # 覆盖 src/ + edgeone/ + cloud-functions/ + dev/
```

本地调环境变量随 shell 走（PowerShell：`$env:ALLOWED_ORIGINS='*'` 之后再 `npm run dev`）。平台 CLI 也有本地服务 `edgeone makers dev`（8088 端口），想贴近平台行为时可用；日常迭代 `npm run dev` 就够。

## 部署

产品现名 **EdgeOne Makers**（原 EdgeOne Pages，控制台与文档里两个名字都会出现），本文说的 Node Functions 即其中的 Cloud Functions。官方文档：[Git 导入部署](https://pages.edgeone.ai/zh/document/importing-a-git-repository)、[CLI 命令](https://pages.edgeone.ai/zh/document/edgeone-cli)、[edgeone.json](https://pages.edgeone.ai/zh/document/edgeone-json)、[免费配额](https://pages.edgeone.ai/zh/document/limits-and-quotas)。

### 方式一：控制台连 Git（推荐）

1. 登录控制台 → Makers/Pages → 绑定 Git 提供商（GitHub / GitLab / Bitbucket / Gitee / CNB）并授权仓库访问；
2. 选中本仓库。构建配置读根目录的 `edgeone.json`，控制台无需手填，对应关系是：安装命令 `npm install`、**构建命令留空**（没有构建步骤，函数由平台在部署时打包）、输出目录 `edgeone/static`；
3. 选加速区域：影响边缘节点与自定义域名是否要求备案（大陆区域要求已备案域名）。函数部署地域另由 `edgeone.json` 的 `cloudFunctions.mainlandRegions / overseasRegions` 决定，默认大陆 `ap-guangzhou` + 海外 `ap-singapore`；
4. 开始部署 → 此后每次 push 到部署分支自动重新部署。

（CNB 平台不走原生 Webhook，要在仓库加 `.cnb.yml` 配 Webhook 插件，一般用不到。）

### 方式二：CLI

```powershell
npm install -g edgeone
edgeone login                    # 浏览器授权；CI 里用 edgeone login -t <token>
edgeone makers link -n og-cards  # 关联控制台项目（写入 .edgeone/project.json）
edgeone makers deploy            # 自动构建并部署生产环境；-e preview 出预览环境
```

CI/CD 用 token：`edgeone makers deploy -n og-cards -t $EDGEONE_API_TOKEN`。老命令族 `edgeone pages <command>` 过渡期仍可用（子命令等价），推荐 `edgeone makers <command>`。

### 平台怪癖：路由为什么手写

EdgeOne 的构建器会沿函数的 import 图做框架检测：图里任何文件出现 `import { Hono } from "hono"`（或 express/koa）加对应的 `new Hono()` 字面量，整个函数就被判成 Express 风格应用，改走 `export default` 的框架包装——而本项目是 fetch 风格的 `onRequest` 契约，运行时直接崩（实测："This function has crashed: stdin_default is not defined"）。路由表一共 8 条，手写 dispatch 比绕启发式干净，还省一个依赖：函数 bundle 从 163 KB 缩到 97 KB。`src/routes.ts` 里看不到任何框架 import 是**有意的**，别加回去。

第二个怪癖：入口文件名决定路由。`[[default]]`（多段 catch-all → `/:default*`）的运行时匹配器**故意让空路径落 404**——多段 catch-all 永远收不到域名根路径 `/`，访问部署域名直接 404（实测确认）。所以入口用 `[default].ts`：`[x]` 编译成 `/:x?`，`/` 和全部单段路径都收得到；多段未知路径（本项目没有）落到平台静态层 404。

### 部署后验证

```powershell
curl https://<deployment>/health    # {"ok":true,"service":"og-cards","version":"1.0.0","runtime":"edgeone"}
curl -o card.png "https://<deployment>/card.png?title=Smoke&site=og-cards&date=2026-11-28&eyebrow=SMOKE"
                                    # 200 image/png ~35 KB
curl "https://<deployment>/card.png?title=Smoke&site=og-cards" -H "Referer: https://evil.net/"
                                    # 403 HOST_NOT_ALLOWED（默认白名单为空，第三方 Referer 一律拒）
```

第一张卡出图 = resvg 的 linux 二进制加载成功（未验证清单第 1 项）；连出两张同卡 = `/tmp` 字体子集落盘复用正常（第 2 项）；开 `/` 出调试页 = `[[default]]` 匹配根路径、空 `outputDirectory` 回落正常（第 3 项）；控制台配一个变量再请求 = `context.env` 生效（第 4 项）。

### 平台侧未验证（首次部署要实测的）

- `@resvg/resvg-js` 的 linux 预编译二进制在 EdgeOne 构建机与运行时的加载（`externalNodeModules` 是否把平台子包一并带上）
- 运行容器里 `/tmp` 是否可写——字体子集要落盘复用，不可写时的失败形态未实测
- `outputDirectory` 为空目录时，静态层 404 后是否回落到 Node 函数
- 控制台配置的环境变量在 `context.env` 里的确切形态
- 冷启动与预热后的实际 CPU/内存时长计量；国内访问延迟未实测

## 配置

### 环境变量

控制台「项目设置 → 环境变量」配置，或用 CLI：`edgeone makers env set KEY value` / `env ls` / `env rm` / `env pull`。运行时经 `context.env` 进入函数（`edgeone/handler.ts` 把它合并进 `process.env`），同名时 `context.env` 优先。

| 变量 | 默认 | 说明 |
| --- | --- | --- |
| `CARD_TTL_SECONDS` | `86400` | 卡片 `max-age` / `s-maxage` |
| `META_TTL_SECONDS` | `600` | `og.json` 实例内 TTL 与 CDN `s-maxage` |
| `UPSTREAM_TIMEOUT_MS` | `8000` | 抓取超时（整段请求含重定向跳共用一个超时信号） |
| `UPSTREAM_MAX_BYTES` | `524288` | 抓取体积上限 |
| `ALLOWED_ORIGINS` | 空 | 防盗链白名单（空 = 仅本服务域名可嵌） |
| `HOTLINK_ALLOW_EMPTY` | `true` | 无 Referer/Origin 的请求是否放行 |

三种典型姿态（判定规则见「防盗链」）：

```jsonc
// 图床 / 公开：任何站点可嵌，读者直接点开也行
"ALLOWED_ORIGINS": "*"

// 私有（默认）：什么都不配 = 只有本服务域名能嵌，直接点开可以。
// 想连直接打开都拒，再收紧一步：
"ALLOWED_ORIGINS": "",
"HOTLINK_ALLOW_EMPTY": "false"

// 半开：自己的主域 + 博客子域可嵌
"ALLOWED_ORIGINS": "example.com,*.blog.example.com"
```

### edgeone.json

| 字段 | 值 | 为什么 |
| --- | --- | --- |
| `installCommand` | `npm install` | 构建机装依赖；`@resvg/resvg-js` 的 linux 平台子包在这一步解析 |
| `outputDirectory` | `edgeone/static` | 故意为空的目录：静态层不挡路，所有路径（含 `/`）落到函数的 catch-all |
| `cloudFunctions.nodejs.externalNodeModules` | `["@resvg/resvg-js"]` | 原生模块必须显式声明，构建器才会把它连平台二进制一起复制进产物 |
| `cloudFunctions.nodejs.maxDuration` | `30` | 默认值，够 `og.json` 三跳重定向 + 8 s 超时；可配 10–120 s |
| `cloudFunctions.mainlandRegions / overseasRegions` | 未配（默认） | 大陆 `ap-guangzhou` + 海外 `ap-singapore`，每个数组只允许一个地域 |

### 自定义域名

控制台「域名管理 → 自定义域名」添加，DNS 配 CNAME 指向平台分配地址，HTTPS 可申请免费证书；加速区域含大陆时域名必须已备案。防盗链的「本服务自身域名」取的是**请求实际到达的主机名**（`src/app/guard.ts` 从请求 URL 取 `selfHost`），绑了新域自动算自身，不用改白名单。

## 字体从哪来

这里是**按卡片内容取字体子集**，不是预置几 MB 的 CJK 字体：把这张卡片实际画出的字符（从 SVG 的 `<text>` 反读，含 `·` 和自动大写的眉标）拼进 Google Fonts 的 `&text=`，一张中文卡两个字重合计约 20–60 KB，进程内按「字重 + 字符集」缓存。

取不到就退回内置的 9 KB Latin 子集（`src/fonts/latin.ts`，base64 内嵌，不靠文件系统），此时响应头带 `x-og-font: fallback`，中文会缺字——宁可有明确信号，也不悄悄出豆腐块。

`resvg` 只接受字体文件路径，所以子集写进运行时的 `/tmp` 后复用，同字符集的第二张卡不再写盘。

## 测试覆盖

| 文件 | 覆盖点 |
| --- | --- |
| `text` | 转义、空白归一、近似字宽、latin 整词换行、CJK 分词换行、行数上限 + 省略、超长单词硬切、截断、平衡断行不改行数 |
| `card` | 必填、别名（`t`/`desc`/`kind`）、空白归一、五项长度上限、主题大小写、未知参数忽略 |
| `svg` | 尺寸/viewBox、无渐变滤镜图案、右块与 accent 竖条、品牌名居中、日期与署名同基线、眉标、字号阶梯、注入转义、确定性、两套配色、叶落与截断、块居中 |
| `place` | 内网/回环/保留/映射/十进制 IP/单段主机名/凭据/端口/协议、相对重定向复检 |
| `hotlink` | 白名单归一化（URL/端口/大小写/尾点/通配）、apex 与子域匹配、`example.com.evil.net` 不命中、Referer 退到 Origin、空 Referer 两种策略、畸形 Referer 报错 |
| `meta` | og→twitter→html 回退、`source`、相对图片按最终 URL 解析、域名兜底、长度裁剪、locale 兜底 |
| `card-response` | 强 ETag、`304`、载荷变化换 ETag、`HEAD` 空 body、缓存头 |
| `html` | 实体解码、属性顺序/无引号、首个值胜出、canonical/icon/lang、script/style 内的假 meta、`<title>` 解码、接入 `pickMeta` |
| `png` | PNG 魔数与 1200×630、字节确定性、换主题必变、离线走 Latin 兜底（`OG_TEST_REMOTE=1` 时才跑联网子集用例） |
| `routes` | `/health`、调试页指向 `/card.png`、缺 title 400、PNG ETag→304、HEAD、SVG 保留、防盗链 403、`og.json` 参数校验（不联网）、预检与 404 |
| `fonts` | 字符去重与 `·`/`…` 补白、URL 长度上限触发前就停（避免 Google 改发 10 MB 全量字体）、离线 Latin 兜底的 TTF 头部与两个字重 |
| `edgeone-handler` | context 桥：真实路径直通（无改写）、`context.env` 覆盖 `process.env`、runtime 标识、缺 title 400、防盗链 403、`og.json` 参数校验、HEAD 空 body、预检、未知路径 404 |

## 实测

版式迭代是拿 sharp 把 SVG 转 PNG、让视觉模型逐轮挑错完成的，改掉的问题包括：眉标离标题过远、内容上浮导致页脚悬空、标题在「其 / 余」中间断行、拉丁行宽漏算尾随空格、ink 主题灰色对比偏低。

本机实测（Node 26，非 EdgeOne 运行时；dev 服务器 + 测试套件）：

```
GET /                              → 200 text/html，调试页
GET /card.png?…（中文标题）        → 200 image/png ~35 KB, x-og-font: remote
  预热后连续渲染                    → 32–38 ms（含字体缓存命中）
  冷启动首次                       → ~394 ms（Google 子集 + resvg 初始化）
同 URL + If-None-Match             → 304（不跑光栅化）
HEAD /card.png?title=head          → 200，空 body，带 ETag
GET /card.png（无 title）          → 400 TITLE_REQUIRED
GET /card.svg?…                    → 200 image/svg+xml ~1.9 KB
GET /og.json?url=…                 → 200 source=og warnings=[] (MISS)
  同 URL 第二次                    → 200 x-cache=HIT
GET /og.json?url=http://127.0.0.1/ → 403 HOST_BLOCKED
GET /og.json?url=file:///etc/passwd → 400 SCHEME_UNSUPPORTED
GET /nope                          → 404 NOT_FOUND

带防盗链（ALLOWED_ORIGINS=example.com / HOTLINK_ALLOW_EMPTY=false）：
GET /card.png（无 Referer）           → 403 REFERER_REQUIRED
   Referer: https://evil.net/         → 403 HOST_NOT_ALLOWED
   Referer: https://example.com.evil.net/ → 403 HOST_NOT_ALLOWED
   Referer: https://example.com/p     → 200
   Referer: https://blog.example.com/ → 200
   Referer: <本服务域名>              → 200
GET /og.json?url=…（evil Referer）    → 403 HOST_NOT_ALLOWED
OPTIONS /card.png                     → 204（预检不拦）

context.env 覆盖 process.env（edgeone-handler 测试）：
process.env 白名单收紧 + context.env 放开 → 空 Referer 从 403 变 200

tsc --noEmit / vitest run          → 干净 / 105 passed + 1 skipped
```

PNG 是拿视觉模型核对的：中文三行标题不截断、不压右块，眉标短横对齐，署名 `·` 分隔正确（第一版漏了这个 `·`，因为字体子集只取了查询参数里的字——现在改成从 SVG 的 `<text>` 反读全部可见字符），`paper`/`ink` 两套配色对比度都正常。

未验证：真实公网流量、Twitter/X 对 PNG 卡的实际解析行为、GitHub 首页抓取（本机 8 s 超时 → 504，属预期）。

## 已知限制

- EdgeOne 平台侧行为（linux 二进制、`/tmp` 可写、`[[default]]` 路由匹配、空 `outputDirectory` 回落）见「本地开发 / 部署」的未验证清单——本地 Node 全部通过，不代表平台容器同样如此
- 字宽是估算，等宽或衬线字体下换行会差几像素；四周留 88 px 安全区，正常不压字
- PNG 与 SVG 共享同一套近似字宽，没有二次断行修正
- `og.json` 依赖目标站可访问，会超时、403、被反爬；一律以错误码返回，不伪造数据
- 没有持久化：不存历史、不统计
