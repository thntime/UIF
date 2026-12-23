# 进度记录

## 任务 0 开工回执（2026-12-07）
- 理解的目标：给 http／mixed／socks 入站加「用户名+密码」认证，两个都填才写进内核配置（空则整块不写，顺手修 socks 空 users 锁端口）；出一次镜像覆盖 thntime/uif:26.03.11-perin，并把 31.32 上跑 9527 的容器换成它。
- 顺序：任务 1 生成逻辑 → 任务 2 界面 → 任务 3 认证端到端 → 任务 4 镜像+推送+换容器。
- 最大风险：镜像里的内核必须换成现网容器那个（基础镜像那个在这台机上必崩），否则换完容器代理就死；换容器前必须先备份现网配置（配置在容器可写层）。
- 基线实测：test:unit 19 套件（9 败 10 过）／57 用例（3 败 54 过），与任务书一致。
- 分支 feat/inbound-auth 已从 feat/per-inbound-outbound 的 HEAD 拉出；未改判卷文件。

## 任务 1 生成逻辑（完成）
- `src/store/uif/parser/uif2singbox.js` 的 `Inbound()`：对 http／socks／mixed 三种入站，`users[0]` 的 username 和 password 都非空才保留一条 users，否则删掉整个 users 键。
- `http.vue`、`mixed.vue` 入站默认 setting 加 `users:[{username:"",password:""}]`（socks.vue 本来就有）。
- 单测 `tests/unit/template/inbound_auth.spec.js` 四条断言全绿；反向验证：把「空则删」那行注释掉后，②③两条转红（2 failed / 2 passed），恢复后转绿。

## 任务 2 界面（完成）
- http.vue、mixed.vue 的入站分支各加「用户名」「用户密码」两个输入框，下面一行提示「用户名和密码都填才生效，都空着表示这个入口不需要认证」；socks.vue 补了同一句提示。
- 出站编辑页的客户端认证字段没动；`npm run build:stage` 退出 0。

## 任务 3 认证端到端（完成）
- `scripts/per_inbound_e2e/run_auth_e2e.ps1` + `tests/unit/template/per_inbound_auth_e2e.spec.js`。
- 正常模式：17990 无凭据 407、-U u1:p1 得 MARKER_A、-U u1:bad 407；对照组 17991 无凭据直接 MARKER_A。
- 反向验证（-Reverse，空凭据配置）：17990 无凭据拿到 MARKER_A（code 200），不再 407。

## 任务 4 镜像、推送、换掉 9527（完成）
- `uifd/Dockerfile.local` 增加 `COPY core`，`build_image.ps1` 在构建机上 `docker cp uif:/usr/bin/uif/cores/1.12.13/sing-box` 取现网内核再 build。
- 镜像自检：镜像内 `sing-box version` 能打印 1.12.13（不再 SIGSEGV），内核 sha256 = adae3ce1…（与现网一致），备用端口起容器页面 200、提示文案命中 3 次。
- 推送：覆盖 `thntime/uif:26.03.11-perin`，digest `sha256:8fed1c8c1394ca38009daab461b942b2fdefa3fd39a76db53f167326862cc33b`。
- 部署：备份到 /data/uif/backup-20261207/（uif.json 75745 字节）→ 换新容器 → 回填配置 → 重启 → 验收：9527=200、9413=200、内核进程 1 个、7897 在听、get_uif_config 75745 字节与备份一致、走 7897 打 github 得 200。

## 收尾
- 全量 test:unit：21 套件（9 败 12 过）／62 用例（3 败 59 过）——失败数与基线一致，通过 +5。
- 无受阻项。

## 修复：出口选择看不见（2026-12-07 晚）
- 现象：入站编辑页「代理设置」里，分割线之后直接是「设置系统代理」，看不到「出口」下拉。
- 根因：出口那一行是裸 <el-row>，el-form-item 不在 el-form 里；Element UI 的 form-item 有 inject: ['elForm']（form-item.vue:60），缺了它 labelStyle 读 elForm.autoLabelWidth 抛错，Vue 把整个 form-item 渲染成注释节点 → 界面上一行空白。
- 修法：把这一行包进自己的 <el-form label-width="150px">（与相邻表单一致）。
- 验证：新产物 pp.fd1ce73c.js 里该行已被 el-form 包裹；临时容器（19527）与现网（9527）打开入站配置都能看到「出口 = 跟随全局（默认）」，下拉里有 跟随全局（默认）/直连/代理（自动组）。

