jest.mock('@/store/uif/uif', () => ({
  __esModule: true,
  default: {
    namespaced: true,
    state: { config: { urlTest: { testURL: 'https://www.gstatic.com/generate_204' } } },
    actions: {},
  },
}))

import { mount, createLocalVue } from '@vue/test-utils'
import ElementUI from 'element-ui'
import Vuex from 'vuex'
import Inbounds from '@/uif_views/inbounds/in.vue'

const localVue = createLocalVue()
localVue.use(ElementUI)
localVue.use(Vuex)
localVue.prototype.$translator = (value) => value.cn

function inbound(id, tag, port, outboundID, protocol) {
  const row = {
    id,
    enabled: true,
    protocol: protocol || 'mixed',
    tag,
    transport: { address: '127.0.0.1', port, protocol: 'tcp', tls_type: 'none', setting: {} },
    setting: {},
  }
  if (outboundID !== undefined) {
    row.outbound_id = outboundID
  }
  return row
}

// jsdom 里 el-table 不渲染表体，用等价的最小实现把每行传给列插槽，保证断言的是真实列内容
const ElTableStub = {
  props: ['data'],
  provide() {
    return { getTableRows: () => this.data }
  },
  template: '<div class="el-table"><slot /></div>',
}

const ElTableColumnStub = {
  inject: ['getTableRows'],
  props: ['label'],
  template:
    '<div class="el-table-column"><div class="col-label">{{ label }}</div>' +
    '<div class="col-row" v-for="(row, index) in getTableRows()" :key="index">' +
    '<slot :row="row" :$index="index" /></div></div>',
}

function buildWrapper(inbounds, proxies, selecting) {
  const store = new Vuex.Store({
    state: {
      config: {
        config: {
          inbounds,
          outbounds: [
            { id: 'outA', tag: '日本01', enabled: true },
            { id: 'outB', tag: '美国01', enabled: false },
          ],
          subscribe: [],
        },
      },
      uif: {
        clashProxies: { all: proxies, show: [], selecting },
        connection: { ip: '127.0.0.1' },
        share: {},
        pannel: {},
      },
    },
    actions: {
      'uif/GetUIFConfig': () => {},
      'uif/SaveUIFConfig': () => {},
      'uif/ApplyCoreConfig': () => {},
    },
  })
  return mount(Inbounds, {
    localVue,
    store,
    stubs: {
      out_item: true,
      'el-table': ElTableStub,
      'el-table-column': ElTableColumnStub,
    },
  })
}

function group(name, now) {
  return { name, type: 'URLTest', now, delay: 120 }
}

describe('入口列表显示出口映射', () => {
  it('绑定 Gemini 组时显示组名和当前节点，now 变化后文本跟着更新', async () => {
    const inbounds = [
      inbound('in1', 'PORT-7897', 7897, 'geminiAutoSelete'),
      inbound('in2', 'PORT-7898', 7898, ''),
    ]
    const wrapper = buildWrapper(
      inbounds,
      [group('autoSelete', '日本01'), group('geminiAutoSelete', 'Gemini::4:日本01')],
      '日本01',
    )

    expect(wrapper.text()).toContain('Gemini 自动优选（当前：日本01）')
    expect(wrapper.text()).toContain('跟随全局')

    // 模拟内核把 Gemini 组切到另一个节点，列表必须跟着变
    wrapper.vm.$store.state.uif.clashProxies.all = [
      group('autoSelete', '日本01'),
      group('geminiAutoSelete', 'Gemini::4:美国01'),
    ]
    await wrapper.vm.$nextTick()

    expect(wrapper.text()).toContain('Gemini 自动优选（当前：美国01）')
    expect(wrapper.text()).not.toContain('Gemini::')
  })

  it('固定节点、失效绑定、TUN 和代理组各自映射，互不串行', () => {
    const withSecret = inbound('in6', 'PORT-7901', 7901, '')
    withSecret.setting = { users: [{ username: 'u1', password: 'SECRET_PWD' }] }
    const wrapper = buildWrapper(
      [
        inbound('in1', 'PORT-7897', 7897, 'outA'),
        inbound('in2', 'PORT-7898', 7898, 'outB'),
        inbound('in3', 'TUN', 0, 'geminiAutoSelete', 'tun'),
        inbound('in4', 'PORT-7899', 7899, 'proxy'),
        inbound('in5', 'PORT-7900', 7900, 'freedom'),
        withSecret,
      ],
      [group('autoSelete', '日本01'), group('geminiAutoSelete', 'Gemini::4:日本01')],
      '日本01',
    )

    const rows = wrapper.vm.config.config.inbounds
    expect(wrapper.vm.DescribeOutbound(rows[0])).toBe('日本01')
    expect(wrapper.vm.DescribeOutbound(rows[1])).toBe('代理（绑定失效）')
    expect(wrapper.vm.DescribeOutbound(rows[2])).toBe('—')
    expect(wrapper.vm.DescribeOutbound(rows[3])).toBe('代理（当前：日本01）')
    expect(wrapper.vm.DescribeOutbound(rows[4])).toBe('直连')
    expect(wrapper.vm.DescribeOutbound(rows[5])).toBe('跟随全局')

    // 列表只显示出口映射，不能把账号密码或内部克隆 tag 泄出来
    const text = wrapper.text()
    expect(text).not.toContain('SECRET_PWD')
    expect(text).not.toContain('u1')
    expect(text).not.toContain('Gemini::')
  })
})
