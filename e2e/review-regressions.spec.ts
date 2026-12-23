import { expect, type Page, test } from '@playwright/test'

const login = async (page: Page) => {
    // These scenarios use the in-browser development Mock only.
    await page.route('**/admin/**', (route) => route.abort())
    await page.goto('/login')
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/)
}

const captureMockRequests = async (page: Page, module: 'system' | 'auth', path: string) => {
    await page.evaluate(async ({ module, path }) => {
        const moduleURL = `/src/mock/modules/${module}.ts`
        const loaded = await import(moduleURL)
        const routes = loaded[`${module}Mock`] as { pattern: RegExp; handler: (params: unknown) => unknown }[]
        const route = routes.find((item) => item.pattern.test(path))
        if (!route) throw new Error(`Missing development Mock route: ${path}`)
        const original = route.handler
        const browser = window as typeof window & { reviewRequests: Record<string, unknown>[] }
        browser.reviewRequests = []
        route.handler = (params) => {
            browser.reviewRequests.push(JSON.parse(JSON.stringify(params || {})))
            return original(params)
        }
    }, { module, path })
}

const lastRequest = (page: Page) => page.evaluate(() => (window as typeof window & { reviewRequests: Record<string, unknown>[] }).reviewRequests.at(-1))

test('接口权限同一行换了记录后重置只恢复当前记录', async ({ page }) => {
    await login(page)
    await page.goto('/permission/list')
    const edit = page.getByRole('button', { name: '编辑', exact: true }).first()
    const drawer = page.getByRole('dialog')
    await edit.click()
    await expect(page.locator('#api-edit-name')).not.toHaveValue('第二条接口')
    await drawer.getByRole('button', { name: '取消' }).click()
    await expect(drawer).toBeHidden()
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/permission/list'))
        const original = route.handler
        route.handler = () => {
            const result = original()
            result.data[0] = { ...result.data[0], id: 999, code: 'second', name_zh_cn: '第二条接口', description_zh_cn: '新描述', sort: 17 }
            return result
        }
    })
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(page.getByText('second', { exact: true })).toBeVisible()
    await edit.click()
    await page.locator('#api-edit-name').fill('临时名称')
    await drawer.getByRole('button', { name: '重置' }).click()
    await expect(page.locator('#api-edit-code')).toHaveValue('second')
    await expect(page.locator('#api-edit-name')).toHaveValue('第二条接口')
    await expect(page.locator('#api-edit-description')).toHaveValue('新描述')
    await expect(page.locator('#api-edit-sort')).toHaveValue('17')
})

test('文件列表取消另一行的移动后批量操作仍使用勾选的文件', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    await page.locator('.view-toggle button').last().click()
    const first = page.getByRole('row').filter({ hasText: '用户头像.png' })
    const second = page.getByRole('row').filter({ hasText: '系统背景图.jpg' })
    await first.locator('.el-checkbox').click()
    await second.getByRole('button', { name: '更多' }).click()
    await expect(page.getByRole('menuitem', { name: '重命名文件', exact: true })).toBeVisible()
    await page.getByRole('menuitem', { name: '移动文件', exact: true }).click()
    await page.getByRole('dialog').getByRole('button', { name: '取消' }).click()
    await expect(first.getByRole('checkbox')).toBeChecked()
    await captureMockRequests(page, 'system', '/v1/system/file/batch-delete')
    await page.getByRole('button', { name: '批量删除' }).click()
    await page.locator('.el-message-box .el-button--primary').click()
    await expect.poll(() => lastRequest(page)).toEqual({ ids: [1] })
})

test('关闭慢查询后批删另一文件受阻，弹窗立即显示正确的引用并保持不变', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    await page.locator('.view-toggle button').last().click()
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const references = systemMock.find((route: { pattern: RegExp }) => route.pattern.test('/v1/system/file/references'))
        const batch = systemMock.find((route: { pattern: RegExp }) => route.pattern.test('/v1/system/file/batch-delete'))
        references.handler = () => new Promise((resolve) => {
            window.addEventListener('finish-first-references', () => resolve([{ owner_id: 11, source_name: '旧头像引用' }]), { once: true })
        })
        batch.handler = () => ({ total: 1, deleted: 0, failed: 1, failures: [{ message: '背景图被引用', references: [{ owner_id: 42, source_name: '背景图引用' }] }] })
    })

    const dialog = page.getByRole('dialog').filter({ has: page.locator('.reference-dialog-table') })
    await page.getByRole('row').filter({ hasText: '用户头像.png' }).getByRole('button', { name: '2', exact: true }).click()
    await expect(dialog.locator('.el-loading-mask')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(dialog).toBeHidden()
    await page.getByRole('row').filter({ hasText: '系统背景图.jpg' }).locator('.el-checkbox').click()
    await page.getByRole('button', { name: '批量删除' }).click()
    await page.locator('.el-message-box .el-button--primary').click()
    await expect(dialog).toHaveAccessibleName('背景图被引用')
    await expect(dialog.locator('.el-loading-mask')).toBeHidden()
    await expect(dialog.getByText('背景图引用', { exact: true })).toBeVisible()
    await page.evaluate(() => window.dispatchEvent(new Event('finish-first-references')))
    await expect(dialog).toHaveAccessibleName('背景图被引用')
    await expect(dialog.getByText('背景图引用', { exact: true })).toBeVisible()
    await expect(dialog).not.toContainText('旧头像引用')
})