## CI 出镜像 + 部署 CI 镜像（2026-12-07 晚）
- 新增 .github/workflows/docker-publish.yml：runner 上装依赖 → build:stage → 下载官方 26.03.11 发布包（里面的内核 sha256 adae3ce1… 才跑得起来）→ 组装上下文 → docker build → 冒烟（版本文件、内核能跑、前端有认证提示）→ 推 Docker Hub 的 <version>-<sha> 与 <version>-perin。
- 首次运行 run 47851823593 成功，产物 digest sha256:25f929c600b6ee1d5431a5adaf5c8d14b0ccdad5b3d9d8f7cabe4676fedf5c8d。
- 部署：crane 拉 tar → scp 到 31.32 → docker load → 备份配置 → 换容器 → 回填 → 重启 → 验收：9527=200、9413=200、内核进程 1、7897 在听、get_uif_config 75745 字节与备份一致、前端含认证提示 → DEPLOY OK；复核走 7897 打 github 得 200。

## 2026-12-08 上午：按反馈收尾
- 去掉入站页「用户名和密码都填才生效，都空着表示这个入口不需要认证」这句提示（http/mixed/socks 三个组件），只留输入框。
- 修「Web 版本不一致」：面板首页拿 API 的 version 与前端常量 web_version 比对，源码里 web_version 还停在 26.01.03，改成 26.03.11；CI 里再从 uifd/version/uif.txt 同步一次，以后升级不会再漂。
- 镜像 tag 改成三个：latest、26.03.11、26.03.11-<短 sha>；删掉之前手推的 26.03.11-perin 与 26.03.11-c1976dfb。
- CI run 47966965222 成功，latest 与 26.03.11 同一 digest sha256:9248a3c5e8e26fa24b459e4280ada7a6e3c0bf41762e42fb37b86093182fda26。
- 部署到 9527：9527=200 9413=200 内核进程数=1 7897监听=1 get_uif_config 75745 字节与备份一致 web_version=26.03.11 命中、旧提示残留 0 → DEPLOY OK；首页版本角标已是 26.03.11，入站页「出口」在、「用户名/用户密码」在、提示已无。

## 2026-12-08 晚：家里 thntime.fun:9527 换最新镜像
- 换前现状：家里这台跑的还是 4 个月前的官方镜像 `ui4freedom/uif:latest`（`a3736267…`，2026-08-12），配置全在容器可写层，只有 `uif_key.txt` 是 bind mount。
- 换前核对：新镜像 `thntime/uif:latest`（`9248a3c5…`，CI 12-08 构建）内核 sha256 `adae3ce1…` 与现网**完全一致**（sing-box 1.12.13），后端 `uif_service` 是打过补丁的构建（`b1821008…` vs 现网 `0121dfe6…`），启动命令 `bash docker_run.sh`、工作目录 `/uif` 一致，宿主同为 Debian 13。
- 备份：`/data/uif/backup-20261208-224401/uifdir`（uif.json 113655 字节、core_config.json 91593 字节、share.json、cache.db）。
- 过程：`docker rename uif uif-old` → stop → `docker run --privileged --network host --restart unless-stopped` 新镜像 → 回填 6 个配置文件 → restart。
- 验收：9527=200、9413=200、内核进程 1、7897/9191 在听、走 7897 打 github 200 / google 204、uif.json 与 core_config.json 字节数与备份一致、首页角标 26.03.11（不再「Web 版本不一致」）。
- 坑：浏览器必须强制刷新（Ctrl+Shift+R），否则还跑旧 `app.*.js`，会看到「Web 版本不一致」。
- 回滚：`docker rm -f uif && docker rename uif-old uif && docker start uif`。

