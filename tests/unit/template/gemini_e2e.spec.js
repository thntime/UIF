// Gemini 优选端到端验证的配置生成器：用真实 BuildCoreConfig 产出一份内核配置
// - 三个入口：18097 跟随全局、18098 绑定 Gemini 自动组、18099 固定到 nodeB
// - 产物写到 scripts/per_inbound_e2e/.tmp/gemini.json，由 run_gemini_e2e.ps1 消费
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
        clash: {
          enabled: true,
          apiAddress: 'http://127.0.0.1:19191',
          apiIP: '127.0.0.1',
          apiPort: 19191,
          apiKey: '',
          external_ui_download_url: '',
        },
        ssm: { enabled: false },
        fakeip: { enabled: false },
        subnet: { ip_mode_local: 'local', ip_mode_share: 'local' },
        ipType: 'ipv4_only',
        shareIPType: 'ipv4_only',
        dnsAddress: 'https://223.5.5.5/dns-query',
        remoteDNSAddress: 'https://8.8.8.8/dns-query',
        routeType: 'route',
        useAdguardRule: false,
        geoIPAddress: '',
        geoSiteAddress: '',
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
import {
  BuildCoreConfig,
  GEMINI_AUTO_SELECT_TAG,
  GEMINI_TEST_URL,
} from '@/uif/template/tun_fakeip.js'

const OUT_DIR = path.join(__dirname, '..', '..', '..', 'scripts', 'per_inbound_e2e', '.tmp')

function inbound(id, tag, port, outboundID) {
  return {
    id,
    enabled: true,
    protocol: 'mixed',
    tag,
    transport: {
      address: '127.0.0.1',
      port,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: { set_system_proxy: false },
    outbound_id: outboundID,
  }
}

function outbound(id, tag, port) {
  return {
    id,
    enabled: true,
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

describe('Gemini 优选 e2e 配置生成', () => {
  it('产出 gemini.json：三个入口 + 两个互不干扰的自动组', () => {
    fs.mkdirSync(OUT_DIR, { recursive: true })

    configObj.state.config.inbounds = [
      inbound('in-global', 'GLOBAL-18097', 18097, ''),
      inbound('in-gemini', 'GEMINI-18098', 18098, GEMINI_AUTO_SELECT_TAG),
      inbound('in-fixed', 'FIXED-18099', 18099, 'outB'),
    ]
    configObj.state.config.outbounds = [
      outbound('outA', 'nodeA', 9011),
      outbound('outB', 'nodeB', 9012),
    ]
    configObj.state.config.subscribe = []
    configObj.state.config.routes = []

    const uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
    const cfg = BuildCoreConfig(uifConfig, configObj.state.config, false, false)

    fs.writeFileSync(path.join(OUT_DIR, 'gemini.json'), JSON.stringify(cfg, null, 2))

    const general = cfg.outbounds.find((item) => item.tag === 'autoSelete')
    const gemini = cfg.outbounds.find((item) => item.tag === GEMINI_AUTO_SELECT_TAG)

    // Gemini 组必须用真实 Gemini 地址，通用组保持原测速地址
    expect(gemini.url).toBe(GEMINI_TEST_URL)
    expect(general.url).toBe('https://www.gstatic.com/generate_204')

    // 两组节点不共享 tag，Gemini 组用内部克隆
    expect(gemini.outbounds).toHaveLength(2)
    expect(gemini.outbounds.some((tag) => general.outbounds.includes(tag))).toBe(false)

    // 三个入口的核心 tag 与绑定关系
    const tags = configObj.state.config.inbounds.map((item) => item.core_tag)
    expect(tags).toHaveLength(3)
    const geminiSelector = cfg.outbounds.find(
      (item) => item.tag === 'Inbounds::' + tags[1],
    )
    expect(geminiSelector.default).toBe(GEMINI_AUTO_SELECT_TAG)
    const fixedSelector = cfg.outbounds.find(
      (item) => item.tag === 'Inbounds::' + tags[2],
    )
    expect(fixedSelector.default).toBe('nodeB')
    expect(
      cfg.outbounds.some(
        (item) => item.tag === 'Inbounds::' + tags[0],
      ),
    ).toBe(false)

    // 端到端要靠 clash api 强制复测，必须真的写进配置
    expect(cfg.experimental.clash_api.external_controller).toBe('127.0.0.1:19191')
    expect(JSON.stringify(cfg).indexOf('outbound_id')).toBe(-1)
  })
})
