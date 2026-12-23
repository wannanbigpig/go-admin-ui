import { expect, type Page, test } from '@playwright/test'

const loginWithPassword = async (page: Page) => {
    await page.goto('/login')
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 15_000 })
}

const navigateWithCronIncidentFixture = (page: Page, available: boolean) =>
    page.evaluate(async (sourceAvailable) => {
        const mockModule = '/src/mock/modules/system.ts'
        const routerModule = '/src/router/index.ts'
        const { systemMock } = await import(mockModule)
        const find = (path: string) => systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test(path))
        const occurredAt = new Date().toISOString()
        const incidents = [
            { id: 'start-incident', task_code: 'cron:file-access-flush', phase: 'start', attempts: 3, occurred_at: occurredAt, reason: 'deadlock', mysql_code: 1213 },
            { id: 'finish-incident', task_code: 'cron:todo-reminder', phase: 'finish', run_id: 573, attempts: 3, occurred_at: occurredAt, reason: 'lockTimeout', mysql_code: 1205 },
        ]
        find('/v1/task/cron/incidents').handler = (params: { phase?: string }) => {
            if (!sourceAvailable) return { available: false }
            const items = incidents.filter((item) => !params?.phase || item.phase === params.phase)
            return { available: true, incidents: { start_count: 1, finish_count: 1, items, total: items.length, page: 1, per_page: 10 } }
        }
        find('/v1/task/run/detail').handler = () => ({ id: 573, task_code: 'cron:todo-reminder', source: 2, status: 2, kind: 2, record_incident: incidents[1] })
        find('/v1/task/run/events').handler = () => []
        const { default: router } = await import(routerModule)
        await router.push('/task/stats')
    }, available)

test('短信验证码登录应完成发码、登录与认证状态初始化', async ({ page }) => {
    await page.goto('/login')
    await page.getByRole('tab', { name: '验证码登录' }).click()
    await page.locator('input[name="country-code"]').fill('86')
    await page.locator('input[name="phone-number"]').fill('13800138000')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '发送验证码', exact: true }).click()

    await expect(page.getByText('验证码已发送')).toBeVisible()
    await page.locator('input[name="sms-code"]').fill('123456')
    await page.getByRole('button', { name: '登录', exact: true }).click()

    await expect(page).not.toHaveURL(/\/login(?:\?|$)/, { timeout: 15_000 })
    await expect.poll(() => page.evaluate(() => localStorage.getItem('auth'))).toBeNull()
})

