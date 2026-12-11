import { Decoration, Extension, type Editor } from '@tiptap/vue-3'

export const markdownMarkerExtensionName = 'articleMarkdownMarkers'

const inlineSyntax = {
    bold: '**',
    italic: '*',
    strike: '~~',
    code: '`',
}

type MarkerKind = 'block' | 'inline' | 'divider'

export interface MarkdownMarker {
    syntax: string
    kind: MarkerKind
    closing: boolean
}

interface InlineMarkdownBlock {
    doc: Editor['state']['doc']
    from: number
    size: number
    host: HTMLElement
}

interface MarkdownMarkerOptions {
    enabled: () => boolean
    label: string
    activate: (pos: number, marker: MarkdownMarker) => void
    editing: () => InlineMarkdownBlock | undefined
}

function forEachInlineMarker(node: Editor['state']['doc'], emit: (offset: number, syntax: string, closing: boolean) => void) {
    if (!node.isTextblock || node.type.name === 'codeBlock') return
    // A mark may span multiple text nodes when a second mark overlaps it.
    const openMarks = new Map<string, string>()
    node.forEach((child, offset) => {
        for (const [name, syntax] of openMarks) {
            if (!child.marks.some((mark) => mark.type.name === name)) {
                emit(offset, syntax, true)
                openMarks.delete(name)
            }
        }
        for (const [name, syntax] of Object.entries(inlineSyntax)) {
            if (!openMarks.has(name) && child.marks.some((mark) => mark.type.name === name)) {
                emit(offset, syntax, false)
                openMarks.set(name, syntax)
            }
        }
    })
    for (const syntax of [...openMarks.values()].reverse()) emit(node.content.size, syntax, true)
}

export function closingMarkdownMarkerAt(position: Editor['state']['selection']['$from']): MarkdownMarker | undefined {
    if (!position.nodeBefore?.marks.length) return
    let syntax = ''
    forEachInlineMarker(position.parent, (offset, delimiter, closing) => {
        if (closing && offset === position.parentOffset) syntax += delimiter
    })
    if (syntax) return { syntax, kind: 'inline', closing: true }
}

function markdownMarkers(doc: Editor['state']['doc'], options: MarkdownMarkerOptions): Decoration[] {
    const decorations: Decoration[] = []
    const addMarker = (pos: number, syntax: string, kind: MarkerKind, side: number) => {
        decorations.push(
            Decoration.Widget(
                pos,
                (view, getPos) => {
                    const marker = view.dom.ownerDocument.createElement('button')
                    marker.type = 'button'
                    marker.tabIndex = -1
                    marker.contentEditable = 'false'
                    marker.className = `markdown-syntax-marker markdown-syntax-${kind}`
                    marker.dataset.syntax = syntax
                    marker.setAttribute('aria-label', options.label)
                    marker.addEventListener('mousedown', (event) => event.preventDefault())
                    marker.addEventListener('click', () => {
                        const position = getPos()
                        if (position !== undefined) options.activate(position, { syntax, kind, closing: kind === 'inline' && side === -2 })
                    })
                    return marker
                },
                { key: `article-markdown-${pos}-${syntax}-${side}-${decorations.length}`, side, ignoreSelection: true, stopEvent: () => true, marks: [] }
            )
        )
    }

    doc.descendants((node, pos) => {
        if (node.type.name === 'heading') addMarker(pos + 1, '#'.repeat(node.attrs.level), 'block', -3)
        if (node.type.name === 'horizontalRule') addMarker(pos, '---', 'divider', 0)
        if (node.type.name === 'blockquote') {
            let firstTextblockFound = false
            node.descendants((child, offset) => {
                if (firstTextblockFound) return false
                if (child.isTextblock) {
                    addMarker(pos + offset + 2, '>', 'block', -4)
                    firstTextblockFound = true
                    return false
                }
                return true
            })
        }
        forEachInlineMarker(node, (offset, syntax, closing) => addMarker(pos + 1 + offset, syntax, 'inline', closing ? -2 : -1))
    })
    return decorations
}

export function visualMarkdown(options: MarkdownMarkerOptions) {
    return Extension.create({
        name: markdownMarkerExtensionName,
        addDecorations() {
            return {
                create: ({ state }) => {
                    if (!options.enabled()) return []
                    const markers = markdownMarkers(state.doc, options)
                    const block = options.editing()
                    if (!block || block.doc !== state.doc) return markers
                    markers.push(
                        Decoration.Node(block.from, block.from + block.size, { style: 'display: none' }),
                        Decoration.Widget(block.from, () => block.host, { key: 'article-inline-markdown-source', side: -1, ignoreSelection: true, stopEvent: () => true })
                    )
                    return markers
                },
            }
        },
    })
}
