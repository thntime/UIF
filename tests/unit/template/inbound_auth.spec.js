// 真 store 一 import 就会走 Init() 读 cookie 然后崩，所以这里给它造个只含 state.config 的假对象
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

function makeInbound(id, tag, port, protocol, users) {
  return {
    id: id,
    enabled: true,
    protocol: protocol,
    tag: tag,
    transport: {
      address: '127.0.0.1',
      port: port,
      protocol: 'tcp',
      tls_type: 'none',
      setting: {},
    },
    setting: {
      set_system_proxy: false,
      users: users,
    },
  }
}

function makeHttpOutbound(id, tag, port, username, password) {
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
    setting: { username: username, password: password },
  }
}

function build(bound) {
  var uifConfig = jest.requireMock('@/store/uif/uif').default.state.config
  return BuildCoreConfig(uifConfig, bound, false, false)
}

function findInboundByTag(cfg, coreTag) {
  for (var i in cfg.inbounds) {
    if (cfg.inbounds[i]['tag'] == coreTag) {
      return cfg.inbounds[i]
    }
  }
  return null
}

function findOutboundByTag(cfg, tag) {
  for (var i in cfg.outbounds) {
    if (cfg.outbounds[i]['tag'] == tag) {
      return cfg.outbounds[i]
    }
  }
  return null
}

describe('入站用户名密码认证', () => {
  beforeEach(() => {
    configObj.state.config.inbounds = []
    configObj.state.config.outbounds = []
    configObj.state.config.subscribe = []
    configObj.state.config.routes = []
  })

  function setup() {
    configObj.state.config.inbounds = [
      makeInbound('in1', 'AUTH-IN', 17990, 'mixed', [{ username: 'u1', password: 'p1' }]),
      makeInbound('in2', 'OPEN-IN', 17991, 'mixed', [{ username: '', password: '' }]),
      makeInbound('in3', 'SOCKS-IN', 17992, 'socks', [{ username: '', password: '' }]),
    ]
    configObj.state.config.outbounds = [
      makeHttpOutbound('outA', 'CLIENT-AUTH', 9001, 'cu', 'cp'),
    ]
    return build(configObj.state.config)
  }

  it('填了用户名密码：生成的入站带 users', () => {
    var cfg = setup()
    var coreTag = configObj.state.config.inbounds[0].core_tag
    var inbound = findInboundByTag(cfg, coreTag)
    expect(inbound).not.toBeNull()
    expect(inbound.users).toEqual([{ username: 'u1', password: 'p1' }])
  })

  it('用户名密码都空着：生成里没有 users 键', () => {
    var cfg = setup()
    var coreTag = configObj.state.config.inbounds[1].core_tag
    var inbound = findInboundByTag(cfg, coreTag)
    expect(inbound).not.toBeNull()
    expect('users' in inbound).toBe(false)
  })

  it('socks 入站默认的空 users：生成里也没有 users 键', () => {
    var cfg = setup()
    var coreTag = configObj.state.config.inbounds[2].core_tag
    var inbound = findInboundByTag(cfg, coreTag)
    expect(inbound).not.toBeNull()
    expect('users' in inbound).toBe(false)
  })

  it('出站的客户端认证不受影响：仍是 username/password，没有 users', () => {
    var cfg = setup()
    var out = findOutboundByTag(cfg, 'CLIENT-AUTH')
    expect(out).not.toBeNull()
    expect(out.username).toBe('cu')
    expect(out.password).toBe('cp')
    expect('users' in out).toBe(false)
  })
})
