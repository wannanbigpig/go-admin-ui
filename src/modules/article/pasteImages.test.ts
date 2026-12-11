import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Editor } from '@tiptap/vue-3'
import Image from '@tiptap/extension-image'
import StarterKit from '@tiptap/starter-kit'
import { createArticleImagePaste, isPastedImagePlaceholder, type ArticleImagePasteOptions } from './pasteImages'

const api = vi.hoisted(() => ({ uploadArticleFile: vi.fn() }))
vi.mock('@/api/article', () => api)

const parsedImage = Image.extend({
    parseHTML() {
        return [{ tag: 'span[data-article-src]', getAttrs: (element) => ({ src: element.dataset.articleSrc, alt: element.dataset.articleAlt }) }]
    },
    // 跟实际文章编辑器一样，测试也不应为未完成的节点生成可加载的地址。
    renderHTML({ node }) {
        return ['span', { 'data-image': node.attrs.src }, node.attrs.alt]
    },
}).configure({ inline: true })

const attachment = { uuid: '1234abcd', name: 'pasted.png', mime_type: 'image/png', size: 3 }
const removals: Array<() => void> = []

function mount(options: Partial<ArticleImagePasteOptions> = {}) {
    const element = document.createElement('div')
    document.body.append(element)
    const configuration: ArticleImagePasteOptions = {
        allowed: () => true,
        onAttachment: vi.fn(),
        onBusyChange: vi.fn(),
        onNotice: vi.fn(),
        pendingLabel: () => 'Uploading',
        ...options,
    }
    const paste = createArticleImagePaste(configuration)
    const editor = new Editor({
        element,
        extensions: [StarterKit, parsedImage],
        editorProps: paste.editorProps,
        onTransaction({ editor, transaction }) {
            if (transaction.docChanged) paste.reconcile(editor.view)
        },
    })
    removals.push(() => {
        paste.destroy()
        editor.destroy()
        element.remove()
    })
    const send = (html: string, text = '', files: File[] = []) => {
        const event = new Event('paste', { bubbles: true, cancelable: true })
        Object.defineProperty(event, 'clipboardData', {
            value: { files, items: [], getData: (type: string) => (type === 'text/html' ? html : type === 'text/plain' ? text : '') },
        })
        editor.view.dom.dispatchEvent(event)
    }
    return { editor, paste, send, configuration }
}

beforeEach(() => {
    api.uploadArticleFile.mockReset().mockResolvedValue(attachment)
})

afterEach(() => removals.splice(0).forEach((remove) => remove()))

