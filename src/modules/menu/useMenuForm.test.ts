import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import type { FormInstance } from 'element-plus'
import { createMenu, deleteMenu, getApiOptions, updateMenu } from '@/api/permission'
import { createMenuForm, MENU_TYPE } from './model'
import { useMenuForm } from './useMenuForm'
import { useMenuList } from './useMenuList'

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
vi.mock('@/modules/shared/constants', () => ({ DEFAULT_SUBMIT_DELAY: 0 }))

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

    it('禁用菜单的编辑和删除都刷新当前筛选，编辑抽屉的上级选项仍加载完整菜单树', async () => {
        const page = useMenuList()
        const form = useMenuForm({ getList: page.refreshList })
        await page.getList({ status: 0 }, true)
        const row = { ...createMenuForm(), id: 2, status: 0 }
        await form.openEditDrawer(2, row)
        expect(mocks.list).toHaveBeenLastCalledWith()
        await form.handleSubmit()
        expect(updateMenu).toHaveBeenCalledOnce()
        expect(mocks.list).toHaveBeenLastCalledWith({ status: 0 }, false)

        mocks.confirm.mockImplementationOnce((_message, _title, options) => options.beforeClose('confirm', {}, vi.fn()))
        await form.handleDelete(row)
        expect(deleteMenu).toHaveBeenCalledWith({ id: 2 })
        expect(mocks.list).toHaveBeenCalledTimes(4)
        expect(mocks.list).toHaveBeenLastCalledWith({ status: 0 }, false)
    })

    it('无效动画时长保留当前菜单有效值，清空后不恢复旧值', async () => {
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(1)
        form.handleAnimateDurationChange('2.35')
        mocks.detail.mockResolvedValueOnce({ ...createMenuForm(), id: 2, animate_duration: 0.45, title_i18n: { 'zh-CN': '当前菜单' } })
        await form.openEditDrawer(2, { id: 2 })
        form.handleAnimateDurationChange('invalid')
        expect(form.formData.animate_duration).toBe(0.45)
        form.handleAnimateDurationChange('1.25')
        form.handleAnimateDurationChange('1.256')
        expect(form.formData.animate_duration).toBe(1.25)
        form.handleAnimateDurationChange('99999992')
        expect(form.formData.animate_duration).toBe(99_999_992)
        for (const invalid of ['99999999', '99999999.01', '131072.01']) {
            form.handleAnimateDurationChange(invalid)
            form.finishDurationInput()
            expect(form.durationInvalid.value).toBe(true)
            expect(form.durationInput.value).toBe(invalid)
            expect(form.formData.animate_duration).toBe(99_999_992)
            await form.handleStepChange(2)
            expect(form.step.value).toBe(1)
            await form.handleSubmit()
            expect(updateMenu).not.toHaveBeenCalled()
        }
        form.handleAnimateDurationChange('')
        form.handleAnimateDurationChange('-1')
        expect(form.formData.animate_duration).toBe(0)
        await form.handleSubmit()
        expect(updateMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 2, animate_duration: 0 }))
    })

    it('编辑外链改为按钮只清理提交数据，切回菜单后仍可使用原路由', async () => {
        const detail = { ...createMenuForm(), id: 3, title_i18n: { 'zh-CN': '入口' }, path: 'https://example.com', is_external_links: 1, is_new_window: 1 }
        mocks.detail.mockResolvedValueOnce(detail)
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 3 })
        form.formData.type = MENU_TYPE.BUTTON
        form.formData.code = 'example:update'
        await form.handleSubmit()
        const submitted = vi.mocked(updateMenu).mock.calls[0][0]
        expect(submitted).not.toHaveProperty('created_at')
        expect(submitted).not.toHaveProperty('updated_at')
        expect(submitted).not.toHaveProperty('title')
        expect(updateMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 3, code: 'example:update', path: '', component_key: '', is_external_links: 0, is_new_window: 0 }))
        expect(form.formData).toMatchObject({ path: detail.path, is_external_links: 1, is_new_window: 1 })
    })

    it.each([MENU_TYPE.DIRECTORY, MENU_TYPE.MENU])('从类型 %i 切到按钮再切回时保留原鉴权选择', async (type) => {
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(1)
        Object.assign(form.formData, { type, is_auth: 0, title_i18n: { 'zh-CN': '入口' }, name: 'Example' })
        expect(form.effectiveAuth.value).toBe(0)
        form.formData.type = MENU_TYPE.BUTTON
        expect(form.effectiveAuth.value).toBe(1)
        expect(form.formData.is_auth).toBe(0)
        form.formData.type = type
        expect(form.effectiveAuth.value).toBe(0)
        await form.handleSubmit()
        expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ type, is_auth: 0 }))
    })

    it('编辑原来未鉴权的按钮时，开关显示和实际提交均为开启', async () => {
        const detail = { ...createMenuForm(), id: 3, pid: 2, type: MENU_TYPE.BUTTON, is_auth: 0, code: 'example:test', title_i18n: { 'zh-CN': '历史按钮' } }
        mocks.detail.mockResolvedValueOnce(detail)
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 3 })
        expect(form.isButton.value).toBe(true)
        expect(form.effectiveAuth.value).toBe(1)
        await form.handleSubmit()
        expect(updateMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 3, type: MENU_TYPE.BUTTON, is_auth: 1 }))
        expect(form.formData.is_auth).toBe(0)
    })

    it('新增外链菜单仍提交地址和新窗口设置', async () => {
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(1)
        const link = { path: 'https://example.com', is_external_links: 1, is_new_window: 1 }
        Object.assign(form.formData, link, { title_i18n: { 'zh-CN': '外链菜单' }, name: 'Example' })
        await form.handleSubmit()
        expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ ...link, code: '' }))
    })

    it('keeps the latest create action when an edit is still waiting for shared API options', async () => {
        const options = Promise.withResolvers<[]>()
        vi.mocked(getApiOptions).mockReturnValueOnce(options.promise).mockReturnValueOnce(options.promise)
        const form = useMenuForm({ getList: vi.fn() })
        const editing = form.openEditDrawer(2, { id: 2 })
        await flushPromises()
        const adding = form.openEditDrawer(1, undefined, 0, 1)
        await flushPromises()
        options.resolve([])
        await Promise.all([editing, adding])

        expect(form.formTitle.value).toBe('permission.menu.addTitle')
        expect(form.formData).toMatchObject({ id: 0, pid: 1 })
        expect(form.isParentFixed.value).toBe(true)
        form.formData.title_i18n['zh-CN'] = '新增菜单'
        await form.handleSubmit()
        expect(createMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 0, pid: 1, title_i18n: { 'zh-CN': '新增菜单' } }))
        expect(updateMenu).not.toHaveBeenCalled()
    })

    it('ignores an earlier create when its menu list resolves after the current edit', async () => {
        const list = Promise.withResolvers<[]>()
        mocks.list.mockReturnValueOnce(list.promise)
        const form = useMenuForm({ getList: vi.fn() })
        const adding = form.openEditDrawer(1, undefined, 0, 3)
        await form.openEditDrawer(2, { id: 2 })
        list.resolve([])
        await adding

        expect(form.formTitle.value).toBe('permission.menu.editTitle')
        expect(form.formData).toMatchObject({ id: 2, pid: 1 })
        expect(form.editedMenuHasChildren.value).toBe(true)
        expect(form.isParentFixed.value).toBe(false)
    })

    it('submits the current edit even if another menu detail arrives last', async () => {
        const detail = Promise.withResolvers<object>()
        mocks.detail.mockReturnValueOnce(detail.promise)
        const form = useMenuForm({ getList: vi.fn() })
        const earlier = form.openEditDrawer(2, { id: 3 }, 1)
        await flushPromises()
        await form.openEditDrawer(2, { id: 2 }, 0)
        form.formData.title_i18n['zh-CN'] = '当前菜单'
        detail.resolve({ ...createMenuForm(), id: 3, title_i18n: { 'zh-CN': '旧菜单' }, api_list: [777] })
        await earlier

        expect(form.currentIndex.value).toBe(0)
        expect(form.permissionList.value).toEqual([])
        await form.handleSubmit()
        expect(updateMenu).toHaveBeenCalledWith(expect.objectContaining({ id: 2, title_i18n: { 'zh-CN': '当前菜单' } }))
        expect(createMenu).not.toHaveBeenCalled()
    })

    it('does not present or submit an edit for a mismatched detail', async () => {
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 3 })
        expect(form.showDrawer.value).toBe(false)
        await form.handleSubmit()
        expect(updateMenu).not.toHaveBeenCalled()
        expect(createMenu).not.toHaveBeenCalled()
    })

    it('does not close a new drawer when an old save completes', async () => {
        const save = Promise.withResolvers<void>()
        vi.mocked(updateMenu).mockReturnValueOnce(save.promise)
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 2 })
        const saving = form.handleSubmit()
        form.showDrawer.value = false
        await form.openEditDrawer(1)
        save.resolve()
        await saving

        expect(form.showDrawer.value).toBe(true)
        expect(form.formData.id).toBe(0)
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

    it('菜单详情保留数字与历史对象形式的接口 ID，存在异常标识时不覆盖授权', async () => {
        mocks.detail.mockResolvedValue({ ...createMenuForm(), id: 2, api_list: [2, ' 3 ', { permission_id: '4' }, { api_id: 5 }, null, '', ' ', 'other', Number.NaN] })
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 2 })
        expect(form.formData.api_list).toEqual([2, 3, 4, 5])
        form.formData.title_i18n = { 'zh-CN': '菜单' }
        await form.handleSubmit()
        expect(updateMenu).not.toHaveBeenCalled()
        mocks.detail.mockResolvedValueOnce({ ...createMenuForm(), id: 2, api_list: [2, ' 3 ', { permission_id: '4' }, { api_id: 5 }], title_i18n: { 'zh-CN': '菜单' } })
        await form.openEditDrawer(2, { id: 2 })
        form.formData.api_list?.push(1.5)
        await form.handleSubmit()
        expect(updateMenu).not.toHaveBeenCalled()
        form.formData.api_list?.pop()
        await form.handleSubmit()
        expect(updateMenu).toHaveBeenCalledWith(expect.objectContaining({ api_list: [2, 3, 4, 5] }))
    })

    it('历史接口字段显式为 null 时不能绕过异常检查', async () => {
        mocks.detail.mockResolvedValueOnce({ id: 2, api_ids: null, permission_ids: [], title_i18n: { 'zh-CN': '菜单' } })
        const form = useMenuForm({ getList: vi.fn() })
        await form.openEditDrawer(2, { id: 2 })
        await form.handleSubmit()
        expect(updateMenu).not.toHaveBeenCalled()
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
