import type { Editor } from '@tiptap/vue-3'
import { uploadArticleFile, type ArticleAttachment } from '@/api/article'
import { isArticleImage } from './markdown'

const clipboardPrefix = 'article-paste:'
const maxPasteImages = 10
const maxImageBytes = 10 * 1024 * 1024

export type ArticlePasteNotice = 'permission' | 'unsupported' | 'limit' | 'failed'

export interface ArticleImagePasteOptions {
    allowed: () => boolean
    remainingAttachments?: () => number
    hasAttachment?: (uuid: string) => boolean
    onAttachment: (file: ArticleAttachment) => void
    onBusyChange: (busy: boolean) => void
    onNotice: (cause: ArticlePasteNotice) => void
    pendingLabel: () => string
}

type PasteEditorProps = Pick<Editor['options']['editorProps'], 'transformPastedHTML' | 'handlePaste'>
type PasteView = Parameters<NonNullable<PasteEditorProps['handlePaste']>>[0]

interface ImageMarker {
    token: string
    alt: string
}

interface ClipboardImage extends ImageMarker {
    source: string
}

interface EmbeddedImage {
    mime: string
    base64: string
    size: number
}

interface PasteUpload {
    image: ClipboardImage
    input: File | EmbeddedImage
}

export const isPastedImagePlaceholder = (source: string) => source.startsWith(clipboardPrefix)

function embeddedImage(source: string): EmbeddedImage | undefined {
    const prefix = /^data:(image\/[a-z]+);base64,/i.exec(source)
    if (!prefix || !isArticleImage(prefix[1])) return
    const base64 = source.slice(prefix[0].length).replace(/[\t\n\r ]/g, '')
    const size = Math.floor(base64.replace(/=+$/, '').length * 0.75)
    return { mime: prefix[1].toLowerCase(), base64, size }
}

function asFile(input: PasteUpload['input']): File {
    if (input instanceof File) return input
    const bytes = Uint8Array.from(atob(input.base64), (character) => character.charCodeAt(0))
    const extension = input.mime === 'image/jpeg' ? 'jpg' : input.mime.slice('image/'.length)
    return new File([bytes], `pasted-image.${extension}`, { type: input.mime })
}

function imageFiles(clipboard: DataTransfer | null): File[] {
    if (!clipboard) return []
    const files = Array.from(clipboard.files)
    return (files.length ? files : Array.from(clipboard.items, (item) => item.getAsFile())).filter((file): file is File => Boolean(file?.type.startsWith('image/')))
}

function findImage(view: PasteView, token: string) {
    let pos = -1
    view.state.doc.descendants((node, position) => {
        if (node.type.name === 'image' && node.attrs.src === token) pos = position
    })
    return pos
}

/**
 * 交给编辑器解析普通剪贴板内容，只替换其中的图片。
 * 上传结束按临时节点查找落点，编辑、撤销或切稿不会把图片插到其他位置。
 */
