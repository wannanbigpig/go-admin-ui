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

const navigate = (page: Page, target: string) =>
    page.evaluate(async (target) => {
        const moduleURL = '/src/router/index.ts'
        const { default: router } = await import(moduleURL)
        await router.push(target)
    }, target)

test('隐藏配置可编辑找回，重置恢复详情回填值', async ({ page }, testInfo) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const row = {
            id: 81,
            config_key: 'review.hidden',
            config_name: '隐藏配置回归',
            config_name_i18n: { 'zh-CN': '隐藏配置回归', 'en-US': 'Hidden config' },
            config_value: 'initial-value',
            value_type: 1,
            group_code: 'review',
            is_sensitive: 0,
            is_visible: 0,
            is_system: 0,
            manage_tab: '',
            status: 1,
            sort: 0,
            remark: '',
        }
        const route = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/system/config/list'))
        route.handler = (params: { config_key?: string; include_hidden?: number; is_visible?: number } = {}) => ({
            list: Number(params.include_hidden) === 1 && params.is_visible !== 1 ? [{ ...row, config_name: params.config_key === row.config_key ? '按键找回隐藏配置' : row.config_name }] : [],
            total: 1,
        })
        const detail = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/system/config/detail'))
        detail.handler = () => ({ ...row })
        const update = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'POST' && item.pattern.test('/v1/system/config/update'))
        update.handler = (params: Record<string, unknown>) => {
            Object.assign(row, params)
            return {}
        }
    })
    await navigate(page, '/system/config')
    await expect(page.getByText('review.hidden', { exact: true })).toBeVisible()
    const filters = page.locator('.xl-search-form')
    await filters.getByRole('button', { name: '重置', exact: true }).click()
    await filters.getByPlaceholder('请输入参数键').fill('review.hidden')
    await filters.getByRole('button', { name: '查询', exact: true }).click()
    await expect(page.getByText('按键找回隐藏配置', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '编辑', exact: true }).first().click()
    const drawer = page.getByRole('dialog', { name: '编辑系统参数' })
    const value = drawer
        .locator('.el-form-item')
        .filter({ has: page.locator('label', { hasText: '参数值' }) })
        .locator('textarea')
    await expect(value).toHaveValue('initial-value')
    await value.fill('edited')
    await drawer.getByRole('button', { name: '重置', exact: true }).click()
    await expect(value).toHaveValue('initial-value')
    const visibility = drawer.locator('.el-form-item').filter({ hasText: '可见状态' })
    await visibility.locator('.el-switch').click()
    await expect(visibility.getByRole('switch')).toBeChecked()
    await drawer.getByRole('button', { name: '提交', exact: true }).click()
    await expect(drawer).toBeHidden()
    await expect(page.getByText('review.hidden', { exact: true })).toBeVisible()
    await page.getByRole('button', { name: '编辑', exact: true }).first().click()
    await expect(visibility.getByRole('switch')).toBeChecked()
    await expect(value).toHaveValue('initial-value')
    await drawer.getByRole('button', { name: '取消', exact: true }).click()
    await page.screenshot({ path: testInfo.outputPath('config-hidden-recovery.png'), animations: 'disabled' })
})

test('脱敏配置加载失败时隐藏编辑保存入口并显示错误', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const route = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/log/request/mask-config'))
        route.handler = () => {
            throw new Error('读取脱敏配置失败')
        }
    })
    await navigate(page, '/system/config?tab=audit_mask')
    await expect(page.getByRole('button', { name: '保存配置', exact: true })).toHaveCount(0)
    await expect(
        page
            .getByRole('alert')
            .filter({ hasText: /读取|加载/ })
            .first()
    ).toBeVisible()
})

