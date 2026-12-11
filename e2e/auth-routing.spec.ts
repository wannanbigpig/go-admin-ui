import { expect, test, type Page } from '@playwright/test'

const login = async (page: Page) => {
    await page.goto('/login')
    const captchaInput = page.getByPlaceholder('验证码')
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await captchaInput.fill('1234')
    await expect(captchaInput).toHaveValue('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()

    await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 15_000 })
}

test('登录后应进入权限动态路由且不持久化认证状态', async ({ page }) => {
    await login(page)
    await expect.poll(() => page.evaluate(() => localStorage.getItem('auth'))).toBeNull()

    await page.goto('/system/notification-manage')
    await expect(page).toHaveURL(/\/system\/notification-manage$/)
    await expect(page.getByRole('button', { name: '提交', exact: true })).toBeVisible()
})

test('切换语言会更新当前动态路由标题和面包屑并保留原地址', async ({ page }) => {
    await login(page)
    await page.goto('/system/notification-manage?source=test#notice')
    await expect(page).toHaveTitle(/通知管理/)
    await page.evaluate(async () => {
        const mockUrl = '/src/mock/modules/auth.ts'
        const { authMock } = await import(mockUrl)
        const menuRoute = authMock.find((route: { pattern: RegExp }) => route.pattern.test('/v1/admin-user/user-menu-info'))
        const handler = menuRoute.handler
        type MenuNode = { name?: string; title: string; children?: MenuNode[] }
        const translateMenus = (nodes: MenuNode[]): MenuNode[] =>
            nodes.map((node) => ({
                ...node,
                title: node.name === 'NotificationManage' ? 'Localized notification management' : node.title,
                children: node.children && translateMenus(node.children),
            }))
        menuRoute.handler = (params: unknown) => ({ result: translateMenus(handler(params).result) })
    })

    await page.getByLabel('语言切换', { exact: true }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await expect(page).toHaveTitle(/Localized notification management/)
    await expect(page.locator('.el-breadcrumb')).toContainText('Localized notification management')
    await expect(page).toHaveURL(/\/system\/notification-manage\?source=test#notice$/)
})
