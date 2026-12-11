import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { FormInstance } from 'element-plus'
import { getApiOptions } from '@/api/permission'
import { createMenuForm } from './model'
import { useMenuForm } from './useMenuForm'

const mocks = vi.hoisted(() => ({ list: vi.fn(), detail: vi.fn(), confirm: vi.fn() }))
vi.mock('@/api/permission', () => ({
    getMenuList: mocks.list,
    getMenuDetail: mocks.detail,
    getApiOptions: vi.fn().mockResolvedValue([]),
    createMenu: vi.fn(),
    updateMenu: vi.fn(),
    deleteMenu: vi.fn(),
}))
vi.mock('element-plus', () => ({
    ElLoading: { service: () => ({ close: vi.fn() }) },
    ElMessage: { warning: vi.fn(), error: vi.fn(), success: vi.fn() },
    ElMessageBox: { confirm: mocks.confirm },
}))
vi.mock('@/stores/setting', () => ({ useSettingStore: () => ({ locale: 'zh-CN' }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key, LOCALE_OPTIONS: [{ value: 'zh-CN' }, { value: 'en-US' }] }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

describe('menu form hierarchy and close confirmation', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.confirm.mockResolvedValue('confirm')
        const child = { ...createMenuForm(), id: 3, pid: 2 }
        mocks.list.mockResolvedValue([
            {
                ...createMenuForm(),
                id: 1,
                children: [{ ...createMenuForm(), id: 2, pid: 1, children: [child] }],
            },
        ])
        mocks.detail.mockResolvedValue({ ...createMenuForm(), id: 2, pid: 1, title_i18n: { 'zh-CN': '菜单', 'en-US': '' } })
    })

    it('disables the edited node and every descendant as a potential parent', async () => {
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 2 })
        const edited = form.menuCascaderOptions.value[1].children![0]
        expect(form.editedMenuHasChildren.value).toBe(true)
        expect(edited.disabled).toBe(true)
        expect(edited.children![0].disabled).toBe(true)
        expect(form.menuCascaderOptions.value[1].disabled).not.toBe(true)
    })

    it('loads options after the first 200 and preserves historical selections', async () => {
        const options = Array.from({ length: 201 }, (_, i) => ({ id: i + 1, name: 'API ' + (i + 1), code: '', method: 'GET', route: '' }))
        vi.mocked(getApiOptions).mockResolvedValueOnce(options.slice(0, 200)).mockResolvedValueOnce(options.slice(200))
        mocks.detail.mockResolvedValue({ ...createMenuForm(), id: 2, api_list: [300] })
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 2 })
        expect(getApiOptions).toHaveBeenNthCalledWith(2, { is_auth: 2, page: 2 })
        expect(form.permissionList.value.map(item => item.id)).toEqual([...options.map(item => item.id), 300])
    })

    it('closes an unchanged edit immediately and confirms both edited and new dirty forms', async () => {
        const form = useMenuForm({ getList: vi.fn() })
        form.formDataRef.value = { setInitialValues: vi.fn(), clearValidate: vi.fn() } as unknown as FormInstance
        await form.openEditDrawer(2, { id: 2 })
        form.handleCancel()
        expect(mocks.confirm).not.toHaveBeenCalled()
        expect(form.showDrawer.value).toBe(false)
        await form.openEditDrawer(2, { id: 2 })
        form.formData.title_i18n['zh-CN'] = '修改菜单'
        form.handleCancel()
        expect(mocks.confirm).toHaveBeenCalledTimes(1)
        await form.openEditDrawer(1)
        form.formData.description = 'new unsaved change'
        const done = vi.fn()
        form.handleDrawerClose(done)
        expect(mocks.confirm).toHaveBeenCalledTimes(2)
    })
})