test('菜单分步表单保持挂载，来回切换保留内容并允许未修改直接关闭', async ({ page }, testInfo) => {
    await login(page)
    await page.evaluate(async () => {
        const moduleURL = '/src/mock/modules/auth.ts'
        const { authMock } = await import(moduleURL)
        const route = authMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/menu/list'))
        const row = {
            ...route.handler().result[0],
            title_i18n: { 'zh-CN': '测试目录', 'en-US': 'Test directory' },
            name: 'ReviewMenu',
            animate_duration: 0.3,
            component_key: 'dashboard:index',
            api_ids: [],
        }
        route.handler = () => ({ result: [row] })
        const detail = authMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/menu/detail'))
        detail.handler = () => row
    })
    await navigate(page, '/permission/menu-list')
    await page.getByRole('button', { name: '更多', exact: true }).first().click()
    await page.getByRole('menuitem', { name: '编辑', exact: true }).click()
    const drawer = page.getByRole('dialog')
    await expect(drawer.locator('form')).toHaveCount(1)
    await page.evaluate(() => {
        document.querySelector('.el-drawer form')?.setAttribute('data-review-form', 'original')
    })
    const duration = drawer.getByPlaceholder('请输入动画时长')
    await duration.fill('99999999')
    await duration.blur()
    const durationError = drawer.getByText('请输入能精确保存的非负时长', { exact: false })
    await expect(durationError).toBeVisible()
    await drawer.getByRole('button', { name: '下一步', exact: true }).click()
    await expect(duration).toBeVisible()
    await duration.fill('0.3')
    await duration.blur()
    await expect(durationError).toBeHidden()
    await drawer.getByRole('button', { name: '下一步', exact: true }).click()
    await expect(drawer.locator('form[data-review-form="original"]')).toHaveCount(1)
    await drawer.getByRole('button', { name: '上一步', exact: true }).click()
    await expect(drawer.locator('form[data-review-form="original"]')).toHaveCount(1)
    await expect(page.locator('.el-message--error')).toHaveCount(0)
    await drawer.screenshot({ path: testInfo.outputPath('menu-form.png'), animations: 'disabled' })
    await drawer.getByRole('button', { name: '取消', exact: true }).click()
    await expect(drawer).toBeHidden()
    await expect(page.locator('.el-message-box')).toHaveCount(0)
})

test('存储 MIME 白名单可清空保存并在重载后保留，且不改变扩展名', async ({ page }, testInfo) => {
    await page.setViewportSize({ width: 1280, height: 1100 })
    const initialConfig = {
        active_driver: 'local',
        config: {
            local: {
                base_path: './storage',
                public_base_path: './storage/public',
                private_base_path: './storage/private',
            },
            aliyun_oss: {
                endpoint: '',
                region: '',
                bucket: '',
                access_key_id: '',
                access_key_secret: '',
                public_domain: '',
                internal_endpoint: '',
            },
            signed_url_ttl_seconds: 300,
            max_file_size_mb: 10,
            allowed_extensions: ['.jpg', '.jpeg', '.png', '.gif', '.webp', '.pdf', '.txt', '.csv', '.xlsx', '.docx'],
            allowed_mime_types: [
                'image/jpeg',
                'image/png',
                'image/gif',
                'image/webp',
                'application/pdf',
                'text/plain',
                'text/csv',
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            ],
            export_temp_file_ttl_days: 7,
        },
    }
    await login(page)
    await page.evaluate(async (config) => {
        const moduleURL = '/src/mock/modules/system.ts'
        const { systemMock } = await import(moduleURL)
        const stored = structuredClone(config)
        const state = { saved: null as typeof config | null, readCount: 0 }
        Object.assign(window, { storageReviewState: state })
        const read = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'GET' && item.pattern.test('/v1/system/storage/config'))
        read.handler = () => {
            state.readCount += 1
            return structuredClone(stored)
        }
        const update = systemMock.find((item: { method: string; pattern: RegExp }) => item.method === 'POST' && item.pattern.test('/v1/system/storage/config'))
        update.handler = (params: typeof config) => {
            state.saved = structuredClone(params)
            Object.assign(stored, structuredClone(params))
            return {}
        }
    }, initialConfig)
    await navigate(page, '/system/config?tab=storage')
    const mimeTypes = page.locator('textarea[data-test="storage-allowed-mime-types"]')
    const extensions = page.locator('textarea[data-test="storage-allowed-extensions"]')
    await expect(mimeTypes).toHaveValue(initialConfig.config.allowed_mime_types.join('\n'))
    await expect(extensions).toHaveValue(initialConfig.config.allowed_extensions.join('\n'))
    await expect(page.getByText('文件必须同时满足文件后缀和 MIME 类型限制。清空某一列表只取消该项限制；文件后缀 * 不会覆盖 MIME 类型限制。')).toBeVisible()
    await mimeTypes.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath('storage-mime-loaded.png'), animations: 'disabled' })

    await mimeTypes.fill('')
    await page.getByRole('button', { name: '保存配置', exact: true }).click()
    await expect.poll(() => page.evaluate(() => (window as unknown as { storageReviewState: { readCount: number } }).storageReviewState.readCount)).toBe(2)
    const saved = await page.evaluate(() => (window as unknown as { storageReviewState: { saved: typeof initialConfig } }).storageReviewState.saved)
    expect(saved.config).toMatchObject({ allowed_mime_types: [], allowed_extensions: initialConfig.config.allowed_extensions })
    await expect(mimeTypes).toBeVisible()
    await expect(mimeTypes).toHaveValue('')
    await expect(extensions).toHaveValue(initialConfig.config.allowed_extensions.join('\n'))
    await mimeTypes.scrollIntoViewIfNeeded()
    await page.screenshot({ path: testInfo.outputPath('storage-mime-cleared.png'), animations: 'disabled' })
})

