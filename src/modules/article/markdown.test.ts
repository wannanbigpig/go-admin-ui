import { describe, expect, it } from 'vitest'
import { extractArticleSummary, getArticleHeadings, imageReference, isArticleImage, renderArticleMarkdown } from './markdown'

describe('article Markdown', () => {
    it('lists only rendered headings with their Markdown line numbers', () => {
        const body = '# **采购**手册\n\n\\### 字面正文\n\n```md\n# 示例\n```\n\n#### 记录 `ID`\n\n常见问题\n------'
        expect(getArticleHeadings(body)).toEqual([
            { title: '采购手册', level: 1, line: 0 },
            { title: '记录 ID', level: 4, line: 8 },
            { title: '常见问题', level: 2, line: 10 },
        ])
    })
    it('extracts visible prose without Markdown syntax, file names, or fenced code', () => {
        const body = '# 流程\n\n准备 **单据**，查阅[说明](https://example.com)。\n确认 `id`。\n\n![图片](attachment:document)\n\n```js\nconst code = 1\n```'
        expect(extractArticleSummary(body)).toBe('流程 准备 单据，查阅说明。 确认 id。')
        expect(extractArticleSummary('```text\n仅代码\n```')).toBe('')
    })

    it('limits the extracted summary without splitting a Unicode code point', () => {
        expect(extractArticleSummary('📄'.repeat(181))).toBe('📄'.repeat(179) + '…')
    })

    it('renders headings and formatting while escaping authored HTML', () => {
        const html = renderArticleMarkdown('# 更新\n\n**强调** <em>原文</em>')
        expect(html).toContain('<h1>更新</h1>')
        expect(html).toContain('<strong>强调</strong>')
        expect(html).toContain('&lt;em&gt;原文&lt;/em&gt;')
    })
    it('embeds only authorized attachment images and preserves their alternative text', () => {
        const source = [imageReference('财务[流程]', 'a'), imageReference('未授权', 'b'), '![外部图片](https://example.com/logo.png)'].join('\n')
        const content = document.createElement('div')
        content.innerHTML = renderArticleMarkdown(source, new Map([['a', 'blob:article-image']]))
        expect(content.querySelectorAll('img')).toHaveLength(1)
        expect(content.querySelector('img')?.alt).toBe('财务[流程]')
        expect(content.textContent).toContain('未授权')
        expect(content.innerHTML).not.toContain('https://example.com')
        expect(isArticleImage('image/svg+xml')).toBe(false)
    })
})