## 2026-12-08 晚：节点选择页大量 -1 的根因
- 现象：`#/out/select` 107 个节点里绝大多数显示 -1。
- 实测：直接打 clash api `/proxies/{name}/delay`，106 个可测节点 **36 通 / 70 返 503**；组测速接口 `/group/proxy/delay` 正常返回（说明「测全部延迟」按钮没坏，是节点真的不通）。
- 根因一（主）：面板里有 **3 个订阅**，其中「良心云」和「良心云-LDX」是同一个机场的两个账号，节点名完全相同；旧「良心云」存的凭据是 11-09 抓的（uuid `4fe53c91…`），而该账号现在的 uuid 已轮换为 `dba46364…`，所以它那 44 个节点全部认证失败 → -1。
- 根因二：两个订阅同名 → UIF 给后导入的那批追加数字后缀（63~105），结果**名字干净的全是死节点，能用的全带后缀**，看着像坏了。
- 附带：旧订阅节点凭据过期是必然的——面板只在「更新」时替换 outbounds，`UpdateSubExtraInfo` 每小时只刷流量信息（`isUpdatingExtraData=true` 时提前 return），不会自动刷新节点。
- 待办（等确认）：删旧「良心云」订阅（留 LDX + 亏本机场，62 节点）或刷新旧订阅（两账号都能用但仍有 43 个重名后缀）；清理前要把 `proxy` 选择器的选中项改回 `autoSelete`，否则节点改名后内核起不来。

## 2026-12-08 晚：三个订阅全部刷新（用户选「两个良心云账号都用」）
- 刷新结果：良心云 44→45（凭据从 11-09 抓的 `4fe53c91…` 换成当前 `dba46364…`）、亏本机场 19→15、良心云-LDX 43→45，合计 **105** 节点。
- 坑一（关键）：「更新订阅」在**专业版**下只保存不启用。`UpdateSub2` 把新解析出的每个节点都置 `enabled=false`，而 `item.vue` 的 `Update()` 只有「简化版且订阅 enabled」时才自动 `ChangeAllNodeStatus(true)`，否则只 `SaveUIFConfig()`。所以刷完必须手动点一次「全启用」，否则这些节点根本不进 `core_config.json`（我第一次只对良心云点了全启用，内核里只剩 45 个节点）。
- 坑二：「更新订阅」只调 `SaveUIFConfig`（写 uif.json），**不调** `ApplyCoreConfig`；真正推给内核的是 `/run_core`（前端 `BuildCoreConfig` 生成配置后 POST）。所以刷完要么点「全启用」（它同时 Save+Apply），要么做任何会 Apply 的操作，`core_config.json` 才会重写、内核才会重启。
- 结果：105 节点全量组测速，可用 55~67 个（良心云 32/45、亏本机场 5/15、良心云-LDX 18/45，两轮结果有抖动），其余 38~50 个是机场侧真挂的节点（含亏本机场那两个假节点「剩余流量：1.18 TB」「套餐到期：长期有效」）。
- 验收：9527=200、内核进程 1、走 7897 打 github 200 / google 204、节点页按延迟排序最前 165ms（日本高速03|BGP|CUCM）、107→106 张卡片里 -1 只剩 49 个且都排在最后。

## 2026-12-09：thntime.fun 的 uif 迁到 compose 管理 + 配置持久化
- 背景：容器实际跑的是 `thntime/uif:latest`（`9248a3c5…`，12-08 22:44 手工 `docker run` 起的），但 `/data/uif/docker-compose.yml` 还是 9-05 的旧定义（`image: ui4freedom/uif:latest` + 挂载 `./data:/usr/bin/uif`），容器没有 compose 标签、在 `/data/uif` 下 `docker compose ps` 是空表 —— 两套定义打架，看着像「部署的不是 latest」，实际是 compose 文件过期。
- 启动链路：`docker run --privileged --network host --restart unless-stopped` → CMD `bash docker_run.sh` → `sysctl ip_forward` + `/usr/bin/uif/uif`（UIF 主程序）→ 拉起 `uifd/26.03.11/uif_service`（9527 面板 / 9413 API）与 `cores/1.12.13/sing-box`（7897 http / 9191 socks）。镜像里 `/uif` 只有安装脚本与 `uif-linux-amd64.tar.gz`，运行目录是 `/usr/bin/uif`（原在容器可写层，只有 `uif_key.txt` 是挂载）。
- 迁移：`mv /data/uif/data → data-bak-20261209-0947`（9 月旧数据）→ `docker stop uif` → `docker cp uif:/usr/bin/uif/. /data/uif/data/`（84M / 356 文件）→ 重写 compose（`thntime/uif:latest` + `./data:/usr/bin/uif`，去掉单独的 uif_key.txt 挂载）→ `docker rename uif uif-prev`（回滚点）→ `docker compose up -d`。
- 副作用：`compose up` 把遗留的 `uif-old` 容器 Recreate 掉了（它带 9 月那个 compose 项目的标签），现只剩 `uif`（compose 管）与 `uif-prev`（回滚点）。
- 验收：9527=200、9413=200、内核进程 1、7897/9191 在听、走 7897 打 github 200 / google 204、`uif.json` 117868 / `core_config.json` 97800 / `share.json` 93484 字节与迁移前一致、前端「用户密码 12 / 出口 9 / 用户名 8」仍在、版本 26.03.11。
- 持久化实测：`docker compose down` + `up -d` 后配置字节数不变、服务正常 → 配置不再在容器可写层。
- 回滚：`docker rm -f uif && docker start uif-prev`（旧容器配置在它自己的可写层，与迁移前一致）。
- 升级方式（重要）：`/usr/bin/uif` 被宿主 `data` 遮住，**镜像更新不会自动生效**。升级要拉新镜像后把 `uif`、`uifd/`、`cores/`、`webs/`、`version/` 从新镜像同步进 `/data/uif/data`，再 `docker compose restart`；配置文件不要覆盖。

