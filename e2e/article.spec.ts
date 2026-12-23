import { expect, test, type Locator, type Page } from '@playwright/test'
import { createServer, type ViteDevServer } from 'vite'
import type { ArticleDetail, ArticleEventAction, ArticleFields } from '../src/api/article'
import type { TaxonomyEntry } from '../src/api/taxonomy'
import { ArticleOperation, ArticleScope, ArticleState } from '../src/constants/businessEnums'

let server: ViteDevServer
let origin: string
const editorType = { markdown: 1, rich: 2 } as const
const imageFile = {
    id: 11,
    uuid: 'dad14f94-1046-4347-8e75-2423bdd7df0c',
    origin_name: '流程示意.png',
    mime_type: 'image/png',
    size: 68,
    file_type: 1,
    is_public: 0,
}
test.beforeAll(async () => {
    server = await createServer({
        server: { host: '127.0.0.1', port: 0, open: false },
        define: { 'import.meta.env.VITE_ENABLE_MOCK': JSON.stringify('false'), 'import.meta.env.VITE_ENABLE_MOCK_FALLBACK': JSON.stringify('false') },
    })
    await server.listen()
    origin = server.resolvedUrls!.local[0]
})
test.afterAll(async () => {
    await server?.close()
})

interface ArticleFixtureAccess {
    edit: boolean
    taxonomy?: boolean
    articleTags?: boolean
    files?: boolean
    uploadFiles?: boolean
    readOnlyMenu?: boolean
    approved?: boolean
    initialStatus?: ArticleDetail['status']
    initialActions?: ArticleDetail['allowed_actions']
    publicationPermissions?: ('submit' | 'publishImmediately')[]
    failFirstTransition?: 'submit' | 'publish-immediately'
    temporarilyUnavailable?: boolean
    readerDepartment?: number
    unboundDraft?: boolean
}