test('网格搜索后批量操作不包含搜索结果之外的文件', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    const avatar = page.locator('.file-item').filter({ hasText: '用户头像.png' })
    await avatar.hover()
    await avatar.locator('.el-checkbox').click()
    await expect(page.locator('.batch-selection-text')).toContainText('1')
    await page.locator('.search-input input').fill('清单')
    await expect(avatar).toHaveCount(0)
    await expect(page.locator('.batch-action-bar')).toHaveCount(0)
    const price = page.locator('.file-item').filter({ hasText: '产品价格清单.xlsx' })
    await price.hover()
    await price.locator('.el-checkbox').click()
    await expect(page.locator('.batch-selection-text')).toContainText('1')
    await expect(page.locator('.folder-item')).toHaveCount(0)
    await expect(page.locator('.batch-left .el-checkbox input')).toBeChecked()
    await page.getByRole('button', { name: '列表', exact: true }).click()
    await expect(page.locator('.file-list-view .el-table__body tr')).toHaveCount(1)
    await expect(page.locator('.file-list-view')).toContainText('产品价格清单.xlsx')
})

test('切换文件分类立即取消旧结果和操作，延迟响应期间不能再选择旧图片', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    const avatar = page.locator('.file-item').filter({ hasText: '用户头像.png' })
    await avatar.press('Space')
    await expect(page.locator('.batch-action-bar')).toBeVisible()
    await page.evaluate(async () => {
        const url = '/src/mock/modules/system.ts'
        const { systemMock } = await import(url)
        const route = systemMock.find((r: { pattern: RegExp }) => r.pattern.test('/v1/system/file/list'))
        const original = route.handler
        route.handler = (query: unknown) => new Promise((resolve) => {
            window.addEventListener('finish-video-list', () => resolve(original(query)), { once: true })
        })
    })
    await page.locator('.file-sidebar .sidebar-nav').getByText('视频', { exact: true }).click()
    await expect(page.locator('.file-content-wrapper .el-loading-mask')).toBeVisible()
    await expect(avatar).toHaveCount(0)
    await expect(page.locator('.batch-action-bar')).toHaveCount(0)
    await page.evaluate(() => window.dispatchEvent(new Event('finish-video-list')))
    await expect(page.locator('.file-item')).toContainText('项目演示视频.mp4')
})

test('待办提醒读取失败只能重试，读取成功才允许保存', async ({ page }) => {
    await login(page)
    await page.goto('/todo/list')
    await page.evaluate(async () => {
        const url = '/src/mock/modules/configuration.ts'
        const { configurationMock } = await import(url)
        const route = configurationMock.find((r: { pattern: RegExp; method: string }) => r.pattern.test('/v1/todo/reminder-preference') && r.method === 'GET')
        const original = route.handler
        route.handler = () => {
            route.handler = original
            throw new Error('offline')
        }
    })
    await page.getByRole('button', { name: '提醒设置' }).click()
    const dialog = page.getByRole('dialog', { name: '待办到期提醒' })
    const save = dialog.getByRole('button', { name: '保存设置' })
    await expect(dialog.getByText('提醒设置加载失败')).toBeVisible()
    await expect(save).toBeDisabled()
    await dialog.getByRole('button', { name: '重试' }).click()
    await expect(save).toBeEnabled()
    await expect(dialog.getByRole('spinbutton')).toBeVisible()
    await dialog.getByRole('spinbutton').press('Enter')
    await expect(dialog).toBeVisible()
    await save.click()
    await expect(page.getByText('提醒设置已保存')).toBeVisible()
})

test('操作日志切换记录失败时不展示旧详情，重试加载当前记录', async ({ page }) => {
    await login(page)
    await page.goto('/log/request-log')
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/log/request/detail'))
        const original = route.handler
        let fail = true
        route.handler = (params: { id: number }) => {
            if (params.id === 2 && fail) {
                fail = false
                throw new Error('Mock detail unavailable')
            }
            return original(params)
        }
    })
    const details = page.getByRole('button', { name: '详情', exact: true })
    const drawer = page.getByRole('dialog')
    await details.first().click()
    await expect(drawer).toContainText('mock-request-1')
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await details.nth(1).click()
    const retry = drawer.getByRole('button', { name: '重试' })
    await expect(retry).toBeVisible()
    await expect(drawer).not.toContainText('mock-request-1')
    await retry.click()
    await expect(drawer).toContainText('mock-request-2')
    await expect(retry).toBeHidden()
})

