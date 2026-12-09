import { mount, createLocalVue } from '@vue/test-utils'
import Vuex from 'vuex'
import OutboundBinding from '@/uif_views/outbounds/my_servers/proxy/outbound_binding.vue'

const localVue = createLocalVue()
localVue.use(Vuex)
localVue.prototype.$translator = (value) => value.cn

function buildWrapper(row) {
  const store = new Vuex.Store({
    state: {
      config: {
        config: {
          outbounds: [],
          subscribe: [],
        },
      },
      uif: {},
    },
  })
  return mount(OutboundBinding, {
    localVue,
    store,
    propsData: { outbound_obj: row },
    stubs: {
      'el-select': {
        template: '<div class="el-select"><slot /></div>',
      },
      'el-option': {
        props: ['label', 'value'],
        template: '<div class="el-option">{{ label }}={{ value }}</div>',
      },
      'el-option-group': {
        props: ['label'],
        template: '<div class="el-option-group"><slot /></div>',
      },
    },
  })
}

describe('入口绑定 Gemini 自动优选', () => {
  it('保留下拉选项和已有绑定，不在 created 中清空', () => {
    const row = { outbound_id: 'geminiAutoSelete' }
    const wrapper = buildWrapper(row)

    expect(row.outbound_id).toBe('geminiAutoSelete')
    expect(wrapper.text()).toContain('Gemini 自动优选')
  })
})
