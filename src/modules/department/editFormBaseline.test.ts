import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mount } from '@vue/test-utils'
import { h, nextTick, ref } from 'vue'
import { ElForm, ElFormItem, ElInput } from 'element-plus'
import { useDepartmentForm } from './useDepartmentForm'
import { createDepartmentItem, updateDepartmentItem } from './service'
import { formValidator } from '@/test/formValidation'
import { useAdminUserForm } from '@/modules/adminUser/useAdminUserForm'
import type { Department } from '@/types/department'
const api = vi.hoisted(() => ({ department: vi.fn(), admin: vi.fn() }))
vi.mock('@/modules/shared/constants', () => ({ DEFAULT_SUBMIT_DELAY: 0 }))
vi.mock('./service', () => ({ fetchDepartmentDetail: api.department, createDepartmentItem: vi.fn(), updateDepartmentItem: vi.fn() }))
vi.mock('@/modules/adminUser/service', () => ({ fetchAdminUserDetail: api.admin, createAdminUserItem: vi.fn(), updateAdminUserItem: vi.fn() }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))

const setups = [
    {
        name: 'department',
        create: () => {
            const form = useDepartmentForm({ departmentOptions: ref([]), getChildrenIds: () => [], refreshList: vi.fn() })
            return { form, read: () => form.formData.name, change: (value: string) => { form.formData.name = value }, field: 'name', open: (id?: number) => form.openEditDrawer(id ? 2 : 1, id ? { id } as Department : null, 0) }
        },
    },
    {
        name: 'adminUser',
        create: () => {
            const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
            return { form, read: () => form.formData.nickname, change: (value: string) => { form.formData.nickname = value }, field: 'nickname', open: (id?: number) => form.openEditDrawer(id ? 2 : 1, id ? { id } : undefined, 0) }
        },
    },
]
for (const { name, create } of setups) {
    describe(`${name} reset baseline`, () => {
        beforeEach(() => {
            vi.clearAllMocks()
            api.department.mockImplementation((id: number) => Promise.resolve({ id, name: `Saved ${id}`, pid: 0, sort: 100 }))
            api.admin.mockImplementation((id: number) => Promise.resolve({ id, nickname: `Saved ${id}`, username: `user${id}`, dept_ids: [id] }))
        })
        it('详情返回前即显示编辑标题，再次新增时恢复新增标题', async () => {
            const { form, open } = create()
            const pending = open(2)
            expect(form.detailLoading.value).toBe(true)
            expect(form.formTitle.value).toBe(`permission.${name}.editTitle`)
            await pending
            expect(form.formTitle.value).toBe(`permission.${name}.editTitle`)
            await open()
            expect(form.formTitle.value).toBe(`permission.${name}.addTitle`)
        })
        it('resets to each loaded detail, refreshes on same-row reopen, and clears for create', async () => {
            const { form, read, change, field, open } = create()
            const wrapper = mount({ setup: () => () => h(ElForm, { ref: form.formDataRef, model: form.formData }, {
                default: () => h(ElFormItem, { prop: field }, { default: () => h(ElInput, { modelValue: read() }) }),
            }) })
            for (const id of [2, 3, 3]) {
                await open(id)
                expect(read()).toBe(`Saved ${id}`)
                change('Unsaved change'); await nextTick()
                form.formDataRef.value!.resetFields(); await nextTick()
                expect(read()).toBe(`Saved ${id}`)
                form.showDrawer.value = false
            }
            await open(); change('New draft'); form.formDataRef.value!.resetFields(); await nextTick()
            expect(read()).toBe('')
            wrapper.unmount()
        })
    })
}

it('部门排序清空后阻止提交，零值及顶级部门保留', async () => {
    const form = useDepartmentForm({ departmentOptions: ref([]), getChildrenIds: () => [], refreshList: vi.fn() })
    await form.openEditDrawer(1, null, 0)
    form.formData.name = '部门'
    form.formDataRef.value = formValidator(form.getDynamicRules(), form.formData)
    form.formData.sort = null
    await form.editConfirmSubmit()
    expect(createDepartmentItem).not.toHaveBeenCalled()
    form.formData.sort = 0
    await form.editConfirmSubmit()
    expect(createDepartmentItem).toHaveBeenCalledWith({ name: '部门', pid: 0, sort: 0, description: '' })
})

it.each(['list', 'detail'])('默认部门的保护标记来自 %s 时锁定父部门和排序，提交不回传标记', async (source) => {
    const row = { id: 1, name: '默认部门', pid: 0, sort: 0 }
    const flags = { code: 'default_department', is_system: 1 }
    api.department.mockResolvedValueOnce(source === 'detail' ? { ...row, ...flags } : row)
    const form = useDepartmentForm({ departmentOptions: ref([]), getChildrenIds: () => [], refreshList: vi.fn() })
    await form.openEditDrawer(2, source === 'list' ? { ...row, ...flags } : row, 0)
    expect(form.isProtectedEditingDepartment.value).toBe(true)
    Object.assign(form.formData, { name: '已修改', pid: 2, sort: 20 })
    form.formDataRef.value = formValidator(form.getDynamicRules(), form.formData)
    await form.editConfirmSubmit()
    expect(updateDepartmentItem).toHaveBeenCalledWith({ id: 1, name: '已修改', pid: 0, sort: 0, description: '' })

    form.formDataRef.value = undefined
    await form.openEditDrawer(1, null, 0)
    expect(form.isProtectedEditingDepartment.value).toBe(false)
})

it('普通部门仍可修改父部门和排序', async () => {
    const row = { id: 3, name: '项目组', pid: 0, sort: 100, is_system: 0 }
    api.department.mockResolvedValueOnce(row)
    const form = useDepartmentForm({ departmentOptions: ref([]), getChildrenIds: () => [], refreshList: vi.fn() })
    await form.openEditDrawer(2, row, 0)
    expect(form.isProtectedEditingDepartment.value).toBe(false)
    Object.assign(form.formData, { pid: 2, sort: 0 })
    form.formDataRef.value = formValidator(form.getDynamicRules(), form.formData)
    await form.editConfirmSubmit()
    expect(updateDepartmentItem).toHaveBeenCalledWith({ id: 3, name: '项目组', pid: 2, sort: 0, description: '' })
})

it('a new administrator does not inherit a mutated initial department array', async () => {
    const form = useAdminUserForm({ currentUserId: () => 99, refreshList: vi.fn() })
    await form.openEditDrawer(1)
    form.formData.dept_ids!.push(7)
    await form.openEditDrawer(1)
    expect(form.formData.dept_ids).toEqual([])
})