test('在线会话按今天或近30天搜索完整本地日范围', async ({ page }) => {
    await login(page)
    await page.goto('/log/session')
    await expect(page.getByRole('button', { name: '查询', exact: true })).toBeEnabled()
    await captureMockRequests(page, 'system', '/v1/auth/session/list')
    await page.getByText('展开', { exact: true }).click()
    for (const [shortcut, days] of [['今天', 1], ['近30天', 30]] as const) {
        await page.locator('.el-range-input').first().click()
        await page.getByRole('button', { name: shortcut, exact: true }).click()
        await page.getByRole('button', { name: '查询', exact: true }).click()
        const expected = await page.evaluate((days) => {
            const now = new Date()
            return {
                start_time: new Date(now.getFullYear(), now.getMonth(), now.getDate() - days + 1, 0, 0, 0).toISOString(),
                end_time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).toISOString(),
            }
        }, days)
        await expect.poll(() => lastRequest(page)).toMatchObject(expected)
    }
})

test('任务记录下钻后重置清除URL与查询条件', async ({ page }) => {
    await login(page)
    await page.goto('/task/center?tab=run&task_code=cron%3Ademo&status=4&time_basis=2')
    await expect(page.getByPlaceholder('请输入任务编码')).toHaveValue('cron:demo')
    await expect(page.getByRole('button', { name: '重置', exact: true })).toBeEnabled()
    await captureMockRequests(page, 'system', '/v1/task/run/list')
    await page.getByRole('button', { name: '重置', exact: true }).click()
    await expect(page).toHaveURL(/\/task\/center\?tab=run$/)
    await expect(page.getByPlaceholder('请输入任务编码')).toHaveValue('')
    // The shared request layer removes empty filters before the request reaches Mock.
    await expect.poll(() => lastRequest(page)).toEqual({ page: 1, per_page: 10 })
})

test('个人资料清空邮箱后保存并重新打开保持为空', async ({ page }) => {
    await login(page)
    await page.goto('/profile')
    await captureMockRequests(page, 'auth', '/v1/admin-user/update-profile')
    await page.getByRole('button', { name: '编辑资料', exact: true }).click()
    const email = page.getByPlaceholder('请输入邮箱')
    await expect(email).toHaveValue('admin@example.com')
    await email.fill('')
    await page.getByRole('button', { name: '提交', exact: true }).click()
    await expect.poll(() => lastRequest(page)).toMatchObject({ email: '' })
    await expect(email).toBeHidden()
    await page.getByRole('button', { name: '编辑资料', exact: true }).click()
    await expect(email).toHaveValue('')
})

test('全部已读请求失败后通知仍未读且不显示成功', async ({ page }) => {
    await login(page)
    await page.goto('/system/notification')
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/system/notification/list'))
        const readAll = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/system/notification/read-all'))
        readAll.handler = () => { throw new Error('Mock read-all failure') }
        route.handler = () => ({ list: [{ id: 801, title: 'Review unread notification', message: 'Keep unread after failure', is_read: 0, created_at: new Date().toISOString() }], total: 1 })
    })
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(page.locator('.notification-center-page .notification-item.is-unread')).toHaveCount(1)
    await page.getByRole('button', { name: '全部已读', exact: true }).click()
    await page.getByRole('button', { name: '确认', exact: true }).click()
    await expect(page.locator('.el-message--error')).toBeVisible()
    await expect(page.locator('.el-message--success')).toHaveCount(0)
    await expect(page.locator('.notification-center-page .notification-item.is-unread')).toHaveCount(1)
    await expect(page.getByRole('button', { name: '全部已读', exact: true })).toBeEnabled()
})

test('回收站删除失败显示明细保留勾选，恢复后出现父目录', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        let restored = false
        const file = { id: 901, origin_name: 'recover.txt', name: 'recover.txt', size: 12, folder_id: 900, created_at: '2026-10-01 10:00:00', deleted_at: '2026-10-02 10:00:00' }
        const handlers: Record<string, () => unknown> = {
            '/v1/system/file/trash/list': () => ({ list: restored ? [] : [file], total: restored ? 0 : 1 }),
            '/v1/system/file/folder/tree': () => restored ? [{ id: 900, name: 'Restored ancestor', parent_id: null, children: [] }] : [],
            '/v1/system/file/trash/batch-destroy': () => ({ total: 1, destroyed: 0, failed: 1, failures: [{ id: 901, message: 'Storage temporarily unavailable' }] }),
            '/v1/system/file/trash/restore': () => { restored = true; return {} },
        }
        for (const [path, handler] of Object.entries(handlers)) {
            const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test(path))
            if (!route) throw new Error(`Missing Mock route ${path}`)
            route.handler = handler
        }
        const routerURL = '/src/router/index.ts'
        const { default: router } = await import(routerURL)
        await router.push('/system/file')
    })
    await page.locator('.file-sidebar').getByText('回收站', { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '回收站', exact: true })
    await expect(dialog.getByText('recover.txt', { exact: true })).toBeVisible()
    await dialog.locator('tbody .el-checkbox').click()
    await dialog.getByRole('button', { name: '批量彻底删除', exact: true }).click()
    await page.getByRole('button', { name: '确定', exact: true }).click()
    await expect(dialog.getByText('#901: Storage temporarily unavailable', { exact: true })).toBeVisible()
    await expect(dialog.locator('tbody input[type="checkbox"]')).toBeChecked()
    await expect(dialog.getByRole('button', { name: '批量彻底删除', exact: true })).toBeEnabled()
    await dialog.getByRole('button', { name: '恢复', exact: true }).click()
    await expect(dialog.getByText('recover.txt', { exact: true })).toHaveCount(0)
    await dialog.getByRole('button', { name: '关闭此对话框' }).click()
    await expect(page.getByText('Restored ancestor', { exact: true }).first()).toBeVisible()
})

