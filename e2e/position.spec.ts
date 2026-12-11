import { expect, test, type Page } from '@playwright/test'
import type { Position, PositionFields } from '../src/api/position'
import { createServer, type ViteDevServer } from 'vite'

test.describe.configure({ mode: 'default' })
let server: ViteDevServer
let origin: string

test.beforeAll(async () => {
    // 本组验证真实请求序列化和解包；独立服务关闭应用内 Mock，使用隔离的 HTTP 测试数据。
    server = await createServer({
        server: { host: '127.0.0.1', port: 0, open: false },
        define: {
            'import.meta.env.VITE_ENABLE_MOCK': JSON.stringify('false'),
            'import.meta.env.VITE_ENABLE_MOCK_FALLBACK': JSON.stringify('false'),
        },
    })
    await server.listen()
    origin = server.resolvedUrls!.local[0]
})
test.afterAll(async () => {
    await server?.close()
})

const finance = { id: 1, name: '财务岗', code: 'FIN', status: 1, sort: 1, remark: '' }
const support = { ...finance, id: 2, name: '客服岗', code: 'CS' }
const disabled = { ...finance, id: 3, name: '原值班岗', code: 'OLD', status: 0 }
const grants = { ...finance, id: 4, name: '审计岗', code: 'AUDIT' }
const role = {
    id: 11,
    name: '出纳',
    code: 'cashier',
    status: 1,
    data_scope: 5,
    menus: [
        { id: 21, title: '付款管理', code: 'payments', type: 2, status: 1 },
        { id: 22, title: '提交付款', code: 'payments:submit', type: 3, status: 1 },
    ],
    departments: [{ id: 31, name: '财务部' }],
}
const target = { id: 12, username: 'finance-user', nickname: '多部门员工', status: 1, is_super_admin: 0, positions: [{ dept_id: 31, dept_name: '财务部', position_id: 1, position_name: '财务岗', status: 1 }] }