async function start(page: Page, access: ArticleFixtureAccess) {
    const publicationPermissions = access.publicationPermissions ?? ['submit', 'publishImmediately']
    const ops = ['list', 'create', 'update', 'approve', 'reject', 'publish', 'publishPublic', 'unpublish', ...publicationPermissions]
    const allowedOps = access.readOnlyMenu ? ['list'] : ops
    const buttons = allowedOps.map((c, i) => ({ id: 100 + i, pid: 2, type: 3, code: 'article:' + c, title: c, is_show: 1 }))
    if (access.files) buttons.push({ id: 199, pid: 2, type: 3, code: 'file:list', title: '浏览文件', is_show: 1 })
    if (access.uploadFiles) buttons.push({ id: 197, pid: 2, type: 3, code: 'file:create', title: '上传文件', is_show: 1 })
    if (access.unboundDraft) buttons.push({ id: 198, pid: 2, type: 3, code: 'article:aiAssist', title: 'AI 写作辅助', is_show: 1 })
    const directoryButtons = ['list', 'create', 'update', 'delete']
    const categories = [
        { id: 21, name: '办事指南' },
        { id: 22, name: '采购手册' },
    ]
    const tags = [
        { id: 41, name: '财务' },
        { id: 42, name: '客户服务' },
    ]
    const sharedTags: TaxonomyEntry[] = [
        { id: 1, name: '已发布', business_type: 'article', status: 1, sort: 0, created_at: '2026-12-02', updated_at: '2026-12-02' },
        { id: 2, name: '潜在客户', business_type: 'sales', status: 1, sort: 0, created_at: '2026-12-02', updated_at: '2026-12-02' },
    ]
    const catalogs: Record<string, TaxonomyEntry[]> = { tag: sharedTags, 'article-tag': sharedTags, 'article-category': [] }
    const menus = [
        { id: 1, type: 2, name: 'Home', path: '', title: '首页', component_key: 'home:index', is_show: 1 },
        {
            id: 20,
            type: 1,
            name: 'Content',
            path: 'content',
            title: '内容管理',
            is_show: 1,
            children: [
                { id: 2, pid: 20, type: 2, name: 'Articles', path: 'articles', title: '文章管理', component_key: 'content:article', is_show: 1, children: buttons },
                ...(access.articleTags
                    ? [
                          {
                              id: 6,
                              pid: 20,
                              type: 2,
                              name: 'ArticleTags',
                              path: 'tags',
                              title: '文章标签',
                              component_key: 'content:articleTags',
                              is_show: 1,
                              children: directoryButtons.map((key, i) => ({ id: 220 + i, pid: 6, type: 3, code: 'articleTag:' + key, title: key, is_show: 1 })),
                          },
                      ]
                    : []),
                ...(access.taxonomy
                    ? [
                          {
                              id: 4,
                              pid: 20,
                              type: 2,
                              name: 'Category',
                              path: 'categories',
                              title: '文章类目',
                              component_key: 'content:category',
                              is_show: 1,
                              children: directoryButtons.map((key, i) => ({ id: 200 + i, pid: 4, type: 3, code: 'articleCategory:' + key, title: key, is_show: 1 })),
                          },
                      ]
                    : []),
                { id: 3, pid: 20, type: 2, name: 'Reader', path: 'reader', title: '文章中心', component_key: 'content:reader', is_show: 1 },
            ],
        },
        ...(access.taxonomy
            ? [
                  {
                      id: 30,
                      type: 1,
                      name: 'System',
                      path: 'system',
                      title: '系统管理',
                      is_show: 1,
                      children: [
                          {
                              id: 5,
                              pid: 30,
                              type: 2,
                              name: 'Tag',
                              path: 'tags',
                              title: '公共标签',
                              component_key: 'system:tag',
                              is_show: 1,
                              children: directoryButtons.map((key, i) => ({ id: 210 + i, pid: 5, type: 3, code: 'tag:' + key, title: key, is_show: 1 })),
                          },
                      ],
                  },
              ]
            : []),
    ]
    let row: ArticleDetail = {
        id: 9,
        version: 3,
        dept_id: access.unboundDraft ? 0 : 31,
        dept_name: access.unboundDraft ? '' : '运营部',
        title: '线上流程',
        summary: '发布给所有读者',
        category: '流程',
        category_id: 21,
        editor_type: editorType.markdown,
        tags: [
            { id: 41, name: '资金' },
            { id: 77, name: '仅旧版本' },
        ],
        content: '**原始正文**',
        status: access.initialStatus ?? (access.approved ? ArticleState.approved : ArticleState.published),
        visibility: access.unboundDraft ? ArticleScope.selected : ArticleScope.public,
        current_revision_id: 16,
        published_revision_id: 16,
        updated_at: '2026-12-02',
        reader_dept_ids: [],
        attachments: [],
        allowed_actions: access.initialActions ?? (access.approved ? [ArticleOperation['publish-public']] : [ArticleOperation.update, ArticleOperation.unpublish]),
        history: [{ id: 11, revision_id: 16, action: 7, actor_id: 25, actor_name: '发布员', reason: '', created_at: '2026-12-02' }],
    }
    const snapshot = (article: ArticleDetail) => ({
        id: article.id,
        title: article.title,
        summary: article.summary,
        category: article.category,
        category_id: article.category_id,
        tags: article.tags,
        content: article.content,
        attachments: article.attachments,
        published_at: '2026-12-02',
        visibility: article.visibility,
        dept_id: article.dept_id,
        reader_dept_ids: article.reader_dept_ids,
    })
    let published: ReturnType<typeof snapshot> | undefined = snapshot(row)
    const visiblePublication = () => {
        const department = access.readerDepartment ?? 31
        if (!published || published.visibility === ArticleScope.public) return published
        if (published.visibility === ArticleScope.department) return department === published.dept_id ? published : undefined
        return published.reader_dept_ids.includes(department) ? published : undefined
    }
    const immediateAction = publicationPermissions.includes('publishImmediately') ? [ArticleOperation['publish-immediately']] : []
    const draftActions = [ArticleOperation.update, ...(publicationPermissions.includes('submit') ? [ArticleOperation.submit] : []), ...immediateAction]
    const transitions: Record<string, { before: ArticleDetail['status'][]; status: ArticleDetail['status']; action: ArticleEventAction; allowed_actions: ArticleDetail['allowed_actions'] }> = {
        submit: { before: [ArticleState.draft], status: ArticleState.pending, action: ArticleOperation.submit, allowed_actions: [ArticleOperation.approve, ArticleOperation.reject, ...immediateAction] },
        reject: { before: [ArticleState.pending], status: ArticleState.rejected, action: ArticleOperation.reject, allowed_actions: [ArticleOperation.update] },
        approve: { before: [ArticleState.pending], status: ArticleState.published, action: ArticleOperation.approve, allowed_actions: [ArticleOperation.update] },
        publish: { before: [ArticleState.approved], status: ArticleState.published, action: ArticleOperation.publish, allowed_actions: [ArticleOperation.update] },
        'publish-public': { before: [ArticleState.approved], status: ArticleState.published, action: ArticleOperation['publish-public'], allowed_actions: [ArticleOperation.update] },
        unpublish: { before: [ArticleState.published], status: ArticleState.offline, action: ArticleOperation.unpublish, allowed_actions: [ArticleOperation.update] },
        'publish-immediately': { before: [ArticleState.draft, ArticleState.pending], status: ArticleState.published, action: ArticleOperation['publish-immediately'], allowed_actions: [ArticleOperation.update] },
    }
    const writes: { action: string; body: Partial<ArticleFields> & { version?: number; dept_id?: number } }[] = []
    await page.routeWebSocket(/\/v1\/common\/ws\?/, () => undefined)
    await page.route('**/admin/**', async (route) => {
        const req = route.request(),
            url = new URL(req.url()),
            path = url.pathname.replace(/^.*\/v1\//, '')
        const ok = (data: unknown) => route.fulfill({ json: { code: 0, msg: 'OK', data } })
        const list = (data: unknown[]) => ok({ data, total: data.length, current_page: 1, per_page: 15, last_page: 1 })
        if (path === 'login-captcha') return ok({ id: 'image', b64s: 'data:image/gif;base64,R0lGODlhAQABAAAAACw=', answer: '1234' })
        if (path === 'login' || path === 'auth/refresh') return ok({ access_token: 'article-token', token_type: 'Bearer', expires_at: Math.floor(Date.now() / 1000) + 3600 })
        if (path === 'admin-user/get') return ok({ id: 25, username: 'operator', nickname: '编辑', is_super_admin: 0 })
        if (path === 'admin-user/user-menu-info') return ok({ result: menus })
        if (path === 'common/ws-ticket') return ok({ ticket: 'notification' })
        if (path === 'article/department-options')
            return ok({
                owner_departments: [{ id: 31, name: '运营部' }],
                reader_departments: [
                    { id: 31, name: '运营部' },
                    { id: 42, name: '财务部' },
                ],
            })
        if (path === 'article/taxonomy-options') return ok({ categories, tags })
        if (path === 'system/file/folder/tree') return ok({ result: [] })
        if (path === 'system/file/list') return list(access.files ? [imageFile] : [])
        if (path === 'system/file/upload/options') return ok({ active_driver: 'local' })
        if (path === 'system/file/upload/local' && req.method() === 'POST') return ok(imageFile)
        if (path === 'article/upload' && req.method() === 'POST') return ok({ ...imageFile, name: imageFile.origin_name })
        if (path === 'file/' + imageFile.uuid || (path === 'article/attachment' && url.searchParams.get('uuid') === imageFile.uuid)) {
            return route.fulfill({
                contentType: 'image/png',
                body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jzkoAAAAASUVORK5CYII=', 'base64'),
            })
        }
        const [domain, op] = path.split('/')
        if (domain in catalogs) {
            if (!(domain === 'article-tag' ? access.articleTags : access.taxonomy)) return route.fulfill({ status: 403, json: { code: 403, msg: '无目录管理权限', data: {} } })
            const entries = catalogs[domain]
            if (domain === 'tag' && op === 'business-types') return ok({ types: [...new Set(['article', ...entries.map((entry) => entry.business_type)])] })
            if (op === 'list') {
                const type = domain === 'article-tag' ? 'article' : url.searchParams.get('business_type')
                return list(entries.filter((item) => !type || item.business_type === type))
            }
            const payload = req.postDataJSON()
            if (op === 'create') entries.push({ id: entries.length + 1, created_at: '2026-12-02', updated_at: '2026-12-02', ...payload, business_type: domain === 'article-tag' ? 'article' : payload.business_type })
            if (op === 'update')
                Object.assign(
                    entries.find((item) => item.id === payload.id)!,
                    payload
                )
            if (op === 'delete')
                entries.splice(
                    entries.findIndex((item) => item.id === payload.id),
                    1
                )
            return ok({})
        }
        if (path === 'article/list') return list(access.edit ? [row] : [])
        if (access.temporarilyUnavailable && (path === 'article/detail' || path === 'article/update')) {
            return route.fulfill({ status: 503, json: { code: 503, msg: '服务暂未就绪', data: {} } })
        }
        if (path === 'article/detail') return access.edit ? ok(row) : route.fulfill({ status: 403, json: { code: 403, msg: '授权已收回', data: {} } })
        if (path.startsWith('article-center/')) {
            const article = visiblePublication()
            if (path === 'article-center/list') return list(article ? [article] : [])
            if (path === 'article-center/detail') return article ? ok(article) : route.fulfill({ status: 404, json: { code: 404, msg: '文章不存在', data: {} } })
        }
        if (path.startsWith('article/') && req.method() === 'POST') {
            const body = req.postDataJSON()
            writes.push({ action: path, body })
            if (!access.edit) return route.fulfill({ status: 403, json: { code: 403, msg: '授权已收回', data: {} } })
            if (op === 'ai-assist') return ok({ text: '写作建议', tags: [] })
            if ((op === 'submit' && !allowedOps.includes('submit')) || (op === 'publish-immediately' && !allowedOps.includes('publishImmediately'))) {
                return route.fulfill({ status: 403, json: { code: 403, msg: '无权执行该文章操作', data: {} } })
            }
            if (op === access.failFirstTransition) {
                access.failFirstTransition = undefined
                return route.fulfill({ status: 503, json: { code: 503, msg: '服务暂未就绪', data: {} } })
            }
            const change = transitions[op]
            if (change) {
                if (body.version !== row.version || !change.before.includes(row.status)) {
                    return route.fulfill({ status: 409, json: { code: 409, msg: '工作稿状态或版本不匹配', data: {} } })
                }
                const event = { id: row.history.length + 12, revision_id: row.current_revision_id, action: change.action, actor_id: 25, actor_name: '审核员', reason: body.reason ?? '', created_at: '2026-12-02' }
                const events =
                    change.action === ArticleOperation['publish-immediately']
                        ? [
                              { ...event, id: event.id + 1 },
                              { ...event, action: ArticleOperation.approve },
                          ]
                        : [event]
                row = {
                    ...row,
                    status: change.status,
                    version: row.version + 1,
                    allowed_actions: [...change.allowed_actions],
                    history: [...events, ...row.history],
                }
                if (change.status === ArticleState.published) {
                    row.published_revision_id = row.current_revision_id
                    published = snapshot(row)
                } else if (change.status === ArticleState.offline) {
                    row.published_revision_id = 0
                    published = undefined
                }
                if (published) row.allowed_actions.push(ArticleOperation.unpublish)
                return ok({ id: row.id, version: row.version, editor_type: row.editor_type })
            }
            const selectedTags = body.tag_ids ? row.tags.concat(tags).filter((entry, index, all) => body.tag_ids.includes(entry.id) && all.findIndex((tag) => tag.id === entry.id) === index) : [...row.tags]
            for (const name of (body.tag_names ?? []) as string[]) {
                let entry = tags.find((tag) => tag.name === name)
                if (!entry) {
                    entry = { id: 1000 + tags.length, name }
                    tags.push(entry)
                }
                if (!selectedTags.some((tag) => tag.id === entry.id)) selectedTags.push(entry)
            }
            row = {
                ...row,
                ...body,
                editor_type: body.editor_type ?? (path === 'article/create' ? editorType.markdown : row.editor_type),
                tags: selectedTags,
                attachments: body.attachment_uuids?.includes(imageFile.uuid) ? [{ ...imageFile, name: imageFile.origin_name }] : [],
                current_revision_id: row.current_revision_id + 1,
                version: row.version + 1,
                allowed_actions: draftActions,
                status: 1,
            }
            return ok({ id: row.id, version: row.version, editor_type: row.editor_type })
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
async function go(page: Page, path: string) {
    await page.evaluate(async (target) => {
        const routerPath = '/src/router/index.ts'
        const { default: router } = await import(routerPath)
        await router.push(target)
    }, path)
}
function markdownSource(editor: Locator) {
    return editor.locator('textarea').and(editor.getByRole('textbox', { name: /正文|Markdown/ }))
}

async function showMarkdownSource(editor: Locator) {
    const source = markdownSource(editor)
    if (!(await source.isVisible())) await editor.getByRole('button', { name: '查看源码', exact: true }).click()
    await expect(source).toBeVisible()
    return source
}

async function openSettings(editor: Locator, page: Page, action: '保存草稿' | '提交审核' | '立即发布' = '保存草稿') {
    await editor.getByRole('button', { name: action, exact: true }).click()
    const dialog = page.getByRole('dialog', { name: action === '保存草稿' ? '文章设置' : '发布设置', exact: true })
    await expect(dialog).toBeVisible()
    return dialog
}

async function switchEditor(editor: Locator, page: Page, mode: 'Markdown' | '富文本', confirm = true) {
    await editor.getByText(mode, { exact: true }).click()
    const dialog = page.getByRole('dialog', { name: '切换编辑器', exact: true })
    await expect(dialog.getByText(/格式的显示和编辑方式可能变化/)).toBeVisible()
    await dialog.getByRole('button', { name: confirm ? '确认切换' : '取消', exact: true }).click()
    await expect(dialog).toBeHidden()
}

test('草稿默认公开，可为指定部门改稿；阅读页另取发布版本', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 1000 })
    const writes = await start(page, { edit: true })
    await go(page, '/content/articles')
    await page.getByRole('row').filter({ hasText: '线上流程' }).getByRole('button', { name: '编辑' }).click()
    let editor = page.getByRole('region', { name: '编辑工作稿' })
    await expect(page).toHaveURL(/\/content\/articles\/write\/9$/)
    await page.reload()
    await expect(editor.getByLabel('文章标题')).toHaveValue('线上流程')
    await expect(editor.getByRole('radio', { name: 'Markdown', exact: true })).toBeChecked()
    const visualBody = editor.getByRole('textbox', { name: '正文', exact: true })
    await expect(visualBody.locator('strong')).toHaveText('原始正文')
    await editor.getByLabel('文章标题').fill('待发布第二版')
    const source = await showMarkdownSource(editor)
    await source.fill('保留这段文字')
    await source.selectText()
    await editor.getByRole('button', { name: '分割线', exact: true }).click()
    await expect(source).toHaveValue('保留这段文字\n\n---\n\n')
    await source.fill('## 第二版标题')
    await expect(editor.getByRole('button', { name: '查看源码', exact: true })).toHaveAttribute('aria-pressed', 'true')
    const sourceRegion = editor.getByRole('region', { name: 'Markdown 源码' })
    const rendered = editor.getByRole('region', { name: '实时预览', exact: true })
    await expect(rendered).toBeHidden()
    const compare = editor.getByRole('button', { name: '对照', exact: true })
    await compare.click()
    await expect(compare).toHaveAttribute('aria-pressed', 'true')
    await expect(source).toHaveValue('## 第二版标题')
    await expect(rendered.getByRole('heading', { name: '第二版标题' })).toBeVisible()
    await expect
        .poll(async () => {
            const left = await sourceRegion.boundingBox()
            const right = await rendered.boundingBox()
            return !!left && !!right && left.x + left.width <= right.x + 1
        })
        .toBe(true)
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-markdown-compare.png'), animations: 'disabled' })
    await page.setViewportSize({ width: 390, height: 844 })
    await expect
        .poll(async () => {
            const top = await sourceRegion.boundingBox()
            const bottom = await rendered.boundingBox()
            return !!top && !!bottom && top.y + top.height <= bottom.y + 1
        })
        .toBe(true)
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await page.setViewportSize({ width: 1536, height: 1000 })
    const preview = editor.getByRole('button', { name: '阅读预览', exact: true })
    await preview.click()
    await expect(preview).toHaveAttribute('aria-pressed', 'true')
    await expect(source).toBeHidden()
    await expect(rendered).toBeHidden()
    await expect(editor.getByRole('heading', { name: '第二版标题' })).toBeVisible()
    const settings = await openSettings(editor, page)
    await settings.getByText('指定部门', { exact: true }).click()
    await settings.locator('.el-form-item').filter({ hasText: '可阅读部门' }).locator('.el-select__wrapper').click()
    await page.getByRole('option', { name: '财务部' }).click()
    await page.keyboard.press('Escape')
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    expect(writes.at(-1)).toMatchObject({ action: 'article/update', body: { version: 3, visibility: 3, reader_dept_ids: [42] } })
    expect(writes.at(-1)?.body).not.toHaveProperty('editor_type')
    await go(page, '/content/reader')
    await page.setViewportSize({ width: 420, height: 900 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByRole('button', { name: '线上流程' }).click()
    const reader = page.getByRole('dialog', { name: '文章中心' })
    await expect(reader.getByText('原始正文')).toBeVisible()
    await expect
        .poll(async () => {
            const box = await reader.boundingBox()
            return box ? box.x >= -1 && box.x + box.width <= 421 : false
        })
        .toBe(true)
    await reader.screenshot({ path: test.info().outputPath('reader-narrow.png'), animations: 'disabled' })
    await expect(reader.getByText('第二版标题')).toHaveCount(0)
    await reader.getByRole('button', { name: '关闭', exact: true }).click()
    await page.setViewportSize({ width: 1280, height: 900 })
    await go(page, '/content/articles')
    await page.getByRole('button', { name: '新建文章' }).click()
    editor = page.getByRole('region', { name: '新建文章' })
    await expect(page).toHaveURL(/\/content\/articles\/write$/)
    const newSource = await showMarkdownSource(editor)
    await expect(editor.getByLabel('类目')).toHaveCount(0)
    const emptySettings = await openSettings(editor, page)
    await emptySettings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(emptySettings).toBeHidden()
    await expect(page.getByText('请填写文章标题', { exact: true })).toBeVisible()
    await expect(editor.getByLabel('文章标题')).toBeFocused()
    await editor.getByLabel('文章标题').fill('新稿')
    await newSource.fill('默认阅读范围')
    const newSettings = await openSettings(editor, page)
    await expect(newSettings.getByRole('radio', { name: '公开', exact: true })).toBeChecked()
    await newSettings.getByRole('button', { name: '继续写作' }).click()
    await expect(newSource).toHaveValue('默认阅读范围')
    expect(writes).toHaveLength(1)
})
test('按数字状态筛选并显示数字流转记录，下架仍调用原操作路由', async ({ page }) => {
    const writes = await start(page, { edit: true })
    await go(page, '/content/articles')
    const row = page.getByRole('row').filter({ hasText: '线上流程' })
    await expect(row).toContainText('已发布')
    const status = page.locator('.el-form-item').filter({ hasText: '工作稿状态' }).locator('.el-select__wrapper')
    if (!(await status.isVisible())) await page.getByText('展开', { exact: true }).click()
    await status.click()
    await page.getByRole('option', { name: '已发布', exact: true }).click()
    const filtered = page.waitForRequest((req) => new URL(req.url()).pathname.endsWith('/article/list') && new URL(req.url()).searchParams.get('status') === '4')
    await page.getByRole('button', { name: '查询', exact: true }).click()
    await filtered
    await row.getByRole('button', { name: '详情' }).click()
    const review = page.getByRole('dialog', { name: '文章详情' })
    await review.getByRole('tab', { name: '流转与版本' }).click()
    await expect(review.getByText('公开发布', { exact: true })).toBeVisible()
    await review.getByRole('button', { name: '下架', exact: true }).click()
    await page
        .locator('.el-message-box')
        .getByRole('button', { name: /确定|确认|OK/ })
        .click()
    await expect.poll(() => writes.at(-1)).toMatchObject({ action: 'article/unpublish', body: { id: 9, version: 3 } })
})
test('发布前核对已审核版本的设置，取消不发布，确认后才发送版本号', async ({ page }) => {
    const writes = await start(page, { edit: true, approved: true })
    await go(page, '/content/articles')
    await page.getByRole('row').filter({ hasText: '线上流程' }).getByRole('button', { name: '详情' }).click()
    const review = page.getByRole('dialog', { name: '文章详情' })
    const publish = review.getByRole('button', { name: '公开发布', exact: true })
    await publish.click()
    const dialog = page.getByRole('dialog', { name: '确认发布文章' })
    await expect(dialog.getByRole('heading', { name: '线上流程' })).toBeVisible()
    await expect(dialog.getByText('运营部', { exact: true })).toBeVisible()
    await expect(dialog.getByText('资金', { exact: true })).toBeVisible()
    await expect(dialog.getByText('公开', { exact: true })).toBeVisible()
    await expect(dialog.getByRole('textbox')).toHaveCount(0)
    await dialog.getByRole('button', { name: '取消' }).click()
    await expect(dialog).toBeHidden()
    expect(writes).toHaveLength(0)
    await publish.click()
    await dialog.getByRole('button', { name: '确认发布', exact: true }).click()
    await expect.poll(() => writes).toEqual([{ action: 'article/publish-public', body: { id: 9, version: 3 } }])
})

test('仅授提审权限时新稿可进入审核，失败重试复用已保存的稿件', async ({ page }) => {
    const writes = await start(page, { edit: true, publicationPermissions: ['submit'], failFirstTransition: 'submit' })
    await go(page, '/content/articles/write')
    const editor = page.getByRole('region', { name: '新建文章' })
    await editor.getByLabel('文章标题').fill('新稿提审')
    const source = await showMarkdownSource(editor)
    await source.fill('## 采购说明\n\n请提交 **凭证**。')
    await switchEditor(editor, page, '富文本')
    const dialog = await openSettings(editor, page, '提交审核')
    await expect(editor.getByRole('button', { name: '立即发布', exact: true })).toHaveCount(0)
    await expect(dialog.getByText('提交后进入审核，审核通过后按所选阅读范围可见。')).toBeVisible()
    await dialog.getByRole('button', { name: '从正文提取', exact: true }).click()
    const summary = dialog.getByRole('textbox', { name: '摘要', exact: true })
    await expect(summary).toHaveValue('采购说明 请提交 凭证。')
    await summary.fill('手写摘要')
    await expect(dialog.getByRole('button', { name: '从正文提取', exact: true })).toBeHidden()
    expect(writes).toHaveLength(0)
    await dialog.getByRole('button', { name: '确认提交审核', exact: true }).click()
    await expect.poll(() => writes.map((write) => write.action)).toEqual(['article/create', 'article/submit'])
    expect(writes[0].body).toMatchObject({ summary: '手写摘要', editor_type: editorType.rich })
    expect(writes[1].body).toMatchObject({ id: 9, version: 4 })
    const current = page.getByRole('region', { name: '编辑工作稿' })
    await expect(current.getByRole('radio', { name: '富文本', exact: true })).toBeChecked()
    if (await dialog.isVisible()) await dialog.getByRole('button', { name: '继续写作' }).click()
    await expect(current.getByRole('textbox', { name: '正文', exact: true }).locator('strong')).toHaveText('凭证')
    await openSettings(current, page, '提交审核')
    await dialog.getByRole('button', { name: '确认提交审核', exact: true }).click()
    await expect(page).toHaveURL(/\/content\/articles$/)
    expect(writes.filter((entry) => entry.action === 'article/create')).toHaveLength(1)
    expect(writes.filter((entry) => entry.action === 'article/submit')).toHaveLength(2)
    expect(writes.some((entry) => entry.action.includes('publish'))).toBe(false)
})

test('仅授立即发布权限时新稿可直接发布，失败重试使用同一版本', async ({ page }) => {
    const writes = await start(page, { edit: true, publicationPermissions: ['publishImmediately'], failFirstTransition: 'publish-immediately' })
    await go(page, '/content/articles/write')
    const editor = page.getByRole('region', { name: '新建文章' })
    await editor.getByLabel('文章标题').fill('立即发布的新稿')
    await (await showMarkdownSource(editor)).fill('无需另行提交审核的正文')
    const dialog = await openSettings(editor, page, '立即发布')
    await expect(editor.getByRole('button', { name: '提交审核', exact: true })).toHaveCount(0)
    await expect(dialog.getByText('确认后立即按所选阅读范围发布，并记录审核通过。')).toBeVisible()
    const confirm = dialog.getByRole('button', { name: '确认立即发布', exact: true })
    await confirm.click()
    await expect(dialog.getByText('草稿已保存，立即发布失败。可以重试或继续写作。')).toBeVisible()
    expect(writes.map((write) => write.action)).toEqual(['article/create', 'article/publish-immediately'])
    await confirm.click()
    await expect(page).toHaveURL(/\/content\/articles$/)
    expect(writes.map((write) => write.action)).toEqual(['article/create', 'article/publish-immediately', 'article/publish-immediately'])
    expect(writes[2].body).toEqual(writes[1].body)
    await expect(page.getByRole('row').filter({ hasText: '立即发布的新稿' })).toContainText('已发布')
})

test('已保存稿件按服务端动作显示按钮，待审稿可立即发布并显示历史', async ({ page }) => {
    const writes = await start(page, { edit: true, initialStatus: ArticleState.pending, initialActions: [ArticleOperation['publish-immediately']] })
    await go(page, '/content/articles')
    const row = page.getByRole('row').filter({ hasText: '线上流程' })
    await row.getByRole('button', { name: '详情' }).click()
    const review = page.getByRole('dialog', { name: '文章详情', exact: true })
    const publish = review.getByRole('button', { name: '立即发布', exact: true })
    await expect(publish).toBeVisible()
    await expect(review.getByRole('button', { name: '提交审核', exact: true })).toHaveCount(0)
    await expect(review.getByRole('button', { name: '通过并发布', exact: true })).toHaveCount(0)
    await publish.click()
    const confirm = page.getByRole('dialog', { name: '确认立即发布文章', exact: true })
    await expect(confirm.getByRole('heading', { name: '线上流程' })).toBeVisible()
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    await expect(confirm).toBeHidden()
    expect(writes).toHaveLength(0)
    await publish.click()
    await confirm.getByRole('button', { name: '确认立即发布', exact: true }).click()
    await expect(row).toContainText('已发布')
    expect(writes).toEqual([{ action: 'article/publish-immediately', body: { id: 9, version: 3 } }])
    await review.getByRole('tab', { name: '流转与版本' }).click()
    await expect(review.getByText('立即发布', { exact: true })).toBeVisible()
    await expect(review.getByText('审核通过', { exact: true })).toBeVisible()
})

test('退回后重发，审核通过前旧发布版可读，通过后按新阅读范围可见', async ({ page }) => {
    const access = { edit: true, readerDepartment: 42 }
    const writes = await start(page, access)
    const articleRow = page.getByRole('row').filter({ hasText: '第 2 版' })
    const review = page.getByRole('dialog', { name: '文章详情' })

    async function expectOldPublication() {
        await go(page, '/content/reader')
        await expect(page.getByRole('button', { name: '第 2 版', exact: true })).toHaveCount(0)
        await page.getByRole('button', { name: '线上流程', exact: true }).click()
        const reader = page.getByRole('dialog', { name: '文章中心' })
        await expect(reader.getByText('原始正文')).toBeVisible()
        await reader.getByRole('button', { name: '关闭', exact: true }).click()
        await go(page, '/content/articles')
    }

    await go(page, '/content/articles')
    await page.getByRole('row').filter({ hasText: '线上流程' }).getByRole('button', { name: '编辑', exact: true }).click()
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    await expect(editor.getByText('新版发布前，读者继续看到当前发布版。')).toBeVisible()
    await editor.getByLabel('文章标题').fill('第 2 版')
    const source = await showMarkdownSource(editor)
    await source.fill('待审核的第 2 版')
    const setting = await openSettings(editor, page, '提交审核')
    await setting.getByText('指定部门', { exact: true }).click()
    await setting.locator('.el-form-item').filter({ hasText: '可阅读部门' }).locator('.el-select__wrapper').click()
    await page.getByRole('option', { name: '财务部' }).click()
    await page.keyboard.press('Escape')
    await setting.getByRole('button', { name: '确认提交审核', exact: true }).click()
    await expect(articleRow).toContainText('待审核')
    await expectOldPublication()

    await articleRow.getByRole('button', { name: '详情' }).click()
    await review.getByRole('button', { name: '退回修改' }).click()
    const reason = page.locator('.el-message-box')
    await reason.getByRole('textbox').fill('请补充费用单据')
    await reason.getByRole('button', { name: /确定|确认|OK/ }).click()
    await expect(articleRow).toContainText('已退回')
    await review.getByRole('button', { name: '关闭', exact: true }).last().click()
    await expectOldPublication()

    await articleRow.getByRole('button', { name: '编辑', exact: true }).click()
    await expect(editor.getByText('请补充费用单据')).toBeVisible()
    await showMarkdownSource(editor)
    await source.fill('已补充费用单据')
    const revisedSetting = await openSettings(editor, page, '提交审核')
    await expect(revisedSetting.getByText('财务部', { exact: true })).toBeVisible()
    await revisedSetting.getByRole('button', { name: '确认提交审核', exact: true }).click()
    await expect(articleRow).toContainText('待审核')
    await expectOldPublication()

    await articleRow.getByRole('button', { name: '详情' }).click()
    await review.getByRole('button', { name: '通过并发布', exact: true }).click()
    const approval = page.getByRole('dialog', { name: '确认通过并发布', exact: true })
    await expect(approval.getByText('可阅读部门 · 财务部')).toBeVisible()
    await approval.getByRole('button', { name: '通过并发布', exact: true }).click()
    await expect(articleRow).toContainText('已发布')
    await review.getByRole('button', { name: '关闭', exact: true }).last().click()
    await go(page, '/content/reader')
    await page.getByRole('button', { name: '第 2 版', exact: true }).click()
    const reader = page.getByRole('dialog', { name: '文章中心' })
    await expect(reader.getByText('已补充费用单据')).toBeVisible()
    await expect(reader.getByText('原始正文')).toHaveCount(0)
    await reader.getByRole('button', { name: '关闭', exact: true }).click()
    access.readerDepartment = 31
    await go(page, '/content/articles')
    await go(page, '/content/reader')
    await expect(page.getByText('暂无可阅读文章')).toBeVisible()
    expect(writes.map((write) => write.action)).toEqual(['article/update', 'article/submit', 'article/reject', 'article/update', 'article/submit', 'article/approve'])
    expect(writes.map((write) => write.body.version)).toEqual([3, 4, 5, 6, 7, 8])
})

test('离岗时旧编辑页保存失败后收起工作稿', async ({ page }) => {
    const access = { edit: true }
    await start(page, access)
    await go(page, '/content/articles')
    await page.getByRole('row').filter({ hasText: '线上流程' }).getByRole('button', { name: '编辑' }).click()
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const source = await showMarkdownSource(editor)
    await source.fill('旧会话修改')
    const settings = await openSettings(editor, page)
    access.edit = false
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    await expect(page.getByRole('row').filter({ hasText: '线上流程' })).toHaveCount(0)
})

test('归属已解绑的旧稿仍可获取写作建议并保留原阅读范围保存', async ({ page }) => {
    const writes = await start(page, { edit: true, unboundDraft: true })
    await go(page, '/content/articles')
    const row = page.getByRole('row').filter({ hasText: '线上流程' })
    await expect(row.getByText('未绑定部门')).toBeVisible()
    await row.getByRole('button', { name: '编辑' }).click()
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    await editor.getByRole('button', { name: 'AI 写作辅助', exact: true }).click()
    const assist = editor.getByRole('region', { name: 'AI 写作辅助', exact: true })
    await assist.getByRole('button', { name: '生成建议' }).click()
    await expect(assist.getByText('写作建议', { exact: true })).toBeVisible()
    expect(writes.at(-1)).toMatchObject({ action: 'article/ai-assist', body: { id: 9, dept_id: 0 } })

    const settings = await openSettings(editor, page)
    await expect(settings.getByRole('textbox', { name: '归属部门' })).toHaveValue('未绑定部门')
    await expect(settings.getByText('原阅读范围内已无有效部门', { exact: false })).toBeVisible()
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    const saved = writes.at(-1)
    expect(saved).toMatchObject({ action: 'article/update', body: { version: 3, visibility: ArticleScope.selected } })
    expect(saved?.body).not.toHaveProperty('reader_dept_ids')
})

test('保存及复查暂时失败时保留草稿，离开前确认是否放弃', async ({ page }) => {
    const access: ArticleFixtureAccess = { edit: true }
    await start(page, access)
    await go(page, '/content/articles/write/9')
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const source = await showMarkdownSource(editor)
    const canUnload = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    expect(await canUnload()).toBe(true)
    await source.fill('服务暂时不可用时的未保存内容')
    expect(await canUnload()).toBe(false)
    const settings = await openSettings(editor, page)
    access.temporarilyUnavailable = true
    const recheck = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/article/detail') && response.status() === 503)
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await recheck
    await expect(settings.getByRole('button', { name: '确认保存草稿' })).toBeEnabled()
    await expect(editor).toBeVisible()
    await settings.getByRole('button', { name: '继续写作', exact: true }).click()

    const back = editor.getByRole('button', { name: '返回文章管理', exact: true })
    await back.click()
    const confirm = page.getByRole('dialog', { name: '放弃未保存的修改？' })
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    await expect(source).toHaveValue('服务暂时不可用时的未保存内容')
    await back.click()
    await confirm.getByRole('button', { name: '放弃修改', exact: true }).click()
    await expect(page).toHaveURL(/\/content\/articles$/)
    expect(await canUnload()).toBe(true)
})

test('未应用的 Markdown 段落也受离开和刷新保护', async ({ page }) => {
    await start(page, { edit: true })
    await go(page, '/content/articles/write/9')
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const canvas = editor.getByRole('textbox', { name: '正文', exact: true })
    const block = canvas.getByRole('textbox', { name: '编辑本段 Markdown', exact: true })
    const canUnload = () => page.evaluate(() => window.dispatchEvent(new Event('beforeunload', { cancelable: true })))
    await canvas.locator('[data-syntax="**"]').first().click()
    await expect(block).toHaveValue('**原始正文**')
    expect(await canUnload()).toBe(true)
    await block.fill('## 无法  转换')
    expect(await canUnload()).toBe(false)
    await editor.getByLabel('文章标题').click()
    await expect(block).toHaveAttribute('aria-invalid', 'true')
    await editor.getByRole('button', { name: '返回文章管理', exact: true }).click()
    const confirm = page.getByRole('dialog', { name: '放弃未保存的修改？' })
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    await expect(block).toHaveValue('## 无法  转换')
    await page.getByRole('button', { name: '刷新页面', exact: true }).click()
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    await block.press('Escape')
    await expect(block).toBeHidden()
    expect(await canUnload()).toBe(true)
})

test('顶栏刷新写作页时先确认是否放弃未保存的内容', async ({ page }) => {
    await start(page, { edit: true })
    await go(page, '/content/articles/write/9')
    const title = page.getByRole('region', { name: '编辑工作稿' }).getByLabel('文章标题')
    await expect(title).toHaveValue('线上流程')
    await title.fill('仍未保存的标题')
    const refresh = page.getByRole('button', { name: '刷新页面', exact: true })
    const confirm = page.getByRole('dialog', { name: '放弃未保存的修改？' })

    await refresh.click()
    await confirm.getByRole('button', { name: '取消', exact: true }).click()
    await expect(title).toHaveValue('仍未保存的标题')

    await refresh.click()
    await confirm.getByRole('button', { name: '放弃修改', exact: true }).click()
    await expect(title).toHaveValue('线上流程')
    await expect(page).toHaveURL(/\/content\/articles\/write\/9$/)
})

test('只有文章列表权限的用户不能通过写作页地址打开稿件', async ({ page }) => {
    const writes = await start(page, { edit: true, readOnlyMenu: true })
    const requests: string[] = []
    page.on('request', (request) => {
        if (new URL(request.url()).pathname.endsWith('/article/detail')) requests.push(request.url())
    })
    await go(page, '/content/articles')
    await expect(page.getByRole('row').filter({ hasText: '线上流程' })).toBeVisible()
    await expect(page.getByRole('button', { name: '新建文章' })).toHaveCount(0)
    for (const path of ['/content/articles/write', '/content/articles/write/9']) {
        await go(page, path)
        await expect(page.getByRole('row').filter({ hasText: '线上流程' })).toBeVisible()
        await expect(page.getByRole('button', { name: '保存草稿' })).toHaveCount(0)
    }
    expect(requests).toHaveLength(0)
    expect(writes).toHaveLength(0)
})

test('使用文章权限选择多个标签，保留停用项，发布版显示原名称', async ({ page }) => {
    const writes = await start(page, { edit: true })
    await go(page, '/content/articles')
    const searchForm = page.locator('.xl-search-form')
    await searchForm.locator('.el-form-item').filter({ hasText: '标签' }).locator('.el-select__wrapper').click()
    await page.getByRole('option', { name: '客户服务' }).click()
    const searchRequest = (tag: string | null) => page.waitForRequest((req) => req.url().includes('article/list') && new URL(req.url()).searchParams.get('tag_id') === tag)
    await Promise.all([searchRequest('42'), searchForm.getByRole('button', { name: '查询' }).click()])
    await Promise.all([searchRequest(null), searchForm.getByRole('button', { name: '重置' }).click()])
    await page.getByRole('row').filter({ hasText: '线上流程' }).getByRole('button', { name: '编辑' }).click()
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const settings = await openSettings(editor, page)
    const select = (label: string) =>
        settings
            .locator('.el-form-item')
            .filter({ has: page.locator('.el-form-item__label', { hasText: new RegExp('^' + label + '$') }) })
            .locator('.el-select__wrapper')
    await expect(select('标签')).toContainText('仅旧版本（已停用）')
    await select('类目').click()
    await page.getByRole('option', { name: '采购手册' }).click()
    await select('标签').click()
    await page.getByRole('option', { name: '客户服务' }).click()
    await page.keyboard.press('Escape')
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    expect(writes.at(-1)?.body).toMatchObject({ category_id: 22, tag_ids: [41, 77, 42] })
    expect(writes.at(-1)?.body).not.toHaveProperty('category')
    await go(page, '/content/reader')
    await expect(page.getByRole('button', { name: '资金', exact: true })).toBeVisible()
    const filtered = page.waitForRequest((req) => req.url().includes('article-center/list') && new URL(req.url()).searchParams.get('tag_id') === '41')
    await page.getByRole('button', { name: '资金', exact: true }).click()
    await filtered
    await page.getByRole('button', { name: '线上流程' }).click()
    const detail = page.getByRole('dialog', { name: '文章中心' })
    await expect(detail.getByText('资金', { exact: true })).toBeVisible()
    await expect(detail.getByText('客户服务', { exact: true })).toHaveCount(0)
})

test('仅有文件浏览权限时隐藏图片上传和拖放入口', async ({ page }) => {
    await start(page, { edit: true, files: true })
    await go(page, '/content/articles/write/9')
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    await showMarkdownSource(editor)
    await editor.getByRole('button', { name: '插入图片', exact: true }).click()
    const picker = page.getByRole('dialog', { name: '选择文件' })
    await expect(picker).toBeVisible()
    await expect(picker.getByRole('button', { name: '上传图片' })).toHaveCount(0)
    await expect(picker.locator('.file-picker-dropzone')).toHaveCount(0)
})

test('正文图片上传后取消不插入，确认只插入一次', async ({ page }) => {
    await start(page, { edit: true, files: true, uploadFiles: true })
    await go(page, '/content/articles/write/9')
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const source = await showMarkdownSource(editor)
    await source.fill('原始正文')
    const picker = page.getByRole('dialog', { name: '选择文件' })
    const release = Promise.withResolvers<void>()
    const started = Promise.withResolvers<void>()
    await page.route('**/system/file/upload/local', async (route) => {
        started.resolve()
        await release.promise
        await route.fallback()
    }, { times: 1 })
    for (const action of ['取消', '确认']) {
        await editor.getByRole('button', { name: '插入图片', exact: true }).click()
        await expect(picker).toBeVisible()
        const chooser = page.waitForEvent('filechooser')
        await picker.getByRole('button', { name: '上传图片', exact: true }).click()
        const uploaded = page.waitForResponse((response) => new URL(response.url()).pathname.endsWith('/system/file/upload/local'))
        await (await chooser).setFiles({ name: imageFile.origin_name, mimeType: imageFile.mime_type, buffer: Buffer.alloc(imageFile.size) })
        if (action === '取消') {
            await started.promise
            try {
                await picker.getByRole('button', { name: '上传图片', exact: true }).click()
                await expect(page.getByText('当前上传尚未完成，请稍后再试')).toBeVisible()
                await expect(picker.getByRole('button', { name: '确认', exact: true })).toBeDisabled()
            } finally {
                release.resolve()
            }
        }
        await uploaded
        await expect(picker.getByRole('button', { name: '确认', exact: true })).toBeEnabled()
        await expect(source).toHaveValue('原始正文')
        await picker.getByRole('button', { name: action, exact: true }).click()
        await expect(picker).toBeHidden()
        if (action === '取消') await expect(source).toHaveValue('原始正文')
    }
    await expect.poll(async () => (await source.inputValue()).split('attachment:' + imageFile.uuid).length - 1).toBe(1)
})

test('Markdown 可视标记支持原地逐字删除，富文本使用独立的排版工具栏', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 1000 })
    const writes = await start(page, { edit: true, files: true })
    await go(page, '/content/articles/write/9')
    const editor = page.getByRole('region', { name: '编辑工作稿' })
    const source = await showMarkdownSource(editor)
    await source.fill('### **报销说明**\n\n> **请保留原件**\n\n---\n\n材料准备')
    await editor.getByRole('button', { name: '可视编辑', exact: true }).click()
    const canvas = editor.getByRole('textbox', { name: '正文', exact: true })
    const markdownTools = editor.getByRole('group', { name: 'Markdown 工具栏', exact: true })
    await expect(markdownTools.getByRole('button', { name: '编辑本段 Markdown' })).toHaveCount(0)
    await expect(markdownTools.getByRole('button', { name: '列表', exact: true })).toBeVisible()
    const markdownImage = markdownTools.getByRole('button', { name: '插入图片', exact: true })
    await expect(markdownImage).toBeInViewport()
    await expect(markdownTools.getByRole('button', { name: '清除格式', exact: true })).toHaveCount(0)
    const heading = canvas.getByRole('heading', { name: '报销说明', level: 3 })
    await expect(heading).toBeVisible()
    await expect(canvas.locator('blockquote strong')).toHaveText('请保留原件')
    await expect(canvas.locator('[data-syntax=">"]')).toBeVisible()
    await expect(canvas.locator('[data-syntax="**"]').first()).toBeVisible()
    await expect(canvas.locator('[data-syntax="---"]')).toBeVisible()
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-markdown-syntax.png'), animations: 'disabled' })

    await page.setViewportSize({ width: 390, height: 844 })
    await expect.poll(() => markdownTools.evaluate((toolbar) => toolbar.scrollWidth > toolbar.clientWidth)).toBe(true)
    const bold = markdownTools.getByRole('button', { name: '加粗', exact: true })
    await expect
        .poll(async () => {
            const first = await bold.boundingBox()
            const last = await markdownImage.boundingBox()
            return first && last ? Math.abs(first.y + first.height / 2 - last.y - last.height / 2) : Infinity
        })
        .toBeLessThan(2)
    await markdownImage.click()
    const filePicker = page.getByRole('dialog', { name: '选择文件', exact: true })
    await expect(filePicker).toBeVisible()
    await expect.poll(() => markdownTools.evaluate((toolbar) => toolbar.scrollLeft)).toBeGreaterThan(0)
    await filePicker.getByRole('button', { name: '取消', exact: true }).click()
    await expect(filePicker).toBeHidden()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await page.setViewportSize({ width: 1536, height: 1000 })

    const blockInput = canvas.getByRole('textbox', { name: '编辑本段 Markdown', exact: true })
    await heading.locator('strong').click()
    await heading.evaluate((node) => {
        window.getSelection()?.collapse(node, node.childNodes.length)
    })
    await expect(blockInput).toBeHidden()
    await page.keyboard.press('Backspace')
    await expect(blockInput).toBeFocused()
    await expect(blockInput).toHaveValue('### **报销说明*')
    await expect(blockInput).toHaveJSProperty('selectionStart', '### **报销说明*'.length)
    await blockInput.press('Backspace')
    await expect(blockInput).toHaveValue('### **报销说明')
    await blockInput.press('Escape')
    await expect(heading.locator('strong')).toHaveText('报销说明')

    await heading.locator('[data-syntax="**"]').first().click()
    await expect(blockInput).toBeFocused()
    await expect(blockInput).toHaveValue('### **报销说明**')
    await expect(blockInput).toHaveJSProperty('selectionStart', '### **'.length)
    await expect(blockInput).toHaveCSS('outline-style', 'none')
    await expect(blockInput).toHaveCSS('border-top-width', '0px')
    await expect(blockInput).toHaveCSS('background-color', 'rgba(0, 0, 0, 0)')
    await expect(page.getByRole('dialog', { name: '编辑本段 Markdown', exact: true })).toHaveCount(0)
    await blockInput.press('Backspace')
    await expect(blockInput).toHaveValue('### *报销说明**')
    await blockInput.press('Escape')
    await expect(blockInput).toBeHidden()
    await expect(heading.locator('strong')).toHaveText('报销说明')

    await heading.locator('[data-syntax="###"]').click()
    await expect(blockInput).toBeFocused()
    await expect(blockInput).toHaveValue('### **报销说明**')
    await expect(blockInput).toHaveJSProperty('selectionStart', '###'.length)
    await expect(editor.getByRole('button', { name: '保存草稿', exact: true })).toBeEnabled()
    await blockInput.press('Backspace')
    await expect(blockInput).toHaveValue('## **报销说明**')
    await page.screenshot({ path: test.info().outputPath('writer-markdown-block.png'), animations: 'disabled' })
    await blockInput.press('Backspace')
    await expect(blockInput).toHaveValue('# **报销说明**')
    await blockInput.press('Backspace')
    await expect(blockInput).toHaveValue(' **报销说明**')
    await editor.getByLabel('文章标题').click()
    await expect(blockInput).toBeHidden()
    await expect(heading).toHaveCount(0)
    const paragraph = canvas.locator('p').filter({ hasText: '报销说明' })
    await expect(paragraph.locator('strong')).toHaveText('报销说明')
    await expect(canvas.locator('blockquote strong')).toHaveText('请保留原件')

    await paragraph.locator('[data-syntax="**"]').first().click()
    await expect(blockInput).toHaveValue('**报销说明**')
    await blockInput.fill('## 报销凭证')
    const inlineSettings = await openSettings(editor, page)
    await inlineSettings.getByRole('button', { name: '继续写作', exact: true }).click()
    await expect(blockInput).toBeHidden()
    await expect(canvas.getByRole('heading', { name: '报销凭证', level: 2 })).toBeVisible()
    await showMarkdownSource(editor)
    await expect(source).toHaveValue('## 报销凭证\n\n> **请保留原件**\n\n---\n\n材料准备')

    await switchEditor(editor, page, '富文本', false)
    await expect(editor.getByRole('radio', { name: 'Markdown', exact: true })).toBeChecked()
    await expect(source).toBeVisible()
    expect(writes).toHaveLength(0)
    await switchEditor(editor, page, '富文本')
    const richTools = editor.getByRole('group', { name: '正文工具栏', exact: true })
    await expect(richTools.getByRole('button', { name: '清除格式', exact: true })).toBeVisible()
    await expect(richTools.getByRole('button', { name: '增加缩进', exact: true })).toBeVisible()
    await expect(richTools.getByRole('button', { name: '编辑本段 Markdown' })).toHaveCount(0)
    await expect(canvas.locator('.markdown-syntax-marker')).toHaveCount(0)
    await expect(canvas.getByRole('heading', { name: '报销凭证', level: 2 })).toBeVisible()
    expect(writes).toHaveLength(0)
    const settings = await openSettings(editor, page)
    await settings.getByRole('button', { name: '确认保存草稿', exact: true }).click()
    await expect
        .poll(() => writes.at(-1))
        .toMatchObject({
            action: 'article/update',
            body: { editor_type: editorType.rich, version: 3, content: '## 报销凭证\n\n> **请保留原件**\n\n---\n\n材料准备' },
        })
    await expect(page).toHaveURL(/\/content\/articles$/)
    await go(page, '/content/articles/write/9')
    await expect(editor.getByRole('radio', { name: '富文本', exact: true })).toBeChecked()
    await expect(canvas.getByRole('heading', { name: '报销凭证', level: 2 })).toBeVisible()
})

test('新建文章可切换模式，富文本保存后按原类型重开并保留插图和标签', async ({ page }) => {
    await page.setViewportSize({ width: 1536, height: 1000 })
    const writes = await start(page, { edit: true, files: true })
    await go(page, '/content/articles')
    await page.getByRole('button', { name: '新建文章' }).click()
    const editor = page.getByRole('region', { name: '新建文章' })
    await editor.getByLabel('文章标题').fill('采购流程说明')
    const original = '## 操作说明\n\n| 部门 | 岗位 |\n| --- | --- |\n| 财务 | 会计 |\n\n```ts\nconst approved = true\n```\n\n核对信息'
    await expect(editor.getByRole('radio', { name: 'Markdown', exact: true })).toBeChecked()
    await expect(editor.locator('.ProseMirror[contenteditable=true]:visible')).toBeVisible()
    await expect(markdownSource(editor)).toBeHidden()
    const source = await showMarkdownSource(editor)
    await source.fill(original)
    await editor.getByRole('button', { name: '可视编辑', exact: true }).click()
    await expect(editor.locator('.ProseMirror[contenteditable=true]:visible').getByRole('heading', { name: '操作说明' })).toBeVisible()
    await expect(editor.locator('.ProseMirror[contenteditable=true]:visible').getByRole('table')).toContainText('会计')
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await editor.getByRole('button', { name: '保存草稿', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('article-composer.png'), animations: 'disabled' })
    await switchEditor(editor, page, '富文本')
    const rich = editor.locator('.ProseMirror[contenteditable=true]:visible')
    await expect(source).toBeHidden()
    await expect(rich.getByRole('heading', { name: '操作说明' })).toBeVisible()
    await expect(rich.getByRole('table')).toContainText('会计')
    await expect(rich.locator('pre')).toContainText('const approved = true')
    await switchEditor(editor, page, 'Markdown')
    await showMarkdownSource(editor)
    await expect(source).toHaveValue(original)
    await switchEditor(editor, page, '富文本')
    await rich.locator('p').last().click()
    await page.keyboard.press('End')
    await page.keyboard.insertText('后提交')
    const formattedText = '核对信息后提交'
    for (let i = 0; i < formattedText.length; i++) await page.keyboard.press('Shift+ArrowLeft')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe(formattedText)
    const toolbar = editor.getByRole('group', { name: '正文工具栏' })
    const bold = toolbar.getByRole('button', { name: '加粗', exact: true })
    await bold.click()
    await expect(rich.locator('strong').filter({ hasText: formattedText })).toHaveText(formattedText)
    await expect(bold).toHaveAttribute('aria-pressed', 'true')
    await toolbar.getByRole('button', { name: '有序列表' }).click()
    await expect(rich.locator('ol')).toContainText('核对信息后提交')
    await page.keyboard.press('ArrowRight')
    await expect.poll(() => page.evaluate(() => window.getSelection()?.isCollapsed)).toBe(true)
    const attachmentSettings = await openSettings(editor, page)
    await expect(attachmentSettings.getByRole('button', { name: '上传文件', exact: true })).toHaveCount(0)
    const fileSearch = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/system/file/list'))
    await attachmentSettings.getByRole('button', { name: '从文件库选择', exact: true }).click()
    expect(new URL((await fileSearch).url()).searchParams.get('article_attachable')).toBe('1')
    const picker = page.getByRole('dialog', { name: '选择文件' })
    await picker.getByText(imageFile.origin_name, { exact: true }).click()
    await picker.getByRole('button', { name: '确认', exact: true }).click()
    await expect(attachmentSettings.getByText(imageFile.origin_name, { exact: true })).toBeVisible()
    await attachmentSettings.getByRole('button', { name: '插入正文', exact: true }).click()
    await expect(rich.getByRole('img', { name: imageFile.origin_name })).toBeVisible()
    await expect(rich.locator('ol')).toContainText(formattedText)
    await editor.getByRole('button', { name: '保存草稿', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('article-rich.png'), animations: 'disabled' })
    await switchEditor(editor, page, 'Markdown')
    await showMarkdownSource(editor)
    await expect(source).toHaveValue(/1\.\s+\*\*核对信息后提交\*\*/)
    await expect(source).toHaveValue(/财务.*会计/)
    await expect(source).toHaveValue(/const approved = true/)
    await expect(source).toHaveValue(new RegExp('attachment:' + imageFile.uuid))
    await switchEditor(editor, page, '富文本')
    const settings = await openSettings(editor, page)
    const tagInput = settings.getByRole('combobox', { name: '标签' })
    await tagInput.fill('业务指南')
    await tagInput.press('Enter')
    await tagInput.press('Escape')
    await expect(settings.getByText('业务指南', { exact: true })).toBeVisible()
    await page.screenshot({ path: test.info().outputPath('article-settings.png'), animations: 'disabled' })
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    const saved = writes.at(-1)
    expect(saved).toMatchObject({
        action: 'article/create',
        body: { title: '采购流程说明', editor_type: editorType.rich, visibility: 1, tag_names: ['业务指南'], attachment_uuids: [imageFile.uuid] },
    })
    const content = saved?.body.content
    if (typeof content !== 'string') throw new Error('创建草稿缺少 Markdown 正文')
    expect(content).toContain('attachment:' + imageFile.uuid)
    expect(content).not.toContain('blob:')

    await page.getByRole('row').filter({ hasText: '采购流程说明' }).getByRole('button', { name: '编辑' }).click()
    const reopened = page.getByRole('region', { name: '编辑工作稿' })
    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await expect(reopened.getByRole('radio', { name: '富文本', exact: true })).toBeChecked()
    await expect(reopened.getByRole('button', { name: /^(查看源码|对照)$/ })).toHaveCount(0)
    const narrowRich = reopened.locator('.ProseMirror[contenteditable=true]:visible')
    await expect(narrowRich.getByRole('img', { name: imageFile.origin_name })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await reopened.getByLabel('文章标题').scrollIntoViewIfNeeded()
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await reopened.getByRole('button', { name: '阅读预览' }).click()
    await expect(reopened.getByRole('heading', { name: '操作说明' })).toBeVisible()
    await expect(narrowRich).toBeHidden()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await page.screenshot({ path: test.info().outputPath('article-preview-narrow.png'), animations: 'disabled' })
    await reopened.getByRole('button', { name: '返回编辑' }).click()
    await expect(narrowRich.locator('ol')).toContainText('核对信息后提交')
    const richHeading = narrowRich.getByRole('heading', { name: '操作说明', level: 2 })
    const narrowToolbar = reopened.getByRole('group', { name: '正文工具栏' })
    await richHeading.click()
    await expect(narrowToolbar.getByText('标题 2', { exact: true })).toBeVisible()
    await narrowToolbar.getByRole('combobox', { name: '段落格式' }).press('ArrowDown')
    await page.getByRole('option', { name: '正文', exact: true }).click()
    await expect(richHeading).toBeHidden()
    await expect(narrowRich.locator('p').filter({ hasText: /^操作说明$/ })).toBeVisible()
    await narrowToolbar.getByRole('button', { name: '撤销', exact: true }).click()
    await expect(richHeading).toBeVisible()
    await expect(narrowToolbar.getByRole('button', { name: '重做', exact: true })).toBeEnabled()
    await expect.poll(() => narrowToolbar.evaluate((toolbar) => toolbar.scrollWidth > toolbar.clientWidth)).toBe(true)
    const narrowImageButton = narrowToolbar.getByRole('button', { name: '插入图片', exact: true })
    await narrowImageButton.click()
    await expect.poll(() => narrowToolbar.evaluate((toolbar) => toolbar.scrollLeft)).toBeGreaterThan(0)
    await expect(picker).toBeVisible()
    await picker.getByRole('button', { name: '取消', exact: true }).click()
    await expect(picker).toBeHidden()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    await reopened.getByRole('button', { name: '保存草稿', exact: true }).scrollIntoViewIfNeeded()
    await page.screenshot({ path: test.info().outputPath('article-rich-narrow.png'), animations: 'disabled' })
    const narrowSettings = await openSettings(reopened, page)
    await expect(narrowSettings.getByText('业务指南', { exact: true })).toBeVisible()
    const bounds = await narrowSettings.boundingBox()
    expect(bounds?.x).toBeGreaterThanOrEqual(0)
    expect(bounds!.x + bounds!.width).toBeLessThanOrEqual(391)
})

test('管理文章类目以及不同业务类型的公共标签', async ({ page }) => {
    await start(page, { edit: true, taxonomy: true })
    for (const item of [
        { url: '/system/tags', item: '标签', name: '合作', type: 'crm' },
        { url: '/content/categories', item: '类目', name: '团队动态', type: '' },
    ]) {
        await go(page, item.url)
        await page.getByRole('button', { name: '新建' + item.item }).click()
        let form = page.getByRole('dialog', { name: '新建' + item.item })
        await form.getByLabel(item.item + '名称').fill(item.name)
        if (item.type) {
            const select = form.getByRole('combobox', { name: '业务类型' })
            await form.locator('.el-select__wrapper').click()
            await expect(page.getByRole('option', { name: '文章', exact: true })).toBeVisible()
            await page.getByRole('option', { name: 'sales', exact: true }).click()
            await select.fill(item.type)
            await page.getByRole('option', { name: item.type, exact: true }).click()
        }
        await form.getByRole('button', { name: '提交', exact: true }).click()
        await expect(form).toBeHidden()
        const row = page.getByRole('row').filter({ hasText: item.name })
        await expect(row).toBeVisible()
        if (item.type) {
            await expect(row).toContainText(item.type)
            const filters = page.locator('.xl-search-form')
            await filters.locator('.el-form-item').filter({ hasText: '业务类型' }).locator('.el-select__wrapper').click()
            await page.getByRole('option', { name: item.type, exact: true }).click()
            await filters.getByRole('button', { name: '查询' }).click()
            await expect(page.getByRole('row').filter({ hasText: '已发布' })).toHaveCount(0)
            await expect(row).toBeVisible()
            await page.getByRole('button', { name: '新建标签' }).click()
            const create = page.getByRole('dialog', { name: '新建标签' })
            await expect(create.locator('.el-select__wrapper')).toContainText(item.type)
            await create.getByRole('button', { name: '取消' }).click()
            await filters.getByRole('button', { name: '重置' }).click()
            await expect(page.getByRole('row').filter({ hasText: '已发布' })).toBeVisible()
        }
        await row.getByRole('button', { name: '编辑' }).click()
        form = page.getByRole('dialog', { name: '编辑' + item.item })
        if (item.type) await expect(form.getByLabel('业务类型')).toBeDisabled()
        await form.getByText('禁用', { exact: true }).click()
        await form.getByRole('button', { name: '提交', exact: true }).click()
        await expect(row).toContainText('禁用')
        await row.getByRole('button', { name: '删除' }).click()
        await page
            .getByRole('dialog')
            .getByRole('button', { name: /确定|确认|OK/ })
            .click()
        await expect(row).toHaveCount(0)
    }
})

test('文章标签管理员只通过内容菜单和本业务接口维护标签', async ({ page }) => {
    const requests: string[] = []
    page.on('request', (req) => {
        const path = new URL(req.url()).pathname
        if (/\/v1\/(?:article-tag|tag)\//.test(path)) requests.push(path)
    })
    await start(page, { edit: false, articleTags: true })
    await go(page, '/content/tags')
    await expect(page.getByRole('row').filter({ hasText: '已发布' })).toBeVisible()
    await expect(page.getByText('潜在客户')).toHaveCount(0)
    await expect(page.getByText('业务类型')).toHaveCount(0)
    await page.getByRole('button', { name: '新建标签' }).click()
    let form = page.getByRole('dialog', { name: '新建标签' })
    await expect(form.getByText('业务类型')).toHaveCount(0)
    await form.getByLabel('标签名称').fill('公司新闻')
    const creation = page.waitForRequest((req) => req.url().endsWith('/article-tag/create'))
    await form.getByRole('button', { name: '提交', exact: true }).click()
    expect((await creation).postDataJSON()).not.toHaveProperty('business_type')
    const row = page.getByRole('row').filter({ hasText: '公司新闻' })
    await row.getByRole('button', { name: '编辑' }).click()
    form = page.getByRole('dialog', { name: '编辑标签' })
    await form.getByText('禁用', { exact: true }).click()
    await form.getByRole('button', { name: '提交', exact: true }).click()
    await expect(row).toContainText('禁用')
    await row.getByRole('button', { name: '删除' }).click()
    await page
        .getByRole('dialog')
        .getByRole('button', { name: /确定|确认|OK/ })
        .click()
    await expect(row).toHaveCount(0)
    expect(requests.every((path) => path.includes('/article-tag/'))).toBe(true)
})

test('Markdown 输入即时排版，混合粘贴图片进入附件并可查看源码', async ({ page }) => {
    const writes = await start(page, { edit: true, files: true })
    const blocked: string[] = []
    await page.route('https://example.invalid/**', (route) => {
        blocked.push(route.request().url())
        return route.abort()
    })
    await go(page, '/content/articles/write')
    const editor = page.getByRole('region', { name: '新建文章' })
    await editor.getByLabel('文章标题').fill('图片粘贴示例')
    const canvas = editor.getByRole('textbox', { name: '正文', exact: true })
    await canvas.click()
    await canvas.pressSequentially('## ')
    await page.keyboard.insertText('即时标题')
    await expect(canvas.getByRole('heading', { name: '即时标题', level: 2 })).toBeVisible()
    await page.keyboard.press('Enter')
    const upload = page.waitForRequest((request) => new URL(request.url()).pathname.endsWith('/article/upload'))
    await canvas.evaluate((element) => {
        const clipboard = new DataTransfer()
        const png = 'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jzkoAAAAASUVORK5CYII='
        clipboard.setData('text/html', '<p>图前<strong>加粗</strong><img alt="剪贴板图片" src="data:image/png;base64,' + png + '">图后<img alt="外站图片" src="https://example.invalid/img.png"></p>')
        element.dispatchEvent(new ClipboardEvent('paste', { clipboardData: clipboard, bubbles: true, cancelable: true }))
    })
    expect((await upload).headers()['content-type']).toContain('multipart/form-data')
    await expect(canvas.getByRole('img', { name: '剪贴板图片' })).toBeVisible()
    await expect(canvas.locator('strong')).toHaveText('加粗')
    await expect(canvas).toContainText('图后')
    expect(blocked).toHaveLength(0)
    await editor.getByRole('button', { name: '查看源码', exact: true }).click()
    const source = markdownSource(editor)
    await expect(source).toHaveValue(/## 即时标题/)
    await expect(source).toHaveValue(new RegExp('图前.*attachment:' + imageFile.uuid + '.*图后'))
    await expect(source).not.toHaveValue(/data:image|blob:|example\.invalid/)
    const settings = await openSettings(editor, page)
    await settings.getByRole('button', { name: '确认保存草稿', exact: true }).click()
    await expect.poll(() => writes.at(-1)?.body).toMatchObject({ editor_type: editorType.markdown, attachment_uuids: [imageFile.uuid] })
})

test('富文本保留字面输入，格式按钮、目录和宽屏共同作用于同一稿件', async ({ page }) => {
    await page.setViewportSize({ width: 1680, height: 1000 })
    const writes = await start(page, { edit: true, files: true })
    await go(page, '/content/articles/write')
    const editor = page.getByRole('region', { name: '新建文章' })
    await editor.getByLabel('文章标题').fill('差旅报销操作指南')
    const canvas = editor.getByRole('textbox', { name: '正文', exact: true })
    await canvas.click()
    await canvas.pressSequentially('### ')
    await page.keyboard.insertText('行前审批')
    await expect(canvas.getByRole('heading', { level: 3, name: '行前审批' })).toBeVisible()

    const source = await showMarkdownSource(editor)
    const instructions = [
        '出差申请由直属主管审批。预订前核对目的地、预计费用、出行日期及随行人员。多人共同出差时，由负责人汇总行程，其他人员填写各自的成本中心和承担比例。',
        '若需变更行程，请更新原出差申请，并保存变更原因、审批记录和供应商确认凭据。已经支付的订单需要注明退款进度。预估差额较大时，请同步联系所在部门的财务伙伴。',
        '交通工具选择应符合部门标准。跨城市行程可填写多个目的地，并逐项说明预算。住宿地点应与工作安排相符。连续入住时，保留每次变更金额及对应的订单信息。',
        '收到审批通知后，申请人应核对审批编号。后续提交报销时用同一编号关联订单和发票。共享交通费用时，备注同行人员及费用承担人，避免多人重复报销同一笔款项。',
        '提交报销前核对发票抬头、订单明细和付款记录，按交通、住宿及其他支出分别归类。漏掉凭证时，可在草稿中补齐，确认金额和币种一致后再提交。',
    ].join('\n\n')
    const longHeading = '费用报销与差旅凭证核对说明，含跨部门会签、报销单补正及后续审批流程'
    await source.fill(`### 行前审批\n\n${instructions}\n\n### 材料准备\n\n${instructions}\n\n### ${longHeading}\n\n**说明文案**\n\n${instructions}\n\n${instructions}`)
    const outlineButton = editor.getByRole('button', { name: '目录', exact: true })
    const outline = editor.getByRole('navigation', { name: '文章目录', exact: true })
    const firstItem = outline.getByRole('button', { name: '行前审批', exact: true })
    const longItem = outline.getByRole('button', { name: longHeading, exact: true })
    await outlineButton.click()
    await source.evaluate((input) => (input.scrollTop = 0))
    await expect(firstItem).toHaveAttribute('aria-current', 'location')
    await source.evaluate((input) => (input.scrollTop = input.scrollHeight))
    await expect(longItem).toHaveAttribute('aria-current', 'location')
    await firstItem.click()
    await expect(source).toHaveJSProperty('selectionStart', 0)
    await expect(firstItem).toHaveAttribute('aria-current', 'location')
    await source.evaluate((input) => (input.scrollTop = 0))
    await editor.getByRole('button', { name: '对照', exact: true }).click()
    await expect(firstItem).toHaveAttribute('aria-current', 'location')
    const comparePane = editor.getByRole('region', { name: '实时预览', exact: true }).locator('.live-document')
    await comparePane.evaluate((pane) => (pane.scrollTop = pane.scrollHeight))
    await expect(longItem).toHaveAttribute('aria-current', 'location')
    await outlineButton.click()
    await editor.getByRole('button', { name: '可视编辑', exact: true }).click()
    await switchEditor(editor, page, '富文本')
    const toolbar = editor.getByRole('group', { name: '正文工具栏' })
    await expect(outline).toBeHidden()
    await outlineButton.click()
    await expect(outline).toBeVisible()
    await expect(firstItem).toHaveAttribute('aria-current', 'location')
    const lastHeading = canvas.getByRole('heading', { level: 3, name: longHeading })
    const shortItem = outline.getByRole('button', { name: '材料准备', exact: true })
    await expect(shortItem).toBeVisible()
    await expect(longItem).toHaveAttribute('title', longHeading)
    await expect(longItem).toHaveCSS('text-overflow', 'ellipsis')
    await expect.poll(() => longItem.evaluate((item) => item.scrollWidth > item.clientWidth)).toBe(true)
    await expect.poll(async () => (await longItem.boundingBox())?.height).toBe((await shortItem.boundingBox())?.height)
    await expect(lastHeading).not.toBeInViewport()
    await expect(toolbar.getByRole('button', { name: '插入表格', exact: true })).toBeInViewport()
    const insertImage = toolbar.getByRole('button', { name: '插入图片', exact: true })
    await expect(insertImage).toBeInViewport()
    await expect
        .poll(async () => {
            const firstTool = await toolbar.getByRole('button', { name: '撤销', exact: true }).boundingBox()
            const lastTool = await insertImage.boundingBox()
            return firstTool && lastTool ? Math.abs(firstTool.y - lastTool.y) : Infinity
        })
        .toBeLessThan(2)
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-rich-outline.png'), animations: 'disabled' })
    const middleHeading = canvas.getByRole('heading', { level: 3, name: '材料准备', exact: true })
    await middleHeading.evaluate((node) => node.scrollIntoView({ block: 'start' }))
    await expect(shortItem).toHaveAttribute('aria-current', 'location')
    await expect.poll(() => toolbar.evaluate((node) => node.getBoundingClientRect().top - node.closest('.xl-main')!.getBoundingClientRect().top)).toBeCloseTo(0, 0)
    await longItem.click()
    await expect(lastHeading).toBeInViewport()
    await expect(longItem).toHaveAttribute('aria-current', 'location')
    await page.screenshot({ path: test.info().outputPath('writer-outline-active.png'), animations: 'disabled' })
    await page.locator('.xl-main').evaluate((container) => (container.scrollTop = 0))
    await expect(firstItem).toHaveAttribute('aria-current', 'location')
    await editor.getByRole('button', { name: '阅读预览', exact: true }).click()
    const previewHeading = editor.getByRole('heading', { level: 3, name: '材料准备', exact: true })
    await previewHeading.evaluate((node) => node.scrollIntoView({ block: 'start' }))
    await expect(shortItem).toHaveAttribute('aria-current', 'location')
    await editor.getByRole('button', { name: '返回编辑', exact: true }).click()

    const exampleText = canvas.getByText('说明文案', { exact: true })
    await exampleText.click()
    await exampleText.evaluate((node) => window.getSelection()?.selectAllChildren(node))
    await expect.poll(() => page.evaluate(() => window.getSelection()?.toString())).toBe('说明文案')
    await toolbar.getByRole('button', { name: '清除格式', exact: true }).click()
    await expect(canvas.locator('strong').filter({ hasText: '说明文案' })).toHaveCount(0)
    await page.keyboard.press('ArrowRight')
    await page.keyboard.press('Enter')
    await canvas.pressSequentially('### ')
    await page.keyboard.insertText('正文里的井号')
    await expect(canvas.locator('p').filter({ hasText: /^### 正文里的井号$/ })).toBeVisible()
    await expect(canvas.getByRole('heading', { name: '正文里的井号' })).toHaveCount(0)

    const wide = editor.getByRole('button', { name: /^(宽屏|恢复宽度)$/ })
    const initialWidth = (await editor.boundingBox())!.width
    await wide.click()
    await expect.poll(async () => (await editor.boundingBox())!.width).toBeGreaterThan(initialWidth)
    await wide.click()
    await expect.poll(async () => Math.abs((await editor.boundingBox())!.width - initialWidth)).toBeLessThan(2)

    const settings = await openSettings(editor, page)
    await settings.getByRole('button', { name: '确认保存草稿' }).click()
    await expect(editor).toBeHidden()
    await expect.poll(() => writes.at(-1)?.body.content).toContain('正文里的井号')
    expect(writes.at(-1)?.body.editor_type).toBe(editorType.rich)
    expect(writes.at(-1)?.body.content).not.toContain('**说明文案**')
    expect(writes.at(-1)?.body.content).not.toMatch(/^### 正文里的井号$/m)

    await page.setViewportSize({ width: 390, height: 844 })
    await page.emulateMedia({ colorScheme: 'dark' })
    await page.getByRole('row').filter({ hasText: '差旅报销操作指南' }).getByRole('button', { name: '更多', exact: true }).click()
    await page.getByRole('menuitem', { name: '编辑', exact: true }).click()
    const reopened = page.getByRole('region', { name: '编辑工作稿' })
    await expect(reopened.getByRole('radio', { name: '富文本', exact: true })).toBeChecked()
    const restoredBody = reopened.getByRole('textbox', { name: '正文', exact: true })
    await expect(restoredBody.locator('p').filter({ hasText: /^### 正文里的井号$/ })).toBeVisible()
    await expect(restoredBody.locator('p').filter({ hasText: /^说明文案$/ })).toBeVisible()
    await expect(restoredBody.getByRole('heading', { level: 3, name: '行前审批' })).toBeVisible()
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(391)
    const mobileOutline = reopened.getByRole('navigation', { name: '文章目录', exact: true })
    await expect(mobileOutline).toBeHidden()
    await reopened.getByRole('button', { name: '目录', exact: true }).click()
    await expect(mobileOutline.getByRole('button', { name: '材料准备', exact: true })).toBeVisible()
    await reopened.getByRole('button', { name: '目录', exact: true }).click()
    await expect(mobileOutline).toBeHidden()
    await reopened.getByRole('heading', { name: '编辑工作稿', exact: true }).scrollIntoViewIfNeeded()
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-rich-mobile.png'), animations: 'disabled' })
})

test('长目录自动显示当前章节且保持正文滚动位置', async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 })
    await start(page, { edit: true })
    await go(page, '/content/articles/write')
    const editor = page.getByRole('region', { name: '新建文章' })
    const source = await showMarkdownSource(editor)
    const section = '在当前章节核对正文信息。\n\n按照对应流程处理。\n\n完成后确认记录。'
    const contents = Array.from({ length: 28 }, (_, i) => `## 第 ${i + 1} 节\n\n${section}`).join('\n\n')
    await source.fill(contents)
    await editor.getByRole('button', { name: '可视编辑', exact: true }).click()
    await editor.getByRole('button', { name: '目录', exact: true }).click()

    const outline = editor.getByRole('navigation', { name: '文章目录', exact: true })
    const panel = editor.locator('.writer-panel')
    const list = outline.locator('.outline-items')
    const title = outline.getByRole('heading', { name: '文章目录', exact: true })
    const close = outline.getByRole('button', { name: '收起侧栏', exact: true })
    const bodyScroller = page.locator('.xl-main')
    const canvas = editor.getByRole('textbox', { name: '正文', exact: true })
    const first = outline.getByRole('button', { name: '第 1 节', exact: true })
    const later = outline.getByRole('button', { name: '第 24 节', exact: true })
    const previous = outline.getByRole('button', { name: '第 23 节', exact: true })
    const isVisibleInList = (item: Locator) =>
        item.evaluate((node) => {
            const list = node.closest('.outline-items')
            if (!list) return false
            const { top, bottom } = node.getBoundingClientRect()
            const listTop = list.getBoundingClientRect().top + list.clientTop
            return top >= listTop - 1 && bottom <= listTop + list.clientHeight + 1
        })
    const topInPanel = (item: Locator) => item.evaluate((node) => node.getBoundingClientRect().top - node.closest('.writer-panel')!.getBoundingClientRect().top)
    const scrollToHeading = (name: string) =>
        canvas.getByRole('heading', { level: 2, name }).evaluate((node) => {
            const scroller = node.closest('.xl-main')!
            // Leave the target below the sticky toolbar and within the reading area.
            scroller.scrollTop += node.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 120
            return scroller.scrollTop
        })

    await expect(first).toHaveAttribute('aria-current', 'location')
    const titleTop = await topInPanel(title)
    const closeTop = await topInPanel(close)
    expect(await isVisibleInList(later)).toBe(false)
    const laterScroll = await scrollToHeading('第 24 节')
    await expect(later).toHaveAttribute('aria-current', 'location')
    await expect.poll(() => isVisibleInList(later)).toBe(true)
    await expect.poll(() => panel.evaluate((node) => node.getBoundingClientRect().top - node.closest('.xl-main')!.getBoundingClientRect().top)).toBeCloseTo(16, 0)
    const listScroll = await list.evaluate((element) => element.scrollTop)
    expect(listScroll).toBeGreaterThan(0)
    expect(await panel.evaluate((element) => element.scrollTop)).toBe(0)
    await expect(title).toBeInViewport({ ratio: 1 })
    await expect(close).toBeInViewport({ ratio: 1 })
    expect(await topInPanel(title)).toBeCloseTo(titleTop)
    expect(await topInPanel(close)).toBeCloseTo(closeTop)
    expect(await bodyScroller.evaluate((element) => element.scrollTop)).toBe(laterScroll)
    await page.mouse.move(720, 450)
    await page.locator('.el-message--success').waitFor({ state: 'hidden' })
    await page.screenshot({ path: test.info().outputPath('writer-outline-follow.png'), animations: 'disabled' })

    await list.evaluate((element) => (element.scrollTop = element.scrollHeight))
    expect(await list.evaluate((element) => element.scrollTop)).toBeGreaterThan(listScroll)
    expect(await topInPanel(title)).toBeCloseTo(titleTop)
    expect(await topInPanel(close)).toBeCloseTo(closeTop)
    expect(await bodyScroller.evaluate((element) => element.scrollTop)).toBe(laterScroll)
    await list.evaluate((element, position) => (element.scrollTop = position), listScroll)

    expect(await isVisibleInList(previous)).toBe(true)
    await scrollToHeading('第 23 节')
    await expect(previous).toHaveAttribute('aria-current', 'location')
    expect(await list.evaluate((element) => element.scrollTop)).toBe(listScroll)

    await bodyScroller.evaluate((element) => (element.scrollTop = 0))
    await expect(first).toHaveAttribute('aria-current', 'location')
    await expect.poll(() => isVisibleInList(first)).toBe(true)
    expect(await list.evaluate((element) => element.scrollTop)).toBeLessThan(listScroll)
    expect(await bodyScroller.evaluate((element) => element.scrollTop)).toBe(0)
    await close.click()
    await expect(outline).toBeHidden()
})