test('文件资源按独立权限显示隐藏目录开关与头像', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const folder = { id: 900, name: 'system_avatars', parent_id: 0, children: [] }
        const thumbnail = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jzkoAAAAASUVORK5CYII='
        const file = { id: 901, folder_id: 900, origin_name: 'avatar-test.png', file_type: 1, mime_type: 'image/png', is_public: 1, size: 128, thumbnail_url: thumbnail }
        const findRoute = (path: string) => systemMock.find((item: { pattern: RegExp }) => item.pattern.test(path))
        findRoute('/v1/system/file/folder/tree').handler = (params: { include_hidden?: number } = {}) => Number(params.include_hidden) === 1 ? [folder] : []
        findRoute('/v1/system/file/list').handler = (params: { include_hidden?: number; folder_id?: number } = {}) => {
            const list = Number(params.include_hidden) === 1 && Number(params.folder_id) === folder.id ? [file] : []
            return { list, total: list.length }
        }
        const routerURL = '/src/router/index.ts'
        const { default: router } = await import(routerURL)
        await router.push('/system/file')
    })
    const sidebar = page.locator('.file-sidebar')
    const toggle = sidebar.getByRole('switch', { name: '显示隐藏目录' })
    const toggleControl = sidebar.locator('.sidebar-folder-options .el-switch')
    const avatarFolder = sidebar.getByText('system_avatars', { exact: true })
    const avatar = page.getByText('avatar-test.png', { exact: true })
    await expect(sidebar).toBeVisible()
    await expect(toggle).toHaveCount(0)

    const grantHiddenFolderPermission = (granted: boolean) => page.evaluate(async (granted) => {
        const authURL = '/src/stores/auth.ts'
        const { useAuthStore } = await import(authURL)
        const fileMenu = useAuthStore().menu.flatMap((item: { children?: { full_path?: string }[] }) => item.children ?? []).find((item: { full_path?: string }) => item.full_path === '/system/file')
        const listButton = fileMenu.children.find((item: { code: string }) => item.code === 'file:list')
        const remaining = fileMenu.children.filter((item: { code: string }) => item.code !== 'file:showHidden')
        fileMenu.children = granted ? [...remaining, { ...listButton, id: 152, code: 'file:showHidden', title: '显示隐藏目录' }] : remaining
    }, granted)

    await grantHiddenFolderPermission(true)
    await expect(toggle).not.toBeChecked()
    await expect(avatarFolder).toHaveCount(0)
    await toggleControl.click()
    await expect(avatarFolder).toBeVisible()
    await avatarFolder.click()
    await expect(avatar).toBeVisible()
    await expect(page.getByRole('img', { name: 'avatar-test.png' })).toBeVisible()
    await toggleControl.click()
    await expect(avatarFolder).toHaveCount(0)
    await expect(avatar).toHaveCount(0)

    await page.setViewportSize({ width: 760, height: 820 })
    await page.getByRole('button', { name: '展开/收起侧栏' }).click()
    await expect(toggleControl).toBeInViewport()
    await toggle.focus()
    await toggle.press('Space')
    await expect(avatarFolder).toBeVisible()
    await grantHiddenFolderPermission(false)
    await expect(toggle).toHaveCount(0)
    await expect(avatarFolder).toHaveCount(0)
})

test('默认任务保存调度和记录策略后，重新打开仍显示已保存的值', async ({ page }) => {
    await login(page)
    await page.goto('/task/center?tab=definition')
    const row = page.getByRole('row').filter({ hasText: '定期清理临时文件' })
    const edit = row.getByRole('button', { name: '运营配置', exact: true })
    await edit.click()
    const config = page.getByRole('dialog', { name: '任务运营配置' })
    await expect(config.getByRole('spinbutton')).toHaveValue('30')
    await config.getByRole('button', { name: '保存配置', exact: true }).click()
    await expect(config).toBeHidden()
    await expect(row).toContainText('0 */30 * * * *')
    await edit.click()
    await config.getByRole('spinbutton').fill('15')
    await config.getByRole('button', { name: '保存配置', exact: true }).click()
    await expect(config).toBeHidden()
    await expect(row).toContainText('0 0/15 * * * *')
    await edit.click()
    await expect(config.getByRole('spinbutton')).toHaveValue('15')
    await config.getByRole('button', { name: '取消', exact: true }).click()
    await expect(config).toBeHidden()

    const policy = page.getByRole('dialog', { name: '任务记录策略' })
    const openPolicy = row.getByRole('button', { name: '记录策略', exact: true })
    await openPolicy.click()
    const manualSwitch = policy.locator('.el-form-item').filter({ hasText: '手动触发强制明细' }).locator('.el-switch')
    const manual = manualSwitch.getByRole('switch')
    await expect(manual).toBeChecked()
    await manualSwitch.click()
    await expect(manual).not.toBeChecked()
    await policy.getByRole('button', { name: '保存策略', exact: true }).click()
    await expect(policy).toBeHidden()
    await openPolicy.click()
    await expect(manualSwitch).toBeVisible()
    await expect(manual).not.toBeChecked()
    await expect(page.locator('.el-message--error')).toHaveCount(0)
})

