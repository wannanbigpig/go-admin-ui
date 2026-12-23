import { expect, it, vi } from 'vitest'
import { formValidator } from '@/test/formValidation'
import { useAdminUserForm } from './useAdminUserForm'
import { useAdminUserList } from './useAdminUserList'

const api = vi.hoisted(() => ({ detail: vi.fn(), update: vi.fn(), create: vi.fn() }))
vi.mock('./service', () => ({
    fetchAdminUserDetail: api.detail,
    createAdminUserItem: api.create,
    updateAdminUserItem: api.update,
    fetchAdminUserFullEmail: vi.fn(),
    fetchAdminUserFullPhone: vi.fn(),
}))
vi.mock('@/modules/department/service', () => ({
    fetchDepartmentList: async () => [{ id: '7', name: '研发部', children: [{ id: '12', name: '一组' }, { id: 'external', name: '外协' }, { id: '0', name: '根节点' }] }],
}))
vi.mock('@/modules/shared/constants', () => ({ DEFAULT_SUBMIT_DELAY: 0 }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))

it('管理员部门查询保留接口 ID，新增时仅提供可安全提交的数字 ID', async () => {
    const list = useAdminUserList()
    await list.getDepartmentOptions()
    expect(list.departmentOptions.value.map(({ value }) => value)).toEqual(['7', '12', 'external', '0'])
    expect(list.departmentFormOptions.value).toEqual([{ label: '研发部', value: 7 }, { label: '研发部 / 一组', value: 12 }])
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(1)
    form.formData.dept_ids = list.departmentFormOptions.value.map(({ value }) => value)
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ dept_ids: [7, 12] }))
})

it('历史零值不可重新绑定，管理员可主动清空原部门', async () => {
    api.detail.mockResolvedValueOnce({ id: 3, departments: [{ id: 0 }, { id: 7 }] })
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(2, { id: 3 })
    expect(form.formData.dept_ids).toEqual([0, 7])
    form.formData.dept_ids = [0, 7, 12]
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.update).not.toHaveBeenCalled()
    expect(form.showDrawer.value).toBe(true)
    form.formData.dept_ids = []
    await form.editConfirmSubmit()
    expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: 3, dept_ids: [] })
})

it('管理员只修改昵称时不提交旧部门，也不会被未修改的零值阻塞', async () => {
    api.detail.mockResolvedValueOnce({ id: 3, departments: [{ id: 0 }] })
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(2, { id: 3 })
    form.formData.nickname = '新昵称'
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: 3, nickname: '新昵称' })
})

it.each([0, -1, 1.25, Number.MAX_SAFE_INTEGER + 1])('管理员新增不提交无效的部门 ID %s', async (id) => {
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(1)
    form.formData.dept_ids = [7, id]
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.create).not.toHaveBeenCalled()
})

it.each([
    { departments: [{ id: '7' }, { id: ' ' }, { id: null }] },
    { dept_ids: ['7', '1e2', 0.1] },
    { department_ids: ['7', false] },
    { department_id: '7' },
])('管理员详情的历史部门字段 %j 回填为数字，未变更不重复提交', async (fields) => {
    api.detail.mockResolvedValueOnce({ id: 3, ...fields })
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(2, { id: 3 })
    expect(form.formData.dept_ids).toEqual([7])
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.update).toHaveBeenCalledExactlyOnceWith({ id: 3 })
})

it.each([
    { id: 9, canPhone: false, canPassword: false },
    { id: 1, canPhone: true, canPassword: false },
    { id: 2, canPhone: true, canPassword: true },
])('按本人、默认管理员和其他用户隔离可写字段 $id', async ({ id, canPhone, canPassword }) => {
    api.detail.mockResolvedValueOnce({ id, username: 'admin', nickname: 'before' })
    const form = useAdminUserForm({ currentUserId: () => 9, refreshList: vi.fn() })
    await form.openEditDrawer(2, { id })
    expect(form.editingSelf.value).toBe(!canPhone)
    expect(form.canSetPassword.value).toBe(canPassword)
    Object.assign(form.formData, { nickname: 'after', phone_number: '13800138000', password: 'example123' })
    form.formDataRef.value = formValidator({}, form.formData)
    await form.editConfirmSubmit()
    expect(api.update).toHaveBeenLastCalledWith({ id, nickname: 'after', ...(canPhone && { phone_number: '13800138000' }), ...(canPassword && { password: 'example123' }) })
})
