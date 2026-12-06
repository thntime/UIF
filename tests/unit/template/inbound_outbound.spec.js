// jest.mock 必须在 import 之前：真实的 store 模块一加载就会走 Init() 读 cookie，
// 在 jest 环境里会直接崩掉，所以这里给它造一个只含 state.config 的假对象。
jest.mock('@/store/uif/uif', () => ({
  __esModule: true,
  default: {
    namespaced: true,
    state: {
      config: {
        urlTest: {
          testURL: 'https://www.gstatic.com/generate_204',
          interval: '5',
          tolerance: 70,
        },
        ntp: { enabled: false },
        clash: { enabled: false },
        ssm: { enabled: false },
        fakeip: { enabled: false },
        subnet: { ip_mode_local: 'local', ip_mode_share: 'local' },
        ipType: 'ipv4_only',
        shareIPType: 'ipv4_only',
        dnsAddress: 'https://223.5.5.5/dns-query',
        remoteDNSAddress: 'https://8.8.8.8/dns-query',
        routeType: 'route',
        useAdguardRule: false,
        share: {
          localDNSAddress: 'https://223.5.5.5/dns-query',
          remoteDNSAddress: 'https://8.8.8.8/dns-query',
        },
      },
    },
  },
}))

import { configObj } from '@/store/uif/config.js'
import { BuildCoreConfig } from '@/uif/template/tun_fakeip.js'