test('任务 A 触发中取消任务 B 的确认，仅 A 保持锁定且只生成一条手动记录', async ({ page }) => {
    await login(page)
    await page.goto('/task/center?tab=definition')
    const release = Promise.withResolvers<void>()
    const requests: string[] = []
    await page.exposeFunction('holdTask', (code: string) => {
        requests.push(code)
        return release.promise
    })
    await page.evaluate(async () => {
        const url = '/src/mock/modules/system.ts'
        const { systemMock } = await import(url)
        const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/task/trigger'))
        const trigger = route.handler
        route.handler = async (params: { task_code: string }) => {
            await (window as typeof window & { holdTask: (code: string) => Promise<void> }).holdTask(params.task_code)
            return trigger(params)
        }
    })
    const trigger = (name: string) => page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '立即触发', exact: true })
    const backup = trigger('演示数据备份')
    const cleanup = trigger('定期清理临时文件')
    const confirm = page.locator('.el-message-box__btns button')
    try {
        await backup.click()
        await confirm.last().click()
        await expect.poll(() => requests).toEqual(['cron:demo'])
        await expect(backup).toBeDisabled()
        await cleanup.click()
        await confirm.first().click()
        await expect(cleanup).toBeEnabled()
        await expect(backup).toBeDisabled()
    } finally {
        release.resolve()
    }
    await expect(backup).toBeEnabled()
    expect(requests).toEqual(['cron:demo'])
    await page.getByRole('tab', { name: '执行记录', exact: true }).click()
    const manual = page.getByRole('row').filter({ hasText: 'cron:demo' }).filter({ hasText: '手动' })
    await expect(manual).toHaveCount(1)
    await manual.getByRole('button', { name: '详情', exact: true }).click()
    const detail = page.getByRole('dialog', { name: '执行记录详情' })
    await expect(detail).toContainText('cron:demo')
    await expect(page.locator('.el-message--error')).toHaveCount(0)
})

test('高危Cron旧配置打开后关闭且禁用重试', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/task/list'))
        route.handler = () => ({ list: [{ id: 801, code: 'cron:risky', name: 'High-risk cron', kind: 2, status: 1, allow_manual: 1, allow_retry: 1, is_high_risk: 1, cron_spec: '0 * * * * *' }], total: 1 })
        const routerURL = '/src/router/index.ts'
        const { default: router } = await import(routerURL)
        await router.push('/task/center?tab=definition')
    })
    await page.getByRole('button', { name: '运营配置', exact: true }).click()
    const retryItem = page.locator('.el-drawer .el-form-item').filter({ hasText: '允许重试' })
    await expect(retryItem.getByRole('switch')).toBeDisabled()
    await expect(retryItem.getByRole('switch')).not.toBeChecked()
    await expect(retryItem.getByText('高危定时任务不支持重试，请使用立即执行并完成风险确认。')).toBeVisible()
})

test('产品价格清空后不提交，填写零按零提交', async ({ page }) => {
    await login(page)
    await page.goto('/business/product')
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { method: string; pattern: RegExp }) => item.method === 'POST' && item.pattern.test('/v1/login'))
        route.pattern = /^\/v1\/product\/create$/
        route.handler = () => ({})
    })
    await captureMockRequests(page, 'auth', '/v1/product/create')
    await page.getByRole('button', { name: '新增', exact: true }).click()
    const form = page.getByRole('dialog')
    await form.getByPlaceholder('请输入产品名称').fill('示例产品')
    const price = form.getByRole('spinbutton')
    await price.fill('1234567890')
    await price.blur()
    await expect(price).toHaveValue('1234567890')
    await expect.poll(() => price.evaluate(input => input.clientWidth > 0 && input.scrollWidth <= input.clientWidth + 1)).toBe(true)
    await price.fill('')
    await price.blur()
    const submit = form.getByRole('button', { name: '提交', exact: true })
    await submit.click()
    await expect(form.getByText('请以分为单位输入价格，须为 0 或正整数')).toBeVisible()
    expect(await lastRequest(page)).toBeUndefined()
    await price.fill('0')
    await price.blur()
    await submit.click()
    await expect(form).toBeHidden()
    expect(await lastRequest(page)).toMatchObject({ price: 0 })
})

test('搜索框 Enter 查询，键盘可以单独展开和重置', async ({ page }) => {
    await login(page)
    await page.goto('/permission/list')
    const form = page.locator('.xl-search-form')
    const keyword = form.locator('input.el-input__inner').first()
    const toggle = form.getByRole('button', { name: '展开' })
    await expect(page.locator('.el-table__row').first()).toBeVisible()
    await captureMockRequests(page, 'auth', '/v1/permission/list')
    await keyword.pressSequentially('blue sky')
    await toggle.press('Enter')
    await expect(form.getByRole('button', { name: '收起' })).toHaveAttribute('aria-expanded', 'true')
    expect(await lastRequest(page)).toBeUndefined()
    await keyword.press('Enter')
    await expect.poll(() => lastRequest(page)).toMatchObject({ keyword: 'blue sky' })
    await expect(form.getByRole('button', { name: '重置' })).toBeEnabled()
    await form.getByRole('button', { name: '重置' }).press('Enter')
    await expect(keyword).toHaveValue('')
})