async function start(page: Page, superAdmin: boolean, hasOpenWorkOrders = false) {
    await page.routeWebSocket(/\/v1\/common\/ws\?/, () => {
        // 岗位操作不消费实时推送，测试保留一个空闲的本地连接。
    })
    let rows = [finance, support, disabled, grants]
    let roleIds: number[] = [role.id]
    const assignments: Record<number, number[]> = { 31: [1, 3], 32: [2], 33: [3] }
    const writes: { path: string; body: Record<string, unknown> }[] = []
    const statuses = (row: Position) => {
        const hasRoles = row.id === 1 ? roleIds.length > 0 : row.id === 4
        return { ...row, has_roles: hasRoles, roles: hasRoles ? [role] : [] }
    }
    const buttons = (entries: Record<string, string>, pid: number) => Object.entries(entries).map(([code, title], index) => ({ id: pid * 10 + index, pid, type: 3, title, code, is_show: 1 }))
    const menu = [
        { id: 1, type: 2, name: 'Home', path: '', title: '首页', component_key: 'home:index', is_show: 1 },
        {
            id: 2,
            type: 1,
            name: 'Permission',
            path: 'permission',
            title: '权限管理',
            is_show: 1,
            children: [
                {
                    id: 7,
                    pid: 2,
                    type: 2,
                    name: 'AdminUsers',
                    path: 'admin-user-list',
                    title: '管理员',
                    component_key: 'permission:adminUser',
                    is_show: 1,
                    children: buttons({ 'adminUser:update': '编辑', 'adminUser:bindRole': '绑定角色', 'adminUser:bindPosition': '分配岗位', ...(hasOpenWorkOrders ? { 'adminUser:delete': '删除' } : {}) }, 7),
                },
                {
                    id: 9,
                    pid: 2,
                    type: 2,
                    name: 'Departments',
                    path: 'department-list',
                    title: '部门管理',
                    component_key: 'permission:department',
                    is_show: 1,
                    children: buttons({ 'department:bindRole': '绑定角色' }, 9),
                },
                {
                    id: 8,
                    pid: 2,
                    type: 2,
                    name: 'Position',
                    code: 'position',
                    path: 'position-list',
                    title: '岗位管理',
                    component_key: 'permission:position',
                    is_show: 1,
                    children: buttons({ 'position:add': '新增岗位', 'position:edit': '编辑', 'position:delete': '删除', 'position:bindRole': '绑定角色' }, 8),
                },
            ],
        },
    ]
    await page.route('**/admin/**', async (route) => {
        const req = route.request()
        const url = new URL(req.url())
        const path = url.pathname.replace(/^.*\/v1\//, '')
        const ok = (data: unknown) => route.fulfill({ json: { code: 0, msg: 'OK', data } })
        const body = req.method() === 'POST' ? req.postDataJSON() : null
        if (body && ['position', 'admin-user'].some((prefix) => path.startsWith(prefix + '/'))) writes.push({ path, body })
        switch (path) {
            case 'login/options':
                return ok({ sms_login_enabled: false })
            case 'login-captcha':
                return ok({ id: 'test', b64s: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', answer: '1234' })
            case 'login':
            case 'auth/refresh':
                return ok({ access_token: 'test-operator', token_type: 'Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 })
            case 'auth/check-token':
                return ok({})
            case 'department/list':
                return ok({ result: [{ id: 31, pid: 0, name: '财务部', code: 'FIN', status: 1, sort: 1, children: [] }] })
            case 'common/ws-ticket':
                return ok({ ticket: 'test-notifications' })
            case 'admin-user/user-menu-info':
                return ok({ result: menu })
            case 'admin-user/get':
                return ok({ id: 20, username: 'operator', nickname: '操作员', is_super_admin: Number(superAdmin), can_bind_direct_roles: superAdmin, can_bind_department_roles: superAdmin })
            case 'admin-user/list':
                return ok({ data: [target], total: 1, current_page: 1, per_page: 15 })
            case 'admin-user/delete':
                return hasOpenWorkOrders ? route.fulfill({ status: 400, json: { code: 20054, msg: '当前账号仍负责未办结工单', data: {} } }) : ok({})
            case 'admin-user/positions':
                return ok({
                    direct_roles: [{ ...role, id: 10, name: '账号审阅员' }],
                    can_assign_role_positions: true,
                    departments: Object.entries(assignments).map(([id, ids]) => ({
                        dept_id: Number(id),
                        department_roles: [{ ...role, id: 12, name: '部门组员' }],
                        can_assign_role_positions: Number(id) === 32 || superAdmin,
                        can_assign_positions: Number(id) !== 33,
                        dept_name: ({ 31: '财务部', 32: '服务部', 33: '只读部门' } as Record<string, string>)[id],
                        positions: rows.filter((r) => ids.includes(r.id)).map(statuses),
                    })),
                })
            case 'admin-user/bind-position':
                assignments[body.dept_id] = body.position_ids
                return ok({})
            case 'position/options':
                return ok({ result: rows.filter((r) => r.status === 1).map(statuses) })
            case 'position/list': {
                const query = url.searchParams.get('keyword') || ''
                const list = rows.filter((r) => r.name.includes(query) || r.code.includes(query))
                return ok({ data: list, total: list.length, current_page: 1, per_page: 15 })
            }
            case 'position/detail': {
                const row = rows.find((r) => r.id === Number(url.searchParams.get('id')))
                if (!row) throw Error('Missing fixture position')
                const granted = statuses(row).has_roles
                return ok({
                    ...row,
                    assigned_user_count: 2,
                    role_ids: granted ? [role.id] : [],
                    roles: granted ? [role] : [],
                    preview_roles: url.searchParams.get('preview_roles') === '1' && url.searchParams.getAll('role_ids').includes('11') ? [role] : [],
                })
            }
            case 'role/options':
                return ok({ result: [role] })
            case 'position/create':
                rows.push({ id: 10, ...(body as PositionFields) })
                return ok({})
            case 'position/update':
                rows = rows.map((r) => (r.id === body.id ? body : r))
                return ok({})
            case 'position/delete':
                rows = rows.filter((r) => r.id !== body.id)
                return ok({})
            case 'position/bind-role':
                roleIds = body.role_ids
                return ok({})
            default:
                return ok({})
        }
    })
    await page.goto(new URL('/login', origin).href)
    await page.getByPlaceholder('请输入用户名').fill('super_admin')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/)
    return writes
}

async function go(page: Page, path: string) {
    await page.evaluate(async (target) => {
        const routerURL = '/src/router/index.ts'
        const { default: router } = await import(routerURL)
        await router.push(target)
    }, path)
}

test('账号仍负责未办结工单时提示先移交并保留账号', async ({ page }) => {
    const writes = await start(page, false, true)
    await go(page, '/permission/admin-user-list')
    const row = page.getByRole('row').filter({ hasText: target.username })
    await row.getByRole('button', { name: '更多' }).click()
    await page.getByRole('menuitem', { name: '删除' }).click()
    const dialog = page.getByRole('dialog')
    await expect(dialog.getByText(/如该账号仍负责未办结工单/)).toBeVisible()
    await dialog.getByRole('button', { name: /确定|确认/ }).click()

    await expect(page.getByText('该账号仍负责未办结工单。请先移交申请责任或转派当前经办节点，再删除账号。', { exact: true })).toBeVisible()
    await expect(page.getByText('当前账号仍负责未办结工单', { exact: true })).toHaveCount(0)
    await expect(row).toBeVisible()
    expect(writes).toEqual([{ path: 'admin-user/delete', body: { id: target.id } }])
})

test('管理岗位、预览和清空绑定角色', async ({ page }) => {
    const writes = await start(page, true)
    await go(page, '/permission/position-list')
    const row = page.getByRole('row').filter({ hasText: '财务岗' })
    await row.getByRole('button', { name: '详情' }).click()
    const detail = page.getByRole('dialog', { name: '岗位详情' })
    await expect(detail.getByText('出纳', { exact: true })).toBeVisible()
    await expect(detail.getByText('提交付款', { exact: true })).toBeVisible()
    await expect(detail.getByText('付款管理', { exact: true })).toBeVisible()
    await expect(detail.getByText(/自定义部门.*财务部/)).toBeVisible()
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await row.getByRole('button', { name: '更多' }).click()
    await page.getByRole('menuitem', { name: '绑定角色' }).click()
    const bind = page.getByRole('dialog', { name: '绑定角色' })
    await expect(bind.getByText(/共有 2 人/)).toBeVisible()
    await bind.locator('.el-tag__close').click()
    await expect(bind.getByText('未绑定角色')).toBeVisible()
    await bind.getByRole('combobox').click()
    await page.getByRole('option', { name: '出纳' }).click()
    await page.keyboard.press('Escape')
    await expect(bind.getByText('提交付款', { exact: true })).toBeVisible()
    await bind.locator('.el-tag__close').click()
    await bind.getByRole('button', { name: '提交' }).click()
    await expect(bind).toBeHidden()

    await page.getByRole('button', { name: '新增岗位' }).click()
    const add = page.getByRole('dialog', { name: '新增岗位' })
    await add.getByRole('button', { name: '提交' }).click()
    await expect(add.getByText('请输入岗位名称')).toBeVisible()
    await add.getByLabel('岗位名称').fill('仓储岗')
    await add.getByLabel('岗位编码').fill('WAREHOUSE')
    await add.getByRole('button', { name: '提交' }).click()
    const newRow = page.getByRole('row').filter({ hasText: '仓储岗' })
    await expect(newRow).toBeVisible()
    await newRow.getByRole('button', { name: '更多' }).click()
    await page.getByRole('menuitem', { name: '编辑' }).click()
    const edit = page.getByRole('dialog', { name: '编辑岗位' })
    await expect(edit.getByLabel('岗位编码')).toHaveValue('WAREHOUSE')
    await edit.getByLabel('备注').fill('夜班')
    await edit.getByRole('button', { name: '提交' }).click()
    await expect(newRow).toContainText('夜班')
    await newRow.getByRole('button', { name: '更多' }).click()
    await page.getByRole('menuitem', { name: '删除' }).click()
    await page.getByRole('button', { name: /确定|确认|OK/ }).click()
    await expect(newRow).toHaveCount(0)
    expect(writes.map((w) => w.path)).toEqual(['position/bind-role', 'position/create', 'position/update', 'position/delete'])
    expect(writes[0].body).toEqual({ position_id: 1, role_ids: [] })
})

test('任岗按部门回填和替换，并区分带角色岗位的授权', async ({ page }) => {
    const writes = await start(page, false)
    await go(page, '/permission/admin-user-list')
    const row = page.getByRole('row').filter({ hasText: '多部门员工' })
    await expect(row).toContainText('财务部 / 财务岗')
    await expect(row.getByRole('button', { name: '绑定角色' })).toHaveCount(0)
    await row.getByRole('button', { name: '分配岗位' }).click()
    const drawer = page.getByRole('dialog', { name: '分配岗位' })
    await expect(drawer.locator('.el-tag')).toHaveText(['财务岗', '原值班岗'])
    await expect(drawer.getByText(/新增带角色岗位需要/)).toBeVisible()
    await expect(drawer.getByText('出纳', { exact: true })).toBeVisible()
    await expect(drawer.getByText('账号审阅员')).toBeVisible()
    await expect(drawer.getByText('部门组员')).toBeVisible()
    await drawer.locator('.el-select__wrapper').last().click()
    await expect(page.getByRole('option', { name: /审计岗/ })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await drawer.locator('.el-select__wrapper').first().click()
    await page.getByRole('option', { name: '只读部门' }).click()
    await expect(drawer.getByRole('button', { name: '提交' })).toBeDisabled()
    await expect(drawer.getByRole('combobox').last()).toBeDisabled()
    await expect(drawer.getByText(/你可以查看此部门的任岗/)).toBeVisible()
    await drawer.locator('.el-select__wrapper').first().click()
    await page.getByRole('option', { name: '服务部' }).click()
    await expect(drawer.locator('.el-tag')).toHaveText(['客服岗'])
    await expect(drawer.getByText(/新增带角色岗位需要/)).toHaveCount(0)
    await drawer.locator('.el-select__wrapper').last().click()
    const audit = page.getByRole('option', { name: /审计岗/ })
    await expect(audit).not.toHaveAttribute('aria-disabled', 'true')
    await audit.click()
    await page.keyboard.press('Escape')
    await expect(drawer.getByText('岗位 · 审计岗')).toBeVisible()
    await drawer.getByRole('button', { name: '提交' }).click()
    await expect(drawer).toBeHidden()
    expect(writes).toEqual([{ path: 'admin-user/bind-position', body: { user_id: 12, dept_id: 32, position_ids: [2, 4] } }])
    await row.getByRole('button', { name: '分配岗位' }).click()
    await expect(drawer.locator('.el-tag')).toHaveText(['财务岗', '原值班岗'])
    await drawer.getByRole('button', { name: '取消' }).click()
    await go(page, '/permission/department-list')
    const department = page.getByRole('row').filter({ hasText: '财务部' })
    await expect(department).toBeVisible()
    await expect(department.getByRole('button', { name: '绑定角色' })).toHaveCount(0)
})

test('窄屏深色主题下可查看岗位权限，缺少超级管理员身份时不能绑定角色', async ({ page }, testInfo) => {
    await start(page, false)
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await go(page, '/permission/position-list')
    const row = page.getByRole('row').filter({ hasText: '财务岗' })
    await row.getByRole('button', { name: '更多' }).click()
    await expect(page.getByRole('menuitem', { name: '绑定角色' })).toHaveAttribute('aria-disabled', 'true')
    await page.keyboard.press('Escape')
    await row.getByRole('button', { name: '详情' }).click()
    const drawer = page.getByRole('dialog', { name: '岗位详情' })
    await expect(drawer.getByText('提交付款', { exact: true })).toBeVisible()
    await expect.poll(() => drawer.evaluate((el) => el.scrollWidth <= window.innerWidth)).toBe(true)
    await drawer.screenshot({ path: testInfo.outputPath('position-mobile-dark.png') })
    await drawer.getByRole('button', { name: '关闭', exact: true }).click()
    await page.getByRole('textbox', { name: '名称或编码' }).fill('无此岗位')
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await expect(row).toHaveCount(0)
})

test('无可见部门时展示直接角色且无需读取岗位候选', async ({ page }) => {
    await start(page, false)
    let optionRequests = 0
    await page.route('**/v1/position/options*', (route) => {
        optionRequests++
        return route.fulfill({ status: 403, json: { code: 403, msg: 'Forbidden', data: {} } })
    })
    await page.route('**/v1/admin-user/positions*', (route) => route.fulfill({ json: { code: 0, msg: 'OK', data: { direct_roles: [role], departments: [], can_assign_role_positions: false } } }))
    await go(page, '/permission/admin-user-list')
    await page.getByRole('row').filter({ hasText: '多部门员工' }).getByRole('button', { name: '分配岗位' }).click()
    const drawer = page.getByRole('dialog', { name: '分配岗位' })
    await expect(drawer.getByText('该账号没有可管理的所属部门')).toBeVisible()
    await expect(drawer.getByText('出纳', { exact: true })).toBeVisible()
    await expect(drawer.getByRole('button', { name: '提交' })).toBeDisabled()
    expect(optionRequests).toBe(0)
})