export function createArticleImagePaste(options: ArticleImagePasteOptions) {
    const clipboardImages = new Map<string, ClipboardImage>()
    const controller = new AbortController()
    const queue: Array<{ view: PasteView; upload: PasteUpload }> = []
    const removed = new Map<string, { image: ImageMarker; attachment?: ArticleAttachment }>()
    let nextToken = 0
    let omittedImages = false
    let uploading = false
    let reconcileScheduled = false

    function makeImage(source: string, alt: string): ClipboardImage {
        return { token: clipboardPrefix + ++nextToken, source, alt: alt.trim().slice(0, 300) }
    }

    function transformPastedHTML(html: string, view: PasteView) {
        clipboardImages.clear()
        omittedImages = false
        // 模板内容处于惰性文档。清理带资源地址的节点之后再交给 ProseMirror 解析。
        const template = view.dom.ownerDocument.createElement('template')
        template.innerHTML = html
        template.content.querySelectorAll('iframe, object, embed, video, audio, source, svg, script, style, link, base, meta, template').forEach((node) => node.remove())
        for (const element of template.content.querySelectorAll('span[data-article-src]')) {
            const source = element.getAttribute('data-article-src') ?? ''
            if (source.startsWith('attachment:') && options.hasAttachment?.(source.slice('attachment:'.length))) continue
            const alt = element.getAttribute('data-article-alt') ?? ''
            element.replaceWith(view.dom.ownerDocument.createTextNode(alt))
        }
        for (const element of template.content.querySelectorAll('img')) {
            const alt = element.getAttribute('alt') ?? ''
            if (clipboardImages.size >= maxPasteImages) {
                element.replaceWith(view.dom.ownerDocument.createTextNode(alt.slice(0, 300)))
                omittedImages = true
                continue
            }
            const image = makeImage(element.getAttribute('src') ?? '', alt)
            clipboardImages.set(image.token, image)
            const placeholder = view.dom.ownerDocument.createElement('span')
            placeholder.setAttribute('data-article-src', image.token)
            placeholder.setAttribute('data-article-alt', options.pendingLabel())
            element.replaceWith(placeholder)
        }
        return template.innerHTML
    }

    function settleImage(view: PasteView, image: ImageMarker, attachment?: ArticleAttachment) {
        if (view.isDestroyed || controller.signal.aborted) return false
        const pos = findImage(view, image.token)
        if (pos < 0) return false
        const node = view.state.doc.nodeAt(pos)
        if (!node) return false
        const tr = view.state.tr.setMeta('addToHistory', false)
        const wording = image.alt || attachment?.name
        if (attachment) {
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, src: `attachment:${attachment.uuid}`, alt: wording })
        } else if (wording) {
            tr.replaceWith(pos, pos + node.nodeSize, view.state.schema.text(wording))
        } else {
            tr.delete(pos, pos + node.nodeSize)
        }
        view.dispatch(tr)
        return findImage(view, image.token) < 0
    }

    function keepResultForRedo({ token, alt }: ImageMarker, attachment?: ArticleAttachment) {
        removed.set(token, { image: { token, alt }, attachment })
    }

    function reconcile(view: PasteView) {
        if (!removed.size || reconcileScheduled || controller.signal.aborted) return
        reconcileScheduled = true
        queueMicrotask(() => {
            reconcileScheduled = false
            if (view.isDestroyed || controller.signal.aborted) return
            // 撤销时没有临时节点可替换，重做恢复节点时再应用已完成的结果。
            for (const [token, { image, attachment }] of removed) {
                if (findImage(view, token) < 0) continue
                removed.delete(token)
                if (attachment && (options.remainingAttachments?.() ?? 50) > 0 && settleImage(view, image, attachment)) {
                    options.onAttachment(attachment)
                } else {
                    settleImage(view, image)
                    if (attachment) options.onNotice('limit')
                }
            }
        })
    }

    async function processImages() {
        if (uploading || !queue.length) return
        uploading = true
        options.onBusyChange(true)
        let failed = false
        try {
            while (queue.length && !controller.signal.aborted) {
                // 保持当前项占用一个额度，直到它上传或被撤销。
                const { view, upload } = queue[0]
                try {
                    if (view.isDestroyed) continue
                    if (findImage(view, upload.image.token) < 0) {
                        keepResultForRedo(upload.image)
                        continue
                    }
                    const attachment = await uploadArticleFile(asFile(upload.input), controller.signal)
                    if (controller.signal.aborted) break
                    if (!attachment.uuid || !isArticleImage(attachment.mime_type)) throw new Error('Invalid uploaded image')
                    if ((options.remainingAttachments?.() ?? 50) <= 0) {
                        settleImage(view, upload.image)
                        options.onNotice('limit')
                        continue
                    }
                    if (settleImage(view, upload.image, attachment)) options.onAttachment(attachment)
                    else if (!view.isDestroyed) {
                        if (findImage(view, upload.image.token) >= 0) throw new Error('Image could not be inserted')
                        keepResultForRedo(upload.image, attachment)
                    }
                } catch {
                    if (controller.signal.aborted) break
                    if (!settleImage(view, upload.image)) keepResultForRedo(upload.image)
                    failed = true
                } finally {
                    queue.shift()
                }
            }
        } finally {
            uploading = false
            if (!controller.signal.aborted) {
                options.onBusyChange(false)
                if (failed) options.onNotice('failed')
            }
        }
    }

    const handlePaste: NonNullable<PasteEditorProps['handlePaste']> = (view, event, slice) => {
        const fromHTML: ClipboardImage[] = []
        slice.content.descendants((node) => {
            const image = node.type.name === 'image' ? clipboardImages.get(String(node.attrs.src)) : undefined
            if (image) fromHTML.push(image)
        })
        clipboardImages.clear()
        const files = imageFiles(event.clipboardData)
        if (!fromHTML.length && !files.length) {
            if (omittedImages) options.onNotice('limit')
            return false
        }
        if (controller.signal.aborted || !view.state.schema.nodes.image) return false

        const notices = new Set<ArticlePasteNotice>()
        if (omittedImages) notices.add('limit')
        const capacity = Math.min(maxPasteImages, Math.max(0, (options.remainingAttachments?.() ?? 50) - queue.length), Math.max(0, maxPasteImages - queue.length))
        const allowed = options.allowed()
        const tr = view.state.tr
        if (slice.size) tr.replaceSelection(slice)
        const uploads: PasteUpload[] = []

        function schedule(image: ClipboardImage, input: File | EmbeddedImage | undefined) {
            if (!input || (input instanceof File && !isArticleImage(input.type)) || input.size === 0) notices.add('unsupported')
            else if (!allowed) notices.add('permission')
            else if (input.size > maxImageBytes || uploads.length >= capacity) notices.add('limit')
            else uploads.push({ image, input })
        }

        for (const image of fromHTML) {
            const data = embeddedImage(image.source)
            if (data) {
                const duplicate = files.findIndex((file) => file.type === data.mime && file.size === data.size)
                if (duplicate >= 0) files.splice(duplicate, 1)
            }
            // 应用剪贴板中的本地二进制内容，不尝试下载 HTML 中的图片地址。
            const local = !image.source || /^(?:blob:|cid:|file:)/i.test(image.source)
            schedule(image, data ?? (local || (fromHTML.length === 1 && files.length === 1) ? files.shift() : undefined))
        }
        if (!fromHTML.length) {
            for (const file of files.slice(0, maxPasteImages)) {
                const image = makeImage('', file.name)
                const before = uploads.length
                schedule(image, file)
                if (uploads.length > before) {
                    tr.replaceSelectionWith(view.state.schema.nodes.image.create({ src: image.token, alt: options.pendingLabel() }))
                }
            }
            if (files.length > maxPasteImages) notices.add('limit')
        }

        const wanted = new Set(uploads.map(({ image }) => image.token))
        const dropped: Array<{ pos: number; end: number; text: string }> = []
        const altByToken = new Map(fromHTML.map((image) => [image.token, image.alt]))
        tr.doc.descendants((node, pos) => {
            const token = node.type.name === 'image' ? String(node.attrs.src) : ''
            if (altByToken.has(token) && !wanted.has(token)) dropped.push({ pos, end: pos + node.nodeSize, text: altByToken.get(token) ?? '' })
        })
        for (const { pos, end, text } of dropped.reverse()) {
            if (text) tr.replaceWith(pos, end, view.state.schema.text(text))
            else tr.delete(pos, end)
        }
        if (tr.docChanged) view.dispatch(tr.scrollIntoView().setMeta('paste', true).setMeta('uiEvent', 'paste'))
        for (const upload of uploads) {
            if (findImage(view, upload.image.token) >= 0) queue.push({ view, upload })
        }
        void processImages()
        for (const notice of notices) options.onNotice(notice)
        return true
    }

    return {
        editorProps: { transformPastedHTML, handlePaste } satisfies PasteEditorProps,
        reconcile,
        destroy() {
            controller.abort()
            queue.length = 0
            clipboardImages.clear()
            removed.clear()
            if (uploading) options.onBusyChange(false)
        },
    }
}