test('管理员在窄表格优先展示昵称并收起行操作，分页仍可完整操作', async ({ page }) => {
    await login(page)
    await page.setViewportSize({ width: 1024, height: 780 })
    await page.goto('/permission/admin-user-list')
    const firstRow = page.locator('.el-table__row').first()
    await expect(firstRow).toBeVisible()
    const controls = page.locator('.xl-search-form .el-input__wrapper, .xl-search-form .el-select__wrapper')
    await expect.poll(() => controls.evaluateAll((nodes) => Math.min(...nodes.map((node) => node.clientWidth)))).toBeGreaterThan(120)
    const firstHeader = page.getByRole('columnheader').first()
    await expect(firstHeader).toContainText('ID')
    await page.setViewportSize({ width: 390, height: 840 })
    await expect(firstHeader).toContainText('昵称')
    await expect(firstRow.locator('td').last().getByRole('button')).toHaveCount(1)
    await firstRow.getByRole('button', { name: '更多' }).click()
    await expect(page.getByRole('menuitem', { name: '编辑' })).toBeVisible()
    await page.keyboard.press('Escape')
    const pagination = page.locator('.xl-pagination')
    await expect(pagination.locator('.btn-next')).toBeVisible()
    await expect.poll(() => pagination.evaluate((root) => {
        const bounds = root.getBoundingClientRect()
        return [...root.querySelectorAll('.btn-prev, .btn-next, .el-pagination__total, .el-pagination__sizes, .el-pagination__jump, .el-pager')].every((control) => {
            const rect = control.getBoundingClientRect()
            return rect.width > 0 && rect.left >= bounds.left - 1 && rect.right <= bounds.right + 1
        })
    })).toBe(true)
    await page.setViewportSize({ width: 1440, height: 900 })
    await expect(firstHeader).toContainText('ID')
    await expect(firstRow.locator('td').last().getByRole('button')).toHaveCount(2)
})

test('文件工具栏随可用宽度换行，列表中目录与普通文件类型可区分', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    const header = page.locator('.file-header')
    await expect(header.locator('.file-actions button')).toHaveCount(3)
    for (const width of [1024, 390]) {
        await page.setViewportSize({ width, height: 840 })
        await expect.poll(() => header.evaluate((root) => {
            const outer = root.getBoundingClientRect()
            return [...root.querySelectorAll('button,input')].every((node) => {
                const box = node.getBoundingClientRect()
                return box.width > 0 && box.left >= outer.left - 1 && box.right <= outer.right + 1 && box.bottom <= outer.bottom + 1 && box.right <= window.innerWidth
            })
        })).toBe(true)
    }
    await header.getByRole('button', { name: '列表', exact: true }).click()
    const folder = page.locator('.el-table__row').filter({ has: page.locator('.folder-thumbnail') }).first()
    await expect(folder).toContainText('文件夹')
    await expect(folder).not.toContainText('0 B')
    await expect(page.getByRole('row').filter({ hasText: '用户头像.png' })).not.toContainText('文件夹')
})

test('PC 任务定义页中英文筛选区与操作列保持单行', async ({ page }) => {
    await login(page)
    await page.goto('/task/center?tab=definition')
    const panel = page.getByRole('tabpanel', { name: /任务定义|Task Definitions/ })
    const search = panel.locator('.xl-search-form')
    const actions = panel.locator('.column-actions').first()
    for (const lang of ['zh-CN', 'en-US']) {
        if (lang === 'en-US') {
            await page.getByLabel('语言切换', { exact: true }).click()
            await page.getByRole('menuitem', { name: 'English' }).click()
        }
        await expect(actions).toContainText(lang === 'en-US' ? 'Record Policy' : '记录策略')
        for (const width of [1280, 1440, 1920]) {
            await page.setViewportSize({ width, height: 860 })
            for (const group of [search, actions]) {
                await expect.poll(() => group.evaluate((root) => {
                    const boxes = [...root.querySelectorAll('.el-input__wrapper,.el-select__wrapper,button')].map((node) => node.getBoundingClientRect()).filter((rect) => rect.width)
                    return boxes.length > 1 && boxes.every((box) => Math.abs(box.top - boxes[0].top) <= 2 && box.right <= root.getBoundingClientRect().right + 1)
                })).toBe(true)
            }
        }
    }
})

