import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import { ElButton, ElForm } from 'element-plus'
import ActionButton from './index.vue'

const hoisted = vi.hoisted(() => ({
    mockGetButtonInfoFull: vi.fn(),
}))

hoisted.mockGetButtonInfoFull.mockImplementation(() => ({
    title: '列表',
    icon: '',
    is_show: true,
}))

vi.mock('@/composables/usePermission', () => ({
    usePermission: () => ({
        getButtonInfoFull: hoisted.mockGetButtonInfoFull,
    }),
}))

vi.mock('@iconify/vue', () => ({
    Icon: defineComponent({ template: '<span />' }),
}))

describe('components/actionButton/index.vue', () => {
    it('未显式指定 disabled 时继承表单禁用状态', () => {
        const wrapper = mount(
            {
                components: { ElForm, ActionButton },
                template: '<el-form disabled><ActionButton text="提交" /></el-form>',
            },
            { global: { components: { ElButton }, stubs: { ElTooltip: true, ElIcon: true } } }
        )
        try {
            expect(wrapper.get<HTMLButtonElement>('button').element.disabled).toBe(true)
        } finally {
            wrapper.unmount()
        }
    })

    it('禁用、加载与可访问名称均传给实际按钮，切换状态后允许点击', async () => {
        const wrapper = mount(ActionButton, {
            props: { text: '导出', disabled: true, tooltipContent: '导出文件' },
            global: { components: { ElButton }, stubs: { ElTooltip: { template: '<span><slot /></span>' }, ElIcon: true } },
        })
        try {
            const button = wrapper.get<HTMLButtonElement>('button')
            expect(button.attributes('aria-label')).toBe('导出')
            expect(button.element.disabled).toBe(true)
            expect(wrapper.get('.xl-action-button-tooltip-trigger').classes()).toContain('is-disabled')
            await button.trigger('click')
            await wrapper.setProps({ disabled: false, loading: true })
            expect(button.classes()).toContain('is-loading')
            expect(button.element.disabled).toBe(true)
            await button.trigger('click')
            expect(wrapper.emitted('click')).toBeUndefined()
            await wrapper.setProps({ loading: false, tooltipContent: '' })
            await wrapper.get('button').trigger('click')
            expect(wrapper.emitted('click')).toHaveLength(1)
        } finally {
            wrapper.unmount()
        }
    })

    it('显式 text 应优先于权限标题显示', () => {
        const wrapper = mount(ActionButton, {
            props: {
                code: 'task:list',
                text: '下载',
                showIcon: false,
            },
            global: {
                stubs: {
                    ElButton: defineComponent({ template: '<button><slot /></button>' }),
                    ElTooltip: defineComponent({ template: '<span><slot /></span>' }),
                    ElIcon: true,
                },
            },
        })

        expect(wrapper.text()).toContain('下载')
        expect(wrapper.text()).not.toContain('列表')
    })
})
