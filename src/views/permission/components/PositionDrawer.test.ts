import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { expect, it, vi } from 'vitest'
import PositionDrawer from './PositionDrawer.vue'
import { bindPositionRoles, getPositionDetail, previewPositionRoles, type PositionRolePreview } from '@/api/position'
import { getRoleOptions } from '@/api/permission'

vi.mock('@/api/position', () => ({ getPositionDetail: vi.fn(), previewPositionRoles: vi.fn(), bindPositionRoles: vi.fn() }))
vi.mock('@/api/permission', () => ({ getRoleOptions: vi.fn(async () => []) }))
vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ userInfo: { is_super_admin: 1 } }) }))
vi.mock('vue-i18n', async (importOriginal) => ({ ...(await importOriginal<typeof import('vue-i18n')>()), useI18n: () => ({ t: (key: string) => key }) }))

const Drawer = defineComponent({ props: ['loading', 'onConfirm'], template: '<div><slot/></div>' })
const Select = defineComponent({ props: ['modelValue', 'remoteMethod'], emits: ['update:modelValue'], template: '<div><slot/></div>' })
const Option = defineComponent({ props: ['label', 'value'], template: '<span>{{ label }}</span>' })
const Preview = defineComponent({ props: ['roles', 'loading', 'failed'], emits: ['retry'], template: '<div/>' })
const pass = { template: '<div><slot/></div>' }
const role: PositionRolePreview = { id: 9, code: 'editor', name: '编辑', status: 1, data_scope: 4, menus: [], departments: [] }

it('只展示最后选中的角色预览，预览失败时阻止授权提交', async () => {
    const detail = { id: 1, name: '编辑岗', code: 'EDITOR', status: 1, remark: '', sort: 0, roles: [role], role_ids: [9], assigned_user_count: 2 }
    vi.mocked(getPositionDetail).mockResolvedValue(detail)
    const wrapper = mount(PositionDrawer, {
        props: { mode: 'roles', id: 1 },
        global: {
            stubs: { XlDrawer: Drawer, RolePreviewPanel: Preview, ElForm: pass, ElFormItem: pass, ElSelect: Select, ElOption: true, ElSkeleton: true },
        },
    })
    await flushPromises()
    let completeFirst!: (result: typeof detail & { preview_roles: PositionRolePreview[] }) => void
    vi.mocked(previewPositionRoles).mockImplementationOnce(
        () =>
            new Promise((resolve) => {
                completeFirst = resolve
            })
    )
    vi.mocked(previewPositionRoles).mockRejectedValueOnce(new Error('preview unavailable'))
    const select = wrapper.getComponent(Select)
    select.vm.$emit('update:modelValue', [9])
    select.vm.$emit('update:modelValue', [])
    await flushPromises()
    completeFirst({ ...detail, preview_roles: [role] })
    await flushPromises()
    expect(wrapper.getComponent(Preview).props()).toMatchObject({ roles: [], failed: true })
    const drawer = wrapper.getComponent(Drawer)
    expect(drawer.props('loading')).toBe(true)
    await drawer.props('onConfirm')()
    expect(bindPositionRoles).not.toHaveBeenCalled()
    vi.mocked(previewPositionRoles).mockResolvedValueOnce({ ...detail, preview_roles: [] })
    wrapper.getComponent(Preview).vm.$emit('retry')
    await flushPromises()
    expect(drawer.props('loading')).toBe(false)
    expect(previewPositionRoles).toHaveBeenLastCalledWith(1, [])
})

it('岗位按角色编码远程搜索，保留已绑定角色的名称与 ID', async () => {
    vi.mocked(getPositionDetail).mockResolvedValue({ id: 1, name: '编辑岗', code: 'EDITOR', status: 1, remark: '', sort: 0, roles: [role], role_ids: [9], assigned_user_count: 2 })
    const wrapper = mount(PositionDrawer, {
        props: { mode: 'roles', id: 1 },
        global: {
            stubs: { XlDrawer: Drawer, RolePreviewPanel: Preview, ElForm: pass, ElFormItem: pass, ElSelect: Select, ElOption: Option, ElSkeleton: true },
        },
    })
    try {
        await flushPromises()
        const select = wrapper.getComponent(Select)
        vi.mocked(getRoleOptions).mockResolvedValueOnce([{ id: 401, name: '跨部门负责人', code: 'remote_owner' }])
        await select.props('remoteMethod')('remote_owner')

        expect(getRoleOptions).toHaveBeenLastCalledWith({ keyword: 'remote_owner' })
        expect(select.props('modelValue')).toEqual([9])
        expect(wrapper.findAllComponents(Option).map((option) => option.props())).toEqual([
            { label: '跨部门负责人', value: 401 },
            { label: '编辑', value: 9 },
        ])
    } finally {
        wrapper.unmount()
    }
})

it.each([{ id: 2, role_ids: [] }, { id: 1, role_ids: [9, 0] }])('岗位详情归属或角色 ID 异常时不允许绑定 %j', async (data) => {
    vi.mocked(bindPositionRoles).mockClear()
    vi.mocked(getPositionDetail).mockResolvedValue({ ...data, name: '编辑岗', code: 'EDITOR', status: 1, remark: '', sort: 0, roles: [role], assigned_user_count: 2 })
    const wrapper = mount(PositionDrawer, { props: { mode: 'roles', id: 1 }, global: { stubs: { XlDrawer: Drawer, ElSkeleton: true } } })
    try {
        await flushPromises()
        expect(wrapper.emitted('close')).toHaveLength(1)
        await wrapper.getComponent(Drawer).props('onConfirm')()
        expect(bindPositionRoles).not.toHaveBeenCalled()
    } finally {
        wrapper.unmount()
    }
})

it('岗位预览必须与当前岗位及所选角色完全匹配', async () => {
    vi.mocked(bindPositionRoles).mockClear()
    const detail = { id: 1, name: '编辑岗', code: 'EDITOR', status: 1, remark: '', sort: 0, roles: [role], role_ids: [9], assigned_user_count: 2 }
    vi.mocked(getPositionDetail).mockResolvedValue(detail)
    const wrapper = mount(PositionDrawer, {
        props: { mode: 'roles', id: 1 },
        global: { stubs: { XlDrawer: Drawer, RolePreviewPanel: Preview, ElForm: pass, ElFormItem: pass, ElSelect: Select, ElOption: Option, ElSkeleton: true } },
    })
    try {
        await flushPromises()
        const select = wrapper.getComponent(Select)
        const drawer = wrapper.getComponent(Drawer)
        for (const response of [{ ...detail, id: 2, preview_roles: [role] }, { ...detail, preview_roles: [] }, { ...detail, preview_roles: [{ ...role, id: 10 }] }]) {
            vi.mocked(previewPositionRoles).mockResolvedValueOnce(response)
            select.vm.$emit('update:modelValue', [9])
            await flushPromises()
            expect(drawer.props('loading')).toBe(true)
            await drawer.props('onConfirm')()
            expect(bindPositionRoles).not.toHaveBeenCalled()
        }
        vi.mocked(previewPositionRoles).mockResolvedValueOnce({ ...detail, preview_roles: [] })
        select.vm.$emit('update:modelValue', [])
        await flushPromises()
        expect(drawer.props('loading')).toBe(false)
        await drawer.props('onConfirm')()
        expect(bindPositionRoles).toHaveBeenCalledExactlyOnceWith(1, [])
    } finally {
        wrapper.unmount()
    }
})
