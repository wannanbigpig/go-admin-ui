import { expect, test, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import { collectResizeErrors } from './resize-observer'
import type { AIProviderRow, ArticleAIInput } from '../src/api/aiProvider'

let server: ViteDevServer
let origin: string
test.beforeAll(async () => {
    server = await createServer({ server: { host: '127.0.0.1', port: 0, open: false }, define: { 'import.meta.env.VITE_ENABLE_MOCK': 'false', 'import.meta.env.VITE_ENABLE_MOCK_FALLBACK': 'false' } })
    await server.listen()
    origin = server.resolvedUrls!.local[0]
})
test.afterAll(async () => {
    await server?.close()
})

const operations = { id: 31, name: '运营部' }

async function setup(page: Page, aiAccess = true, departments = [operations]) {
    const labels: Record<string, string> = { setDefault: '设为默认', update: '编辑', delete: '删除' }
    const buttons = (prefix: string, names: string[], pid: number) => names.map((op, i) => ({ id: pid * 100 + i, pid, type: 3, code: prefix + ':' + op, title: labels[op] ?? op, is_show: 1 }))
    const menus = [
        {
            id: 40,
            pid: 0,
            type: 2,
            name: 'AIProvider',
            path: '/system/ai-providers',
            title: 'AI 配置管理',
            component_key: 'system:aiProvider',
            is_show: 1,
            children: buttons('aiProvider', ['list', 'create', 'update', 'delete', 'setDefault'], 40),
        },
        {
            id: 41,
            pid: 0,
            type: 2,
            name: 'ArticleManagement',
            path: '/content/articles',
            title: '文章管理',
            component_key: 'content:article',
            is_show: 1,
            children: buttons('article', aiAccess ? ['list', 'create', 'aiAssist'] : ['list', 'create'], 41),
        },
    ]
    let row: AIProviderRow | undefined
    const writes: { path: string; body: Record<string, unknown> }[] = []
    await page.routeWebSocket(/\/v1\/common\/ws\?/, () => undefined)
    await page.route('**/admin/**', async (route) => {
        const request = route.request()
        const path = new URL(request.url()).pathname.split('/v1/')[1]
        const ok = (data: unknown) => route.fulfill({ json: { code: 0, msg: 'OK', data } })
        const list = (rows: unknown[]) => ok({ data: rows, total: rows.length, current_page: 1, per_page: 15, last_page: 1 })
        if (path === 'login-captcha') return ok({ id: 'image', b64s: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', answer: '1234' })
        if (path === 'login' || path === 'auth/refresh') return ok({ access_token: 'writer-test', token_type: 'Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 })
        if (path === 'admin-user/get') return ok({ id: 33, username: 'operator', nickname: '编辑', is_super_admin: 0 })
        if (path === 'admin-user/user-menu-info') return ok({ result: menus })
        if (path === 'common/ws-ticket') return ok({ ticket: 'ticket' })
        if (path === 'article/department-options') return ok({ owner_departments: departments, reader_departments: departments })
        if (path === 'article/taxonomy-options') return ok({ categories: [], tags: [] })
        if (path === 'article/list') return list([])
        if (path === 'system/ai-provider/list') return list(row ? [row] : [])
        if (request.method() === 'POST' && (path.startsWith('system/ai-provider/') || path.startsWith('article/'))) {
            const body = request.postDataJSON()
            writes.push({ path, body })
            if (path.endsWith('/create') && path.startsWith('system/'))
                row = { id: 71, name: body.name, protocol: body.protocol, base_url: body.base_url, model: body.model, enabled: body.enabled, has_api_key: true, is_default: 0 }
            if (path.endsWith('/update') && row) row.model = body.model
            if (path.endsWith('/set-default') && row) row.is_default = 1
            if (path.endsWith('/delete')) row = undefined
            if (path === 'article/ai-assist') {
                const action = (body as ArticleAIInput).action
                return ok({ text: action === 1 ? '润色后的正文' : action === 2 ? '这是一段建议摘要' : '', tags: action === 3 ? ['评审', '运营'] : [] })
            }
            if (path === 'article/create') return ok({ id: 71, version: 1, editor_type: body.editor_type ?? 1 })
            return ok({ id: 71 })
        }
        return ok({})
    })
    await page.goto(new URL('/login', origin).href)
    await page.getByPlaceholder('请输入用户名').fill('operator')
    await page.getByPlaceholder('请输入密码').fill('123456')
    await page.locator('input[name="captcha"]').fill('1234')
    await page.getByRole('button', { name: '登录', exact: true }).click()
    await expect(page).not.toHaveURL(/\/login(?:\?|$)/)
    return writes
}

async function visit(page: Page, path: string) {
    await page.evaluate(async (target) => {
        const modulePath = '/src/router/index.ts'
        const { default: router } = await import(modulePath)
        await router.push(target)
    }, path)
}

test('配置供应商及默认项，编辑时不回显、不回传存量密钥', async ({ page }) => {
    const writes = await setup(page)
    await visit(page, '/system/ai-providers')
    await page.getByRole('button', { name: '添加供应商' }).click()
    let form = page.getByRole('dialog', { name: '添加供应商' })
    await form.getByLabel('供应商名称').fill('文稿供应商')
    await form.getByLabel('API 根地址').fill('https://provider.example/v1')
    await form.getByLabel('模型 ID').fill('writer-one')
    await form.getByLabel('API 密钥').fill('synthetic-test-key')
    await form.getByRole('button', { name: '提交', exact: true }).click()
    let item = page.getByRole('row').filter({ hasText: '文稿供应商' })
    await item.getByRole('button', { name: '更多' }).click()
    await page.getByRole('menuitem', { name: '设为默认' }).click()
    await expect(item.getByText('默认', { exact: true })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('ai-providers.png'), animations: 'disabled' })
    await item.getByRole('button', { name: '编辑' }).click()
    form = page.getByRole('dialog', { name: '编辑供应商' })
    await expect(form.getByLabel('API 密钥')).toHaveValue('')
    await form.getByLabel('API 根地址').fill('https://second.example/v1')
    await form.getByRole('button', { name: '提交', exact: true }).click()
    await expect(form.getByText('请输入 API 密钥', { exact: true })).toBeVisible()
    await form.getByLabel('API 根地址').fill('https://provider.example/v1')
    await form.getByLabel('模型 ID').fill('writer-two')
    await form.getByRole('button', { name: '提交', exact: true }).click()
    await expect(form).toBeHidden()
    expect(writes.at(-1)?.body).not.toHaveProperty('api_key')
    item = page.getByRole('row').filter({ hasText: 'writer-two' })
    await item.getByRole('button', { name: '删除' }).click()
    await page
        .locator('.el-message-box')
        .getByRole('button', { name: /确认|确定/ })
        .click()
    await expect(item).toHaveCount(0)
})

async function startDraft(page: Page) {
    await visit(page, '/content/articles/write')
    const writer = page.getByRole('region', { name: '新建文章', exact: true })
    const body = writer.getByRole('textbox', { name: /正文|Markdown/ }).and(writer.locator('textarea'))
    await writer.getByLabel('文章标题', { exact: true }).fill('稿件标题')
    await writer.getByRole('button', { name: '查看源码', exact: true }).click()
    await body.fill('原始正文')
    return { writer, body, settings: page.getByRole('dialog', { name: '文章设置' }) }
}

test('空标签库中回车加入首个标签，中文输入时等待候选确认，设置提交时才保存', async ({ page }) => {
    const writes = await setup(page)
    const { writer, settings } = await startDraft(page)
    await expect(settings).toBeHidden()
    await expect(writer.getByRole('combobox', { name: '标签', exact: true })).toBeHidden()
    const save = writer.getByRole('button', { name: '保存草稿', exact: true })
    await save.click()
    const tags = settings.getByRole('combobox', { name: '标签', exact: true })
    await tags.fill('评审')
    await tags.press('Enter')
    await expect(tags).toHaveValue('')
    await expect(settings.getByText('评审', { exact: true })).toBeVisible()
    await tags.dispatchEvent('compositionstart')
    await tags.fill('运营')
    await tags.press('Enter')
    await expect(tags).toHaveValue('运营')
    await expect(settings.getByText('运营', { exact: true })).toBeHidden()
    await tags.dispatchEvent('compositionend')
    await tags.press('Enter')
    await expect(tags).toHaveValue('')
    await expect(settings.getByText('运营', { exact: true })).toBeVisible()
    await settings.getByRole('button', { name: '继续写作' }).click()
    await expect(settings).toBeHidden()
    await save.click()
    await expect(settings.getByText('评审', { exact: true })).toBeVisible()
    await expect(settings.getByText('运营', { exact: true })).toBeVisible()
    expect(writes).toHaveLength(0)
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(writer).toBeHidden()
    expect(writes).toEqual([{ path: 'article/create', body: expect.objectContaining({ tag_names: ['评审', '运营'], tag_ids: [] }) }])
})

test('手动生成和应用建议，旧建议不能覆盖新稿，在文章设置中复核摘要和标签后保存', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 1000 })
    const writes = await setup(page, true, [operations, { id: 32, name: '产品部' }])
    const { writer, body, settings } = await startDraft(page)
    const resizeErrors = await collectResizeErrors(page)
    const assist = page.getByRole('region', { name: 'AI 写作辅助', exact: true })
    const toggleAssist = writer.getByRole('button', { name: 'AI 写作辅助', exact: true })
    await expect(assist).toBeHidden()
    await toggleAssist.click()
    await expect(assist.getByText(/发送给管理员设置的默认 AI 供应商/)).toBeVisible()
    await expect
        .poll(async () => {
            const panel = await assist.boundingBox()
            const draft = await body.boundingBox()
            return !!panel && !!draft && panel.x >= draft.x + draft.width
        })
        .toBe(true)
    const generate = assist.getByRole('button', { name: '生成建议' })
    const apply = assist.getByRole('button', { name: '应用建议' })
    await expect(generate).toBeDisabled()
    await assist.getByRole('combobox', { name: '归属部门' }).press('ArrowDown')
    await page.getByRole('option', { name: '运营部' }).click()
    expect(writes).toHaveLength(0)
    await generate.click()
    await expect(apply).toBeEnabled()
    expect(writes.at(-1)?.body).toEqual({ action: 1, title: '稿件标题', content: '原始正文', dept_id: 31 })
    await expect(body).toHaveValue('原始正文')
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-suggestion.png'), animations: 'disabled' })
    await body.fill('手动新稿')
    await expect(apply).toBeDisabled()
    await generate.click()
    await apply.click()
    await expect(body).toHaveValue('润色后的正文')
    const task = assist.getByRole('combobox', { name: '辅助操作' })
    await task.press('ArrowDown')
    await page.getByRole('option', { name: '生成摘要' }).click()
    await generate.click()
    await apply.click()
    await task.press('ArrowDown')
    await page.getByRole('option', { name: '建议标签' }).click()
    await generate.click()
    await apply.click()
    // 保持下拉菜单展开，切换宽度时列表需要同步跟随面板。
    await task.press('ArrowDown')
    const option = page.getByRole('option', { name: '建议标签' })
    await expect(task).toHaveAttribute('aria-expanded', 'true')
    await option.click({ trial: true })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect
        .poll(async () => {
            const panel = await assist.boundingBox()
            const draft = await body.boundingBox()
            return !!panel && !!draft && panel.y + panel.height <= draft.y
        })
        .toBe(true)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await expect(option).toBeInViewport()
    await task.press('Escape')
    await expect(option).toBeHidden()
    expect(await resizeErrors.jsonValue()).toEqual([])
    await page.screenshot({ path: test.info().outputPath('writer-suggestion-mobile.png'), animations: 'disabled' })
    await toggleAssist.click()
    await expect(assist).toBeHidden()
    await expect(body).toHaveValue('润色后的正文')
    await expect(settings).toBeHidden()
    await writer.getByRole('button', { name: '保存草稿', exact: true }).click()
    await expect(settings.getByText('运营部', { exact: true })).toBeVisible()
    await expect(settings.getByLabel('摘要', { exact: true })).toHaveValue('这是一段建议摘要')
    await expect(settings.getByText('评审', { exact: true })).toBeVisible()
    await expect(settings.getByText('运营', { exact: true })).toBeVisible()
    expect(writes.map((write) => write.path)).toEqual(Array(4).fill('article/ai-assist'))
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(writer).toBeHidden()
    expect(writes.at(-1)).toMatchObject({ path: 'article/create', body: { title: '稿件标题', content: '润色后的正文', summary: '这是一段建议摘要', tag_names: ['评审', '运营'] } })
})

test('没有 AI 辅助权限仍能独立写作', async ({ page }) => {
    await setup(page, false)
    await visit(page, '/content/articles/write')
    await expect(page.getByRole('region', { name: '新建文章' })).toBeVisible()
    await expect(page.getByText('AI 写作辅助', { exact: true })).toHaveCount(0)
})
