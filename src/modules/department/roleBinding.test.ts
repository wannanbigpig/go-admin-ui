import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { unref } from 'vue'
import { formValidator } from '@/test/formValidation'
import { ElMessage, type FormInstance } from 'element-plus'
import type { Department } from '@/types/department'
import type { AdminUser } from '@/types/adminUser'
import { useDepartmentRoleBinding } from './useDepartmentRoleBinding'
import { useAdminUserRoleBinding } from '@/modules/adminUser/useAdminUserRoleBinding'

const mocks = vi.hoisted(() => ({ detail: vi.fn(), bind: vi.fn(), options: vi.fn() }))
vi.mock('@/modules/department/service', () => ({ fetchDepartmentDetail: mocks.detail, bindDepartmentRoles: mocks.bind }))
vi.mock('@/modules/adminUser/service', () => ({ fetchAdminUserDetail: mocks.detail, updateAdminUserRoles: mocks.bind }))
vi.mock('@/api/permission', () => ({ getRoleOptions: mocks.options }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('element-plus', () => ({ ElMessage: { error: vi.fn(), warning: vi.fn(), success: vi.fn() } }))
vi.mock('@/modules/shared/constants', () => ({ DEFAULT_SUBMIT_DELAY: 0 }))

for (const [name, create] of [
    ['department', useDepartmentRoleBinding],
    ['adminUser', useAdminUserRoleBinding],
] as const) {
    describe(`${name} role binding`, () => {
        beforeEach(() => {
            vi.resetAllMocks()
            mocks.options.mockResolvedValue([{ id: 2, name: 'editor' }])
            mocks.bind.mockResolvedValue(undefined)
        })
        const setup = () => {
            const refreshList = vi.fn().mockResolvedValue(undefined)
            const binding = create({ refreshList })
            binding.bindRoleFormRef.value = { validate: vi.fn().mockResolvedValue(true), clearValidate: vi.fn() } as unknown as FormInstance
            const open = (id: number) => binding.handleBindRole({ id, name: 'dept', username: 'admin' } as Department & AdminUser)
            return { binding, open, refreshList }
        }
        const useRoleValidation = (binding: ReturnType<typeof create>) => {
            binding.bindRoleFormRef.value = formValidator(unref(binding.bindRoleRules), binding.bindRoleData)
        }

        it.each([{ selection: [] }, { selection: [3] }])('submits the explicit selection $selection after loading a directly bound role', async ({ selection }) => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_list: [2] })
            await open(10)
            expect(binding.bindRoleData.role_ids).toEqual([2])
            useRoleValidation(binding)
            binding.bindRoleData.role_ids = selection
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledWith(10, selection)
        })

        it('穿梭框的字符串 ID 和数值 ID 保留顺序并按数字提交', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_ids: [2] })
            await open(10)
            binding.updateRoleSelection(['3', 2])
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledWith(10, [3, 2])
        })

        it('never treats a missing role list as a request to clear roles', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({})
            await open(10)
            useRoleValidation(binding)
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
        })

        it.each([
            { id: 11, role_list: [] },
            { id: null, role_list: [2] },
            { role_list: [2, 'bad'] },
            { role_list: [{ legacyId: 3 }] },
            { role_list: [true] },
            { role_list: [0] },
            { role_ids: [-1] },
            { role_ids: [1.5] },
            { role_ids: ['9007199254740993'] },
            { roles: [{ role_id: '1e2' }] },
            { role_list: '23', role_ids: [] },
            { effective_role_ids: [2] },
        ])('拒绝身份异常或不完整的详情 %j，防止提交部分或空角色', async (detail) => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue(detail)
            await open(10)
            expect(binding.showBindRoleDrawer.value).toBe(false)
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
        })

        it.each([
            { detail: { id: '10', role_list: [], effective_role_ids: [8] }, ids: [] },
            { detail: { id: 10, role_list: ['3', { role_id: '2' }] }, ids: [3, 2] },
            { detail: { roles: [{ id: '4' }, { role_id: 6 }] }, ids: [4, 6] },
        ])('保留直接角色与历史合法格式 $detail', async ({ detail, ids }) => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue(detail)
            await open(10)
            expect(binding.bindRoleData.role_ids).toEqual(ids)
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledExactlyOnceWith(10, ids)
        })

        it('穿梭框输入异常或表单被污染时禁止提交，重置后可以重新选择', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_list: [2] })
            await open(10)
            binding.updateRoleSelection(['3', ''])
            expect(binding.bindRoleData.role_ids).toEqual([2])
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
            binding.resetRoleBinding()
            binding.bindRoleData.role_ids = [3, 0]
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
            binding.resetRoleBinding()
            binding.updateRoleSelection([])
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledExactlyOnceWith(10, [])
        })

        it('远程检索角色时保留已绑定和已选角色，提交仍包含其 ID', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_ids: [2, 401] })
            await open(10)
            expect(binding.roleOptions.value).toEqual(expect.arrayContaining([expect.objectContaining({ id: 401 })]))
            mocks.options.mockResolvedValueOnce([{ id: 402, name: 'new role' }])
            await binding.searchRoleOptions('  OWNER  ')
            expect(mocks.options).toHaveBeenLastCalledWith({ keyword: 'OWNER' })
            binding.bindRoleData.role_ids.push(402)

            mocks.options.mockResolvedValueOnce([{ id: 403, name: 'other role' }])
            await binding.searchRoleOptions('other')
            expect(binding.roleOptions.value).toEqual(expect.arrayContaining([
                expect.objectContaining({ id: 2, name: 'editor' }),
                expect.objectContaining({ id: 401 }),
                expect.objectContaining({ id: 402, name: 'new role' }),
                expect.objectContaining({ id: 403, name: 'other role' }),
            ]))
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledWith(10, [2, 401, 402])
        })

        it('重置恢复打开时的绑定和角色名称，废弃未完成的搜索并清空勾选', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_list: [2] })
            await open(10)
            const initialKey = binding.roleTransferKey.value
            binding.bindRoleData.role_ids.splice(0)
            mocks.options.mockResolvedValueOnce([{ id: 3, name: 'other' }])
            await binding.searchRoleOptions('other')
            binding.bindRoleData.role_ids.push(3)
            const pending = Promise.withResolvers<{ id: number; name: string }[]>()
            mocks.options.mockReturnValueOnce(pending.promise)
            const request = binding.searchRoleOptions('late')
            expect(binding.searchingRoleOptions.value).toBe(true)
            binding.resetRoleBinding()
            expect(binding.roleTransferKey.value).not.toBe(initialKey)
            expect(binding.searchingRoleOptions.value).toBe(false)
            expect(binding.bindRoleFormRef.value?.clearValidate).toHaveBeenCalledOnce()
            pending.resolve([{ id: 4, name: 'late' }])
            await request
            expect(binding.roleOptions.value).toEqual([{ id: 2, name: 'editor' }])
            expect(binding.bindRoleData.role_ids).toEqual([2])
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledExactlyOnceWith(10, [2])
        })

        if (name === 'adminUser') {
            it.each([1, '1'])('keeps the default administrator with id %s out of role binding', async (id) => {
                const { binding } = setup()
                await binding.handleBindRole({ id } as AdminUser & Department)
                expect(binding.showBindRoleDrawer.value).toBe(false)
                expect(mocks.detail).not.toHaveBeenCalled()
                expect(mocks.options).not.toHaveBeenCalled()
                await binding.bindRoleConfirmSubmit()
                expect(mocks.bind).not.toHaveBeenCalled()
            })
        }

        it('blocks submission until detail has loaded, and after a failed detail fetch', async () => {
            const { binding, open } = setup()
            let reject!: (error: Error) => void
            mocks.detail.mockReturnValue(
                new Promise((_, r) => {
                    reject = r
                })
            )
            const pending = open(10)
            await flushPromises()
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
            reject(new Error('network'))
            await pending
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
        })
        it('does not submit when validation fails or form is absent', async () => {
            const { binding, open } = setup()
            mocks.detail.mockResolvedValue({ role_ids: [2] })
            await open(10)
            vi.mocked(binding.bindRoleFormRef.value!.validate).mockRejectedValue(new Error('invalid'))
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
            vi.mocked(binding.bindRoleFormRef.value!.validate).mockResolvedValue(false)
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
            binding.bindRoleFormRef.value = undefined
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).not.toHaveBeenCalled()
        })
        it('角色校验期间切换目标时不提交新对象', async () => {
            const { binding, open, refreshList } = setup()
            mocks.detail.mockResolvedValue({ role_ids: [2] })
            await open(10)
            const validation = Promise.withResolvers<boolean>()
            vi.mocked(binding.bindRoleFormRef.value!.validate).mockReturnValueOnce(validation.promise)
            const pending = binding.bindRoleConfirmSubmit()
            binding.showBindRoleDrawer.value = false
            await open(20)
            validation.resolve(true)
            await pending
            expect(mocks.bind).not.toHaveBeenCalled()
            expect(refreshList).not.toHaveBeenCalled()
            expect(binding.showBindRoleDrawer.value).toBe(true)
        })

        it.each([10, 20])('旧绑定成功后不关闭重开的对象 %s，且保留新选择', async (id) => {
            const { binding, open, refreshList } = setup()
            mocks.detail.mockResolvedValue({ role_ids: [2] })
            const saving = Promise.withResolvers<void>()
            mocks.bind.mockReturnValueOnce(saving.promise)
            await open(10)
            const pending = binding.bindRoleConfirmSubmit()
            await flushPromises()
            expect(mocks.bind).toHaveBeenCalledExactlyOnceWith(10, [2])
            binding.showBindRoleDrawer.value = false
            await open(id)
            binding.bindRoleData.role_ids = [3]
            saving.resolve()
            await pending
            expect(refreshList).toHaveBeenCalledOnce()
            expect(binding.showBindRoleDrawer.value).toBe(true)
            expect(binding.bindRoleData).toEqual({ id, role_ids: [3] })
            expect(ElMessage.success).not.toHaveBeenCalled()
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenLastCalledWith(id, [3])
            expect(binding.showBindRoleDrawer.value).toBe(false)
            expect(ElMessage.success).toHaveBeenCalledOnce()
        })

        it('ignores old detail responses and saves only the current entity roles', async () => {
            const { binding, open } = setup()
            let resolveOld!: (value: unknown) => void
            mocks.detail
                .mockReturnValueOnce(
                    new Promise((resolve) => {
                        resolveOld = resolve
                    })
                )
                .mockResolvedValueOnce({ role_ids: [2] })
            const pending = open(10)
            await open(20)
            resolveOld({ role_ids: [9] })
            await pending
            await binding.bindRoleConfirmSubmit()
            expect(mocks.bind).toHaveBeenCalledWith(20, [2])
        })
    })
}
