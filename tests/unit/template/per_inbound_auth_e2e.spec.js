// 认证端到端用的配置生成器：用真实 BuildCoreConfig 产出两份内核配置
// - auth.json  ：17990 入站带 u1/p1（要认证），17991 入站不带认证（对照组）
// - noauth.json：17990 入站的 users 是空串（反向验证：空凭据不应启用认证）
// 产物写到 scripts/per_inbound_e2e/.tmp/，由 run_auth_e2e.ps1 消费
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

function makeInbound(id, tag, port, users) {
  return {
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
    setting: { set_system_proxy: false, users: users },
  }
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

function buildConfig(authUsers) {
  configObj.state.config.inbounds = [
    makeInbound('in1', 'AUTH-IN', 17990, authUsers),
    makeInbound('in2', 'OPEN-IN', 17991, [{ username: '', password: '' }]),
  ]
  configObj.state.config.outbounds = [
    makeOutbound('outA', 'nodeA', 9001),
    makeOutbound('outB', 'nodeB', 9002),
  ]
  configObj.state.config.subscribe = []
  configObj.state.config.routes = []

  var uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
  return BuildCoreConfig(uifConfig, configObj.state.config, false, false)
}

describe('认证端到端配置生成', () => {
  it('产出 auth.json 与 noauth.json', () => {
    fs.mkdirSync(OUT_DIR, { recursive: true })

    var auth = buildConfig([{ username: 'u1', password: 'p1' }])
    fs.writeFileSync(path.join(OUT_DIR, 'auth.json'), JSON.stringify(auth, null, 2))

    var noauth = buildConfig([{ username: '', password: '' }])
    fs.writeFileSync(path.join(OUT_DIR, 'noauth.json'), JSON.stringify(noauth, null, 2))

    // 体检：要认证的那份必须带 users；空凭据那份必须没有 users
    expect(auth.inbounds.length).toBe(2)
    expect(JSON.stringify(auth)).toContain('"users"')
    expect(JSON.stringify(noauth)).not.toContain('"users"')
  })
})