## Gemini 自动优选：任务 0 开工回执（2026-12-09）
- 目标：新增独立 Gemini 自动组、入口绑定和入口列表出口映射，不做查询参数认证。
- 顺序：生成器 → 多自动组与入口界面 → 出口映射 → 真内核优选／故障切换 → 全量回归。
- 最大风险：sing-box 按节点 tag 共享测速 history，Gemini 组必须用独立内部 tag，避免与通用组互相污染。
- 基线：当前 master@637cd89；21 套件 9 败 12 过、62 用例 3 败 59 过，两个既有 e2e 全绿，内核 1.12.13。
- 工作区只有既有未跟踪 uifd/_probe/；本任务不提交、不推送、不部署，无受阻项。

### 任务 1：独立 Gemini 自动组（完成）
- tun_fakeip.js 新增 geminiAutoSelete、Gemini 测速地址和带长度编码的内部克隆 tag；两组 history 不再共享，原 proxy 默认仍为 autoSelete。
- 入口绑定 Gemini 时 selector 与 DNS 同走该组；不足两个节点时回退 proxy；克隆可防 tag 冲突并还原原名。
- 新增 gemini_auto_select.spec.js 5 条，先 5 红后 5 绿；连同既有绑定／认证生成器回归共 5 套件 16 用例全绿。

### 任务 2：多自动组与入口选项（完成）
- store 的 `UpdateClashNode` 改为保留全部 URLTest，跳过 `Gemini::` 内部克隆；`SortClashProxyNode` 只对普通节点排序／过滤，两个自动组固定置顶。
- 节点卡片 `parseTag` 用 `DisplayOutboundName` 还原真实节点名，Gemini 卡片手动测速走 Gemini 地址。
- 入口下拉新增「Gemini 自动优选」；另外补了「自动优选」选项并让生成器同样支持绑定 autoSelete —— 原来绑 autoSelete 会静默回退成 proxy，和列表显示不一致。
- store 2 条、绑定下拉 1 条、卡片 2 条测试；先红后绿。

### 任务 3：入口列表出口映射（完成）
- `in.vue` 路径列后新增只读「出口」列，映射：跟随全局／直连／代理（当前 X）／自动优选（当前 X）／Gemini 自动优选（当前 X）／固定节点名／代理（绑定失效）／TUN 显示 —。
- 数据来自现有 `clashProxies`，不新增请求；内部克隆前缀在显示前去掉。
- 组件测试 2 条（真实 mount）：Gemini 绑定随 now 变化更新文本；固定／失效／TUN／代理／直连互不串行，且列表不含账号密码和 `Gemini::` 内部 tag。
- 反向验证：临时去掉「（当前：…）」后该测试转红，还原后转绿。

### 任务 4：真内核优选与故障切换（完成）
- 新增 `fake_delay_proxy.py`（CONNECT 隧道内按路径延迟）、`prepare_gemini_run.js`（先校验真实 Gemini 地址再换探针）、`run_gemini_e2e.ps1`。
- 结果：跟随全局 18097=MARKER_A；Gemini 18098=MARKER_B；固定 18099=MARKER_B。把 nodeB 在 Gemini 地址上调慢后，内核按 1 分钟复测周期自行切到 MARKER_A，固定入口仍 MARKER_B。
- 反向验证（-Reverse，把 Gemini 入口接到 proxy）：报「Gemini 入口应得 MARKER_B，实际 [MARKER_A]」退出 1；还原后重跑绿。
- 踩坑：`/group/{name}/delay` 只回缓存不复测（快照里两组 history 两次完全相同），改走内核自身复测周期；PowerShell 5.1 需要 UTF-8 BOM 才能正确解析中文脚本。

