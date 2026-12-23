import { createNodeFromContent, Editor, getMarkRange, InputRule, PasteRule, type AnyExtension, type EditorOptions } from '@tiptap/vue-3'
import StarterKit from '@tiptap/starter-kit'
import Image from '@tiptap/extension-image'
import { TableKit } from '@tiptap/extension-table'
import { Markdown } from '@tiptap/markdown'
import { imageReference, renderArticleForEditing } from './markdown'
import { isPastedImagePlaceholder } from './pasteImages'
import { closingMarkdownMarkerAt, markdownMarkerExtensionName, visualMarkdown, type MarkdownMarker } from './visualMarkdown'

export type ArticleFormat = 'bold' | 'italic' | 'heading' | 'list' | 'quote' | 'code'
export type RichFormat = ArticleFormat | 'strike' | 'orderedList' | 'codeBlock' | 'horizontalRule'
export type ArticleTextStyle = 'paragraph' | 1 | 2 | 3 | 4 | 5 | 6
export type ArticleTableAction = 'addRow' | 'addRowBefore' | 'deleteRow' | 'addColumn' | 'addColumnBefore' | 'deleteColumn' | 'deleteTable'

const formatNodes = {
    bold: 'bold',
    italic: 'italic',
    heading: 'heading',
    list: 'bulletList',
    quote: 'blockquote',
    code: 'code',
    strike: 'strike',
    orderedList: 'orderedList',
    codeBlock: 'codeBlock',
    horizontalRule: 'horizontalRule',
    link: 'link',
} satisfies Record<RichFormat | 'link', string>

export interface RichToolbarState {
    formats: (RichFormat | 'link')[]
    style: ArticleTextStyle | undefined
    canUndo: boolean
    canRedo: boolean
    canClearFormatting: boolean
    canIndentList: boolean
    canOutdentList: boolean
    inTable: boolean
}

const formattedBlocks = new Set(['heading', 'blockquote', 'bulletList', 'orderedList', 'codeBlock'])

function hasFormatting({ doc, selection, storedMarks }: Editor['state']) {
    if (selection.empty && (storedMarks?.length || selection.$from.marks().length)) return true
    return selection.ranges.some(({ $from, $to }) => {
        let found = false
        doc.nodesBetween($from.pos, $to.pos, (node) => {
            found ||= formattedBlocks.has(node.type.name) || (!selection.empty && node.isInline && node.marks.length > 0)
            return !found
        })
        return found
    })
}

function toolbarState(editor: Pick<Editor, 'isActive' | 'getAttributes' | 'can' | 'state'>): RichToolbarState {
    const heading = editor.isActive('heading') ? (editor.getAttributes('heading').level as Exclude<ArticleTextStyle, 'paragraph'>) : undefined
    const formats = (Object.keys(formatNodes) as (RichFormat | 'link')[]).filter((action) => (action === 'heading' ? heading === 2 : editor.isActive(formatNodes[action])))
    const can = editor.can()
    return {
        formats,
        style: heading ?? (editor.isActive('paragraph') ? 'paragraph' : undefined),
        canUndo: can.undo(),
        canRedo: can.redo(),
        canClearFormatting: hasFormatting(editor.state),
        canIndentList: can.sinkListItem('listItem'),
        canOutdentList: can.liftListItem('listItem'),
        inTable: editor.isActive('table'),
    }
}

interface RichArticleOptions {
    label: string
    image: (src: string, alt: string) => { dom: HTMLElement; destroy: () => void }
    change: (markdown: string) => void
    tooLong: () => void
    toolbar?: (state: RichToolbarState) => void
    editorProps?: Pick<EditorOptions['editorProps'], 'transformPastedHTML' | 'handlePaste'>
    isMarkdownVisual?: () => boolean
    onDocumentTransaction?: (view: Editor['view']) => void
    editMarkdownLabel?: string
    canEditMarkdownBlock?: () => boolean
    onEditMarkdownBlock?: (source: string, offset: number, host: HTMLElement) => void
}

