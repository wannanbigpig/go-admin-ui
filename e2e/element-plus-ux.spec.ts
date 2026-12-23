import { expect, type Page, test } from '@playwright/test'

const login = async (page: Page) => {
    await page.route('**/admin/**', (route) => route.abort())
    await page.goto('/login')
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/)
}

const navigate = (page: Page, path: string) => page.evaluate(async (target) => {
    const routerURL = '/src/router/index.ts'
    const { default: router } = await import(routerURL)
    await router.push(target)
}, path)

test('部门查询在空条件和条件不变时都刷新列表', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/department/list'))
        let requestCount = 0
        route.handler = ({ name }: { name?: string } = {}) => [
            { id: 1, pid: 0, name: name || '默认部门', sort: 100, description: `部门列表第 ${++requestCount} 次响应` },
        ]
    })
    await navigate(page, '/permission/department-list')

    const search = page.getByRole('button', { name: '查询', exact: true })
    const name = page.getByPlaceholder('请输入部门名称')
    await expect(page.getByText('部门列表第 1 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('部门列表第 2 次响应')).toBeVisible()

    await name.fill('财务部')
    await search.click()
    await expect(page.getByRole('row').filter({ hasText: '财务部' })).toContainText('部门列表第 3 次响应')
    await search.click()
    await expect(page.getByRole('row').filter({ hasText: '财务部' })).toContainText('部门列表第 4 次响应')
})

test('菜单查询在全部状态和相同状态下都刷新列表', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/menu/list'))
        let requestCount = 0
        route.handler = ({ status }: { status?: number } = {}) => ({
            result: [{ id: 1, pid: 0, type: 1, status: 1, title: `菜单 ${status ?? '全部'} 第 ${++requestCount} 次响应` }],
        })
    })
    await navigate(page, '/permission/menu-list')

    const search = page.getByRole('button', { name: '查询', exact: true })
    await expect(page.getByText('菜单 全部 第 1 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('菜单 全部 第 2 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('菜单 全部 第 3 次响应')).toBeVisible()

    await page.locator('.xl-search-form .el-select').click()
    await page.getByRole('option', { name: '正常', exact: true }).click()
    await search.click()
    await expect(page.getByText('菜单 1 第 4 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('菜单 1 第 5 次响应')).toBeVisible()
})

test('角色查询在空条件和相同名称下都刷新列表', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/role/list'))
        let requestCount = 0
        route.handler = ({ name, page }: { name?: string; page?: number } = {}) => ({
            total: 1,
            current_page: page,
            per_page: 10,
            data: [{ id: 1, name: `角色 ${name || '全部'} 第 ${++requestCount} 次响应`, code: 'test-role', status: 1 }],
        })
    })
    await navigate(page, '/permission/role-list')

    const search = page.getByRole('button', { name: '查询', exact: true })
    await expect(page.getByText('角色 全部 第 1 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('角色 全部 第 2 次响应')).toBeVisible()

    await page.getByPlaceholder('请输入角色名称').fill('财务')
    await search.click()
    await expect(page.getByText('角色 财务 第 3 次响应')).toBeVisible()
    await search.click()
    await expect(page.getByText('角色 财务 第 4 次响应')).toBeVisible()
})

test('编辑抽屉正确重置详情，关闭后键盘焦点返回原行', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/department/detail'))
        route.handler = ({ id }: { id: number }) => ({ id, name: 'Audit department', pid: 0, sort: 100, description: 'Saved detail' })
    })
    await navigate(page, '/permission/department-list')
    await expect(page.locator('.el-pagination')).toHaveCount(0)
    const edit = page.locator('.xl-action-buttons').getByRole('button', { name: '编辑', exact: true }).first()
    await page.keyboard.press('Tab')
    await edit.focus()
    expect(await edit.evaluate((button) => getComputedStyle(button).outlineStyle)).not.toBe('none')
    await page.keyboard.press('Enter')
    const drawer = page.getByRole('dialog', { name: '编辑部门', exact: true })
    const name = drawer.getByPlaceholder('请输入部门名称')
    await expect(name).toHaveValue('Audit department')
    // 列表中的默认部门即使详情没有重复返回系统标记，仍需保护父部门和排序。
    await expect(drawer.locator('.el-select__wrapper')).toHaveClass(/is-disabled/)
    await expect(drawer.getByRole('spinbutton')).toBeDisabled()
    await expect(drawer.getByRole('button', { name: '提交', exact: true })).toBeEnabled()
    await name.fill('Changed draft')
    await drawer.getByRole('button', { name: '重置', exact: true }).click()
    await expect(name).toHaveValue('Audit department')
    await page.keyboard.press('Escape')
    await expect(drawer).toBeHidden()
    await expect(edit).toBeFocused()
    await expect(page.getByRole('button', { name: '刷新页面' })).toBeVisible()
})

