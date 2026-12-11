import { describe, expect, it, vi } from 'vitest'
import { ElMessage, type FormInstance } from 'element-plus'
import { editPermission } from '@/api/permission'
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
    it.each(['自定义描述', ''])('preserves the Chinese source %j when changing only the sort of an English row', async (description) => {
        const form = useApiPermissionForm({ refreshList: async () => undefined })
        form.openEditDrawer(2, { ...englishRow, name_zh_cn: '自定义名称', description_zh_cn: description })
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