test('文件更多菜单只响应一次键盘操作，网格、侧栏与回收站分别遵守按钮可见性', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    const item = page.locator('.file-item').filter({ hasText: '产品价格清单.xlsx' })
    const more = item.getByRole('button', { name: '更多 产品价格清单.xlsx' })
    await more.focus()
    await expect(item.locator('.item-actions')).toHaveCSS('opacity', '1')
    await more.press('Enter')
    await expect(page.getByRole('menuitem', { name: '移动文件', exact: true })).toBeVisible()
    await expect(page.getByRole('dialog')).toHaveCount(0)
    await page.keyboard.press('Escape')
    const toggle = (hidden: string[]) => page.evaluate(async (hidden) => {
        const authURL = '/src/stores/auth.ts'
        const { useAuthStore } = await import(authURL)
        const menu = useAuthStore().menu.flatMap((node: { children?: unknown[] }) => node.children ?? [])
            .find((node: { full_path: string }) => node.full_path === '/system/file')
        for (const button of menu.children) button.is_show = hidden.includes(button.code) ? 0 : 1
    }, hidden)
    const hidden = ['file:update', 'file:create', 'file:delete', 'file:restore', 'file:destroy']
    await toggle(hidden)
    await expect(item).toHaveAttribute('draggable', 'false')
    await expect(item.locator('.el-checkbox')).toHaveCount(0)
    await expect(page.locator('.file-sidebar .more-icon')).toHaveCount(0)
    await expect(page.getByRole('button', { name: '上传文件夹' })).toHaveCount(0)
    await item.click({ button: 'right' })
    await expect(page.locator('.context-menu-item')).toHaveText(['详情'])
    await page.keyboard.press('Escape')
    await page.locator('.file-sidebar').getByText('回收站', { exact: true }).click()
    const trash = page.getByRole('dialog', { name: '回收站', exact: true })
    await expect(trash.getByText('被删除的无效报告.pdf')).toBeVisible()
    await expect(trash.locator('.trash-batch-actions, .el-checkbox')).toHaveCount(0)
    for (const [code, show, hide] of [['file:restore', '恢复', '硬删除'], ['file:destroy', '硬删除', '恢复']]) {
        await toggle(hidden.filter((key) => key !== code))
        await expect(trash.getByRole('button', { name: show, exact: true })).toBeVisible()
        await expect(trash.getByRole('button', { name: hide, exact: true })).toHaveCount(0)
        await expect(trash.locator('.trash-batch-actions button')).toHaveText([code === 'file:restore' ? '批量恢复' : '批量彻底删除'])
    }
})

test('管理员编辑本人时引导至个人资料，编辑普通用户仍可修改手机号和密码', async ({ page }) => {
    await login(page)
    await page.goto('/permission/admin-user-list')
    const edit = page.getByRole('button', { name: '编辑', exact: true })
    await edit.first().click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.getByText('请在个人资料中修改自己的手机号和密码。')).toBeVisible()
    await expect(drawer.getByPlaceholder('请输入手机号')).toBeDisabled()
    await expect(drawer.locator('input[type="password"]')).toHaveCount(0)
    await drawer.getByRole('button', { name: '取消' }).click()
    await expect(drawer).toBeHidden()
    await edit.nth(1).click()
    await expect(drawer.getByPlaceholder('请输入手机号')).toBeEnabled()
    await expect(drawer.locator('input[type="password"]')).toHaveCount(2)
})

test('管理员翻页保留搜索草稿，键盘可切换邮箱显示', async ({ page }) => {
    await login(page)
    await page.goto('/permission/admin-user-list')
    const input = page.getByPlaceholder('请输入用户名')
    const toggle = page.getByRole('button', { name: '切换邮箱显示状态' }).first()
    await toggle.press('Space')
    await expect(toggle).toHaveAttribute('aria-pressed', 'true')
    await toggle.press('Enter')
    await expect(toggle).toHaveAttribute('aria-pressed', 'false')
    await input.fill('admin20')
    await page.locator('button.btn-next').click()
    await expect(page.locator('.el-table__body tr')).toHaveCount(10)
    await expect(page.getByText('admin20', { exact: true })).toBeVisible()
    await expect(input).toHaveValue('admin20')
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(page.locator('.el-table__body tr')).toHaveCount(1)
    await page.getByRole('button', { name: '重置', exact: true }).click()
    await expect(input).toHaveValue('')
})

test('个人资料遮罩与悬浮提示同步，暗色 404 不污染后台根节点', async ({ page }) => {
    await login(page)
    const navigate = (path: string) => page.evaluate(async (target) => {
        const url = '/src/router/index.ts'
        const { default: router } = await import(url)
        await router.push(target)
    }, path)
    await page.evaluate(async () => {
        const url = '/src/mock/modules/auth.ts'
        const { mockProfile } = await import(url)
        mockProfile.phone_number = '13800138000'
        mockProfile.email = 'someone@example.test'
    })
    await navigate('/profile')
    for (const [field, masked, full] of [['手机号', '138****8000', '13800138000'], ['邮箱', 'som***e@example.test', 'someone@example.test']]) {
        const toggle = page.getByRole('button', { name: '切换' + field + '显示状态' })
        const value = page.locator('.item-value-wrapper').filter({ has: toggle }).locator('.item-value')
        await expect(value).toHaveText(masked)
        await expect(value).toHaveAttribute('title', masked)
        await toggle.press('Enter')
        await expect(value).toHaveAttribute('title', full)
        await toggle.press('Space')
        await expect(value).toHaveAttribute('title', masked)
    }
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    const root = page.locator('html')
    await expect(root).toHaveCSS('background-color', 'rgb(20, 20, 20)')
    await navigate('/not-found-for-review')
    await expect(page.locator('.error-page-container')).toBeVisible()
    await expect(root).toHaveCSS('box-shadow', 'none')
    await navigate('/profile')
    await expect(page.locator('.profile-detail-card')).toBeVisible()
    await expect(root).toHaveCSS('background-color', 'rgb(20, 20, 20)')
    await expect(root).toHaveCSS('box-shadow', 'none')
})

