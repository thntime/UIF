// 生成 Gemini 优选端到端用的运行配置：
// 1) 先确认原配置里 Gemini 组用的是真实 Gemini 地址（被改坏就直接失败）
// 2) 把两组测速地址换成本地可控的探针地址（探针请求会被假上游按 profile 延迟）
// 3) 去掉需要联网下载的 rule_set，保证离线可跑
// 用法：node prepare_gemini_run.js <in.json> <out.json> [--reverse]
const fs = require('fs')

const args = process.argv.slice(2)
const reverse = args.includes('--reverse')
const positional = args.filter((a) => !a.startsWith('--'))
const [input, output] = positional

if (!input || !output) {
  console.error('usage: node prepare_gemini_run.js <in.json> <out.json> [--reverse]')
  process.exit(2)
}

const REAL_GEMINI_URL = 'https://gemini.google.com'
const PROBE_GENERAL = 'http://192.0.2.10/probe/general'
const PROBE_GEMINI = 'http://192.0.2.10/probe/gemini'

const cfg = JSON.parse(fs.readFileSync(input, 'utf8'))

const general = cfg.outbounds.find((o) => o.tag === 'autoSelete')
const gemini = cfg.outbounds.find((o) => o.tag === 'geminiAutoSelete')

if (!general || !gemini) {
  console.error('生成的原配置里缺少自动组（autoSelete / geminiAutoSelete）')
  process.exit(3)
}
if (gemini.url !== REAL_GEMINI_URL) {
  console.error('Gemini 组的测速地址不是真实 Gemini 地址，实际是：' + gemini.url)
  process.exit(4)
}
if (general.url === REAL_GEMINI_URL) {
  console.error('通用组不该用 Gemini 测速地址')
  process.exit(5)
}

console.log('原配置检查通过：Gemini 组测速地址 = ' + gemini.url)

// 换成探针地址，才能用本地假上游精确控制快慢
general.url = PROBE_GENERAL
gemini.url = PROBE_GEMINI

// 端到端不可能等 5 分钟，运行副本把复测周期压到 1 分钟（idle 2 分钟保证定时器不被回收）
for (const group of [general, gemini]) {
  group.interval = '1m'
  group.idle_timeout = '2m'
}

// 离线降级：去掉需要联网下载的 rule_set
cfg.route = cfg.route || {}
cfg.route.rule_set = []
const usesRuleSet = (rule) => Array.isArray(rule.rule_set) && rule.rule_set.length > 0
cfg.route.rules = (cfg.route.rules || []).filter((r) => !usesRuleSet(r))
if (cfg.dns && Array.isArray(cfg.dns.rules)) {
  cfg.dns.rules = cfg.dns.rules.filter((r) => !usesRuleSet(r))
}

if (reverse) {
  // 反向验证：把 Gemini 入口故意接到全局代理组，端到端必须因此判红
  const selector = cfg.outbounds.find(
    (o) => typeof o.tag === 'string' && o.tag.startsWith('Inbounds::') && o.default === 'geminiAutoSelete',
  )
  if (!selector) {
    console.error('反向验证失败：找不到绑定 Gemini 组的入口 selector')
    process.exit(6)
  }
  selector.default = 'proxy'
  console.log('反向验证：' + selector.tag + ' 的出口被改成 proxy')
}

fs.writeFileSync(output, JSON.stringify(cfg, null, 2))
console.log('运行配置已生成 ->', output)