for (const scheme of ['light', 'dark'] as const) {
    test(`390px ${scheme} 编辑抽屉标题和表单保持在视口内`, async ({ page }, testInfo) => {
        await page.emulateMedia({ colorScheme: scheme })
        await page.setViewportSize({ width: 390, height: 844 })
        await login(page)
        await navigate(page, '/permission/department-list')
        await page.getByRole('button', { name: '新增部门', exact: true }).click()
        const drawer = page.getByRole('dialog', { name: '新增部门', exact: true })
        await expect(drawer).toBeVisible()
        await expect(drawer).toHaveCSS('width', '390px')
        await page.waitForTimeout(400)
        const bounds = await drawer.boundingBox()
        expect(bounds!.x).toBeGreaterThanOrEqual(-1)
        const title = await drawer.locator('h4').boundingBox()
        expect(title!.x).toBeGreaterThanOrEqual(0)
        if (scheme === 'dark') await expect(page.locator('html')).toHaveClass(/dark/)
        await page.screenshot({ path: testInfo.outputPath('drawer.png') })
    })
}

test('资料未保存关闭可取消，确认放弃后恢复原资料', async ({ page }) => {
    await login(page)
    await navigate(page, '/profile')
    await page.getByRole('button', { name: '编辑资料', exact: true }).click()
    const drawer = page.getByRole('dialog', { name: '编辑个人资料', exact: true })
    const nickname = drawer.getByPlaceholder('请输入昵称')
    const saved = await nickname.inputValue()
    await nickname.fill('Unsaved nickname')
    await drawer.getByRole('button', { name: '取消', exact: true }).click()
    const confirmation = page.getByRole('dialog', { name: '编辑资料', exact: true })
    await expect(confirmation.getByText('有未保存的修改，是否放弃并关闭？')).toBeVisible()
    await confirmation.getByRole('button', { name: '取消', exact: true }).click()
    await expect(confirmation).toBeHidden()
    await expect(drawer).toBeVisible()
    await expect(nickname).toHaveValue('Unsaved nickname')
    await page.keyboard.press('Escape')
    await confirmation.getByRole('button', { name: '确认', exact: true }).click()
    await expect(drawer).toBeHidden()
    await page.getByRole('button', { name: '编辑资料', exact: true }).click()
    await expect(nickname).toHaveValue(saved)
})

test('任务面板属于对应Tabs，切换保留查询且内容可见', async ({ page }) => {
    await login(page)
    await navigate(page, '/task/center')
    const definition = page.getByRole('tabpanel', { name: '任务定义', exact: true })
    const query = definition.getByPlaceholder('请输入任务编码')
    await expect(query).toBeVisible()
    await query.fill('audit:task')
    await page.getByRole('tab', { name: '执行记录', exact: true }).click()
    await expect(page.getByRole('tabpanel', { name: '执行记录', exact: true }).getByRole('button', { name: '查询', exact: true })).toBeVisible()
    await expect(definition).toBeHidden()
    await page.getByRole('tab', { name: '任务定义', exact: true }).click()
    await expect(query).toHaveValue('audit:task')
})

test('短信读取失败不能保存，重试成功后恢复编辑', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/system/sms/config'))
        const original = route.handler
        let first = true
        route.handler = (params: unknown) => {
            if (first) { first = false; throw new Error('Temporary config read failure') }
            return original(params)
        }
    })
    await navigate(page, '/system/config?tab=sms')
    const panel = page.getByRole('tabpanel', { name: '短信配置', exact: true })
    await expect(panel.getByText('读取短信配置失败，请重试后再编辑。')).toBeVisible()
    await expect(panel.getByRole('button', { name: '保存配置', exact: true })).toHaveCount(0)
    await panel.getByRole('button', { name: '重试', exact: true }).click()
    await expect(panel.getByRole('button', { name: '保存配置', exact: true })).toBeEnabled()
    await expect(panel.getByText('读取短信配置失败，请重试后再编辑。')).toHaveCount(0)
})

