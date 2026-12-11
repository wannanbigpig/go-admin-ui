import { flushPromises, mount } from '@vue/test-utils'
import MarkdownIt from 'markdown-it'
import { afterEach, expect, it, vi } from 'vitest'
import { imageReference } from '@/modules/article/markdown'
import ArticleBody from './ArticleBody.vue'

const attachment = (uuid: string) => ({ uuid, name: uuid, mime_type: 'image/png', size: 1 })
const image = new Blob(['image'], { type: 'image/png' })

afterEach(() => {
    vi.restoreAllMocks()
    vi.unstubAllGlobals()
})

it('parses unchanged text once as authorized images appear progressively', async () => {
    const parse = vi.spyOn(MarkdownIt.prototype, 'parse')
    const createObjectURL = vi.fn().mockReturnValueOnce('blob:first').mockReturnValueOnce('blob:second').mockReturnValueOnce('blob:third')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })

    const attachments = ['first', 'second', 'third'].map(attachment)
    const pending = new Map(attachments.map(({ uuid }) => [uuid, Promise.withResolvers<Blob>()]))
    const loadFile = vi.fn((uuid: string) => pending.get(uuid)!.promise)
    const content = [
        '# 草稿',
        '[下载](attachment:first) · [说明][help]',
        ...attachments.map(({ uuid }) => imageReference(uuid, uuid)),
        '![外部图片](https://example.com/example.png)',
        '[help]: https://example.com/help',
    ].join('\n\n')
    const wrapper = mount(ArticleBody, { props: { content, attachments, loadFile } })
    try {
        expect(wrapper.findAll('img')).toHaveLength(0)
        expect(wrapper.text()).toContain('外部图片')
        expect(loadFile.mock.calls.map(([uuid]) => uuid)).toEqual(['first', 'second', 'third'])
        const loaded: string[] = []
        for (const { uuid } of attachments) {
            pending.get(uuid)!.resolve(image)
            await flushPromises()
            loaded.push('blob:' + uuid)
            expect(wrapper.findAll('img').map((element) => element.attributes('src'))).toEqual(loaded)
            expect(wrapper.get('a').attributes()).toMatchObject({ href: '#', rel: 'noreferrer noopener' })
            expect(wrapper.findAll('a')[1].attributes('href')).toBe('https://example.com/help')
        }
        expect(parse).toHaveBeenCalledTimes(1)

        await wrapper.setProps({ content: content.replace('草稿', '修改稿') })
        expect(wrapper.get('h1').text()).toBe('修改稿')
        expect(wrapper.findAll('img')).toHaveLength(3)
        expect(loadFile).toHaveBeenCalledTimes(3)
        expect(parse).toHaveBeenCalledTimes(2)
    } finally {
        wrapper.unmount()
    }
    expect(revokeObjectURL.mock.calls).toEqual([['blob:first'], ['blob:second'], ['blob:third']])
})

it('discards old version blobs when the authorized loader changes', async () => {
    const createObjectURL = vi.fn().mockReturnValueOnce('blob:old-first').mockReturnValueOnce('blob:new-first')
    const revokeObjectURL = vi.fn()
    vi.stubGlobal('URL', { createObjectURL, revokeObjectURL })
    const slow = Promise.withResolvers<Blob>()
    const oldSignals: AbortSignal[] = []
    const oldLoader = (uuid: string, signal: AbortSignal) => {
        oldSignals.push(signal)
        return uuid === 'first' ? Promise.resolve(image) : slow.promise
    }
    const content = [imageReference('第一张', 'first'), imageReference('第二张', 'second')].join('\n')
    const wrapper = mount(ArticleBody, { props: { content, attachments: ['first', 'second'].map(attachment), loadFile: oldLoader } })
    try {
        await flushPromises()
        expect(wrapper.get('img').attributes('src')).toBe('blob:old-first')
        await wrapper.setProps({ loadFile: () => Promise.resolve(image), attachments: [attachment('first')] })
        await flushPromises()
        expect(oldSignals).toHaveLength(2)
        expect(oldSignals.every((signal) => signal.aborted)).toBe(true)
        expect(revokeObjectURL).toHaveBeenCalledWith('blob:old-first')
        expect(wrapper.get('img').attributes('src')).toBe('blob:new-first')

        slow.resolve(image)
        await flushPromises()
        expect(createObjectURL).toHaveBeenCalledTimes(2)
        expect(wrapper.findAll('img')).toHaveLength(1)
        expect(wrapper.text()).toContain('第二张')
    } finally {
        wrapper.unmount()
    }
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:new-first')
})
