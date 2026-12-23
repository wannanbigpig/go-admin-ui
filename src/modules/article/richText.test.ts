import { afterEach, describe, expect, it, vi } from 'vitest'
import { mountRichArticle } from './richText'

const handles: NonNullable<ReturnType<typeof mountRichArticle>>[] = []
function mount(source: string, options: Partial<Parameters<typeof mountRichArticle>[2]> = {}) {
    const host = document.createElement('div')
    const change = vi.fn()
    const image = vi.fn((_: string, alt: string) => {
        const dom = document.createElement('span')
        dom.textContent = alt
        return { dom, destroy: vi.fn() }
    })
    const editor = mountRichArticle(host, source, { label: 'Body', image, change, tooLong: vi.fn(), ...options })
    if (editor) handles.push(editor)
    return { host, editor, change, image }
}

function pasteText(host: HTMLElement, source: string) {
    const event = new Event('paste', { bubbles: true, cancelable: true })
    Object.defineProperty(event, 'clipboardData', {
        value: { files: [], getData: (mime: string) => (mime === 'text/plain' ? source : '') },
    })
    host.querySelector('.ProseMirror')!.dispatchEvent(event)
}

afterEach(() => {
    handles.splice(0).forEach((editor) => editor.destroy())
})

describe('article rich text', () => {
    it('keeps rendered Markdown syntax markers outside document text and refreshes with editor mode', () => {
        let visual = true
        const { editor, host, change } = mount('# 标题\n\n> **重点**\n\n---', { isMarkdownVisual: () => visual })
        const markers = () => [...host.querySelectorAll<HTMLElement>('.markdown-syntax-marker')].map((marker) => marker.dataset.syntax)

        expect(markers()).toEqual(['#', '>', '**', '**', '---'])
        expect(host.querySelector('h1')?.textContent).toBe('标题')
        expect(host.querySelector('blockquote strong')?.textContent).toBe('重点')
        expect(host.querySelector('hr')).toBeTruthy()

        visual = false
        editor!.refreshMarkdownMarkers()
        expect(markers()).toEqual([])
        expect(host.querySelector('h1')).toBeTruthy()

        visual = true
        editor!.refreshMarkdownMarkers()
        expect(markers()).toEqual(['#', '>', '**', '**', '---'])
        expect(change).not.toHaveBeenCalled()
    })

    it('reopens and edits the Markdown of the selected block repeatedly', () => {
        const edit = vi.fn()
        const copiedBlocks = vi.fn()
        const { editor, host, change } = mount('上文\n\n### 旧标题\n\n下文', {
            isMarkdownVisual: () => true,
            onEditMarkdownBlock: edit,
            onDocumentTransaction(view) {
                const doc = view.state.doc
                copiedBlocks(view.serializeForClipboard(doc.slice(0, doc.content.size)))
            },
        })
        const clickMarker = () => host.querySelector<HTMLButtonElement>('.markdown-syntax-marker')!.click()

        clickMarker()
        expect(edit.mock.lastCall?.[0]).toBe('### 旧标题')
        expect(editor!.replaceMarkdownBlock('## 新标题')).toBe('applied')
        expect(host.querySelector('h2')?.textContent).toBe('新标题')
        expect(change).toHaveBeenLastCalledWith('上文\n\n## 新标题\n\n下文')
        expect(copiedBlocks.mock.lastCall?.[0].dom.querySelector('.markdown-syntax-marker')).toBeNull()
        expect(copiedBlocks.mock.lastCall?.[0].text).toBe('上文\n\n新标题\n\n下文')

        clickMarker()
        expect(edit.mock.lastCall?.[0]).toBe('## 新标题')
        expect(editor!.replaceMarkdownBlock('> **重点**')).toBe('applied')
        expect(host.querySelector('blockquote strong')?.textContent).toBe('重点')
        expect(change).toHaveBeenLastCalledWith('上文\n\n> **重点**\n\n下文')

        clickMarker()
        expect(edit.mock.lastCall?.[0]).toBe('> **重点**')
        expect(editor!.replaceMarkdownBlock('')).toBe('applied')
        expect(host.querySelector('blockquote')).toBeNull()
        expect(change).toHaveBeenLastCalledWith('上文\n\n下文')
    })

    it('opens source in place and places the caret after the clicked Markdown delimiter', () => {
        const source = '## **功能概览** 与 🚀 **第二项**，更多'
        const edit = vi.fn()
        const allowed = vi.fn(() => false)
        const { editor, host, change } = mount(source, { isMarkdownVisual: () => true, canEditMarkdownBlock: allowed, onEditMarkdownBlock: edit })
        const marker = (syntax: string, index = 0) => host.querySelectorAll<HTMLButtonElement>(`[data-syntax="${syntax}"]`)[index]!

        marker('##').click()
        expect(edit).not.toHaveBeenCalled()
        allowed.mockReturnValue(true)
        marker('##').click()
        const widget = host.querySelector('.markdown-inline-source-host')
        expect(widget?.nextElementSibling).toBe(host.querySelector('h2'))
        expect(host.querySelector('h2')?.style.display).toBe('none')
        expect(edit).toHaveBeenLastCalledWith(source, 2, widget)
        expect(editor!.replaceMarkdownBlock(source)).toBe('applied')
        expect(host.querySelector('.markdown-inline-source-host')).toBeNull()
        expect(host.querySelector('h2')?.style.display).toBe('')
        expect(change).not.toHaveBeenCalled()

        marker('**', 2).click()
        expect(edit).toHaveBeenLastCalledWith(source, source.indexOf('第二项'), host.querySelector('.markdown-inline-source-host'))
        editor!.cancelMarkdownBlock()
        marker('**', 3).click()
        expect(edit).toHaveBeenLastCalledWith(source, source.indexOf('，更多'), host.querySelector('.markdown-inline-source-host'))
        expect(editor!.replaceMarkdownBlock(source.replace(/^##/, '#'))).toBe('applied')
        expect(host.querySelector('h1')?.textContent).toBe('功能概览 与 🚀 第二项，更多')
        expect(host.querySelectorAll('strong')).toHaveLength(2)
        expect(change).toHaveBeenLastCalledWith('# **功能概览** 与 🚀 **第二项**，更多')
    })

    it.each([
        ['## **功能概览**', '## **功能概览*'],
        ['## ***功能概览***', '## ***功能概览**'],
    ])('backspaces the last closing delimiter of %s and keeps all text', (source, edited) => {
        const edit = vi.fn()
        const { editor, host, change } = mount('', { isMarkdownVisual: () => true, onEditMarkdownBlock: edit })
        expect(editor!.insertMarkdown(source)).toBe(true)
        change.mockClear()

        const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
        host.querySelector('.ProseMirror')!.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
        expect(edit).toHaveBeenCalledWith(edited, edited.length, host.querySelector('.markdown-inline-source-host'))
        expect(editor!.hasMarkdownBlockChange(edited)).toBe(true)
        expect(editor!.hasMarkdownBlockChange(source)).toBe(false)
        expect(change).not.toHaveBeenCalled()

        editor!.cancelMarkdownBlock()
        expect(editor!.hasMarkdownBlockChange(edited)).toBe(false)
        expect(host.querySelector('h2 strong')?.textContent).toBe('功能概览')
    })

    it('keeps closing backticks intact when the displayed delimiter is shorter than the Markdown fence', () => {
        const edit = vi.fn()
        const { editor, host, change } = mount('', { isMarkdownVisual: () => true, onEditMarkdownBlock: edit })
        const source = '``功能`概览``'
        expect(editor!.insertMarkdown(source)).toBe(true)
        expect(change).toHaveBeenLastCalledWith(source)

        const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true })
        host.querySelector('.ProseMirror')!.dispatchEvent(event)
        expect(event.defaultPrevented).toBe(true)
        expect(edit).toHaveBeenCalledWith(source, source.length, host.querySelector('.markdown-inline-source-host'))
    })

    it.each([
        ['## **功能概览** 继续', true, {}],
        ['## **功能概览**', false, {}],
        ['## **功能概览**', true, { isComposing: true }],
        ['## **功能概览**', true, { altKey: true }],
    ])('preserves normal Backspace handling at %s (visual Markdown: %s, keyboard: %j)', (source, visual, keyboard) => {
        const edit = vi.fn()
        const { editor, host } = mount('', { isMarkdownVisual: () => visual, onEditMarkdownBlock: edit })
        expect(editor!.insertMarkdown(source)).toBe(true)
        const event = new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true, ...keyboard })
        host.querySelector('.ProseMirror')!.dispatchEvent(event)
        expect(edit).not.toHaveBeenCalled()
    })

    it('keeps a writable paragraph after deleting the only Markdown block', () => {
        const { editor, host, change } = mount('## 正文', {
            isMarkdownVisual: () => true,
            onEditMarkdownBlock: vi.fn(),
        })
        host.querySelector<HTMLButtonElement>('h2 .markdown-syntax-marker')!.click()
        expect(editor!.replaceMarkdownBlock('')).toBe('applied')
        expect(host.querySelector('h2')).toBeNull()
        expect(host.querySelector('p')).toBeTruthy()
        expect(change).toHaveBeenLastCalledWith('')
        expect(editor!.insertMarkdown('新正文')).toBe(true)
        expect(change).toHaveBeenLastCalledWith('新正文')
    })

    it('replaces a divider without targeting the surrounding paragraph', () => {
        const edit = vi.fn()
        const { editor, host, change } = mount('上文\n\n---\n\n下文', {
            isMarkdownVisual: () => true,
            onEditMarkdownBlock: edit,
        })
        host.querySelector<HTMLButtonElement>('.markdown-syntax-divider')!.click()
        expect(edit.mock.lastCall?.[0]).toBe('---')
        expect(editor!.replaceMarkdownBlock('## 中间标题')).toBe('applied')
        expect(change).toHaveBeenLastCalledWith('上文\n\n## 中间标题\n\n下文')
    })

    it('preserves the other changes if a Markdown block editor becomes stale', () => {
        const edit = vi.fn()
        const { editor, host, change } = mount('**原正文**', {
            isMarkdownVisual: () => true,
            onEditMarkdownBlock: edit,
        })
        host.querySelector<HTMLButtonElement>('.markdown-syntax-marker')!.click()
        expect(edit.mock.lastCall?.[0]).toBe('**原正文**')
        expect(editor!.insertMarkdown('\n后加内容')).toBe(true)
        expect(editor!.replaceMarkdownBlock('修改')).toBe('stale')
        expect(host.textContent).toContain('后加内容')
        expect(host.textContent).toContain('原正文')
        expect(change).toHaveBeenCalledTimes(1)
    })

    it('opens a Markdown draft without saving a normalized version and serializes authored formatting as Markdown', () => {
        const { editor, host, change } = mount('**Hello**')
        expect(host.querySelector('strong')?.textContent).toBe('Hello')
        expect(editor).not.toBeNull()
        expect(change).not.toHaveBeenCalled()
        editor!.format('heading')
        expect(change).toHaveBeenLastCalledWith('## **Hello**')
        expect(host.querySelector('h2')?.textContent).toBe('Hello')
    })
    it('preserves a table followed by a typed code fence when switching modes', () => {
        const source = '## 操作说明\n\n| 部门 | 岗位 |\n| --- | --- |\n| 财务 | 会计 |\n\n```ts\nconst approved = true\n```\n\n核对信息'
        const { editor, host, change } = mount(source)
        expect(editor).not.toBeNull()
        expect(host.querySelector('table')?.textContent).toContain('会计')
        expect(host.querySelector('pre code.language-ts')?.textContent).toBe('const approved = true')
        expect(change).not.toHaveBeenCalled()
    })
    it('keeps an attachment reference in Markdown and routes external images only through the inert node view', () => {
        const { editor, image, host, change } = mount('![remote](https://example.com/remote.png)\n\n![file](attachment:first)')
        expect(editor).not.toBeNull()
        expect(host.querySelector('img[src],iframe')).toBeNull()
        expect(image).toHaveBeenCalledWith('https://example.com/remote.png', 'remote')
        expect(image).toHaveBeenCalledWith('attachment:first', 'file')
        editor!.insertImage('second', '名称[1]')
        expect(change.mock.lastCall?.[0]).toContain('![名称\\[1\\]](attachment:second)')
    })
    it('keeps original HTML inert in both the reader and the rich canvas', () => {
        const { host, change } = mount('正文 <b>literal</b>')
        expect(host.querySelector('b,strong')).toBeNull()
        expect(change).not.toHaveBeenCalled()
    })
    it('supports existing tables and strikethrough when changing modes', () => {
        const { editor, host, change } = mount('| A | B |\n| --- | --- |\n| C | ~~D~~ |')
        expect(editor).not.toBeNull()
        expect(host.querySelector('table')).not.toBeNull()
        expect(host.querySelector('s,del')?.textContent).toBe('D')
        expect(change).not.toHaveBeenCalled()
    })
    it('adds, edits and removes a link while rejecting unsupported URL schemes', () => {
        const { editor, host, change } = mount('')
        for (const url of ['javascript:example', 'data:text/plain,example', '//example.com', 'https://']) {
            expect(editor!.setLink(url)).toBe(false)
        }
        expect(change).not.toHaveBeenCalled()

        expect(editor!.setLink('https://example.com/guide(v2)', '查看指南')).toBe(true)
        expect(editor!.getLink()).toEqual({ href: 'https://example.com/guide%28v2%29', text: '查看指南' })
        expect(host.querySelector('a')?.getAttribute('href')).toBe('https://example.com/guide%28v2%29')
        expect(change).toHaveBeenLastCalledWith('[查看指南](https://example.com/guide%28v2%29)')

        expect(editor!.setLink('mailto:writer@example.com')).toBe(true)
        expect(change).toHaveBeenLastCalledWith('[查看指南](mailto:writer@example.com)')
        expect(editor!.unsetLink()).toBe(true)
        expect(host.querySelector('a')).toBeNull()
        expect(change).toHaveBeenLastCalledWith('查看指南')
    })

    it('keeps the table header and cell dimensions after editing rows and columns and reopening Markdown', () => {
        const { editor, host, change } = mount('')
        expect(editor!.insertTable()).toBe(true)
        expect(host.querySelectorAll('tr')).toHaveLength(3)
        expect(host.querySelectorAll('th')).toHaveLength(3)
        expect(editor!.insertTable()).toBe(false)

        expect(editor!.table('addColumn')).toBe(true)
        expect(editor!.table('addRow')).toBe(true)
        expect(host.querySelectorAll('tr')).toHaveLength(4)
        expect(host.querySelectorAll('th')).toHaveLength(4)
        expect(editor!.table('deleteColumn')).toBe(true)
        expect(editor!.table('deleteRow')).toBe(true)
        expect(host.querySelectorAll('tr')).toHaveLength(3)
        expect(host.querySelectorAll('th')).toHaveLength(3)

        const reopened = mount(change.mock.lastCall?.[0])
        expect(reopened.editor).not.toBeNull()
        expect(reopened.host.querySelectorAll('tr')).toHaveLength(3)
        expect(reopened.host.querySelectorAll('th')).toHaveLength(3)
        expect(editor!.table('deleteTable')).toBe(true)
        expect(host.querySelector('table')).toBeNull()
    })

    it('adds a row above and a column to the left without introducing a second Markdown table header', () => {
        const { editor, host, change } = mount('| 原表头 | 原合计 |\n| --- | --- |\n| 项目 | 2 |')
        expect(editor!.table('addRowBefore')).toBe(true)
        expect(editor!.table('addColumnBefore')).toBe(true)
        expect(host.querySelectorAll('tr')).toHaveLength(3)
        expect(host.querySelectorAll('th')).toHaveLength(3)
        expect(host.querySelectorAll('tr')[1].textContent).toContain('原表头')
        expect(host.querySelectorAll('tr')[1].querySelector('th')).toBeNull()
        const reopened = mount(change.mock.lastCall?.[0])
        expect(reopened.editor).not.toBeNull()
        expect(reopened.host.querySelectorAll('tr')).toHaveLength(3)
        expect(reopened.host.querySelectorAll('th')).toHaveLength(3)
        expect(reopened.host.querySelectorAll('tr')[1].textContent).toContain('原表头')
    })

    it('round-trips a visual divider and parses plain Markdown pasted in the Markdown visual mode', () => {
        const first = mount('开头')
        first.editor!.format('horizontalRule')
        expect(first.host.querySelector('hr')).not.toBeNull()
        const reopened = mount(first.change.mock.lastCall?.[0])
        expect(reopened.editor).not.toBeNull()
        expect(reopened.host.querySelector('hr')).not.toBeNull()

        const delegated = vi.fn(() => false)
        const { host, change } = mount('', { isMarkdownVisual: () => true, editorProps: { handlePaste: delegated } })
        const source = '## 操作说明\n\n\tconst approved = true\n\n- **检查**'
        pasteText(host, source)
        expect(delegated).toHaveBeenCalledOnce()
        expect(host.querySelector('h2')?.textContent).toBe('操作说明')
        expect(host.querySelector('li strong')?.textContent).toBe('检查')
        expect(host.querySelector('pre')?.textContent).toContain('const approved = true')
        expect(change.mock.lastCall?.[0]).toContain('**检查**')
    })

    it('checks the current editing mode for keyboard and paste shortcuts and preserves literal Markdown on reopening', () => {
        let markdownVisual = false
        let editorView: Parameters<NonNullable<Parameters<typeof mountRichArticle>[2]['onDocumentTransaction']>>[0] | undefined
        const { host, change } = mount('', {
            isMarkdownVisual: () => markdownVisual,
            onDocumentTransaction(view) {
                editorView = view
            },
        })
        pasteText(host, '###')
        const view = editorView!
        const type = (text: string) => {
            const { from, to } = view.state.selection
            const transaction = () => view.state.tr.insertText(text, from, to)
            if (!view.someProp('handleTextInput', (handle) => handle(view, from, to, text, transaction))) view.dispatch(transaction())
        }
        type(' ')
        type('标题标记')
        pasteText(host, ' **原样文字**')
        expect(host.querySelector('h3,strong')).toBeNull()
        expect(host.querySelector('p')?.textContent).toBe('### 标题标记 **原样文字**')
        const literal = mount(change.mock.lastCall?.[0])
        expect(literal.editor).not.toBeNull()
        expect(literal.host.querySelector('p')?.textContent).toBe('### 标题标记 **原样文字**')

        markdownVisual = true
        expect(view.someProp('handleKeyDown', (handle) => handle(view, new KeyboardEvent('keydown', { key: 'Enter' })))).toBe(true)
        type('##')
        type(' ')
        type('真实标题')
        expect(host.querySelector('p')?.textContent).toBe('### 标题标记 **原样文字**')
        expect(host.querySelector('h2')?.textContent).toBe('真实标题')
    })

    it('clears text formatting and heading styles and supports reversible list indentation', () => {
        const toolbar = vi.fn()
        const heading = mount('## **操作说明**', { toolbar })
        expect(toolbar.mock.lastCall?.[0].canClearFormatting).toBe(true)
        expect(heading.editor!.clearFormatting()).toBe(true)
        expect(heading.host.querySelector('h2,strong')).toBeNull()
        expect(heading.host.querySelector('p')?.textContent).toBe('操作说明')
        expect(toolbar.mock.lastCall?.[0].canClearFormatting).toBe(false)

        const list = mount('', { toolbar })
        expect(list.editor!.insertMarkdown('- 第一项\n- 第二项')).toBe(true)
        expect(toolbar.mock.lastCall?.[0].canIndentList).toBe(true)
        expect(list.editor!.indentList()).toBe(true)
        expect(list.host.querySelector('li ul li')?.textContent).toBe('第二项')
        expect(toolbar.mock.lastCall?.[0].canOutdentList).toBe(true)
        expect(list.editor!.outdentList()).toBe(true)
        expect(list.host.querySelectorAll('ul > li')).toHaveLength(2)
        expect(list.host.querySelector('li ul')).toBeNull()
    })

    it('lets the image paste handler take priority and omits pending image markers from the draft', () => {
        const placeholder = 'article-paste:1'
        const { host, change, image } = mount('原来的正文', {
            isMarkdownVisual: () => true,
            editorProps: {
                handlePaste(view) {
                    const pending = view.state.schema.nodes.image.create({ src: placeholder, alt: '上传中' })
                    view.dispatch(view.state.tr.replaceSelectionWith(pending))
                    return true
                },
            },
        })
        pasteText(host, '## This text is handled by the delegated paste action')
        expect(image).toHaveBeenCalledWith(placeholder, '上传中')
        expect(host.querySelector('h2')).toBeNull()
        expect(change).toHaveBeenLastCalledWith('原来的正文')
    })
})