test('通知可用键盘打开具名移动抽屉并关闭', async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 })
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { pattern: RegExp }) => item.pattern.test('/v1/system/notification/list'))
        route.handler = () => ({ list: [{ id: 901, title: 'Keyboard notification', message: 'Complete notification text', is_read: 1, created_at: new Date().toISOString() }], total: 1 })
    })
    await navigate(page, '/system/notification')
    const notification = page.locator('.notification-item').filter({ hasText: 'Keyboard notification' })
    await notification.focus()
    await page.keyboard.press('Enter')
    const drawer = page.getByRole('dialog', { name: 'Keyboard notification', exact: true })
    await expect(drawer.getByText('Complete notification text')).toBeVisible()
    await expect(notification).toHaveAttribute('aria-pressed', 'true')
    await drawer.getByRole('button', { name: '关闭', exact: true }).focus()
    await page.keyboard.press('Space')
    await expect(drawer).toBeHidden()
})

test('接口列支持键盘复制，写入失败后可重试且不误报成功', async ({ page }) => {
    await login(page)
    await navigate(page, '/permission/list')
    const button = page.getByRole('button', { name: /^复制CODE/ }).first()
    await expect(button).toBeVisible()
    const code = (await button.innerText()).trim()
    await button.hover()
    await expect(page.getByRole('tooltip').filter({ hasText: code })).toBeVisible()
    await page.evaluate(() => {
        let retried = false
        Object.defineProperty(navigator, 'clipboard', {
            value: {
                async writeText(value: string) {
                    if (!retried) {
                        retried = true
                        throw new Error('Clipboard unavailable')
                    }
                    document.body.dataset.copied = value
                },
            },
        })
        document.execCommand = () => false
    })
    await button.press('Enter')
    await expect(page.getByText('复制失败，请重试', { exact: true })).toBeVisible()
    await expect(page.getByText('复制成功', { exact: true })).toHaveCount(0)
    await expect(button).toBeFocused()
    await page.keyboard.press('Space')
    await expect(page.getByText('复制成功', { exact: true })).toBeVisible()
    await expect(page.locator('body')).toHaveAttribute('data-copied', code)
})

const setLocale = (page: Page, locale: 'zh-CN' | 'en-US') => page.evaluate(async lang => {
    const storeURL = '/src/stores/setting.ts'
    const { useSettingStore } = await import(storeURL)
    useSettingStore().setLocale(lang)
}, locale)

for (const [path, action, title, englishTitle] of [
    ['/permission/admin-user-list', '新增管理员', '新增管理员', 'Add Admin User'],
    ['/permission/role-list', '新增角色', '新增角色', 'Add Role'],
    ['/profile', '编辑资料', '编辑个人资料', 'Edit Personal Info'],
]) {
    test(`${title}抽屉随语言切换保留表单`, async ({ page }) => {
        await login(page)
        await navigate(page, path)
        await page.getByRole('button', { name: action, exact: true }).click()
        const drawer = page.getByRole('dialog')
        await expect(drawer).toHaveAccessibleName(title)
        const input = drawer.locator('input:not([disabled])[type="text"]').first()
        await input.fill('Draft')
        if (action === '新增管理员') {
            await drawer.locator('.el-switch').click()
            await expect(drawer.getByText(/超级管理员将拥有系统全部权限/)).toBeVisible()
        }
        await setLocale(page, 'en-US')
        await expect(drawer).toHaveAccessibleName(englishTitle)
        if (action === '新增管理员') await expect(drawer.getByText(/Super admins have all system permissions/)).toBeVisible()
        await setLocale(page, 'zh-CN')
        await expect(drawer).toHaveAccessibleName(title)
        await expect(input).toHaveValue('Draft')
    })
}

test('展开脱敏字段后切换语言保留当前字段和草稿', async ({ page }) => {
    await login(page)
    await navigate(page, '/system/config?tab=audit_mask')
    await page.locator('.el-form-item').filter({ hasText: '请求头字段' }).locator('.expand-icon').click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toHaveAccessibleName('请求头字段')
    await dialog.getByRole('textbox').fill('Draft')
    await setLocale(page, 'en-US')
    await expect(dialog).toHaveAccessibleName('Request Header Fields')
    await expect(dialog.getByRole('textbox')).toHaveValue('Draft')
})

