import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus, { ElSelect } from 'element-plus'
import { createI18n } from 'vue-i18n'
import { requestArticleSuggestion, type ArticleAIResult } from '@/api/aiProvider'
import ai from '@/locales/zh-CN/ai'
import common from '@/locales/zh-CN/common'
import ArticleAssist from './ArticleAssist.vue'

vi.mock('@/api/aiProvider', () => ({ requestArticleSuggestion: vi.fn() }))
const generate = vi.mocked(requestArticleSuggestion)
let mounted: VueWrapper | undefined

function setup(applyTags = vi.fn<(tags: string[]) => boolean>()) {
    const wrapper = mount(ArticleAssist, {
        props: { deptId: 5, title: '初稿', content: '原文', summary: '', applyTags },
        global: { plugins: [ElementPlus, createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { ai, common } } })] },
    })
    mounted = wrapper
    return wrapper
}

function button(wrapper: VueWrapper, label: string) {
    const match = wrapper.findAll('button').find((entry) => entry.text() === label)
    if (!match) throw new Error(`Button "${label}" is missing`)
    return match
}

beforeEach(() => {
    generate.mockReset()
})
afterEach(() => {
    mounted?.unmount()
    mounted = undefined
})

describe('article AI suggestions', () => {
    it('sends only after an explicit request, and keeps a late response from overwriting newer text', async () => {
        let finish!: (value: ArticleAIResult) => void
        generate.mockImplementationOnce(
            () =>
                new Promise((resolve) => {
                    finish = resolve
                })
        )
        const wrapper = setup()
        expect(generate).not.toHaveBeenCalled()
        await button(wrapper, '生成建议').trigger('click')
        expect(generate.mock.calls[0][0]).toEqual({ action: 1, dept_id: 5, title: '初稿', content: '原文' })
        await wrapper.setProps({ content: '手动修改' })
        finish({ text: 'AI 修改', tags: [] })
        await flushPromises()
        expect(button(wrapper, '应用建议').attributes('disabled')).toBeDefined()
        expect(wrapper.emitted('body')).toBeUndefined()
        generate.mockResolvedValueOnce({ text: '第二版建议', tags: [] })
        await button(wrapper, '生成建议').trigger('click')
        await flushPromises()
        await button(wrapper, '应用建议').trigger('click')
        expect(wrapper.emitted('body')).toEqual([['第二版建议']])
    })

    it('applies the selected tag suggestions only on confirmation and keeps them available if the selection exceeds the limit', async () => {
        const applyTags = vi.fn<(tags: string[]) => boolean>().mockReturnValueOnce(false).mockReturnValueOnce(true)
        const wrapper = setup(applyTags)
        const action = wrapper.findAllComponents(ElSelect).find((entry) => entry.props('ariaLabel') === ai.action)
        expect(action).toBeDefined()
        action!.vm.$emit('update:modelValue', 3)
        generate.mockResolvedValueOnce({ text: '', tags: ['评审', '运营'] })
        await button(wrapper, '生成建议').trigger('click')
        await flushPromises()
        expect(generate.mock.calls[0][0].action).toBe(3)
        expect(applyTags).not.toHaveBeenCalled()
        await button(wrapper, '应用建议').trigger('click')
        expect(applyTags).toHaveBeenCalledWith(['评审', '运营'])
        await wrapper.get('input[type="checkbox"][value="运营"]').setValue(false)
        await button(wrapper, '应用建议').trigger('click')
        expect(applyTags).toHaveBeenLastCalledWith(['评审'])
        expect(wrapper.find('[aria-label="建议内容"]').exists()).toBe(false)
    })

    it('exposes a recoverable failure and aborts an in-flight request when closed', async () => {
        generate.mockRejectedValueOnce(new Error('no configured default'))
        generate.mockImplementationOnce(() => new Promise(() => undefined))
        const wrapper = setup()
        await button(wrapper, '生成建议').trigger('click')
        await flushPromises()
        expect(wrapper.get('[role="alert"]').text()).toContain('暂时无法生成建议')
        await button(wrapper, '生成建议').trigger('click')
        const signal = generate.mock.calls[1][1]
        wrapper.unmount()
        mounted = undefined
        expect(signal.aborted).toBe(true)
    })
})