describe('pasting article images', () => {
    it('keeps rich formatting and the exact inline position through upload, without loading external images', async () => {
        const { editor, send, configuration } = mount()
        send('<p>Start <strong>bold</strong> <img src="data:image/png;base64,AQID" alt="Diagram"> end <img src="https://external.example/asset.png" alt="External"></p>')
        expect(editor.getText()).toContain('Start bold')
        expect(isPastedImagePlaceholder(editor.view.dom.querySelector('[data-image]')?.getAttribute('data-image') ?? '')).toBe(true)
        expect(editor.view.dom.querySelector('img, iframe')).toBeNull()
        await vi.waitFor(() => expect(configuration.onAttachment).toHaveBeenCalledWith(attachment))
        const paragraph = editor.view.dom.querySelector('p')!
        expect(paragraph.querySelector('strong')?.textContent).toBe('bold')
        expect(paragraph.querySelector('[data-image]')?.getAttribute('data-image')).toBe('attachment:1234abcd')
        expect(paragraph.textContent).toBe('Start bold Diagram end External')
        expect(api.uploadArticleFile).toHaveBeenCalledTimes(1)
        expect(api.uploadArticleFile.mock.calls[0][0]).toMatchObject({ type: 'image/png', size: 3 })
        expect(configuration.onNotice).toHaveBeenCalledWith('unsupported')
        expect(configuration.onBusyChange).toHaveBeenNthCalledWith(1, true)
        expect(configuration.onBusyChange).toHaveBeenNthCalledWith(2, false)
    })

    it('retains plain text and inserts native clipboard image files exactly once', async () => {
        const { editor, send, configuration } = mount()
        const image = new File([new Uint8Array([1, 2, 3])], 'screen.png', { type: 'image/png' })
        send('', 'Screenshot:', [image])
        await vi.waitFor(() => expect(configuration.onAttachment).toHaveBeenCalledTimes(1))
        expect(editor.view.dom.querySelector('p')?.textContent).toBe('Screenshot:screen.png')
        expect(api.uploadArticleFile).toHaveBeenCalledWith(image, expect.any(AbortSignal))
    })

    it('uses one copy when an inline image is present in HTML and as a native file', async () => {
        const { editor, send, configuration } = mount()
        const image = new File([new Uint8Array([1, 2, 3])], 'screen.png', { type: 'image/png' })
        send('<p>Before <img src="data:image/png;base64,AQID" alt="Diagram"> after</p>', '', [image])
        await vi.waitFor(() => expect(configuration.onAttachment).toHaveBeenCalledTimes(1))
        expect(editor.view.dom.querySelectorAll('[data-image]')).toHaveLength(1)
        expect(api.uploadArticleFile).toHaveBeenCalledTimes(1)
    })

    it('keeps alternative text for images denied by permission or attachment capacity', () => {
        const denied = mount({ allowed: () => false })
        const limited = mount({ remainingAttachments: () => 0 })
        for (const [fixture, cause] of [
            [denied, 'permission'],
            [limited, 'limit'],
        ] as const) {
            fixture.send('<p>Before <img src="data:image/png;base64,AQID" alt="Picture"> After</p>')
            expect(fixture.editor.getText()).toBe('Before Picture After')
            expect(fixture.configuration.onNotice).toHaveBeenCalledWith(cause)
        }
        expect(api.uploadArticleFile).not.toHaveBeenCalled()
    })

    it('cleans failed placeholders and can retry via the same paste action', async () => {
        api.uploadArticleFile.mockRejectedValueOnce(new Error('upload unavailable'))
        const { editor, send, configuration } = mount()
        const clip = '<p>Before <img src="data:image/png;base64,AQID" alt="Diagram"> After</p>'
        send(clip)
        await vi.waitFor(() => expect(configuration.onNotice).toHaveBeenCalledWith('failed'))
        expect(editor.getText()).toBe('Before Diagram After')
        expect(editor.view.dom.querySelector('[data-image]')).toBeNull()
        send(clip)
        await vi.waitFor(() => expect(configuration.onAttachment).toHaveBeenCalledWith(attachment))
        expect(api.uploadArticleFile).toHaveBeenCalledTimes(2)
    })

    it('keeps the image description when the attachment limit is reached during upload', async () => {
        let complete!: (value: typeof attachment) => void
        api.uploadArticleFile.mockImplementationOnce(() => new Promise<typeof attachment>((resolve) => (complete = resolve)))
        let remaining = 1
        const { editor, send, configuration } = mount({ remainingAttachments: () => remaining })
        send('<p>Before <img src="data:image/png;base64,AQID" alt="Diagram"> After</p>')
        expect(api.uploadArticleFile).toHaveBeenCalledTimes(1)
        remaining = 0
        complete(attachment)
        await vi.waitFor(() => expect(configuration.onNotice).toHaveBeenCalledWith('limit'))
        expect(configuration.onAttachment).not.toHaveBeenCalled()
        expect(editor.getText()).toBe('Before Diagram After')
        expect(editor.view.dom.querySelector('[data-image]')).toBeNull()
    })

    it('aborts when a draft editor is closed and ignores a late upload response', async () => {
        let complete: (value: typeof attachment) => void
        api.uploadArticleFile.mockImplementationOnce(() => new Promise<typeof attachment>((resolve) => (complete = resolve)))
        const { editor, paste, send, configuration } = mount()
        send('<p><img src="data:image/png;base64,AQID" alt="Diagram"></p>')
        expect(api.uploadArticleFile).toHaveBeenCalledTimes(1)
        paste.destroy()
        editor.destroy()
        const signal: AbortSignal = api.uploadArticleFile.mock.calls[0][1]
        expect(signal.aborted).toBe(true)
        complete!(attachment)
        await Promise.resolve()
        expect(configuration.onAttachment).not.toHaveBeenCalled()
        expect(configuration.onBusyChange).toHaveBeenLastCalledWith(false)
    })

    it('resolves the original inline image when the paste is undone and redone after upload', async () => {
        let complete: (value: typeof attachment) => void
        api.uploadArticleFile.mockImplementationOnce(() => new Promise<typeof attachment>((resolve) => (complete = resolve)))
        const { editor, send, configuration } = mount()
        send('<p>Before <img src="data:image/png;base64,AQID" alt="Diagram"> after</p>')
        expect(editor.commands.undo()).toBe(true)
        complete!(attachment)
        await vi.waitFor(() => expect(configuration.onBusyChange).toHaveBeenLastCalledWith(false))
        expect(configuration.onAttachment).not.toHaveBeenCalled()
        expect(editor.commands.redo()).toBe(true)
        await vi.waitFor(() => expect(configuration.onAttachment).toHaveBeenCalledWith(attachment))
        expect(editor.view.dom.querySelector('p')?.textContent).toBe('Before Diagram after')
        expect(editor.view.dom.querySelector('[data-image]')?.getAttribute('data-image')).toBe('attachment:1234abcd')
    })
})
