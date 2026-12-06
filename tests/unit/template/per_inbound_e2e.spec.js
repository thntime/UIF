// 端到端验证的配置生成器：用真实的 BuildCoreConfig 产出两份内核配置
// - bound.json：17897 不绑定（跟随代理组 autoSelete），17898 绑定 nodeB
// - nobind.json：两个入口都不绑定（反向验证用）
// 产物写到 scripts/per_inbound_e2e/.tmp/，由 run_e2e.ps1 消费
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

const fs = require('fs')
const path = require('path')

import { configObj } from '@/store/uif/config.js'
import { BuildCoreConfig } from '@/uif/template/tun_fakeip.js'

const OUT_DIR = path.join(__dirname, '..', '..', '..', 'scripts', 'per_inbound_e2e', '.tmp')

function inbound(id, tag, port, outboundID) {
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
    outbound_id: outboundID === undefined ? '' : outboundID,
  }
  return res
}

function outbound(id, tag, port) {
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

function buildConfig(bindFixed) {
  configObj.state.config.inbounds = [
    inbound('in1', 'PORT-17897', 17897, ''),
    inbound('in2', 'PORT-17898', 17898, bindFixed ? 'outB' : ''),
  ]
  configObj.state.config.outbounds = [
    outbound('outA', 'nodeA', 9001),
    outbound('outB', 'nodeB', 9002),
  ]
  configObj.state.config.subscribe = []
  configObj.state.config.routes = []

  var uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
  return BuildCoreConfig(uifConfig, configObj.state.config, false, false)
}

describe('per-inbound e2e 配置生成', () => {
  it('产出 bound.json 与 nobind.json', () => {
    fs.mkdirSync(OUT_DIR, { recursive: true })

    var bound = buildConfig(true)
    fs.writeFileSync(path.join(OUT_DIR, 'bound.json'), JSON.stringify(bound, null, 2))

    var nobind = buildConfig(false)
    fs.writeFileSync(path.join(OUT_DIR, 'nobind.json'), JSON.stringify(nobind, null, 2))

    // 基本体检：两个混合入站 + 两个 http 出站 + 绑定规则
    expect(bound.inbounds.length).toBe(2)
    var tags = bound.outbounds.map((o) => o.tag)
    expect(tags).toContain('nodeA')
    expect(tags).toContain('nodeB')
    expect(tags).toContain('Inbounds::PORT-178981')
    expect(JSON.stringify(bound).indexOf('outbound_id')).toBe(-1)

    // 反向验证用的配置里不该有绑定规则
    expect(JSON.stringify(nobind).indexOf('Inbounds::')).toBe(-1)
  })
})