test('关于页面重新挂载后可以再次点击顶栏刷新', async ({ page }) => {
    await login(page)
    await navigate(page, '/about')
    const refresh = page.locator('.xl-refresh-btn')
    await expect(page.getByRole('heading', { name: 'X-L-Admin' })).toBeVisible()
    for (let attempt = 0; attempt < 2; attempt++) {
        const originalPage = await page.locator('.about-container').elementHandle()
        await refresh.click()
        await expect.poll(() => originalPage!.evaluate((element) => element.isConnected)).toBe(false)
        await expect(page.locator('.about-container')).toBeVisible()
        await expect(refresh).toBeEnabled()
    }
})

test('同源第二个页签续期后，第一个页签采用新凭证且独立会话保持原登录', async ({ page, context }) => {
    const peer = await context.newPage()
    const other = await context.newPage()
    const tabs = [page, peer, other]
    const exp = Math.floor(Date.now() / 1000) + 86400
    const jwt = (jti: string) => 'header.' + Buffer.from(JSON.stringify({ jti, user_id: 7 })).toString('base64url') + '.test'
    const oldToken = jwt('shared-session')
    const unrelatedToken = jwt('separate-session')
    const newToken = jwt('rotated-session')
    try {
        await Promise.all(
            tabs.map(async (tab, index) => {
                await tab.route('**/admin/**', (route) => route.abort())
                await tab.goto('/login')
                await tab.getByPlaceholder('请输入用户名').waitFor()
                await tab.evaluate(
                    async ({ token, exp }) => {
                        const moduleURL = '/src/stores/auth.ts'
                        const { useAuthStore } = await import(moduleURL)
                        useAuthStore().updateToken(token, exp)
                    },
                    { token: index === 2 ? unrelatedToken : oldToken, exp }
                )
            })
        )
        const refreshed = await peer.evaluate(
            async ({ token, expires, previous }) => {
                const mockURL = '/src/mock/modules/auth.ts'
                const { authMock } = await import(mockURL)
                const refresh = authMock.find((item: { method: string; pattern: RegExp }) => item.method === 'POST' && item.pattern.test('/v1/auth/refresh'))
                refresh.handler = () => ({ previous_session_id: previous, access_token: token, expires_at: expires })
                const moduleURL = '/src/stores/auth.ts'
                const { useAuthStore } = await import(moduleURL)
                return useAuthStore().refreshAccessToken()
            },
            { token: newToken, expires: exp, previous: 'shared-session' }
        )
        const readToken = (tab: Page) =>
            tab.evaluate(async () => {
                const moduleURL = '/src/stores/auth.ts'
                const { useAuthStore } = await import(moduleURL)
                return useAuthStore().access_token
            })
        expect(refreshed).toBe(newToken)
        await expect.poll(() => readToken(page)).toBe(newToken)
        expect(await readToken(other)).toBe(unrelatedToken)
    } finally {
        await Promise.all([peer.close(), other.close()])
    }
})

