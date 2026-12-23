/// <reference types="node" />
import { createRequire } from 'node:module'
import { nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import MenuEditDrawer from './MenuEditDrawer.vue'

vi.mock('@/api/permission', () => ({ getMenuList: async () => [], getApiOptions: async () => [{ id: 100, name: '菜单接口' }] }))
vi.mock('@/stores/setting', () => ({ useSettingStore: () => ({ locale: 'zh-CN' }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key, LOCALE_OPTIONS: [{ value: 'zh-CN' }] }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

it('保留顶级菜单 0、数字开关和可空排序，动画输入仍按原规则校验', async () => {
    const { default: ElementPlus, ElCascader, ElForm, ElSwitch, ElInputNumber, ElRadioGroup }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const wrapper = mount(MenuEditDrawer, {
        props: { getList: vi.fn() },
        global: {
            plugins: [ElementPlus],
            stubs: { XlDrawer: { template: '<div><slot /></div>' }, XlI18nInput: true, XlIcon: true, IAntDesignQuestionCircleOutlined: true },
        },
    })
    try {
        await wrapper.vm.openEditDrawer(1)
        const form = wrapper.getComponent(ElForm)
        const parent = wrapper.getComponent(ElCascader)
        parent.vm.$emit('update:modelValue', null)
        await expect(form.vm.validateField('pid')).rejects.toHaveProperty('pid')
        parent.vm.$emit('update:modelValue', 0)
        await expect(form.vm.validateField('pid')).resolves.toBe(true)
        wrapper.getComponent(ElRadioGroup).vm.$emit('update:modelValue', 1)
        wrapper.getComponent(ElSwitch).vm.$emit('update:modelValue', 0)
        const weight = wrapper.getComponent(ElInputNumber)
        expect(weight.props()).toMatchObject({ min: 0, max: 2147483647, precision: 0 })
        const sort = weight.get('input')
        await sort.setValue('')
        expect(form.props('model')).toMatchObject({ pid: 0, type: 1, status: 0, sort: null })
        await expect(form.vm.validateField('sort')).resolves.toBe(true)
        await sort.setValue('0')
        const duration = wrapper.get<HTMLInputElement>('input[placeholder="permission.menu.animationDurationPlaceholder"]')
        await duration.setValue('1')
        await duration.setValue('1.')
        expect(duration.element.value).toBe('1.')
        await duration.setValue('1.0')
        expect(duration.element.value).toBe('1.0')
        await duration.setValue('1.05')
        expect(form.props('model')?.animate_duration).toBe(1.05)
        await duration.setValue('1.25')
        await duration.setValue('1.256')
        expect(form.props('model')).toMatchObject({ sort: 0, animate_duration: 1.25 })
        await duration.setValue('')
        expect(form.props('model')?.animate_duration).toBe(0)
    } finally {
        wrapper.unmount()
    }
})

it('同一轮切换步骤保留接口筛选和勾选，重新打开同一索引的抽屉则清空', async () => {
    const { default: ElementPlus }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const wrapper = mount(MenuEditDrawer, {
        props: { getList: vi.fn() },
        global: {
            plugins: [ElementPlus],
            stubs: { XlDrawer: { template: '<div><slot /></div>' }, XlI18nInput: true, XlIcon: true, IAntDesignQuestionCircleOutlined: true },
        },
    })
    try {
        const state = (wrapper.vm.$ as unknown as { setupState: { step: number; showDrawer: boolean } }).setupState
        const input = () => wrapper.get<HTMLInputElement>('.el-transfer-panel__filter input')
        const checkbox = () => wrapper.get<HTMLInputElement>('.el-transfer-panel__item input')
        await wrapper.vm.openEditDrawer(1)
        state.step = 2
        await nextTick()
        await input().setValue('菜单')
        await checkbox().setValue(true)
        state.step = 1
        await nextTick()
        state.step = 2
        await nextTick()
        expect(input().element.value).toBe('菜单')
        expect(checkbox().element.checked).toBe(true)

        state.showDrawer = false
        await nextTick()
        await wrapper.vm.openEditDrawer(1)
        state.step = 2
        await nextTick()
        expect(input().element.value).toBe('')
        expect(checkbox().element.checked).toBe(false)
    } finally {
        wrapper.unmount()
    }
})