test('文件引用弹窗切换语言保留文件名', async ({ page }) => {
    await login(page)
    await navigate(page, '/system/file')
    await page.getByRole('button', { name: '列表', exact: true }).click()
    const row = page.getByRole('row').filter({ hasText: '用户头像.png' })
    await row.getByRole('button', { name: '2', exact: true }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog).toHaveAccessibleName('引用来源：用户头像.png')
    await setLocale(page, 'en-US')
    await expect(dialog).toHaveAccessibleName('References: 用户头像.png')
})

const openNewMenu = async (page: Page) => {
    await login(page)
    await navigate(page, '/permission/menu-list')
    await page.getByRole('button', { name: '新增菜单' }).click()
    return page.getByRole('dialog', { name: /^(新增菜单|Add Menu)$/ })
}

test('菜单抽屉的外链开关、类型和动画标签在中英文下保持完整', async ({ page }) => {
    const drawer = await openNewMenu(page)
    const external = drawer.locator('.el-form-item').filter({ hasText: /是否外链|External/ }).locator('.el-switch')
    await expect(drawer.getByText('新窗口打开')).toBeHidden()
    await external.click()
    for (const width of [1280, 1024]) {
        await page.setViewportSize({ width, height: 900 })
        if (width === 1024) await setLocale(page, 'en-US')
        await expect(drawer).toHaveAccessibleName(width === 1024 ? 'Add Menu' : '新增菜单')
        await expect(drawer.getByText(width === 1024 ? 'Open in New Window' : '新窗口打开')).toBeVisible()
        await expect.poll(() => drawer.locator('.el-form-item__label:visible').evaluateAll(labels => labels.filter(label => {
            const item = label.closest('.el-form-item')!.getBoundingClientRect()
            const text = document.createRange()
            text.selectNodeContents(label)
            const bounds = text.getBoundingClientRect()
            return bounds.height > 32 || bounds.left < item.left - 1 || bounds.right > item.right + 1
        }).map(label => label.textContent?.trim()))).toEqual([])
        await expect.poll(() => drawer.getByRole('radiogroup').evaluate(group => group.clientHeight)).toBeLessThanOrEqual(32)
    }
    await drawer.getByRole('button', { name: 'Next', exact: true }).click()
    const error = drawer.getByText(/External links must/)
    await expect(error).toBeVisible()
    const redirect = drawer.getByText('Redirect Route Name', { exact: true })
    await expect.poll(async () => {
        const message = await error.boundingBox()
        const label = await redirect.boundingBox()
        return message && label && message.y + message.height <= label.y
    }).toBe(true)
    await external.click()
    await expect(drawer.getByText('Open in New Window')).toBeHidden()
    await drawer.getByText('Button', { exact: true }).click()
    await expect(external).toBeHidden()
    await expect(drawer.getByText('Permission Code', { exact: true })).toBeVisible()
    const auth = drawer.locator('.el-form-item').filter({ hasText: 'Auth' })
    await expect(auth.getByRole('switch')).toBeDisabled()
    await auth.locator('.xl-cursor-help').hover()
    await expect(page.getByRole('tooltip').filter({ hasText: 'Buttons are always saved with authorization enabled' })).toBeVisible()
})

test('外链切为按钮时忽略隐藏的路由错误，切回保留草稿，提交只保存按钮字段', async ({ page }) => {
    const drawer = await openNewMenu(page)
    await page.evaluate(async () => {
        const mockURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(mockURL)
        const create = authMock.find((route: { method: string }) => route.method === 'POST')
        create.pattern = /^\/v1\/menu\/create$/
        create.handler = (payload: unknown) => {
            Object.assign(window, { createdMenu: payload })
            return {}
        }
    })
    await drawer.getByRole('button', { name: '编辑', exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '编辑多语言标题' })
    await dialog.getByRole('textbox', { name: '简体中文', exact: true }).fill('测试按钮')
    await dialog.getByRole('button', { name: '确认', exact: true }).click()
    const field = (label: string) => drawer.locator('.el-form-item').filter({ hasText: label })
    const auth = field('是否鉴权').getByRole('switch')
    await field('是否鉴权').locator('.el-switch').click()
    await expect(auth).not.toBeChecked()
    await field('是否外链').locator('.el-switch').click()
    await field('新窗口打开').locator('.el-switch').click()
    await field('组件标识').locator('input').fill('/bad')
    const chooseButton = drawer.getByText('按钮', { exact: true })
    await chooseButton.click()
    await expect(auth).toBeChecked()
    await expect(auth).toBeDisabled()
    await field('权限标识').locator('input').fill('example:test')
    await drawer.getByText('菜单', { exact: true }).click()
    await expect(auth).toBeEnabled()
    await expect(auth).not.toBeChecked()
    await expect(field('组件标识').locator('input')).toHaveValue('/bad')
    await expect(field('新窗口打开').getByRole('switch')).toBeChecked()
    await drawer.getByRole('button', { name: '下一步' }).click()
    await expect(drawer.getByText(/外链必须/)).toBeVisible()
    await expect(drawer.getByText(/组件标识不能/)).toBeVisible()
    await chooseButton.click()
    await drawer.getByRole('button', { name: '下一步' }).click()
    await drawer.getByRole('button', { name: '提交', exact: true }).click()
    await expect(drawer).toBeHidden()
    expect(await page.evaluate(() => Reflect.get(window, 'createdMenu'))).toMatchObject({ type: 3, code: 'example:test', is_auth: 1, path: '', component_key: '', is_external_links: 0, is_new_window: 0 })
})

