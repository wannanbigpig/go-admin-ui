import { expect, test } from '@playwright/test'

test('登录安全参数可保存，提醒为零时直接退出，绝对截止时间不可继续延长', async ({ page }) => {
    await page.goto('/login')
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 15_000 })
    await page.goto('/system/config?tab=session')
    // 同一页的真实键盘事件会合并，程序事件、重新聚焦和后台刷新不算操作。
    await page.evaluate(async () => {
        const authModule = '/src/mock/modules/auth.ts'
        const { authMock } = await import(authModule)
        const activity = authMock.find((r: { pattern: RegExp }) => r.pattern.test('/v1/auth/activity'))
        const original = activity.handler
        let count = 0
        activity.handler = () => {
            document.body.dataset.activity = String(++count)
            return original()
        }
        window.dispatchEvent(new Event('focus'))
        window.dispatchEvent(new KeyboardEvent('keydown', { key: 'a' }))
    })
    await expect(page.locator('body')).not.toHaveAttribute('data-activity')
    await page.keyboard.press('Shift')
    await page.keyboard.press('Shift')
    await expect(page.locator('body')).toHaveAttribute('data-activity', '1')
    const panel = page.locator('.session-config')
    const fields = panel.getByRole('spinbutton')
    await expect(fields).toHaveCount(4)
    for (const [i, value] of ['120', '1440', '4320', '3'].entries()) await expect(fields.nth(i)).toHaveValue(value)
    const save = panel.getByRole('button', { name: '保存设置' })
    await fields.last().fill('120')
    await fields.last().blur()
    await save.click()
    await expect(panel.getByText(/提醒时间须/)).toBeVisible()
    await fields.last().fill('0')
    await fields.last().blur()
    await save.click()
    await expect(page.locator('.el-message--success')).toBeVisible()
    await page.getByRole('tab', { name: '普通参数' }).click()
    await page.getByRole('tab', { name: '登录安全' }).click()
    await expect(fields.last()).toHaveValue('0')
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await expect.poll(() => panel.evaluate((el) => el.scrollWidth <= el.clientWidth + 1)).toBe(true)

    const simulate = async (idle: number, max: number, warning: number) =>
        page.evaluate(
            async ([idle, max, warning]) => {
                const storeModule = '/src/stores/auth.ts'
                const { useAuthStore } = await import(storeModule)
                const auth = useAuthStore()
                const now = Math.floor(Date.now() / 1000)
                auth.sessionTiming = { ...auth.sessionTiming, server_time: now, idle_expires_at: now + idle, session_expires_at: now + max, warning_seconds: warning }
            },
            [idle, max, warning]
        )

    await simulate(90, 3600, 0)
    await expect(page.getByText('登录即将到期')).toHaveCount(0)
    await simulate(90, 3600, 180)
    await expect(page.getByText('登录即将到期')).toBeVisible()
    await page.getByRole('button', { name: '继续使用' }).click()
    await expect(page.getByText('登录即将到期')).toHaveCount(0)
    await simulate(100, 8000, 180)
    const sendActivity = async (sameSession: boolean) =>
        page.evaluate(async (same) => {
            const storeModule = '/src/stores/auth.ts'
            const envModule = '/src/utils/env.ts'
            const { useAuthStore } = await import(storeModule)
            const { resolveBaseURL } = await import(envModule)
            const state = useAuthStore().sessionTiming
            const other = new BroadcastChannel('admin-activity:' + resolveBaseURL())
            other.postMessage({ ...state, session_id: same ? state.session_id : 'another-login', idle_expires_at: state.server_time + 7200 })
            other.close()
        }, sameSession)
    await sendActivity(false)
    await expect(page.getByText('登录即将到期')).toBeVisible()
    await sendActivity(true)
    await expect(page.getByText('登录即将到期')).toHaveCount(0)
    await simulate(300, 90, 180)
    await expect(page.getByText(/达到最长登录时间/)).toBeVisible()
    await expect(page.getByRole('button', { name: '继续使用' })).toHaveCount(0)
    await page.getByRole('button', { name: '知道了' }).click()
    await simulate(1, 300, 0)
    await expect(page.getByText('登录即将到期')).toHaveCount(0)
    await expect(page).toHaveURL(/\/login/, { timeout: 5000 })
})
