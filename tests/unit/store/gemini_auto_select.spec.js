jest.mock('@/utils', () => ({
  formatTime: jest.fn(),
  GetAPIAddress: () => '',
  GetKey: () => '',
  InitSetting: jest.fn(),
  MyPost: jest.fn((url) => url.endsWith('/connect')
    ? new Promise(() => {})
    : Promise.resolve({ data: { proxies: {} } })),
  MyWS: jest.fn(),
  SetAPIAddress: jest.fn(),
  SetKey: jest.fn(),
  SetSession: jest.fn(),
  GetAllSession: () => [],
  DELAY_TIMEOUT: 10000,
  SetLang: jest.fn(),
  DeepCopy: (value) => JSON.parse(JSON.stringify(value)),
  Translator: (value) => value.cn,
  SetSimpleStyle: jest.fn(),
  SetUIFAction: jest.fn(),
  GetUIFActions: () => [],
  GetSimpleStyle: () => false,
}))

jest.mock('element-ui', () => ({
  Notification: Object.assign(jest.fn(), { closeAll: jest.fn() }),
  Message: Object.assign(jest.fn(), { error: jest.fn(), success: jest.fn() }),
}))

jest.mock('@/uif/template/tun_fakeip', () => ({
  BuildCoreConfig: jest.fn(),
  BuildShareCoreConfig: jest.fn(),
  DEFAULT_DNS_LOCAL: 'https://223.5.5.5/dns-query',
  DEFAULT_DNS_REMOTE: 'https://8.8.8.8/dns-query',
  GEMINI_AUTO_SELECT_TAG: 'geminiAutoSelete',
  GEMINI_CLONE_PREFIX: 'Gemini::',
  GEMINI_TEST_URL: 'https://gemini.google.com',
  DisplayOutboundName: (tag) => tag,
}))

jest.mock('@/store/uif/parser', () => ({ __esModule: true, default: {} }))
jest.mock('@/uif/template/speedtest', () => ({ BuildTestNodeTemplate: jest.fn() }))
jest.mock('@/utils/auth', () => ({ getToken: jest.fn() }))

import uif from '@/store/uif/uif.js'
import { MyPost } from '@/utils'

function proxy(name, type, delay, now) {
  const item = { name, type, now, delay: delay === undefined ? -1 : delay }
  if (delay !== undefined) {
    item.history = [{ delay }]
  }
  return item
}

function mockProxies(proxies) {
  MyPost.mockImplementation((url) => {
    if (url.endsWith('/connect')) {
      return new Promise(() => {})
    }
    return Promise.resolve({ data: { proxies } })
  })
}

describe('多个自动优组在 store 中并存', () => {
  beforeEach(() => {
    uif.state.config.clash.enabled = true
    uif.state.config.simplified.sortOpts = []
    uif.state.clashProxies.all = []
    uif.state.clashProxies.show = []
    uif.state.clashProxies.isUpdatingDelay = false
  })

  it('UpdateClashNode 保留两个 URLTest，隐藏 Gemini 内部克隆节点', async () => {
    mockProxies({
      proxy: proxy('proxy', 'Selector', undefined, 'nodeA'),
      autoSelete: proxy('autoSelete', 'URLTest', 100, 'nodeA'),
      geminiAutoSelete: proxy('geminiAutoSelete', 'URLTest', 200, 'Gemini::5:nodeB'),
      nodeA: proxy('nodeA', 'VLESS', 50),
      nodeB: proxy('nodeB', 'VLESS', 80),
      'Gemini::5:nodeB': proxy('Gemini::5:nodeB', 'VLESS', 60),
    })

    uif.actions.UpdateClashNode()
    await Promise.resolve()
    await Promise.resolve()

    expect(uif.state.clashProxies.all.map((item) => item.name)).toEqual([
      'autoSelete',
      'geminiAutoSelete',
      'nodeA',
      'nodeB',
    ])
    expect(uif.state.clashProxies.show.map((item) => item.name)).toEqual([
      'autoSelete',
      'geminiAutoSelete',
      'nodeA',
      'nodeB',
    ])
  })

  it('排序和过滤只处理普通节点，两个自动组固定置顶且克隆不显示', () => {
    uif.state.clashProxies.all = [
      proxy('autoSelete', 'URLTest', 100, 'nodeA'),
      proxy('geminiAutoSelete', 'URLTest', 200, 'Gemini::5:nodeB'),
      proxy('nodeB', 'VLESS', 80),
      proxy('nodeA', 'VLESS', 50),
      proxy('dead', 'VLESS'),
      proxy('Gemini::5:nodeB', 'VLESS', 10),
    ]
    uif.state.config.simplified.sortOpts = ['按延迟排序', '过滤不可用']

    uif.actions.SortClashProxyNode()

    expect(uif.state.clashProxies.show.map((item) => item.name)).toEqual([
      'autoSelete',
      'geminiAutoSelete',
      'nodeA',
      'nodeB',
    ])
  })
})
