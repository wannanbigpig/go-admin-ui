import { expect, test } from '@playwright/test'
import type { MockRoute } from '../src/mock'

for (const target of ['admin-user', 'department'] as const) {
    test(`${target} 绑定角色双栏并排，搜索后重置恢复原角色和选项`, async ({ page, baseURL }) => {
        await page.route('**/*', (route) => {
            const url = new URL(route.request().url())
            return url.origin === baseURL && !url.pathname.startsWith('/admin/') ? route.continue() : route.abort()
        })
        await page.goto('/login')
        await page.getByPlaceholder('请输入用户名').fill('super_admin')
        await page.getByPlaceholder('请输入密码').fill('123456')
        await page.locator('input[name="captcha"]').fill('1234')
        await page.getByRole('button', { name: '登录', exact: true }).click()
        await expect(page).not.toHaveURL(/\/login(?:\?|$)/)

        await page.evaluate(async (target) => {
            const authURL = '/src/mock/modules/auth.ts'
            const usersURL = '/src/mock/modules/adminUser.ts'
            const routerURL = '/src/router/index.ts'
            const { authMock } = await import(authURL)
            const { adminUserMock } = await import(usersURL)
            const routes: MockRoute[] = [...authMock, ...adminUserMock]
            const getRoute = (path: string) => {
                const route = routes.find((item) => item.method === 'GET' && item.pattern.test(path))
                if (!route) throw new Error(`Missing mock route: ${path}`)
                return route
            }

            const name = '绑定角色回归'
            const row = { id: 12, pid: 0, name, nickname: name, username: 'binding', status: 1, sort: 1, children: [] }
            getRoute(`/v1/${target}/list`).handler = () => (target === 'department' ? { result: [row] } : { total: 1, list: [row] })
            getRoute(`/v1/${target}/detail`).handler = () => ({ ...row, role_list: [1] })
            const roles = [
                { id: 1, code: 'admin', name: '管理员' },
                { id: 2, code: 'finance', name: '财务人员' },
                { id: 3, code: 'editor', name: '编辑人员' },
            ]
            getRoute('/v1/role/options').handler = (params) => {
                const keyword = params && typeof params === 'object' && 'keyword' in params ? String(params.keyword) : ''
                return roles.filter((role) => role.name.includes(keyword))
            }
            const { default: router } = await import(routerURL)
            await router.push(`/permission/${target}-list`)
        }, target)

        await page.getByRole('row').filter({ hasText: '绑定角色回归' }).getByRole('button', { name: '更多', exact: true }).click()
        await page.getByRole('menuitem', { name: '绑定角色', exact: true }).click()
        const drawer = page.getByRole('dialog', { name: '绑定角色' })
        const panels = drawer.locator('.el-transfer-panel')
        const available = panels.first()
        const bound = panels.last()
        const search = drawer.getByPlaceholder('输入角色名称或编码，按 Enter 搜索')
        const admin = bound.getByText('管理员', { exact: true })
        await expect(panels).toHaveCount(2)
        await expect(admin).toBeVisible()
        for (const width of [1024, 1280, 1440, 1600]) {
            await page.setViewportSize({ width, height: 900 })
            await expect.poll(() => panels.evaluateAll((items) => {
                const [left, right] = items.map((item) => item.getBoundingClientRect())
                return left.width > 0 && right.width > 0 && left.right < right.left && Math.abs(left.top - right.top) < 2 && right.right <= window.innerWidth
            }), { message: `${width}px 下左右角色列表应在同一行且不溢出` }).toBe(true)
        }

        await page.setViewportSize({ width: 1280, height: 800 })
        await admin.click()
        await drawer.locator('.el-transfer__buttons button').first().click()
        await expect(available.getByText('管理员', { exact: true })).toBeVisible()
        await search.fill('财务')
        await search.press('Enter')
        await expect(available.getByText('编辑人员', { exact: true })).toHaveCount(0)
        await available.getByText('财务人员', { exact: true }).click()
        await drawer.getByRole('button', { name: '重置', exact: true }).click()
        await expect(search).toHaveValue('')
        await expect(admin).toBeVisible()
        await expect(bound).not.toContainText('#1')
        await expect(available.getByText('编辑人员', { exact: true })).toBeVisible()
        await expect(drawer.locator('.el-transfer__buttons button').last()).toBeDisabled()
        await drawer.getByRole('button', { name: '取消', exact: true }).click()
        await expect(drawer).toBeHidden()
    })
}
