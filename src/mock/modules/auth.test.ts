import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { getUserInfo } from '@/api/auth'
import { getApiOptions, getMenuDetail, getRoleDetail, getRoleList, getRoleOptions } from '@/api/permission'
import { fetchAdminUserDetail, fetchAdminUserFullEmail, fetchAdminUserList, updateAdminUserRoles } from '@/modules/adminUser/service'
import { bindDepartmentRoles, fetchDepartmentDetail, fetchDepartmentList } from '@/modules/department/service'
import { fetchMenuTree } from '@/modules/permission/service'
import { apiCache } from '@/utils/apiCache'
import { adminUserMock } from './adminUser'

describe('开发 Mock 权限接口', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
    })

    afterEach(() => {
        apiCache.clear()
        vi.unstubAllEnvs()
    })

    it('管理员详情按目标 ID 回填，并与当前用户和分页列表区分', async () => {
        const profile = await getUserInfo()
        const firstPage = await fetchAdminUserList({ page: 1, per_page: 1 })
        expect(firstPage.list[0].email).toBe('ad***@example.com')
        expect(await fetchAdminUserFullEmail(profile.id)).toEqual({ email: 'admin@example.com' })
        expect((await getUserInfo()).email).toBe('admin@example.com')
        const page = await fetchAdminUserList({ page: 2, per_page: 1 })
        expect(page).toMatchObject({ page: 2, pageSize: 1, list: [{ id: 2, role_list: [1] }] })
        const row = page.list[0]
        expect(row.id).not.toBe(profile.id)
        expect(await fetchAdminUserDetail(String(row.id))).toMatchObject({ id: row.id, username: row.username, role_list: row.role_list })
        expect(await fetchAdminUserDetail(profile.id)).toMatchObject({ username: profile.username, role_list: [] })
    })

    it('管理员和部门独立更新直接角色，支持显式清空和重新读取', async () => {
        const [department] = await fetchDepartmentList()
        const user = await fetchAdminUserDetail(2)
        try {
            await bindDepartmentRoles(department.id, [2])
            await updateAdminUserRoles(user.id, [])
            expect(await fetchDepartmentDetail(department.id)).toMatchObject({ id: department.id, role_list: [2] })
            expect((await fetchDepartmentList())[0].role_list).toEqual([2])
            expect((await fetchAdminUserDetail(user.id)).role_list).toEqual([])
            expect((await fetchAdminUserList({ username: user.username })).list[0]).toMatchObject({ id: user.id, role_list: [] })
            expect(department.role_list).toEqual([])
            expect(user.role_list).toEqual([1])
        } finally {
            await bindDepartmentRoles(department.id, [])
            await updateAdminUserRoles(user.id, [1])
        }
    })

    it('缺失角色字段或包含未知 ID 时不得写入部分授权', async () => {
        const bind = adminUserMock.find((route) => route.method === 'POST' && route.pattern.test('/v1/admin-user/bind-role'))!.handler
        expect(() => bind({ user_id: 2 })).toThrow()
        expect(() => bind({ user_id: 2, role_ids: [2, 999] })).toThrow()
        expect(() => bind({ user_id: 999, role_ids: [] })).toThrow()
        expect((await fetchAdminUserDetail(2)).role_list).toEqual([1])
    })

    it('角色列表分页、名称编码查询及选项和详情共用相同数据', async () => {
        const roles = await getRoleOptions()
        expect(roles.length).toBeGreaterThan(1)
        const role = roles[1]
        expect(await getRoleOptions({ keyword: role.code })).toEqual([role])
        expect(await getRoleList({ page: 2, per_page: 1 })).toMatchObject({ list: [role], page: 2, pageSize: 1, total: roles.length })
        expect(await getRoleList({ name: role.name, code: role.code })).toMatchObject({ list: [role], total: 1 })
        expect(await getRoleDetail({ id: role.id })).toMatchObject({ ...role, menu_list: expect.any(Array) })
    })

    it('角色可回溯到嵌套菜单，详情的接口授权可在受限接口选项中找到', async () => {
        const role = await getRoleDetail({ id: 1 })
        const menus = await fetchMenuTree()
        const trigger = menus
            .flatMap((root) => root.children ?? [])
            .flatMap((page) => page.children ?? [])
            .find((menu) => menu.code === 'task:trigger')!
        expect(role.menu_list).toContain(trigger.id)
        const detail = await getMenuDetail({ id: String(trigger.id) })
        expect(detail).toMatchObject({ id: trigger.id, title_i18n: { 'zh-CN': trigger.title }, api_list: [124] })
        const options = await getApiOptions({ is_auth: 2, page: 1 })
        expect(options.find((item) => item.id === 124)?.route).toBe('/admin/v1/task/trigger')
        expect(options.some((item) => item.route === '/admin/v1/login')).toBe(false)
        expect(await getApiOptions({ is_auth: 2, page: 2 })).toEqual([])
        expect(await getMenuDetail({ id: menus[0].id })).toMatchObject({ api_list: [] })
    })
})
