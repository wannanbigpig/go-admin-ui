import { test, expect, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { collectResizeErrors } from './resize-observer'
import type { FlowRow } from '../src/api/workflow'
import type { OrderDetail } from '../src/api/workOrder'
let server: ViteDevServer, origin: string
test.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_ENABLE_MOCK': 'false', 'import.meta.env.VITE_ENABLE_MOCK_FALLBACK': 'false' } })
    await server.listen()
    origin = server.resolvedUrls!.local[0]
})
test.afterAll(async () => {
    await server?.close()
})
async function setup(page: Page, { applicationReady = true, allowTransfer = false } = {}) {
    const reports: Record<string, unknown>[] = []
    const options = {
        departments: [
            { id: 10, name: '销售部' },
            { id: 20, name: '财务部' },
        ],
        users: [{ id: 5, name: '陈平', dept_id: 20 }],
        positions: [{ id: 7, name: '审核岗' }],
    }
    const flow: FlowRow = {
        id: 3,
        version: 1,
        is_preset: false,
        published_version_id: 0,
        enabled: false,
        code: 'testing_expense',
        name: '费用报销',
        draft: {
            department_ids: [],
            fields: [{ key: 'amount', label: '费用金额', type: 'money', required: true }],
            nodes: [
                { name: '报销审核', dept_mode: 'fixed', dept_id: 20, assignee_mode: 'position', user_id: 0, position_id: 0 },
                { name: '财务复核', dept_mode: 'fixed', dept_id: 20, assignee_mode: 'person', user_id: 5, position_id: 0 },
            ],
        },
    }
    const order: OrderDetail = {
        id: 21,
        title: '出差费用',
        applicant_id: 2,
        applicant_name: '张三',
        responsible_id: 2,
        responsible_name: '张三',
        dept_id: 10,
        dept_name: '销售部',
        template_id: 3,
        template_name: flow.name,
        version: 3,
        status: 1,
        round: 1,
        step_no: 1,
        step_name: '报销审核',
        handling_dept_id: 20,
        handling_dept_name: '财务部',
        assignee_id: 5,
        assignee_name: '陈平',
        allowed_actions: ['approve', 'assign', 'reject', 'return', 'transfer'],
        updated_at: '2026-12-02',
        can_view: true,
        blocked: false,
        fields: flow.draft.fields,
        attachments: [],
        form_data: { amount: 120 },
        history: [
            {
                id: 3,
                step_no: 1,
                step_name: '报销审核',
                handling_dept_id: 20,
                handling_dept_name: '财务部',
                assignee_name: '',
                action: 'submit',
                reason: '',
                actor_id: 2,
                actor_name: '张三',
                assignee_id: 0,
                round: 1,
                title: '出差费用',
                form_data: { amount: 120 },
                created_at: '2026-12-02',
            },
        ],
    }
    const state = { revoked: false, flow, order, reports }
    const buttons = (prefix: string, keys: string[], pid: number) => keys.map((s, i) => ({ id: pid * 10 + i, pid, type: 3, code: prefix + ':' + s, title: s, is_show: 1 }))
    const menus = [
        { id: 1, type: 2, name: 'Home', path: '', title: '首页', component_key: 'home:index', is_show: 1 },
        {
            id: 2,
            type: 1,
            name: 'Work',
            path: 'work',
            title: '工单管理',
            is_show: 1,
            children: [
                {
                    id: 3,
                    pid: 2,
                    type: 2,
                    name: 'Orders',
                    path: 'orders',
                    title: '工单中心',
                    component_key: 'work:orders',
                    is_show: 1,
                    children: buttons('workOrder', ['list', 'submit', 'department', 'approve', 'assign', 'reject', 'return', 'claim', ...(allowTransfer ? ['transfer'] : [])], 3),
                },
                {
                    id: 4,
                    pid: 2,
                    type: 2,
                    name: 'Workflows',
                    path: 'flows',
                    title: '流程管理',
                    component_key: 'work:flows',
                    is_show: 1,
                    children: buttons('workFlow', ['list', 'save', 'publish', 'disable', 'delete'], 4),
                },
            ],
        },
    ]
    await page.routeWebSocket(/\/v1\/common\/ws\?/, () => undefined)
    await page.route('**/admin/**', async (route) => {
        const req = route.request(),
            url = new URL(req.url()),
            path = url.pathname.replace(/^.*\/v1\//, '')
        const ok = (data: unknown) => route.fulfill({ json: { code: 0, msg: 'OK', data } })
        const list = (rows: unknown[]) => ok({ data: rows, total: rows.length, current_page: 1, per_page: 15, last_page: 1 })
        const denied = () => route.fulfill({ status: 403, json: { code: 403, msg: '权限已收回', data: {} } })
        if (path === 'login-captcha') return ok({ id: 'image', b64s: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', answer: '1234' })
        if (path === 'login' || path === 'auth/refresh') return ok({ access_token: 'workflow-token', token_type: 'Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 })
        if (path === 'admin-user/get') return ok({ id: 5, username: 'processor', nickname: '陈平', is_super_admin: 0 })
        if (path === 'admin-user/user-menu-info') return ok({ result: menus })
        if (path === 'common/ws-ticket') return ok({ ticket: 'ticket' })
        if (path === 'workflow/list') {
            const preset = { ...flow, id: 1, is_preset: true, name: '请假申请', code: 'leave' }
            return list(reports.some((r) => r.path === 'workflow/delete') ? [preset] : [preset, flow])
        }
        if (path === 'workflow/detail') return ok(flow)
        if (path === 'workflow/options') return ok(options)
        if (path === 'workflow/preview')
            return ok({
                ready: true,
                issues: [],
                nodes: [
                    { name: '报销审核', dept_id: 20, department_name: '财务部', candidates: [{ id: 6, name: '曾琳' }] },
                    { name: '财务复核', dept_id: 20, department_name: '财务部', candidates: [{ id: 5, name: '陈平' }], backup_candidates: [{ id: 6, name: '曾琳' }] },
                ],
            })
        if (path === 'workflow/versions') return ok({ versions: [] })
        if (req.method() === 'POST' && path.startsWith('workflow/')) {
            const body = req.postDataJSON()
            reports.push({ path, ...body })
            if (path === 'workflow/save') Object.assign(flow, { ...body, version: flow.version + 1 })
            if (path === 'workflow/publish') Object.assign(flow, { version: flow.version + 1, published_version_id: 2, enabled: true })
            return ok(flow)
        }
        if (path === 'work-order/list' || path === 'work-order/department-list') {
            reports.push({ path, scope: url.searchParams.get('scope') })
            return list(state.revoked ? [] : [order])
        }
        if (path === 'work-order/detail') return state.revoked ? denied() : ok(order)
        if (path === 'work-order/options') {
            if (url.searchParams.has('template_id')) {
                reports.push({ path, template_id: url.searchParams.get('template_id'), dept_id: url.searchParams.get('dept_id') })
                return ok(applicationReady ? { ready: true } : { ready: false, reason: '节点「报销审核」无符合资格的办理人' })
            }
            return ok({ departments: [options.departments[0]], templates: [{ id: 3, name: '费用报销', definition: flow.draft }] })
        }
        if (path === 'work-order/candidates') return ok({ users: options.users })
        if (path === 'work-order/transfer-options') {
            reports.push({ path, id: url.searchParams.get('id') })
            return ok({ users: [{ id: 8, name: '李梅' }] })
        }
        if (path.startsWith('work-order/') && req.method() === 'POST') {
            const body = req.postDataJSON()
            reports.push({ path, ...body })
            if (state.revoked) return denied()
            if (path === 'work-order/transfer') {
                order.responsible_id = body.responsible_id
                order.responsible_name = '李梅'
                order.version++
                order.history.unshift({
                    ...order.history[0],
                    id: 4,
                    action: 'transfer',
                    assignee_id: body.responsible_id,
                    assignee_name: '李梅',
                    reason: body.reason,
                })
                return ok({ id: order.id, version: order.version })
            }
            Object.assign(order, { ...body, version: order.version + 1 })
            return ok({ id: order.id, version: order.version })
        }
        return ok({})
    })
    await page.goto(new URL('/login', origin).href)
    await page.getByPlaceholder('请输入用户名').fill('processor')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/)
    return state
}
async function go(page: Page, path: string) {
    await page.evaluate(async (target) => {
        const module = '/src/router/index.ts'
        const { default: router } = await import(module)
        await router.push(target)
    }, path)
}

test('配置岗位、预览办理路径后发布流程', async ({ page }) => {
    const { reports } = await setup(page)
    await go(page, '/work/flows')
    const resizeErrors = await collectResizeErrors(page)
    await page.getByRole('row').filter({ hasText: '费用报销' }).getByRole('button', { name: '详情' }).click()
    const d = page.getByRole('dialog', { name: '费用报销' })
    await d
        .locator('.el-form-item')
        .filter({ has: page.getByText('岗位', { exact: true }) })
        .locator('.el-select__wrapper')
        .click()
    await page.getByRole('option', { name: '审核岗', exact: true }).click()
    await d.locator('[data-step="n2"]').click()
    const backup = d.getByRole('combobox', { name: '备用岗位（可选）' })
    await backup.click()
    const listId = await backup.getAttribute('aria-controls')
    await page.locator('#' + listId).getByRole('option', { name: '审核岗', exact: true }).click()
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect.poll(() => reports.find((r) => r.path === 'workflow/save')).toMatchObject({ id: 3, version: 1, draft: { nodes: [{ position_id: 7 }, { user_id: 5, backup_position_id: 7 }] } })
    await d.getByRole('tab', { name: '预览办理路径' }).click()
    await d.getByRole('button', { name: '预览办理路径' }).click()
    const preview = d.getByRole('tabpanel', { name: '预览办理路径' })
    await expect(preview.getByText('陈平', { exact: true })).toBeVisible()
    await expect(preview.getByText('备用岗位人员：曾琳')).toBeVisible()
    expect(await resizeErrors.jsonValue()).toEqual([])
    await page.screenshot({ path: test.info().outputPath('workflow-preview.png') })
    await d.getByRole('button', { name: '发布并启用' }).click()
    await page
        .getByRole('dialog', { name: '发布并启用' })
        .getByRole('button', { name: /确定|确认|OK/ })
        .click()
    await expect.poll(() => reports.find((r) => r.path === 'workflow/publish')).toMatchObject({ id: 3, version: 2 })
})
test('发起动态表单，部门视图使用独立接口，通知详情撤权后关闭', async ({ page }) => {
    const state = await setup(page)
    await go(page, '/work/orders')
    await page.getByRole('tab', { name: '部门工单' }).click()
    await expect.poll(() => state.reports.some((r) => r.path === 'work-order/department-list')).toBe(true)
    await page.getByRole('button', { name: '发起工单' }).click()
    const form = page.getByRole('dialog', { name: '发起工单' })
    await form.getByRole('button', { name: '提交申请' }).click()
    await expect.poll(() => state.reports.find((r) => r.path === 'work-order/options')).toMatchObject({ template_id: '3', dept_id: '10' })
    await expect(form.getByText('请填写或选择申请标题')).toBeVisible()
    await form.getByLabel('申请标题').fill('客户回访费用')
    await form.getByLabel('费用金额').fill('88.50')
    await form.getByRole('button', { name: '提交申请' }).click()
    await expect.poll(() => state.reports.find((r) => r.path === 'work-order/submit')).toMatchObject({ template_id: 3, dept_id: 10, form_data: { amount: 88.5 } })
    let detail = page.getByRole('dialog', { name: '工单详情' })
    await expect(detail.getByRole('heading', { name: '客户回访费用' })).toBeVisible()
    await detail.getByRole('button', { name: '关闭', exact: true }).click()
    await go(page, '/work/orders?id=21')
    detail = page.getByRole('dialog', { name: '工单详情' })
    await page.setViewportSize({ width: 420, height: 850 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(detail.getByRole('button', { name: '移交申请责任', exact: true })).toHaveCount(0)
    await detail.getByRole('tab', { name: '流转记录' }).click()
    await expect(detail.getByText('提交申请')).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('work-order-history.png') })
    await detail.getByRole('button', { name: '通过', exact: true }).click()
    state.revoked = true
    await detail.getByRole('button', { name: '确认', exact: true }).click()
    await expect(detail).toBeHidden()
    await expect(page).not.toHaveURL(/id=21/)
})

test('在填写和上传之前提示工单办理链不可用', async ({ page }) => {
    const state = await setup(page, { applicationReady: false })
    await go(page, '/work/orders')
    await page.getByRole('button', { name: '发起工单' }).click()
    const form = page.getByRole('dialog', { name: '发起工单' })
    await expect(form.getByText('节点「报销审核」无符合资格的办理人')).toBeVisible()
    await expect(form.getByLabel('申请标题')).toHaveCount(0)
    await expect(form.getByRole('button', { name: '提交申请' })).toBeDisabled()
    expect(state.reports.some((r) => r.path === 'work-order/submit')).toBe(false)
})

test('主管可移交申请责任，原申请人和当前经办人保持独立', async ({ page }) => {
    const state = await setup(page, { allowTransfer: true })
    await go(page, '/work/orders?id=21')
    await expect(page.getByRole('tab', { name: '我负责的申请', exact: true })).toHaveAttribute('aria-selected', 'true')
    const detail = page.getByRole('dialog', { name: '工单详情' })
    await detail.getByRole('button', { name: '指派 / 转派', exact: true }).click()
    await detail.getByRole('combobox', { name: '经办人' }).click()
    await expect(page.getByRole('option', { name: '陈平' })).toBeVisible()
    await page.keyboard.press('Escape')
    await detail.getByRole('button', { name: '取消', exact: true }).click()

    await detail.getByRole('button', { name: '移交申请责任', exact: true }).click()
    await detail.getByRole('combobox', { name: '当前申请责任人' }).click()
    await page.getByRole('option', { name: '李梅' }).click()
    const confirm = detail.getByRole('button', { name: '确认', exact: true })
    await expect(confirm).toBeDisabled()
    await detail.getByRole('textbox', { name: '移交原因' }).fill('接续办理')
    await confirm.click()

    await expect(detail.locator('.facts')).toContainText('当前申请责任人李梅')
    await expect(detail.locator('.facts')).toContainText('申请人张三')
    await expect(detail.locator('.facts')).toContainText('经办人陈平')
    expect(state.reports.find((r) => r.path === 'work-order/transfer-options')).toEqual({ path: 'work-order/transfer-options', id: '21' })
    expect(state.reports.find((r) => r.path === 'work-order/transfer')).toEqual({ path: 'work-order/transfer', id: 21, version: 3, responsible_id: 8, reason: '接续办理' })
    await detail.getByRole('tab', { name: '流转记录' }).click()
    await expect(detail.getByText('当前申请责任人 · 李梅')).toBeVisible()
})

test('从空列表切换标签时保留工单表头和分页', async ({ page }) => {
    const { order } = await setup(page)
    const handledResponse = Promise.withResolvers<void>()
    const requestedScopes: (string | null)[] = []
    await page.route(/\/v1\/work-order\/list(?:\?|$)/, async (route) => {
        const scope = new URL(route.request().url()).searchParams.get('scope')
        requestedScopes.push(scope)
        if (scope === 'handled') await handledResponse.promise
        const rows = scope === 'handled' ? [{ ...order, title: '已处理工单样例' }] : []
        await route.fulfill({ json: { code: 0, msg: 'OK', data: { data: rows, total: rows.length, current_page: 1, per_page: 15, last_page: 1 } } })
    })

    try {
        await go(page, '/work/orders')
        await expect.poll(() => requestedScopes).toEqual(['mine'])
        await expect(page.getByText('暂无数据', { exact: true })).toBeVisible()
        await expect(page.locator('.xl-pro-table .el-pagination__sizes')).toHaveText(/15\s*条\/页/)
        const table = await page.locator('.xl-pro-table .el-table').elementHandle()

        await page.getByRole('tab', { name: '我已处理' }).click()
        await expect.poll(() => requestedScopes).toEqual(['mine', 'handled'])
        await expect(page.getByRole('columnheader', { name: '工单号' })).toBeVisible()
        await expect(page.locator('.xl-pro-table .el-pagination')).toBeVisible()
        // 已处理请求仍在等待，先等上一轮遮罩退场，再检查当前遮罩。
        const mask = page.locator('.work-orders-table .el-loading-mask')
        await expect(mask).toHaveCount(1)
        await expect(mask).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
        expect(await table.evaluate((element) => element.isConnected)).toBe(true)

        handledResponse.resolve()
        await expect(page.getByRole('row').filter({ hasText: '已处理工单样例' })).toBeVisible()
        expect(requestedScopes).toEqual(['mine', 'handled'])
    } finally {
        handledResponse.resolve()
    }
})

test('已发布版本不被切换标签时的旧请求覆盖', async ({ page }) => {
    const { flow } = await setup(page)
    const pending = Promise.withResolvers<void>()
    let reads = 0
    await page.route('**/workflow/versions*', async (route) => {
        const first = ++reads === 1
        if (first) await pending.promise
        const versions = (first ? [1] : [2, 1]).map((id) => ({ id, number: id, created_at: 'v' + id, definition: flow.draft, name: flow.name }))
        await route.fulfill({ json: { code: 0, data: { versions } } })
    })
    await go(page, '/work/flows')
    await page.getByRole('row').filter({ hasText: '费用报销' }).getByRole('button', { name: '详情' }).click()
    const d = page.getByRole('dialog', { name: '费用报销' })
    await d.getByRole('tab', { name: '已发布版本' }).click()
    await expect.poll(() => reads).toBe(1)
    await d.getByRole('button', { name: '发布并启用' }).click()
    await page.getByRole('dialog', { name: '发布并启用' }).getByRole('button', { name: /确定|确认|OK/ }).click()
    const latest = d.getByText('版本 2 · v2')
    await expect(latest).toBeVisible()
    const late = page.waitForResponse('**/workflow/versions*')
    pending.resolve()
    await (await late).finished()
    await expect(latest).toBeVisible()
})

test('下载附件失败触发并发详情刷新，旧结果不能恢复审批操作', async ({ page }) => {
    const { order } = await setup(page)
    order.attachments = ['A', 'B'].map((name) => ({ uuid: name, name, mime_type: 'text/plain', size: 1 }))
    const pending = Promise.withResolvers<void>()
    const downloads = [Promise.withResolvers<void>(), Promise.withResolvers<void>()]
    let reads = 0
    let started = 0
    await page.route('**/work-order/attachment*', async (route) => {
        await downloads[started++].promise
        await route.fulfill({ status: 500, body: 'failed' })
    })
    await page.route('**/work-order/detail*', async (route) => {
        const current = ++reads
        if (current === 2) await pending.promise
        const data = current < 3 ? order : { ...order, title: '已完成的工单', status: 3, version: 4, allowed_actions: [] }
        await route.fulfill({ json: { code: 0, data } })
    })
    await go(page, '/work/orders?id=21')
    const detail = page.getByRole('dialog', { name: '工单详情' })
    await detail.getByRole('button', { name: 'A', exact: true }).click()
    await detail.getByRole('button', { name: 'B', exact: true }).click()
    await expect.poll(() => started).toBe(2)
    downloads[0].resolve()
    await expect.poll(() => reads).toBe(2)
    downloads[1].resolve()
    await expect(detail.getByText('已完成的工单')).toBeVisible()
    const late = page.waitForResponse('**/work-order/detail*')
    pending.resolve()
    await (await late).finished()
    await expect(detail.getByText('已完成的工单')).toBeVisible()
    await expect(detail.getByRole('button', { name: '通过', exact: true })).toHaveCount(0)
})

test('工单办理提交期间禁用整个编辑区，完成后恢复', async ({ page }) => {
    await setup(page)
    const pending = Promise.withResolvers<void>()
    await page.route('**/work-order/approve', async (route) => {
        await pending.promise
        await route.fallback()
    })
    await go(page, '/work/orders?id=21')
    const detail = page.getByRole('dialog', { name: '工单详情' })
    await detail.getByRole('button', { name: '通过', exact: true }).click()
    const comment = detail.locator('textarea')
    await comment.fill('审批意见')
    const posted = page.waitForRequest('**/work-order/approve')
    await detail.getByRole('button', { name: '确认', exact: true }).click()
    await posted
    await expect(comment).toBeDisabled()
    await expect(detail.locator('fieldset.drawer-content')).toHaveAttribute('inert', '')
    pending.resolve()
    await expect(comment).toHaveCount(0)
    await expect(detail.locator('fieldset.drawer-content')).not.toHaveAttribute('inert', '')
})

test('删除自建流程时确认并携带版本，预置流程无删除入口', async ({ page }) => {
    const { reports } = await setup(page)
    await go(page, '/work/flows')
    const preset = page.getByRole('row').filter({ hasText: '请假申请' })
    const custom = page.getByRole('row').filter({ hasText: '费用报销' })
    await expect(preset).toBeVisible()
    await expect(preset.getByRole('button', { name: '删除' })).toHaveCount(0)
    await custom.getByRole('button', { name: '删除' }).click()
    const dialog = page.getByRole('dialog', { name: '删除' })
    await expect(dialog).toContainText('删除后仍可查看历史工单')
    await dialog.getByRole('button', { name: '删除' }).click()
    await expect(custom).toHaveCount(0)
    expect(reports.find((r) => r.path === 'workflow/delete')).toEqual({ path: 'workflow/delete', id: 3, version: 1 })
    await expect(preset).toBeVisible()
})

test('拖动审批节点和拒绝连线，保存后还原位置和去向', async ({ page }) => {
    const { flow } = await setup(page)
    await go(page, '/work/flows')
    const open = page.getByRole('row').filter({ hasText: '费用报销' }).getByRole('button', { name: '详情' })
    await open.click()
    const d = page.getByRole('dialog', { name: '费用报销' })
    const first = d.locator('[data-step="n1"]')
    const second = d.locator('[data-step="n2"]')
    await expect(second).toBeVisible()
    await second.click()
    const rect = (await second.boundingBox())!
    await page.mouse.move(rect.x + 30, rect.y + 24)
    await page.mouse.down()
    await page.mouse.move(rect.x - 55, rect.y + 24, { steps: 12 })
    await page.mouse.up()
    await expect.poll(async () => (await second.boundingBox())!.x).toBeLessThan(rect.x - 45)
    const draw = async (target: typeof first, side = 'left') => {
        await second.locator('.rim.' + side).dragTo(target, { targetPosition: { x: 2, y: 14 } })
        await expect(d.locator('.choice')).toBeVisible()
    }
    await second.hover()
    await expect(second.locator('.vue-flow__handle')).toHaveCount(0)
    await draw(first)
    await d.locator('.choice').getByRole('button', { name: '拒绝' }).click()
    const edges = d.locator('.vue-flow__edge')
    await expect(edges).toHaveCount(4)
    for (const key of ['Delete', 'Backspace']) {
        const point = await d.locator('[data-id="n2-reject"] .vue-flow__edge-path').evaluate((el: SVGPathElement) => {
            const pt = el.getPointAtLength(el.getTotalLength() * 0.4).matrixTransform(el.getScreenCTM()!)
            return { x: pt.x, y: pt.y }
        })
        await page.mouse.click(point.x, point.y)
        await expect(d.getByRole('button', { name: '删除连线' })).toBeVisible()
        await page.keyboard.press(key)
        await expect(edges).toHaveCount(3)
        await page.keyboard.press('Control+z')
        await expect(edges).toHaveCount(4)
    }
    await draw(d.locator('[data-step="end"]'), 'bottom')
    await d.locator('.choice').getByRole('button', { name: /拒绝/ }).click()
    await page.keyboard.press('Meta+z')
    await draw(d.locator('[data-step="end"]'), 'right')
    await d.locator('.choice').getByRole('button', { name: /通过/ }).click()
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect
        .poll(() => flow.draft.graph?.edges)
        .toContainEqual(expect.objectContaining({ source: 'n2', target: 'n1', action: 'reject', source_anchor: expect.objectContaining({ side: 'left' }), target_anchor: expect.objectContaining({ side: 'left' }) }))
    expect(flow.draft.graph!.edges.find((e) => e.source === 'n2' && e.action === 'approve')).toMatchObject({ target: 'end', source_anchor: { side: 'right' } })
    expect(flow.draft.graph!.positions!.n2.x).toBeLessThan(0)
    await d.getByRole('button', { name: '关闭', exact: true }).last().click()
    await open.click()
    await second.click()
    await expect(d.locator('aside')).toContainText('报销审核')
    await expect(d.locator('.vue-flow__edge')).toHaveCount(4)
    await expect(page.locator('.el-message')).toHaveCount(0)
    await page.screenshot({ path: test.info().outputPath('flow-designer.png') })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.evaluate(() => document.documentElement.classList.add('dark'))
    await d.getByRole('button', { name: '适应画布' }).click()
    await expect(first).toBeInViewport()
    await page.screenshot({ path: test.info().outputPath('flow-narrow.png'), animations: 'disabled' })
    await draw(d.locator('[data-step="apply"]'), 'right')
    await d.locator('.choice').getByRole('button', { name: /拒绝/ }).click()
    await expect(d.locator('aside')).toContainText('申请表单')
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect.poll(() => flow.draft.graph?.edges).toContainEqual(expect.objectContaining({ source: 'n2', target: 'apply', action: 'reject' }))
    await draw(d.locator('[data-step="end"]'), 'right')
    await d.locator('.choice').getByRole('button', { name: /拒绝/ }).click()
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect.poll(() => flow.draft.graph?.edges).toContainEqual(expect.objectContaining({ source: 'n2', target: 'end', action: 'reject' }))
    await d
        .locator('.el-form-item')
        .filter({ has: page.getByText('拒绝后', { exact: true }) })
        .locator('.el-select__wrapper')
        .click()
    await page.getByRole('option', { name: '不连线（拒绝后结束）' }).click()
    await expect(d.locator('.vue-flow__edge')).toHaveCount(3)
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect.poll(() => flow.draft.graph?.edges.some((e) => e.action === 'reject')).toBe(false)
})

test('新建流程拖入审批节点，申请表单可拖动排序', async ({ page }) => {
    const { reports } = await setup(page)
    await go(page, '/work/flows')
    const warnings: string[] = []
    page.on('console', (message) => {
        if (message.text().includes('Viewport not initialized')) warnings.push(message.text())
    })
    await page.getByRole('button', { name: '新建流程' }).click()
    const d = page.getByRole('dialog', { name: '新建流程' })
    await d.getByLabel('流程名称').fill('差旅申请')
    await d.getByLabel('流程编码').fill('travel')
    const next = d.getByRole('button', { name: '下一步' })
    await expect(d.getByRole('button', { name: '保存草稿' })).toHaveCount(0)
    await next.click()
    await expect(d.getByRole('button', { name: '添加字段' })).toBeVisible()
    await d.getByRole('button', { name: '上一步' }).click()
    await expect(d.getByLabel('流程名称')).toHaveValue('差旅申请')
    await next.click()
    await next.click()
    await d.getByRole('button', { name: '+ 审批节点' }).dragTo(d.locator('.stage'), { targetPosition: { x: 140, y: 170 } })
    await expect(d.locator('[data-step="n1"]')).toBeVisible()
    expect(warnings).toEqual([])
    await d.getByLabel('节点名称').fill('部门主管')
    await d.locator('[data-step="apply"]').click()
    await d.getByRole('button', { name: '编辑申请表单' }).click()
    for (const [name, key] of [
        ['目的地', 'destination'],
        ['事由', 'reason'],
    ]) {
        await d.getByRole('button', { name: '添加字段' }).click()
        await d.getByLabel('字段名称').last().fill(name)
        await d.getByLabel('字段编码').last().fill(key)
    }
    await d.locator('.field-grip').last().dragTo(d.locator('.field-grip').first())
    await expect(d.getByLabel('字段名称').first()).toHaveValue('事由')
    await next.click()
    await expect(d.getByLabel('节点名称')).toHaveValue('部门主管')
    await d.getByRole('button', { name: '保存草稿' }).click()
    await expect
        .poll(() => reports.find((r) => r.path === 'workflow/save'))
        .toMatchObject({
            draft: {
                fields: [{ key: 'reason' }, { key: 'destination' }],
                nodes: [{ key: 'n1', name: '部门主管' }],
                graph: {
                    edges: [
                        { source: 'apply', target: 'n1', action: 'approve' },
                        { source: 'n1', target: 'end', action: 'approve' },
                    ],
                },
            },
        })
})

test('拒绝确认展示固定版本中的重审目标', async ({ page }) => {
    const { order } = await setup(page)
    order.reject_to_node = '主管审批'
    await go(page, '/work/orders?id=21')
    const detail = page.getByRole('dialog', { name: '工单详情' })
    await detail.getByRole('button', { name: '拒绝', exact: true }).click()
    await expect(detail.getByText('拒绝后返回「主管审批」重新审批')).toBeVisible()
})
