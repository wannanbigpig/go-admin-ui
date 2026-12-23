import { expect, test } from '@playwright/test'

test.use({ launchOptions: { ignoreDefaultArgs: ['--hide-scrollbars'] } })

for (const viewport of [
    { width: 1440, height: 720 },
    { width: 390, height: 660 },
]) {
    test(`首页正文从 Header 下方独立滚动（${viewport.width}px）`, async ({ page }) => {
        await page.setViewportSize(viewport)
        await page.route('**/admin/**', (route) => route.abort())
        await page.goto('/login')
        await page.getByPlaceholder('请输入用户名').fill('super_admin')
        await page.getByPlaceholder('请输入密码').fill('123456')
        await page.locator('input[name="captcha"]').fill('1234')
        await page.getByRole('button', { name: '登录', exact: true }).click()
        await expect(page.getByRole('heading', { name: '今日工作台', exact: true })).toBeVisible()

        // 在覆盖式滚动条也可能启用的系统上，固定复现会占用宽度的滚动条。
        await page.addStyleTag({
            content: `
                .common-layout :is(.right-container, .xl-main) { scrollbar-color: auto; scrollbar-width: auto; }
                .common-layout :is(.right-container, .xl-main)::-webkit-scrollbar { width: 14px; }
                .common-layout :is(.right-container, .xl-main)::-webkit-scrollbar-thumb { background: #999; }
            `,
        })

        const layout = page.locator('.common-layout .right-container')
        const main = layout.locator(':scope > .xl-main')
        const header = layout.locator(':scope > .xl-header')
        const readHeaderBounds = () =>
            header.evaluate((element) => {
                const { top, right, bottom } = element.getBoundingClientRect()
                return { top, right, bottom }
            })
        const headerBounds = await readHeaderBounds()

        expect(headerBounds.top).toBe(0)
        expect(headerBounds.right).toBeCloseTo(viewport.width, 0)
        expect(await main.evaluate((element) => element.getBoundingClientRect().top)).toBeCloseTo(headerBounds.bottom, 0)
        await expect.poll(() => main.evaluate((element) => (element instanceof HTMLElement ? element.offsetWidth - element.clientWidth : 0))).toBeGreaterThan(0)

        await page.mouse.move(viewport.width - 32, headerBounds.bottom + 8)
        await page.mouse.wheel(0, 300)
        await expect.poll(() => main.evaluate((element) => element.scrollTop)).toBeGreaterThan(0)

        expect(await readHeaderBounds()).toEqual(headerBounds)
        expect(await layout.evaluate((element) => element.scrollTop)).toBe(0)
        expect(await page.evaluate(() => window.scrollY)).toBe(0)
    })
}
