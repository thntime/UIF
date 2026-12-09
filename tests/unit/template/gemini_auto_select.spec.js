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
import {
  BuildCoreConfig,
  BuildGeminiCloneTag,
  DisplayOutboundName,
  GEMINI_AUTO_SELECT_TAG,
  GEMINI_CLONE_PREFIX,
  GEMINI_TEST_URL,
} from '@/uif/template/tun_fakeip.js'

function inbound(outboundID) {
  return {
    id: 'in1',
    enabled: true,
    protocol: 'mixed',
    tag: 'PORT-18097',
    transport: {
      address: '127.0.0.1',
      port: 18097,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: { set_system_proxy: false },
    outbound_id: outboundID,
  }
}

function outbound(id, tag, port, enabled = true) {
  return {
    id,
    enabled,
    protocol: 'http',
    tag,
    transport: {
      address: '127.0.0.1',
      port,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: {},
  }
}

function build(outbounds, outboundID = '') {
  configObj.state.config.inbounds = [inbound(outboundID)]
  configObj.state.config.outbounds = outbounds
  configObj.state.config.subscribe = []
  configObj.state.config.routes = []
  const uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
  return BuildCoreConfig(uifConfig, configObj.state.config, false, false)
}

function findOutbound(cfg, tag) {
  return cfg.outbounds.find((item) => item.tag === tag)
}

function allTags(cfg) {
  return cfg.outbounds.concat(cfg.endpoints || []).map((item) => item.tag)
}

describe('Gemini 自动优选配置生成', () => {
  it('两个自动组使用独立节点 tag，通用默认出口和普通节点清单不变', () => {
    const cfg = build([outbound('a', 'nodeA', 9001), outbound('b', 'nodeB', 9002)])
    const normal = findOutbound(cfg, 'autoSelete')
    const gemini = findOutbound(cfg, GEMINI_AUTO_SELECT_TAG)
    const proxy = findOutbound(cfg, 'proxy')

    expect(normal.outbounds).toEqual(['nodeA', 'nodeB'])
    expect(gemini.outbounds).toHaveLength(2)
    expect(gemini.outbounds).not.toEqual(normal.outbounds)
    expect(gemini.outbounds.every((tag) => tag.startsWith(GEMINI_CLONE_PREFIX))).toBe(true)
    expect(gemini.url).toBe(GEMINI_TEST_URL)
    expect(gemini.interval).toBe(normal.interval)
    expect(gemini.tolerance).toBe(normal.tolerance)
    expect(proxy.default).toBe('autoSelete')
    expect(proxy.outbounds).toEqual(expect.arrayContaining(['autoSelete', GEMINI_AUTO_SELECT_TAG, 'nodeA', 'nodeB']))
    expect(proxy.outbounds.some((tag) => tag.startsWith(GEMINI_CLONE_PREFIX))).toBe(false)
  })

  it('克隆保留真实出站配置且深拷贝，全部 tag 唯一并能还原原节点名', () => {
    const cfg = build([outbound('a', 'nodeA', 9001), outbound('b', 'nodeB', 9002)])
    const gemini = findOutbound(cfg, GEMINI_AUTO_SELECT_TAG)
    const clone = findOutbound(cfg, gemini.outbounds[0])
    const original = findOutbound(cfg, 'nodeA')

    expect(clone).toMatchObject({ type: 'http', server: '127.0.0.1', server_port: 9001 })
    expect(clone).not.toBe(original)
    expect(DisplayOutboundName(clone.tag)).toBe('nodeA')
    expect(new Set(allTags(cfg)).size).toBe(allTags(cfg).length)
    clone.server = 'changed.invalid'
    expect(original.server).toBe('127.0.0.1')
  })

  it('入口绑定 Gemini 组时路由和 DNS 都经过该入口 selector', () => {
    const cfg = build(
      [outbound('a', 'nodeA', 9001), outbound('b', 'nodeB', 9002)],
      GEMINI_AUTO_SELECT_TAG,
    )
    const coreTag = configObj.state.config.inbounds[0].core_tag
    const selectorTag = 'Inbounds::' + coreTag
    const selector = findOutbound(cfg, selectorTag)

    expect(selector.default).toBe(GEMINI_AUTO_SELECT_TAG)
    expect(selector.outbounds).toContain(GEMINI_AUTO_SELECT_TAG)
    expect(cfg.route.rules.some((rule) =>
      Array.isArray(rule.inbound) && rule.inbound.includes(coreTag) && rule.outbound === selectorTag,
    )).toBe(true)
    const dnsRule = cfg.dns.rules.find((rule) =>
      Array.isArray(rule.inbound) && rule.inbound.includes(coreTag),
    )
    expect(dnsRule.server).toBe('DNS::' + selectorTag)
    expect(cfg.dns.servers.find((server) => server.tag === dnsRule.server).detour).toBe(selectorTag)
  })

  it('只有一个节点时 Gemini 绑定回退 proxy，不产生悬空组引用', () => {
    const cfg = build([outbound('a', 'nodeA', 9001)], GEMINI_AUTO_SELECT_TAG)
    const coreTag = configObj.state.config.inbounds[0].core_tag
    const selector = findOutbound(cfg, 'Inbounds::' + coreTag)

    expect(findOutbound(cfg, GEMINI_AUTO_SELECT_TAG)).toBeUndefined()
    expect(selector.default).toBe('proxy')
    expect(selector.outbounds).not.toContain(GEMINI_AUTO_SELECT_TAG)
  })

  it('即使用户节点撞内部前缀也能生成唯一 tag 并还原完整原名', () => {
    const collision = BuildGeminiCloneTag('nodeA')
    const cfg = build([outbound('a', 'nodeA', 9001), outbound('b', collision, 9002)])
    const gemini = findOutbound(cfg, GEMINI_AUTO_SELECT_TAG)

    expect(new Set(allTags(cfg)).size).toBe(allTags(cfg).length)
    expect(gemini.outbounds.map(DisplayOutboundName)).toEqual(['nodeA', collision])
  })
})