test('文件侧栏与列表文件名支持键盘操作', async ({ page }) => {
    await login(page)
    await page.goto('/system/file')
    const sidebar = page.locator('.sidebar-nav')
    const video = sidebar.getByRole('button', { name: '视频', exact: true })
    await video.press('Space')
    await expect(video).toHaveAttribute('aria-current', 'true')
    await expect(page.locator('.file-item')).toContainText('项目演示视频.mp4')
    await page.getByRole('button', { name: '列表', exact: true }).click()
    await page.getByRole('button', { name: '项目演示视频.mp4' }).press('Enter')
    await expect(page.getByRole('dialog')).toBeVisible()
    await page.keyboard.press('Escape')
    await sidebar.getByRole('button', { name: '回收站' }).press('Enter')
    await expect(page.getByRole('dialog', { name: /回收站/ })).toBeVisible()
})

test('英文权限筛选在桌面宽度下不截断，提醒预设跟随语言', async ({ page }) => {
    await login(page)
    await page.getByLabel('语言切换', { exact: true }).click()
    await page.getByRole('menuitem', { name: 'English' }).click()
    await expect(page.getByRole('menuitem', { name: 'English' })).toBeHidden()
    const navigate = (path: string) => page.evaluate(async (target) => {
        const url = '/src/router/index.ts'
        const { default: router } = await import(url)
        await router.push(target)
    }, path)
    for (const path of ['/permission/admin-user-list', '/permission/list']) {
        await navigate(path)
        const form = page.locator('.xl-search-form')
        await expect(form).toContainText(path.endsWith('admin-user-list') ? 'Select department' : 'Select method')
        for (const width of [1024, 1280, 1440, 1920]) {
            await page.setViewportSize({ width, height: 840 })
            const overflowing = () => form.locator('.el-select__placeholder:visible').evaluateAll((nodes) => nodes.filter((n) => n.scrollWidth > n.clientWidth + 1).map((n) => n.textContent))
            await expect.poll(overflowing).toEqual([])
        }
    }
    await navigate('/todo/list')
    await page.getByRole('button', { name: 'Reminder Settings' }).click()
    await expect(page.getByRole('dialog')).toContainText('Presets')
})

for (const kind of ['role', 'admin-user'] as const) {
    test(`${kind} 旧部门为 0 时提示修正，选择有效部门后只提交正数`, async ({ page }) => {
        await login(page)
        await page.goto(`/permission/${kind}-list`)
        await page.evaluate(async (kind) => {
            const moduleName = kind === 'role' ? 'auth' : 'adminUser'
            const moduleURL = `/src/mock/modules/${moduleName}.ts`
            const loaded = await import(moduleURL)
            const routes = loaded[`${moduleName}Mock`] as { pattern: RegExp; handler: (params: unknown) => object }[]
            const detail = routes.find((route) => route.pattern.test(`/v1/${kind}/detail`))
            if (!detail) throw new Error('Missing detail mock')
            const authURL = '/src/mock/modules/auth.ts'
            const { authMock } = await import(authURL)
            const update = authMock.find((item: { method: string; pattern: RegExp }) => item.method === 'POST' && item.pattern.test('/v1/login'))
            update.pattern = new RegExp(`^/v1/${kind}/update$`)
            update.handler = () => ({})
            const original = detail.handler
            detail.handler = (params) => ({
                ...original(params),
                ...(kind === 'role' ? { data_scope: 5, dept_ids: ['0'], menu_list: [] } : { departments: [{ id: 0, name: '历史部门' }] }),
            })
        }, kind)
        await captureMockRequests(page, 'auth', `/v1/${kind}/update`)
        await page.getByRole('button', { name: '编辑', exact: true }).nth(1).click()
        const drawer = page.getByRole('dialog')
        const submit = drawer.getByRole('button', { name: '提交', exact: true })
        const department = drawer.locator('.el-form-item').filter({ hasText: '部门' }).locator('.el-select__wrapper').last()
        const legacyTag = department.locator('.el-tag').filter({ hasText: /^0$/ })
        await expect(legacyTag).toBeVisible()
        const selectValidDepartment = async () => {
            await department.click()
            await page.locator('.el-select-dropdown:visible').getByText('默认部门', { exact: true }).click()
            await drawer.locator('.el-drawer__header').click()
        }
        // 管理员只提交变化的字段，加入有效部门让本次写入包含旧绑定。
        if (kind === 'admin-user') await selectValidDepartment()
        await submit.click()
        await expect(page.getByText('所选部门中有无效项，请移除后重新选择。')).toBeVisible()
        expect(await lastRequest(page)).toBeUndefined()
        await legacyTag.locator('.el-tag__close').click()
        if (kind === 'role') await selectValidDepartment()
        await submit.click()
        await expect(drawer).toBeHidden()
        expect(await lastRequest(page)).toMatchObject({ id: 2, dept_ids: [1] })
    })
}