function makeInbound(id, tag, port, outboundID) {
  var res = {
    id: id,
    enabled: true,
    protocol: 'mixed',
    tag: tag,
    transport: {
      address: '127.0.0.1',
      port: port,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: { set_system_proxy: false },
  }
  if (outboundID !== undefined) {
    res.outbound_id = outboundID
  }
  return res
}

function makeOutbound(id, tag, port) {
  return {
    id: id,
    enabled: true,
    protocol: 'http',
    tag: tag,
    transport: {
      address: '127.0.0.1',
      port: port,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: {},
  }
}

function makeRoute(tag, outboundID) {
  return {
    tag: tag,
    outbound: 'proxy',
    id: [outboundID],
    domain: [],
    domain_suffix: [],
    domain_keyword: [],
    domain_regex: [],
    ip_cidr: [],
    source_ip_cidr: [],
    auth_user: [],
    geosite: ['openai'],
    geoip: [],
    protocol: [],
    network: [],
    inbound: [],
    process_name: [],
    port: [],
  }
}

function BuildWithState(bound) {
  var uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
  return BuildCoreConfig(uifConfig, bound, false, false)
}

function FindRuleByInbound(cfg, coreTag) {
  for (var i in cfg.route.rules) {
    var rule = cfg.route.rules[i]
    if (!rule['inbound'] || rule['inbound'].indexOf(coreTag) < 0) {
      continue
    }
    return { index: parseInt(i), rule: rule }
  }
  return null
}

function FindOutbound(cfg, tag) {
  for (var i in cfg.outbounds) {
    if (cfg.outbounds[i]['tag'] == tag) {
      return cfg.outbounds[i]
    }
  }
  return null
}

describe('入站绑定出口', () => {
  beforeEach(() => {
    configObj.state.config.inbounds = []
    configObj.state.config.outbounds = []
    configObj.state.config.subscribe = []
    configObj.state.config.routes = []
  })

  it('绑定了节点：生成以入站为条件、默认出口为该节点的规则，并同步 DNS 规则', () => {
    configObj.state.config.inbounds = [
      makeInbound('in1', 'PORT-7897', 17897),
      makeInbound('in2', 'PORT-7898', 17898, 'outB'),
    ]
    configObj.state.config.outbounds = [
      makeOutbound('outA', 'nodeA', 9001),
      makeOutbound('outB', 'nodeB', 9002),
    ]

    var cfg = BuildWithState(configObj.state.config)
    var in2 = configObj.state.config.inbounds[1]
    var in1 = configObj.state.config.inbounds[0]

    // 解析出的核心 tag 带序号后缀
    expect(in2.core_tag).toBe('PORT-78981')
    expect(in1.core_tag).toBe('PORT-78970')

    var hit = FindRuleByInbound(cfg, in2.core_tag)
    expect(hit).not.toBeNull()
    expect(hit.rule.outbound).toBe('Inbounds::' + in2.core_tag)

    var selector = FindOutbound(cfg, hit.rule.outbound)
    expect(selector).not.toBeNull()
    expect(selector.type).toBe('selector')
    expect(selector.default).toBe('nodeB')

    // 没绑定的入口不生成任何规则
    expect(FindRuleByInbound(cfg, in1.core_tag)).toBeNull()

    // DNS 跟着出口走
    var dnsHit = null
    for (var i in cfg.dns.rules) {
      var dnsRule = cfg.dns.rules[i]
      if (dnsRule['inbound'] && dnsRule['inbound'].indexOf(in2.core_tag) >= 0) {
        dnsHit = dnsRule
        break
      }
    }
    expect(dnsHit).not.toBeNull()
    expect(dnsHit.server).toBe('DNS::Inbounds::' + in2.core_tag)
    var dnsServer = null
    for (var j in cfg.dns.servers) {
      if (cfg.dns.servers[j]['tag'] == dnsHit.server) {
        dnsServer = cfg.dns.servers[j]
      }
    }
    expect(dnsServer).not.toBeNull()
    expect(dnsServer.detour).toBe('Inbounds::' + in2.core_tag)

    // 生成的 JSON 里不能残留 outbound_id 字段
    expect(JSON.stringify(cfg).indexOf('outbound_id')).toBe(-1)
  })

  it('入口绑定排在自定义分流规则之前', () => {
    configObj.state.config.inbounds = [makeInbound('in2', 'PORT-7898', 17898, 'outB')]
    configObj.state.config.outbounds = [
      makeOutbound('outA', 'nodeA', 9001),
      makeOutbound('outB', 'nodeB', 9002),
    ]
    configObj.state.config.routes = [makeRoute('openai-route', 'outA')]

    var cfg = BuildWithState(configObj.state.config)
    var coreTag = configObj.state.config.inbounds[0].core_tag
    var bind = FindRuleByInbound(cfg, coreTag)
    expect(bind).not.toBeNull()
    expect(bind.index).toBe(7)

    var customIndex = -1
    for (var i in cfg.route.rules) {
      if (cfg.route.rules[i]['outbound'] == 'Rules::openai-route') {
        customIndex = parseInt(i)
      }
    }
    expect(customIndex).toBeGreaterThan(bind.index)
  })

  it('绑定到不存在的节点时回退到代理组', () => {
    configObj.state.config.inbounds = [makeInbound('in2', 'PORT-7898', 17898, 'not-exist-id')]
    configObj.state.config.outbounds = [makeOutbound('outA', 'nodeA', 9001)]

    var cfg = BuildWithState(configObj.state.config)
    var coreTag = configObj.state.config.inbounds[0].core_tag
    var hit = FindRuleByInbound(cfg, coreTag)
    expect(hit).not.toBeNull()
    var selector = FindOutbound(cfg, hit.rule.outbound)
    expect(selector.default).toBe('proxy')
  })

  it('绑定到直连时 DNS 用本地 DNS', () => {
    configObj.state.config.inbounds = [makeInbound('in2', 'PORT-7898', 17898, 'freedom')]
    configObj.state.config.outbounds = [makeOutbound('outA', 'nodeA', 9001)]

    var cfg = BuildWithState(configObj.state.config)
    var coreTag = configObj.state.config.inbounds[0].core_tag
    var hit = FindRuleByInbound(cfg, coreTag)
    var selector = FindOutbound(cfg, hit.rule.outbound)
    expect(selector.default).toBe('freedom')

    var dnsServer = null
    for (var i in cfg.dns.rules) {
      if (cfg.dns.rules[i]['inbound'] && cfg.dns.rules[i]['inbound'].indexOf(coreTag) >= 0) {
        dnsServer = cfg.dns.rules[i].server
      }
    }
    expect(dnsServer).toBe('dns::local')
  })

  it('没绑定（字段缺失）的老配置不产生任何规则', () => {
    configObj.state.config.inbounds = [makeInbound('in1', 'PORT-7897', 17897)]
    configObj.state.config.outbounds = [makeOutbound('outA', 'nodeA', 9001)]

    var cfg = BuildWithState(configObj.state.config)
    var coreTag = configObj.state.config.inbounds[0].core_tag
    expect(FindRuleByInbound(cfg, coreTag)).toBeNull()
  })
})
