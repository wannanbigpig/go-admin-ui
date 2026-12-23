import { describe, expect, it, vi } from 'vitest'
import { defineComponent } from 'vue'
import { mount } from '@vue/test-utils'
import ActionButtons from '@/components/actionButtons/index.vue'

const hoisted = vi.hoisted(() => ({
    permissionState: {
        isShow: true,
        title: 'Edit',
    },
    mockCheckPermission: vi.fn(),
    mockGetButtonInfoFull: vi.fn(),
}))

hoisted.mockCheckPermission.mockImplementation(() => hoisted.permissionState.isShow)
hoisted.mockGetButtonInfoFull.mockImplementation(() => ({
    title: hoisted.permissionState.title,
    icon: '',
    is_show: hoisted.permissionState.isShow,
}))

const createButtons = () => [{ permission: 'demo:update' }]

vi.mock('@/composables/usePermission', () => ({
    usePermission: () => ({
        checkPermission: hoisted.mockCheckPermission,
        getButtonInfoFull: hoisted.mockGetButtonInfoFull,
    }),
}))

vi.mock('vue-i18n', () => ({
    useI18n: () => ({
        t: (key: string) => key,
    }),
}))

vi.mock('@iconify/vue', () => ({
    Icon: defineComponent({ template: '<span />' }),
}))

const ActionButtonStub = defineComponent({
    name: 'XlActionButton',
    props: {
        buttonInfo: { type: Object, default: null },
        text: { type: String, default: '' },
    },
    template: '<button>{{ text || buttonInfo?.title }}</button>',
})

describe('components/actionButtons/index.vue', () => {
    it('相同权限的操作切换平铺和折叠时保留独立文案和事件', async () => {
        hoisted.permissionState.isShow = true
        hoisted.permissionState.title = '编辑'
        const move = vi.fn()
        const rename = vi.fn()
        const wrapper = mount(ActionButtons, {
            props: {
                buttons: [
                    { permission: null, text: '详情' },
                    { key: 'rename', permission: 'file:update', text: '重命名', click: rename },
                    { key: 'move', permission: 'file:update', text: '移动', click: move },
                ],
                scope: { row: { id: 1 }, $index: 3 },
            },
            global: {
                stubs: {
                    XlActionButton: ActionButtonStub,
                    ElDropdown: { template: '<div><slot name="dropdown" /></div>' },
                    ElDropdownMenu: { template: '<div><slot /></div>' },
                    ElDropdownItem: { template: '<button><slot /></button>' },
                    ElTooltip: { template: '<div><slot /></div>' },
                    ElButton: true,
                    ElIcon: true,
                },
            },
        })
        const labels = () => wrapper.findAll('button').map((item) => item.text())
        expect(labels()).toEqual(['详情', '重命名', '移动'])
        await wrapper.findAll('button')[2].trigger('click')
        expect(move).toHaveBeenCalledWith({ id: 1 }, 3)
        expect(rename).not.toHaveBeenCalled()

        await wrapper.setProps({ maxVisibleButtons: 3 })
        expect(labels()).toEqual(['详情', '重命名', '移动'])
        await wrapper.findAll('button')[1].trigger('click')
        expect(rename).toHaveBeenCalledWith({ id: 1 }, 3)
    })

    it('应按当前权限信息动态显示按钮文案与 is_show', async () => {
        hoisted.permissionState.isShow = true
        hoisted.permissionState.title = 'Edit'
        const wrapper = mount(ActionButtons, {
            props: {
                buttons: createButtons(),
                scope: { row: { id: 1 }, $index: 0 },
            },
            global: {
                stubs: {
                    XlActionButton: ActionButtonStub,
                    ElDropdown: true,
                    ElDropdownItem: true,
                    ElDropdownMenu: true,
                    ElButton: true,
                    ElIcon: true,
                },
            },
        })

        expect(wrapper.text()).toContain('Edit')

        hoisted.permissionState.title = 'Update'
        await wrapper.setProps({ buttons: createButtons() })
        expect(wrapper.text()).toContain('Update')

        hoisted.permissionState.isShow = false
        await wrapper.setProps({ buttons: createButtons() })
        expect(wrapper.text()).not.toContain('Update')
    })

    it('显式无需按钮权限的操作仍遵守行级可见条件', async () => {
        hoisted.permissionState.isShow = false
        hoisted.mockCheckPermission.mockClear()
        const onClick = vi.fn()
        const wrapper = mount(ActionButtons, {
            props: {
                buttons: [{
                    permission: null,
                    text: 'Detail',
                    showIcon: false,
                    visible: (row: object) => 'allowed' in row && row.allowed === true,
                    click: onClick,
                }],
                scope: { row: { allowed: true }, $index: 0 },
            },
            global: {
                stubs: {
                    XlActionButton: ActionButtonStub,
                    ElDropdown: true,
                    ElDropdownItem: true,
                    ElDropdownMenu: true,
                    ElButton: true,
                    ElIcon: true,
                },
            },
        })

        expect(wrapper.text()).toContain('Detail')
        expect(hoisted.mockCheckPermission).not.toHaveBeenCalled()
        await wrapper.find('button').trigger('click')
        expect(onClick).toHaveBeenCalledWith({ allowed: true }, 0)

        await wrapper.setProps({ scope: { row: { allowed: false }, $index: 0 } })
        expect(wrapper.text()).not.toContain('Detail')
    })
})
