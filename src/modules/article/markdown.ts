import MarkdownIt from 'markdown-it'

const markdown = new MarkdownIt({ html: false })
const originalLink = markdown.validateLink.bind(markdown)
markdown.validateLink = (url) => originalLink(url) && /^(https?:\/\/|mailto:|#|attachment:)/i.test(url)
markdown.renderer.rules.link_open = (tokens, index, options, env, renderer) => {
    const token = tokens[index]
    // 同一组 tokens 会重复渲染，链接属性始终设置为同一个值。
    if (!env?.forEditor && String(token.attrGet('href') || '').startsWith('attachment:')) token.attrSet('href', '#')
    token.attrSet('rel', 'noreferrer noopener')
    return renderer.renderToken(tokens, index, options)
}

export const isArticleImage = (mime: string) => /^image\/(?:png|jpeg|webp|gif|avif)$/i.test(mime)
export const imageReference = (name: string, uuid: string) => `![${name.replace(/[[\]\\]/g, '\\$&')}](attachment:${uuid})`

// 只有已绑定附件且通过本次读取权限的图片才产生可加载地址。
markdown.renderer.rules.image = (tokens, index, options, env, renderer) => {
    const token = tokens[index]
    const source = String(token.attrGet('src') || '')
    const alt = markdown.utils.escapeHtml(renderer.renderInlineAsText(token.children || [], options, env))
    if (env?.forEditor) {
        const title = markdown.utils.escapeHtml(String(token.attrGet('title') || ''))
        return `<span data-article-src="${markdown.utils.escapeHtml(source)}" data-article-alt="${alt}" data-article-title="${title}"></span>`
    }
    const urls = env?.images as ReadonlyMap<string, string> | undefined
    const url = source.startsWith('attachment:') ? urls?.get(source.slice('attachment:'.length)) : undefined
    return url ? `<img src="${markdown.utils.escapeHtml(url)}" alt="${alt}">` : alt
}

export function prepareArticleMarkdown(source: string) {
    const env = {}
    const tokens = markdown.parse(source, env)
    return (images?: ReadonlyMap<string, string>) => markdown.renderer.render(tokens, markdown.options, { ...env, images })
}

export const renderArticleMarkdown = (source: string, images?: ReadonlyMap<string, string>) => prepareArticleMarkdown(source)(images)

// 编辑器仅接收与阅读页相同的安全 HTML；图片地址保存在不可加载的数据属性中。
export const renderArticleForEditing = (source: string) =>
    // markdown-it ends code blocks with a newline. Tiptap adds the fence delimiter's newline on export.
    markdown.render(source, { forEditor: true }).replace(/\n<\/code><\/pre>/g, '</code></pre>')

export function getArticleHeadings(source: string) {
    const tokens = markdown.parse(source, {})
    return tokens.flatMap((token, index) => {
        if (token.type !== 'heading_open' || !token.map) return []
        const title = (tokens[index + 1]?.children ?? [])
            .map((part) => (part.type === 'softbreak' || part.type === 'hardbreak' ? ' ' : part.content))
            .join('')
            .trim()
        return [{ title, level: Number(token.tag.slice(1)), line: token.map[0] }]
    })
}

export function extractArticleSummary(source: string) {
    const text = markdown
        .parse(source, {})
        .filter((block) => block.type === 'inline')
        .map((block) =>
            block.children
                ?.map((token) => {
                    if (token.type === 'text' || token.type === 'code_inline') return token.content
                    if (token.type === 'softbreak' || token.type === 'hardbreak') return ' '
                    return ''
                })
                .join('')
        )
        .join(' ')
        .replace(/\s+/g, ' ')
        .trim()
    const characters = Array.from(text)
    const limit = 180
    return characters.length <= limit
        ? text
        : characters
              .slice(0, limit - 1)
              .join('')
              .trimEnd() + '…'
}
