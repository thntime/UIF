jest.mock('@/store/uif/uif', () => {
  const actions = {
    UpdateClashDelay: jest.fn(),
    ClashChangeProxy: jest.fn(),
    GetUIFConfig: jest.fn(),
    SaveUIFConfig: jest.fn(),
  }
  return {
    __esModule: true,
    default: { namespaced: true, state: { config: {} }, actions },
  }
})

import { mount, createLocalVue } from '@vue/test-utils'
import Vuex from 'vuex'
import uif_store from '@/store/uif/uif'
import OutCard from '@/uif_views/outbounds/simplified/out_card.vue'
import { GEMINI_TEST_URL } from '@/uif/template/tun_fakeip'

const localVue = createLocalVue()
localVue.use(Vuex)
localVue.prototype.$translator = (value) => value.cn
localVue.prototype.$delayColor = () => ''

function buildWrapper(node) {
  const store = new Vuex.Store({
    state: {
      uif: {
        clashProxies: { selecting: '' },
        config: { urlTest: { testURL: 'https://www.gstatic.com/generate_204' } },
      },
    },
  })
  return mount(OutCard, {
    localVue,
    store,
    propsData: { node },
    stubs: { 'el-tag': { template: '<span><slot /></span>' } },
  })
}

describe('节点卡片上的 Gemini 组', () => {
  beforeEach(() => {
    uif_store.actions.UpdateClashDelay.mockClear()
  })

  it('显示当前真实节点名，手动测速走 Gemini 地址', () => {
    const node = {
      name: 'geminiAutoSelete',
      type: 'URLTest',
      now: 'Gemini::4:日本01',
      delay: 120,
    }
    const wrapper = buildWrapper(node)

    expect(wrapper.vm.parseTag()).toBe('日本01')
    wrapper.vm.UpdateDelay({ stopPropagation: () => {} })
    expect(uif_store.actions.UpdateClashDelay).toHaveBeenCalledWith(node, GEMINI_TEST_URL)
  })

  it('通用自动组仍用全局测试地址，显示不变形', () => {
    const node = { name: 'autoSelete', type: 'URLTest', now: '日本01', delay: 90 }
    const wrapper = buildWrapper(node)

    expect(wrapper.vm.parseTag()).toBe('日本01')
    wrapper.vm.UpdateDelay({ stopPropagation: () => {} })
    expect(uif_store.actions.UpdateClashDelay).toHaveBeenCalledWith(
      node,
      'https://www.gstatic.com/generate_204',
    )
  })
})
