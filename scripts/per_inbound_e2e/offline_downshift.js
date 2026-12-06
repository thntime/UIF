// 把 UIF 生成的内核配置降级成可离线运行的版本：
// 1) 清空全部远程 rule_set（需要联网下载，离线必然 FATAL）
// 2) 删掉引用了非空 rule_set 的路由规则与 DNS 规则
// 3) 其余（入站、出站、按入站绑定的规则、DNS 服务器）原样保留
// 用法：node offline_downshift.js <input.json> <output.json>
const fs = require('fs')

const [, , input, output] = process.argv
if (!input || !output) {
  console.error('usage: node offline_downshift.js <input.json> <output.json>')
  process.exit(2)
}

const cfg = JSON.parse(fs.readFileSync(input, 'utf8'))

cfg.route = cfg.route || {}
cfg.route.rule_set = []

const usesRuleSet = (rule) =>
  Array.isArray(rule.rule_set) && rule.rule_set.length > 0

cfg.route.rules = (cfg.route.rules || []).filter((r) => !usesRuleSet(r))
if (cfg.dns && Array.isArray(cfg.dns.rules)) {
  cfg.dns.rules = cfg.dns.rules.filter((r) => !usesRuleSet(r))
}

fs.writeFileSync(output, JSON.stringify(cfg, null, 2))
console.log('downshifted ->', output)