test('英文接口列表只改权重后，中文列表保留原名称与描述', async ({ page }) => {
    await login(page)
    await page.evaluate(async () => {
        const mockURL = '/src/mock/modules/auth.ts'
        const storeURL = '/src/stores/setting.ts'
        const { authMock } = await import(mockURL)
        const { useSettingStore } = await import(storeURL)
        const settings = useSettingStore()
        settings.setLocale('en-US')
        const api = {
            id: 801,
            code: 'locale-sort',
            name: '自定义接口名称',
            description: '自定义接口描述',
            sort: 10,
            method: 'GET',
            route: '/example',
            is_auth: 2,
            is_effective: 1,
        }
        const list = authMock.find((r: { method: string; pattern: RegExp }) => r.method === 'GET' && r.pattern.test('/v1/permission/list'))
        list.handler = () => ({
            list: [
                {
                    ...api,
                    name_zh_cn: api.name,
                    description_zh_cn: api.description,
                    name: settings.locale === 'en-US' ? 'List example APIs' : api.name,
                    description: settings.locale === 'en-US' ? 'Example API description' : api.description,
                },
            ],
            total: 1,
        })
        const update = authMock.find((r: { method: string; pattern: RegExp }) => r.method === 'POST' && r.pattern.test('/v1/login'))
        update.pattern = /^\/v1\/permission\/update$/
        update.handler = (params: { name: string; description: string; sort: number }) => {
            Object.assign(api, params)
            return {}
        }
    })
    await navigate(page, '/permission/list')
    const row = page.getByRole('row').filter({ hasText: 'List example APIs' })
    await expect(row).toBeVisible()
    await row.locator('.xl-action-buttons').getByRole('button').click()
    const drawer = page.getByRole('dialog', { name: 'Edit API' })
    await expect(drawer.getByLabel('API name (Simplified Chinese)')).toHaveValue('自定义接口名称')
    await expect(drawer.getByLabel('Description (Simplified Chinese)')).toHaveValue('自定义接口描述')
    const weight = drawer.locator('#api-edit-sort')
    await weight.fill('2147483647')
    await expect(weight).toHaveValue('2147483647')
    await expect.poll(() => weight.evaluate(input => input.clientWidth > 0 && input.scrollWidth <= input.clientWidth + 1)).toBe(true)
    await weight.fill('12ab')
    await drawer.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(drawer.getByText('Enter an integer between 0 and 2147483647', { exact: true })).toBeVisible()
    await expect(weight).toHaveValue('12ab')
    await weight.fill('87')
    await drawer.getByRole('button', { name: 'Submit', exact: true }).click()
    await expect(drawer).toBeHidden()
    await expect(row).toContainText('87')
    await expect(row).toContainText('Example API description')
    await navigate(page, '/about')
    await page.evaluate(async () => {
        const storeURL = '/src/stores/setting.ts'
        const { useSettingStore } = await import(storeURL)
        useSettingStore().setLocale('zh-CN')
    })
    await navigate(page, '/permission/list')
    const chineseRow = page.getByRole('row').filter({ hasText: '自定义接口名称' })
    await expect(chineseRow).toContainText('自定义接口描述')
    await expect(chineseRow).toContainText('87')
    await chineseRow.locator('.xl-action-buttons').getByRole('button').click()
    const chineseWeight = page.locator('#api-edit-sort')
    await chineseWeight.clear()
    await expect(chineseWeight).toHaveValue('0')
    await page.getByRole('dialog').getByRole('button', { name: '提交', exact: true }).click()
    await expect(chineseRow.getByRole('cell', { name: '0', exact: true })).toBeVisible()
})

