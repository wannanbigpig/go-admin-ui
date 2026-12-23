import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { ElMessage, type FormInstance } from 'element-plus'
import { editPermission } from '@/api/permission'
import { formValidator } from '@/test/formValidation'
import { i18n, translate } from '@/locales'
import { useApiPermissionForm } from './useApiPermissionForm'

vi.mock('@/api/permission', () => ({ editPermission: vi.fn() }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn(), error: vi.fn() } }))

const englishRow = {
    id: 7,
    name: 'List APIs',
    description: 'List API permissions',
    code: 'read-apis',
    method: 'GET',
    route: '/example',
    func_path: 'example.List',
    is_auth: 2,
    is_effective: 1,
    sort: 10,
}

describe('API metadata editing', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    const setup = () => {
        const refreshList = vi.fn().mockResolvedValue(undefined)
        const form = useApiPermissionForm({ refreshList })
        const validate = vi.fn().mockResolvedValue(true)
        form.currentRowRef.value = Object.assign(formValidator({}, form.currentRow), { validate, setInitialValues: vi.fn(), clearValidate: vi.fn() })
        const open = (id: number) => form.openEditDrawer(2, { ...englishRow, id, name_zh_cn: `接口${id}`, description_zh_cn: '' })
        return { form, refreshList, validate, open }
    }

    it('编辑中切换语言只更新标题，不重置接口草稿', async () => {
        const { form, open } = setup()
        const initial = i18n.global.locale.value
        try {
            await open(7)
            form.currentRow.name = '接口草稿'
            expect(form.formTitle.value).toBe(translate('permission.api.editPermissionTitle'))
            i18n.global.locale.value = initial === 'en-US' ? 'zh-CN' : 'en-US'
            expect(form.formTitle.value).toBe(translate('permission.api.editPermissionTitle'))
            expect(form.currentRow.name).toBe('接口草稿')
            await form.openEditDrawer(1)
            expect(form.formTitle.value).toBe(translate('permission.api.addTitle'))
        } finally {
            i18n.global.locale.value = initial
        }
    })

    it.each([false, true])('校验尚未返回时关闭抽屉，重新打开=%s，旧提交不得发送请求', async (reopen) => {
        const { form, refreshList, validate, open } = setup()
        const validation = Promise.withResolvers<boolean>()
        validate.mockReturnValueOnce(validation.promise)
        await open(7)
        const pending = form.editConfirmSubmit()
        form.showDrawer.value = false
        if (reopen) await open(8)
        validation.resolve(true)
        await pending
        expect(editPermission).not.toHaveBeenCalled()
        expect(refreshList).not.toHaveBeenCalled()
        expect(form.showDrawer.value).toBe(reopen)
        expect(form.isSubmitting.value).toBe(false)
    })

    it.each(['提交', '刷新列表'])('%s期间重开同一接口，旧请求不关闭新抽屉', async (phase) => {
        const { form, refreshList, open } = setup()
        const deferred = Promise.withResolvers<void>()
        if (phase === '提交') vi.mocked(editPermission).mockReturnValueOnce(deferred.promise)
        else refreshList.mockReturnValueOnce(deferred.promise)
        await open(7)
        const pending = form.editConfirmSubmit()
        await flushPromises()
        expect(editPermission).toHaveBeenCalledExactlyOnceWith({ id: 7, name: '接口7', description: '', sort: 10 })
        form.showDrawer.value = false
        await open(7)
        form.currentRow.name = '新草稿'
        deferred.resolve()
        await pending
        expect(refreshList).toHaveBeenCalledOnce()
        expect(form.showDrawer.value).toBe(true)
        expect(form.currentRow.name).toBe('新草稿')
        expect(ElMessage.success).not.toHaveBeenCalled()
        await form.editConfirmSubmit()
        expect(editPermission).toHaveBeenLastCalledWith({ id: 7, name: '新草稿', description: '', sort: 10 })
        expect(form.showDrawer.value).toBe(false)
        expect(ElMessage.success).toHaveBeenCalledOnce()
    })

    it('两次校验同时通过也只提交并刷新一次', async () => {
        const { form, refreshList, open } = setup()
        await open(7)
        await Promise.all([form.editConfirmSubmit(), form.editConfirmSubmit()])
        expect(editPermission).toHaveBeenCalledOnce()
        expect(refreshList).toHaveBeenCalledOnce()
        expect(form.showDrawer.value).toBe(false)
        expect(form.isSubmitting.value).toBe(false)
    })

    it('非数字排序保留校验错误，清空排序后按 0 提交', async () => {
        const form = useApiPermissionForm({ refreshList: async () => undefined })
        await form.openEditDrawer(2, { ...englishRow, name_zh_cn: '接口', description_zh_cn: '' })
        form.currentRowRef.value = formValidator({ sort: form.editFormRules.value.sort }, form.currentRow)
        form.currentRow.sort = 'abc'
        await form.editConfirmSubmit()
        expect(editPermission).not.toHaveBeenCalled()
        form.handleSortNumberChange('')
        await form.editConfirmSubmit()
        expect(editPermission).toHaveBeenCalledWith({ id: 7, name: '接口', description: '', sort: 0 })
    })

    it.each(['12ab', '1.0', '2.5', '1e2', '0x10', ' ', '2147483648', '-1', '-2147483648', '-2147483649'])('权重 %j 不符合完整十进制整数要求', async (value) => {
        const { form, open } = setup()
        await open(7)
        form.currentRowRef.value = formValidator({ sort: form.editFormRules.value.sort }, form.currentRow)
        form.handleSortNumberChange(value)
        await form.editConfirmSubmit()
        expect(editPermission).not.toHaveBeenCalled()
        expect(form.showDrawer.value).toBe(true)
    })

    it.each(['1', '+2147483647', '007', '0'])('合法的非负十进制权重 %j 按数字提交', async (value) => {
        const { form, open } = setup()
        await open(7)
        form.currentRowRef.value = formValidator({ sort: form.editFormRules.value.sort }, form.currentRow)
        form.handleSortNumberChange(value)
        await form.editConfirmSubmit()
        expect(editPermission).toHaveBeenCalledWith(expect.objectContaining({ sort: Number(value) }))
    })

    it.each(['自定义描述', ''])('preserves the Chinese source %j when changing only the sort of an English row', async (description) => {
        const form = useApiPermissionForm({ refreshList: async () => undefined })
        await form.openEditDrawer(2, { ...englishRow, name_zh_cn: '自定义名称', description_zh_cn: description })
        form.currentRowRef.value = { validate: async () => true, clearValidate: vi.fn() } as unknown as FormInstance
        form.currentRow.sort = 50
        await form.editConfirmSubmit()
        expect(editPermission).toHaveBeenLastCalledWith({ id: 7, name: '自定义名称', description, sort: 50 })
    })

    it('keeps the form closed for older responses that contain only display labels', () => {
        const form = useApiPermissionForm({ refreshList: async () => undefined })
        form.openEditDrawer(2, englishRow)
        expect(form.showDrawer.value).toBe(false)
        expect(ElMessage.error).toHaveBeenCalled()
    })
})
