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