for (const [path, action, tab, max] of [
    ['/permission/department-list', '新增部门', '', '2147483647'],
    ['/system/config', '新增', '普通参数', '4294967295'],
    ['/system/dict', '新增', '字典类型', '4294967295'],
    ['/system/dict', '新增', '字典项', '4294967295'],
]) {
    test(`${tab || action}英文抽屉能完整显示十位排序值`, async ({ page }) => {
        await page.setViewportSize({ width: 1024, height: 800 })
        await login(page)
        await navigate(page, path)
        if (tab) await page.getByRole('tab', { name: tab, exact: true }).click()
        await page.getByRole('button', { name: action, exact: true }).first().click()
        const drawer = page.getByRole('dialog')
        await expect(drawer).toBeVisible()
        await setLocale(page, 'en-US')
        if (path === '/permission/department-list') await expect(drawer).toHaveAccessibleName('Add Department')
        const sort = drawer.locator('.el-form-item').filter({ hasText: 'Sort' }).getByRole('spinbutton')
        await sort.fill(max)
        await sort.blur()
        await expect(sort).toHaveValue(max)
        await expect.poll(() => sort.evaluate(input => input.clientWidth > 0 && input.scrollWidth <= input.clientWidth + 1)).toBe(true)
    })
}

test('菜单动画可输入两位小数，多语言弹窗按标题上限控制输入并适配窄屏', async ({ page }) => {
    const drawer = await openNewMenu(page)
    await expect(drawer).toBeVisible()
    const duration = drawer.getByPlaceholder('请输入动画时长')
    await duration.selectText()
    await duration.pressSequentially('1.05')
    await expect(duration).toHaveValue('1.05')
    await duration.fill('')
    await duration.fill('abc')
    await expect(duration).toHaveValue('0')
    await drawer.getByRole('button', { name: '编辑', exact: true }).first().click()
    const dialog = page.locator('.el-dialog:visible')
    await expect(dialog).toBeVisible()
    const input = dialog.getByRole('textbox', { name: '简体中文', exact: true })
    await dialog.locator('label').filter({ hasText: '简体中文' }).click()
    await expect(input).toBeFocused()
    const english = dialog.getByRole('textbox', { name: 'English', exact: true })
    await expect(input).toHaveAttribute('maxlength', '12')
    await expect(english).toBeVisible()
    await english.fill('ABCDEFGHIJKLM')
    await expect(english).toHaveValue('ABCDEFGHIJKL')
    await page.setViewportSize({ width: 390, height: 844 })
    const bounds = await dialog.boundingBox()
    expect(bounds!.width).toBeLessThanOrEqual(358)
    expect(bounds!.x).toBeGreaterThanOrEqual(0)
})

for (const [path, tab, other] of [['/system/config', '普通参数', '存储配置'], ['/system/dict', '字典类型', '字典项']]) {
    test(`${tab}切换标签后表头仍显示当前排序`, async ({ page }) => {
        await login(page)
        await navigate(page, path)
        const header = page.getByRole('tabpanel', { name: tab, exact: true }).getByRole('columnheader').first()
        await header.locator('.sort-caret.ascending').click()
        await expect(header).toHaveAttribute('aria-sort', 'ascending')
        await page.getByRole('tab', { name: other, exact: true }).click()
        await expect(header).toBeHidden()
        await page.getByRole('tab', { name: tab, exact: true }).click()
        await expect(header).toHaveAttribute('aria-sort', 'ascending')
    })
}
