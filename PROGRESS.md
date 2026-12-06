# 进度记录

## 任务 0 开工回执（2026-12-06）
- 理解的目标：UIF 入站页给每个监听端口选出口（空＝跟随全局），生成对应路由与 DNS 规则；入站绑定优先于域名分流；最后打镜像推 Docker Hub。
- 顺序：任务 1 数据与生成 → 任务 2 界面 → 任务 3 端到端 → 任务 4 镜像。
- 最大风险：docker 构建机无外网且 9527/9413 被现有容器占用，镜像验证要挂载改端口；宿主机已有 uif 容器，绝不能再动。
- 基线实测：test:unit 17 套件（9 败 8 过）、51 用例（3 败 48 过），与任务书一致；构建与装依赖命令均可用。
- 未改任何判卷文件（jest.config.js / package.json scripts / .github）。

## 任务 1 数据与生成（完成）
- `src/store/uif/config.js`：`newDefaultHttpIn()` 增加 `outbound_id = ""`。
- `src/uif/template/tun_fakeip.js`：新增导出函数 `AddInboundOutboundRules(res, inboundList, uifConfig, isShare)`，在 `BuildCoreConfig` 里 `AddRouteList` 之后调用。
  - 只处理 enabled、非 tun、有 core_tag 的入站；`outbound_id` 为空直接跳过。
  - 生成 selector `Inbounds::<core_tag>` 与路由规则 `{inbound:[core_tag], outbound:selector}`，用 `InsertArray(route.rules, 7, ...)` 插到自定义分流规则之前。
  - 同步一条 DNS 规则（`{server, inbound}`，插在 dns.rules 第 0 位），节点/直连/代理分别用各自的 DNS 服务与 detour，避免解析从全局组出去。
  - 绑定的节点不存在或未启用 → 回退 `proxy`；`block` 生成 reject 规则。
- 单测 `tests/unit/template/inbound_outbound.spec.js`：5 个用例（绑定生效、顺序在自定义规则前、回退代理、直连用本地 DNS、老配置无字段不生成），全绿。

## 任务 2 界面（完成）
- 新增 `src/uif_views/outbounds/my_servers/proxy/outbound_binding.vue`：el-select + el-option-group，选项为「跟随全局／直连／代理（自动组）／自添加／各订阅节点」，只列 enabled。
- `proxy/index.vue` 在「代理设置」顶部展示该下拉，仅 `!uif.pannel.isClient` 且协议非 tun 时出现；出站编辑页看不到；保存沿用 SaveUIFConfig + ApplyCoreConfig。

## 任务 3 端到端（完成）
- `scripts/per_inbound_e2e/`：假上游（GET 与 CONNECT 都回标记）、配置生成 spec（bound / nobind 两份）、离线降级脚本、`run_e2e.ps1` 一键跑。
- 正常模式：17898 => MARKER_B（绑定 nodeB），17897 => MARKER_A（跟随自动组）。
- 反向验证（-Reverse，去掉绑定）：17898 => MARKER_A，证明固定出口确实来自绑定。

## 任务 4 镜像（完成）
- `uifd/Dockerfile.local` + `scripts/per_inbound_e2e/build_image.ps1`：以 `ui4freedom/uif:latest` 作底，换官方 26.03.11 的 `uif`/`uifd`，把 dist 放进 `webs/26.03.11/`，补可执行位。
- 构建机 192.168.31.32 离线 `docker build` 成功；容器起来后 `http://127.0.0.1:19527/` 返回 200，`version/uif.txt = 26.03.11`，镜像内 `app.1afd3f27.js` 的 sha256 与本地 dist 完全一致。
- 已推 Docker Hub：`thntime/uif:26.03.11-perin`，digest `sha256:979250b2ae6cdfcd0da3c504b46d1f3d7ebfff523ac723e3042bf1e03439f988`，匿名可拉。
- 构建机上既有 `uif` 容器与 `ui4freedom/uif:latest` 未动，临时容器与临时文件已清理。

## 收尾
- 全量 `npm run test:unit`：19 套件（9 败 10 过）、57 用例（3 败 54 过）——失败数与基线一致，通过 +6。
- `npm run build:stage` 退出 0。
- 无受阻项。

## 观察（不影响验收）
- 镜像自带的内核（来自基础镜像的 cores/1.12.13/sing-box，sha256 440d774e…）在这台构建机上冷启动会 SIGSEGV（quic-go qpack 初始化时），基础镜像自身同样如此，与本次改动无关；现有那个跑了 7 周的 uif 容器不受影响，也没去动它。因此容器内的二次路由验证没做，路由验证改用本机同版本内核完成（任务 3）。