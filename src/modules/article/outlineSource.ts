export function sourceHeadingOffsets(source: string, lines: readonly number[]): number[] {
    if (!lines.length) return []
    const starts = [0]
    for (let offset = source.indexOf('\n'); offset !== -1; offset = source.indexOf('\n', offset + 1)) {
        starts.push(offset + 1)
    }
    return lines.map((line) => starts[line] ?? source.length)
}

export function measureSourceOffsets(input: HTMLTextAreaElement, offsets: readonly number[]): number[] {
    if (!offsets.length) return []
    const { ownerDocument, value } = input
    const style = getComputedStyle(input)
    const mirror = ownerDocument.createElement('div')
    Object.assign(mirror.style, {
        position: 'fixed',
        inset: '0 auto auto 0',
        visibility: 'hidden',
        boxSizing: 'border-box',
        width: input.clientWidth + 'px',
        font: style.font,
        lineHeight: style.lineHeight,
        letterSpacing: style.letterSpacing,
        padding: style.padding,
        whiteSpace: 'pre-wrap',
        wordBreak: style.wordBreak,
        overflowWrap: style.overflowWrap,
        tabSize: style.tabSize,
    })
    // Keep the final line measurable even when the source ends with a newline.
    const text = ownerDocument.createTextNode(value + '\u200b')
    mirror.append(text)
    ownerDocument.body.append(mirror)
    try {
        const top = mirror.getBoundingClientRect().top
        const range = ownerDocument.createRange()
        return offsets.map((offset) => {
            const start = Math.min(Math.max(0, offset), value.length)
            range.setStart(text, start)
            range.setEnd(text, start + 1)
            return range.getBoundingClientRect().top - top
        })
    } finally {
        mirror.remove()
    }
}