type RoleBindingTarget = 'admin-user' | 'department'

async function openRoleBinding(page: Page, target: RoleBindingTarget, id: number, initialRoles: number[]) {
    await login(page)
    const name = '角色绑定测试'
    const writes: Array<{ user_id?: number; dept_id?: number; role_ids: number[] }> = []
    await page.exposeFunction('captureRoleBinding', (payload: (typeof writes)[number]) => {
        writes.push(payload)
    })
    await page.evaluate(
        async ({ target, id, name, initialRoles }) => {
            const authURL = '/src/mock/modules/auth.ts'
            const usersURL = '/src/mock/modules/adminUser.ts'
            const { authMock } = await import(authURL)
            const { adminUserMock } = await import(usersURL)
            const routes = [...authMock, ...adminUserMock]
            const find = (method: string, path: string) => routes.find((route) => route.method === method && route.pattern.test(path))
            const resource = { id, name, nickname: name, username: 'binding-test', pid: 0, sort: 1, status: 1, children: [] }
            let selected = initialRoles

            find('GET', `/v1/${target}/list`).handler = () => (target === 'department' ? { result: [resource] } : { current_page: 1, total: 1, data: [resource] })
            find('GET', '/v1/role/options').handler = () => [
                { id: 10, code: 'editor', name: '编辑人员' },
            ]
            find('GET', `/v1/${target}/detail`).handler = () => ({ ...resource, role_ids: selected })
            const bind = find('POST', `/v1/${target}/bind-role`)
            bind.handler = (payload: { role_ids: number[] }) => {
                selected = payload.role_ids
                void (window as typeof window & { captureRoleBinding: (data: typeof payload) => Promise<void> }).captureRoleBinding(payload)
                return {}
            }
        },
        { target, id, name, initialRoles }
    )

    await navigate(page, `/permission/${target}-list`)
    const open = async () => {
        await page.getByRole('row').filter({ hasText: name }).getByRole('button', { name: '更多', exact: true }).click()
        await page.getByRole('menuitem', { name: '绑定角色', exact: true }).click()
        return page.getByRole('dialog', { name: '绑定角色' })
    }
    return { open, writes }
}

for (const target of ['admin-user', 'department'] as const) {
    test(`${target} 绑定角色抽屉可清空最后一个直接角色并重新绑定`, async ({ page }) => {
        const { open, writes } = await openRoleBinding(page, target, 12, [10])
        const drawer = await open()
        await drawer.locator('.el-transfer-panel').last().getByText('编辑人员', { exact: true }).click()
        await drawer.locator('.el-transfer__buttons button').first().click()
        await drawer.getByRole('button', { name: '提交', exact: true }).click()
        await expect(drawer).toBeHidden()
        const idKey = target === 'department' ? 'dept_id' : 'user_id'
        expect(writes).toEqual([{ [idKey]: 12, role_ids: [] }])

        await open()
        await drawer.locator('.el-transfer-panel').first().getByText('编辑人员', { exact: true }).click()
        await drawer.locator('.el-transfer__buttons button').last().click()
        await drawer.getByRole('button', { name: '提交', exact: true }).click()
        await expect(drawer).toBeHidden()
        expect(writes).toEqual([
            { [idKey]: 12, role_ids: [] },
            { [idKey]: 12, role_ids: [10] },
        ])
    })
}

test('默认管理员的绑定角色操作禁用', async ({ page }) => {
    const { writes } = await openRoleBinding(page, 'admin-user', 1, [])
    await page.getByRole('row').filter({ hasText: '角色绑定测试' }).getByRole('button', { name: '更多', exact: true }).click()
    await expect(page.getByRole('menuitem', { name: '绑定角色', exact: true })).toBeDisabled()
    await expect(page.getByRole('dialog', { name: '绑定角色' })).toBeHidden()
    expect(writes).toHaveLength(0)
})