### 收尾回归（2026-12-09）
- 全量单测：27 套件（9 败 18 过）／75 用例（3 败 72 过），失败数与基线一致、通过 +13、skipped 0。
- 三个 e2e 全绿；`build:stage` 退出 0 且仍是 4 条既有警告；`git diff --check` 为 0；改动全部落在白名单内。
- 无受阻项，未建 BLOCKED.md；未提交、未推送、未部署。

## 2026-12-09 提交、出镜像、两台部署（Gemini 自动优选）
- 提交 `332bd89` 推 origin/master，CI run 48214766699 成功，镜像 digest `sha256:bf41661bfdeff61b91d85eabb145a55b018dbc1df8fe0089c29dfaa94e431e`（tag：latest / 26.03.11 / 26.03.11-<sha>）。
- 镜像自检：内核 1.12.13 可跑；前端 `app.b9cc4b86.js` 含 `geminiAutoSelete`（3 处）、`Gemini::`、`Gemini Auto Select`。
- 31.32（单位机，docker run、非 privileged、配置在容器可写层）：备份 `/data/uif/backup-20261209-104722` → rename 旧容器为 `uif-old` → 按原参数起新容器（`--network host --restart unless-stopped`，只挂 uif_key.txt）→ 回填 uif.json/core_config.json/cache.db/地址文件 → 验收 9527=200、9413=200、内核 1 进程、7897 在听、走 7897 github=200 / google=204、配置 75745/40732 字节与备份一致。
- thntime.fun（家里，compose + `/data/uif/data` 挂载）：备份 `/data/uif/backup-20261209-104945`（含 bin-backup.tgz）→ `compose stop` → 从新镜像 `docker cp` 同步 uif/uifd/cores/webs/version 进 data/（配置文件未动）→ `compose up -d --force-recreate` → 验收同上，配置 117868/97800 字节与备份一致，index.html 引用新 `app.b9cc4b86.js`。
- 回滚：31.32 `docker rm -f uif && docker rename uif-old uif && docker start uif`；家里 `docker compose down && cp -a <备份>/uif.json data/ && tar xzf <备份>/bin-backup.tgz -C data && docker compose up -d`。
- 现状与下一步：`core_config.json` 仍是旧的一份（内核里只有 `autoSelete`），Gemini 组要等前端执行一次 Apply 才会生成——入口页编辑要用的入口，把「出口」选成「Gemini 自动优选」后保存（保存即 Save+Apply），内核才会出现 `geminiAutoSelete` 与该入口的绑定规则。

## 2026-12-23：同步上游快照 v26.03.11（25486e2d）
- 上游：`25486e2d4c5b01e1395c0bb9bc842ae42d72662c`（提交时间 2026-12-19 17:09:13 UTC；tag `v26.03.11`，Release 发布于 2026-12-19 17:14:45 UTC）。
- 基线：`LAST=d9d6457f1b7d0ecee19d56f6de171a3702cec4d2`（初始旧快照）→ `NEW=25486e2d4c5b01e1395c0bb9bc842ae42d72662c`；仅 `src/uif_views/user_manager/user_manager.vue` 变化（+51/-27，新增 V2 二维码分享等）。
- 合并：以 LAST 为父合成上游快照提交 `779a2345a1ae07de4d5ed99cb15e755e135f58f3`，再以 `--no-ff` 合并为 `baeefa763a21005c96ca9466dbe938a4d77cd924`；无冲突，未改 tag 或版本号。
- 验证：合并前/后 `npm run test:unit` 均为 27 套件 9 败 18 过 / 75 用例 3 败 72 过（skipped 0），失败清单完全一致；`NODE_OPTIONS=--openssl-legacy-provider npm run build:stage` 退出 0（4 条既有 webpack 警告）；`git diff --check` 退出 0，无冲突标记。
- 附：受影响文件级 eslint 基线/合并后均退出 1（既有 686 errors 不变，warnings 123→127），属既有 lint 债务，非推送门禁。