test('短信配置页应加载掩码配置并提供权限化操作', async ({ page }) => {
    await loginWithPassword(page)
    await page.goto('/system/config?tab=sms')

    await expect(page.getByRole('tab', { name: '短信配置' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('heading', { name: '短信配置' })).toBeVisible()
    await expect(page.getByText('模板变量').first()).toBeVisible()
    await expect(page.getByText('code', { exact: true })).toBeVisible()
    await expect(page.getByRole('heading', { name: '待办到期提醒' })).toBeVisible()
    await expect(page.getByText('title', { exact: true })).toBeVisible()
    await expect(page.getByText('due_at', { exact: true })).toBeVisible()
    await expect(page.locator('.sms-scene').filter({ hasText: '待办到期提醒' }).getByRole('switch')).toBeChecked()
    await expect(page.getByRole('textbox', { name: 'Endpoint' })).toHaveAttribute('readonly', '')
    await expect(page.getByText('固定使用阿里云短信完整官方 URL')).toBeVisible()
    const testButton = page.getByRole('button', { name: '测试配置', exact: true })
    await expect(testButton).toBeVisible()
    await expect(page.getByRole('button', { name: '保存配置', exact: true })).toBeVisible()

    await page.getByRole('textbox', { name: '短信签名' }).first().fill('未保存签名')
    await expect(page.getByText('当前有未保存的修改；测试会使用当前草稿，但正式运行仍使用已保存配置。')).toBeVisible()
    await expect(testButton).toBeEnabled()
    await testButton.click()
    await expect(page.getByText('测试将使用当前表单草稿且不会保存。')).toBeVisible()
})

test('任务异常统计应携带全量统计窗口下钻到执行记录', async ({ page }) => {
    // 演示记录在 6 月 9–10 日，固定页面时钟后验证默认近七天的完整统计窗口。
    await page.clock.setFixedTime(new Date(2026, 5, 10, 23, 59, 59))
    await loginWithPassword(page)
    await page.goto('/task/stats')
    await page.getByTestId('task-stats-failed').click()

    await expect(page).toHaveURL(/\/task\/center\?/)
    await expect
        .poll(() => {
            const url = new URL(page.url())
            return Object.fromEntries(url.searchParams.entries())
        })
        .toMatchObject({
            tab: 'run',
            status: '4',
            time_basis: '2',
            detail_start_time: '2026-06-04 00:00:00',
            detail_end_time: '2026-06-10 23:59:59',
        })
    await expect(page.getByRole('heading', { name: '任务运维' })).toBeVisible()
    await expect(page.getByRole('tab', { name: '执行记录' })).toHaveAttribute('aria-selected', 'true')
    await expect(page.getByRole('row').filter({ hasText: /cron:demo|cron:cleanup/ })).toHaveCount(2)
})

test('执行记录区分投递和取消通知，按业务策略限制取消并保留重发入口', async ({ page }) => {
    await loginWithPassword(page)
    await page.evaluate(async () => {
        const mockModule = '/src/mock/modules/system.ts'
        const routerModule = '/src/router/index.ts'
        const { systemMock } = await import(mockModule)
        const find = (path: string) => systemMock.find((item: { pattern: RegExp }) => item.pattern.test(path))
        const runs = [
            { id: 41, task_code: 'report:pending', kind: 1, source: 1, status: 1, dispatch_status: 'pending', can_cancel: false, cancel_block_reason: '请在报表页面取消' },
            { id: 42, task_code: 'report:running', kind: 1, source: 1, status: 9, dispatch_status: 'sent', can_cancel: true },
            { id: 43, task_code: 'report:canceled', kind: 1, source: 1, status: 5, dispatch_status: 'stopped', cancel_sync_status: 'failed', can_cancel: false },
        ]
        find('/v1/task/run/list').handler = () => ({ data: runs, total: runs.length })
        find('/v1/task/run/detail').handler = ({ id }: { id: number }) => runs.find((item) => item.id === Number(id))
        find('/v1/task/run/events').handler = () => []
        const { default: router } = await import(routerModule)
        await router.push('/task/center?tab=run')
    })
    const row = (taskCode: string) => page.getByRole('row').filter({ hasText: taskCode })
    const pending = row('report:pending')
    await expect(pending).toContainText('待投递')
    await expect(pending.getByRole('button', { name: '取消', exact: true })).toBeDisabled()
    await expect(row('report:running').getByRole('button', { name: '重发取消请求' })).toBeEnabled()
    await expect(row('report:canceled')).toContainText('已取消')
    await expect(row('report:canceled')).toContainText('通知同步失败')
    await pending.getByRole('button', { name: '详情' }).click()
    const detail = page.getByRole('dialog', { name: '执行记录详情' })
    await expect(detail.getByText('请在报表页面取消')).toBeVisible()
    await expect(detail.getByRole('button', { name: '取消', exact: true })).toBeDisabled()
})

test('定时任务记录异常应按阶段下钻、显示原因并打开执行详情', async ({ page }) => {
    await page.route('**/admin/**', (route) => route.abort())
    await loginWithPassword(page)
    await navigateWithCronIncidentFixture(page, true)

    await page.getByTestId('cron-incident-start').click()
    await expect(page).toHaveURL(/tab=incidents.*phase=start/)
    const startRow = page.getByRole('row').filter({ hasText: 'cron:file-access-flush' })
    await expect(startRow).toContainText('MySQL 事务死锁 (MySQL 1213)')
    await expect(startRow.getByRole('button')).toHaveCount(0)
    await expect(page.getByRole('row').filter({ hasText: 'cron:todo-reminder' })).toHaveCount(0)

    await page.goBack()
    await page.getByTestId('cron-incident-finish').click()
    await expect(page).toHaveURL(/tab=incidents.*phase=finish/)
    const finishRow = page.getByRole('row').filter({ hasText: 'cron:todo-reminder' })
    await expect(finishRow).toContainText('MySQL 锁等待超时 (MySQL 1205)')
    await finishRow.getByRole('button', { name: '#573' }).click()
    await expect(page).toHaveURL(/tab=run&run_id=573/)
    const detail = page.getByRole('dialog', { name: '执行记录详情' })
    await expect(detail.getByText('结束记账异常，结果待核对')).toBeVisible()
    await expect(detail.getByText('MySQL 锁等待超时 (MySQL 1205)')).toBeVisible()
})

test('定时任务异常源不可用时应显示缺口并保留原统计入口', async ({ page }) => {
    await page.route('**/admin/**', (route) => route.abort())
    await loginWithPassword(page)
    await page.clock.setFixedTime(new Date(2026, 5, 10, 23, 59, 59))
    await navigateWithCronIncidentFixture(page, false)
    await expect(page.getByTestId('cron-incidents-unavailable')).toHaveText('异常数据暂不可用')
    await expect(page.getByTestId('cron-incident-start')).toHaveCount(0)
    await expect(page.getByTestId('cron-incident-finish')).toHaveCount(0)
    await page.getByTestId('task-stats-failed').click()
    await expect(page).toHaveURL(/tab=run.*status=4/)
    await page.getByRole('tab', { name: '定时任务记录异常' }).click()
    await expect(page.getByRole('alert').filter({ hasText: '异常数据暂不可用' })).toBeVisible()
})

test('工作台、个人日志和管理员日志应保持各自的数据边界', async ({ page }) => {
    await loginWithPassword(page)

    await expect(page.getByText('今日工作台')).toBeVisible()
    await expect(page.getByText('全局运营与系统状态')).toBeVisible()
    await expect(page.getByText('我的最近操作')).toBeVisible()
    await expect(page.getByTestId('dashboard-monitor-refresh')).toBeVisible()

    await page.goto('/my-request-log')
    await expect(page.getByText('更新个人资料', { exact: true })).toBeVisible()
    await expect(page.getByText('导出日志')).toHaveCount(0)
    await expect(page.getByText('脱敏配置')).toHaveCount(0)
    await page.getByRole('button', { name: '详情', exact: true }).first().click()
    await expect(page.getByTestId('self-change-summary')).toContainText(/昵称 ?从 管理员 改为 超级管理员/)
    await expect(page.getByText('JWT ID')).toHaveCount(0)
    await expect(page.getByText('响应体')).toHaveCount(0)

    await page.goto('/log/request-log')
    await expect(page.getByText('请求 ID')).toBeVisible()
    await expect(page.getByText('导出日志')).toBeVisible()
    await expect(page.getByText('脱敏配置')).toBeVisible()
})