function normalizeLink(value: string) {
    const href = value.trim()
    if (!href || /[\s<>\\]/u.test(href)) return undefined
    if (/^https?:\/\//iu.test(href)) {
        try {
            if (!new URL(href).hostname) return undefined
        } catch {
            return undefined
        }
    } else if (!/^(?:mailto:.+|#.*)$/iu.test(href)) {
        return undefined
    }
    // Markdown serializers delimit destinations with parentheses.
    return href.replaceAll('(', '%28').replaceAll(')', '%29')
}

function linkSelection(editor: Editor) {
    const { doc, schema, selection } = editor.state
    const { from, to, $from } = selection
    const link = selection.empty ? getMarkRange($from, schema.marks.link) : undefined
    const range = link || { from, to }
    const href: string = link ? (doc.resolve(link.from).nodeAfter?.marks.find((mark) => mark.type === schema.marks.link)?.attrs.href ?? '') : (editor.getAttributes('link').href ?? '')
    return { href, text: doc.textBetween(range.from, range.to, '\n'), range }
}

function withMarkdownShortcuts(extension: AnyExtension, enabled: () => boolean): AnyExtension {
    const guarded = extension.extend({
        addExtensions() {
            return this.parent?.().map((child) => withMarkdownShortcuts(child, enabled)) ?? []
        },
        addInputRules() {
            // Rules are registered only on mount. Check the current mode during each edit.
            return this.parent?.().map((rule) => new InputRule({ ...rule, handler: (input) => (enabled() ? rule.handler(input) : null) })) ?? []
        },
        addPasteRules() {
            return this.parent?.().map((rule) => new PasteRule({ ...rule, handler: (input) => (enabled() ? rule.handler(input) : null) })) ?? []
        },
    })
    if (guarded.name !== 'paragraph') return guarded
    return guarded.extend({
        renderMarkdown(node, helpers, context) {
            const text = this.parent?.(node, helpers, context) ?? ''
            // The base serializer escapes inline marks. Protect literal paragraph prefixes too.
            return text.replace(/^( {0,3})(?=#{1,6}(?:[ \t]|$)|[-+](?:[ \t]|$)|-{3,}[ \t]*$|=+[ \t]*$|\|? *:?-+(?: *\||: *\|))/gm, '$1\\').replace(/^( {0,3}\d{1,9})(?=[.)](?:[ \t]|$))/gm, '$1\\')
        },
    })
}

function normalizeTableHeader(tr: Editor['state']['tr']) {
    const { $from } = tr.selection
    for (let depth = $from.depth; depth > 0; depth--) {
        const table = $from.node(depth)
        if (table.type.name !== 'table') continue
        const { tableHeader, tableCell } = table.type.schema.nodes
        const start = $from.start(depth)
        // GFM stores the first row as the header. Keep all subsequent rows as body cells.
        table.forEach((row, rowOffset, rowIndex) => {
            const type = rowIndex === 0 ? tableHeader : tableCell
            row.forEach((cell, cellOffset) => {
                if (cell.type !== type) tr.setNodeMarkup(start + rowOffset + 1 + cellOffset, type)
            })
        })
        break
    }
    return true
}

function parseMarkdownForEditing(editor: Editor, html: string) {
    if (!editor.markdown) return
    const parsed = createNodeFromContent(html, editor.schema, { slice: false })
    if (renderArticleForEditing(editor.markdown.serialize(parsed.toJSON())) === html) return parsed
}

function serializeMarkdownBlock(editor: Editor, block: Editor['state']['doc']) {
    return editor.markdown?.serialize({ type: 'doc', content: [block.toJSON()] }) ?? ''
}

function markdownMarkerOffset(editor: Editor, from: number, pos: number, source: string, marker: MarkdownMarker, backspace: boolean) {
    const { doc, schema } = editor.state
    const position = doc.resolve(pos)
    // 用临时事务探测当前文档位置的源码坐标，源码校验通过后才使用探测位置。
    const probe = '\uE000'
    if (position.parent.isTextblock && !source.includes(probe)) {
        const adjacent = marker.closing ? position.nodeBefore : position.nodeAfter
        const marks = marker.kind === 'inline' ? adjacent?.marks : undefined
        const block = editor.state.tr.insert(pos, schema.text(probe, marks)).doc.nodeAt(from)
        if (block) {
            const tagged = serializeMarkdownBlock(editor, block)
            const offset = tagged.indexOf(probe)
            if (offset >= 0 && tagged.replace(probe, '') === source) {
                if (marker.closing && source.startsWith(marker.syntax, offset)) {
                    const markerEnd = offset + marker.syntax.length
                    const lastCharacter = marker.syntax.slice(-1)
                    let runEnd = markerEnd
                    // A code span can serialize to more backticks than its visible marker shows.
                    if (backspace) {
                        while (source[runEnd] === lastCharacter) runEnd++
                    }
                    return { offset: runEnd, atClosingDelimiter: runEnd === markerEnd }
                }
                const before = source.slice(0, offset)
                if (marker.kind === 'block' && before.trimEnd().endsWith(marker.syntax)) return { offset: before.trimEnd().length, atClosingDelimiter: false }
                return { offset, atClosingDelimiter: false }
            }
        }
    }
    const index = marker.closing ? source.lastIndexOf(marker.syntax) : source.indexOf(marker.syntax)
    return { offset: index < 0 ? 0 : index + marker.syntax.length, atClosingDelimiter: false }
}

export function mountRichArticle(host: HTMLElement, source: string, options: RichArticleOptions) {
    const isMarkdownVisual = () => options.isMarkdownVisual?.() ?? false
    let activeMarkdownBlock: { doc: Editor['state']['doc']; from: number; size: number; source: string; host: HTMLElement } | undefined
    const cancelMarkdownBlock = () => {
        if (!activeMarkdownBlock) return
        activeMarkdownBlock = undefined
        editor.commands.updateDecorations(markdownMarkerExtensionName)
    }
    const editMarkdownBlock = (pos: number, marker: MarkdownMarker, backspace = false) => {
        if (activeMarkdownBlock || !isMarkdownVisual() || !options.onEditMarkdownBlock || options.canEditMarkdownBlock?.() === false || !editor.markdown) return false
        const { doc } = editor.state
        const position = doc.resolve(pos)
        const from = position.depth ? position.before(1) : pos
        const node = doc.nodeAt(from)
        if (!node) return false
        const blockSource = serializeMarkdownBlock(editor, node)
        const { offset, atClosingDelimiter } = markdownMarkerOffset(editor, from, pos, blockSource, marker, backspace)
        const inlineHost = host.ownerDocument.createElement('div')
        inlineHost.className = 'markdown-inline-source-host'
        activeMarkdownBlock = { doc, from, size: node.nodeSize, source: blockSource, host: inlineHost }
        editor.commands.updateDecorations(markdownMarkerExtensionName)
        if (backspace && atClosingDelimiter) {
            options.onEditMarkdownBlock(blockSource.slice(0, offset - 1) + blockSource.slice(offset), offset - 1, inlineHost)
        } else {
            options.onEditMarkdownBlock(blockSource, offset, inlineHost)
        }
        return true
    }
    const articleImage = Image.extend({
        parseHTML() {
            return [
                {
                    tag: 'span[data-article-src]',
                    getAttrs: (element) => ({
                        src: element.dataset.articleSrc,
                        alt: element.dataset.articleAlt ?? '',
                        title: element.dataset.articleTitle || null,
                    }),
                },
            ]
        },
        renderHTML({ node }) {
            return ['span', { 'data-article-src': node.attrs.src, 'data-article-alt': node.attrs.alt, 'data-article-title': node.attrs.title || '' }]
        },
        renderMarkdown(node, helpers, context) {
            const src = String(node.attrs?.src ?? '')
            if (isPastedImagePlaceholder(src)) return ''
            if (src.startsWith('attachment:') && !node.attrs?.title) {
                return imageReference(String(node.attrs?.alt ?? ''), src.slice('attachment:'.length))
            }
            return this.parent?.(node, helpers, context) ?? ''
        },
        addNodeView() {
            return ({ node }) => options.image(String(node.attrs.src), String(node.attrs.alt || ''))
        },
    }).configure({ inline: true })

    // Use the same safe parse/serialize round-trip as opening a saved document.
    // Unsupported structures fall through to the editor's ordinary plain-text paste.
    const insertMarkdown = (text: string, formattingOnly = false): boolean => {
        const html = renderArticleForEditing(text)
        if (!html || (formattingOnly && !html.replace(/<\/?p>/g, '').includes('<')) || !parseMarkdownForEditing(editor, html)) return false
        return editor.commands.insertContent(html)
    }
    const html = renderArticleForEditing(source)
    const editor: Editor = new Editor({
        element: host,
        extensions: [
            StarterKit.configure({
                link: {
                    openOnClick: false,
                    autolink: false,
                    linkOnPaste: false,
                    protocols: ['attachment'],
                    isAllowedUri: (href, { defaultValidate }) => defaultValidate(href) && (Boolean(normalizeLink(href)) || /^attachment:/iu.test(href)),
                },
                underline: false,
                trailingNode: false,
            }),
            TableKit,
            articleImage,
        ]
            .map((extension) => withMarkdownShortcuts(extension, isMarkdownVisual))
            .concat(Markdown, visualMarkdown({ enabled: isMarkdownVisual, label: options.editMarkdownLabel ?? options.label, activate: editMarkdownBlock, editing: () => activeMarkdownBlock })),
        content: html,
        injectCSS: false,
        editorProps: {
            ...options.editorProps,
            attributes: { role: 'textbox', 'aria-multiline': 'true', 'aria-label': options.label },
            handleKeyDown(view, event) {
                if (!isMarkdownVisual() || event.key !== 'Backspace' || view.composing || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false
                const { selection } = view.state
                if (!selection.empty) return false
                const marker = closingMarkdownMarkerAt(selection.$from)
                return marker ? editMarkdownBlock(selection.from, marker, true) : false
            },
            handlePaste(view, event, slice): boolean {
                if (options.editorProps?.handlePaste?.(view, event, slice)) return true
                if (!isMarkdownVisual() || editor.isActive('codeBlock')) return false
                const clipboard = event.clipboardData
                if (!clipboard || clipboard.files.length || clipboard.getData('text/html')) return false
                return insertMarkdown(clipboard.getData('text/plain'), true)
            },
        },
        onTransaction({ editor, transaction }) {
            if (options.toolbar) options.toolbar(toolbarState(editor))
            if (transaction.docChanged) options.onDocumentTransaction?.(editor.view)
        },
        onUpdate({ editor, transaction }) {
            const markdown = editor.getMarkdown()
            if (Array.from(markdown).length > 100000) {
                editor.commands.setContent(transaction.before, { emitUpdate: false })
                options.tooLong()
                return
            }
            options.change(markdown)
        },
    })
    // Older Markdown can use constructs this editor cannot serialize. Keep the original source intact.
    if (renderArticleForEditing(editor.getMarkdown()) !== html) {
        editor.destroy()
        return null
    }
    if (options.toolbar) options.toolbar(toolbarState(editor))
    return {
        // 退格键打开源码时传给输入框的内容已被编辑，需与原始段落比较。
        hasMarkdownBlockChange(source: string) {
            return activeMarkdownBlock !== undefined && source !== activeMarkdownBlock.source
        },
        replaceMarkdownBlock(source: string): 'applied' | 'unsupported' | 'stale' | 'tooLong' {
            if (!isMarkdownVisual() || !editor.markdown || !activeMarkdownBlock || activeMarkdownBlock.doc !== editor.state.doc) return 'stale'
            if (source === activeMarkdownBlock.source) {
                cancelMarkdownBlock()
                return 'applied'
            }
            const html = renderArticleForEditing(source)
            const replacement = html ? parseMarkdownForEditing(editor, html) : null
            if (html && !replacement) return 'unsupported'

            const { from, size } = activeMarkdownBlock
            const tr = editor.state.tr.replaceWith(from, from + size, replacement?.content ?? [])
            if (Array.from(editor.markdown.serialize(tr.doc.toJSON())).length > 100000) return 'tooLong'
            activeMarkdownBlock = undefined
            editor.view.dispatch(tr)
            return 'applied'
        },
        cancelMarkdownBlock,
        refreshMarkdownMarkers() {
            if (!isMarkdownVisual()) activeMarkdownBlock = undefined
            editor.commands.updateDecorations(markdownMarkerExtensionName)
        },
        format(action: RichFormat) {
            if (action === 'horizontalRule' && editor.isActive('table')) return
            const chain = editor.chain().focus()
            const commands = {
                bold: () => chain.toggleBold(),
                italic: () => chain.toggleItalic(),
                heading: () => chain.toggleHeading({ level: 2 }),
                list: () => chain.toggleBulletList(),
                quote: () => chain.toggleBlockquote(),
                code: () => chain.toggleCode(),
                strike: () => chain.toggleStrike(),
                orderedList: () => chain.toggleOrderedList(),
                codeBlock: () => chain.toggleCodeBlock(),
                horizontalRule: () => chain.setHorizontalRule(),
            }
            commands[action]().run()
        },
        setTextStyle(style: ArticleTextStyle) {
            const chain = editor.chain().focus()
            if (style === 'paragraph') chain.setParagraph().run()
            else chain.setHeading({ level: style }).run()
        },
        undo() {
            editor.chain().focus().undo().run()
        },
        redo() {
            editor.chain().focus().redo().run()
        },
        clearFormatting() {
            if (!hasFormatting(editor.state)) return false
            return editor
                .chain()
                .focus()
                .unsetAllMarks()
                .command(({ tr }) => {
                    const { $from, empty } = tr.selection
                    if (empty) {
                        for (const mark of $from.marks()) {
                            const range = getMarkRange($from, mark.type, mark.attrs)
                            if (range) tr.removeMark(range.from, range.to, mark.type)
                        }
                    }
                    tr.setStoredMarks([])
                    return true
                })
                .clearNodes()
                .run()
        },
        indentList() {
            return editor.chain().focus().sinkListItem('listItem').run()
        },
        outdentList() {
            return editor.chain().focus().liftListItem('listItem').run()
        },
        getLink() {
            const { href, text } = linkSelection(editor)
            return { href, text }
        },
        setLink(url: string, label?: string) {
            const href = normalizeLink(url)
            if (!href) return false
            const { range, text } = linkSelection(editor)
            const nextText = label?.trim() || text || url.trim()
            const chain = editor.chain().focus()
            if (nextText !== text) return chain.insertContentAt(range, { type: 'text', text: nextText, marks: [{ type: 'link', attrs: { href } }] }).run()
            return chain.setTextSelection(range).setLink({ href }).run()
        },
        unsetLink() {
            return editor.chain().focus().setTextSelection(linkSelection(editor).range).unsetLink().run()
        },
        insertTable() {
            // GFM does not represent tables nested inside another table cell.
            if (editor.isActive('table')) return false
            return editor.chain().focus().insertTable({ rows: 3, cols: 3, withHeaderRow: true }).run()
        },
        table(action: ArticleTableAction) {
            const chain = editor.chain().focus()
            const restoreHeader = ({ tr }: { tr: Editor['state']['tr'] }) => normalizeTableHeader(tr)
            const commands = {
                addRow: () => chain.addRowAfter().command(restoreHeader),
                addRowBefore: () => chain.addRowBefore().command(restoreHeader),
                deleteRow: () => chain.deleteRow().command(restoreHeader),
                addColumn: () => chain.addColumnAfter(),
                addColumnBefore: () => chain.addColumnBefore(),
                deleteColumn: () => chain.deleteColumn(),
                deleteTable: () => chain.deleteTable(),
            }
            return commands[action]().run()
        },
        insertMarkdown,
        insertImage(uuid: string, alt: string) {
            editor
                .chain()
                .focus()
                .setImage({ src: 'attachment:' + uuid, alt })
                .run()
        },
        focus() {
            editor.commands.focus()
        },
        destroy() {
            editor.destroy()
        },
    }
}
