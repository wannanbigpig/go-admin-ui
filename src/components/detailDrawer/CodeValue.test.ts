import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ElButton, ElMessage } from 'element-plus'
import { i18n } from '@/locales'
import CodeValue from './CodeValue.vue'

const { copyText } = vi.hoisted(() => ({ copyText: vi.fn() }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyText }) }))
const fingerprint = '8bd64cf0a10a1b00548ef6e9e74962fd3814cbb0ed4ac07b24242fc40a5c6e77'
const render = () =>
    mount(CodeValue, {
        props: { value: fingerprint, label: 'Access Token', collapsible: true },
        global: { plugins: [i18n], components: { ElButton } },
    })

describe('CodeValue', () => {
    beforeEach(() => {
        vi.restoreAllMocks()
        copyText.mockReset()
    })

    it('copies the entire fingerprint while its display is shortened', async () => {
        copyText.mockResolvedValue(true)
        const success = vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
        const wrapper = render()
        expect(wrapper.get('code').text()).not.toBe(fingerprint)
        await wrapper.get('button[aria-label="复制Access Token"]').trigger('click')
        await flushPromises()
        expect(copyText).toHaveBeenCalledWith(fingerprint)
        expect(success).toHaveBeenCalledOnce()
        wrapper.unmount()
    })

    it('expands to the full value and resets when the record changes', async () => {
        const wrapper = render()
        await wrapper.get('button[aria-expanded]').trigger('click')
        expect(wrapper.get('code').text()).toBe(fingerprint)
        expect(wrapper.get('button[aria-expanded]').attributes('aria-expanded')).toBe('true')
        await wrapper.setProps({ value: fingerprint.replace('8bd', 'abc') })
        expect(wrapper.get('code').text()).toContain('abc')
        expect(wrapper.get('button[aria-expanded]').attributes('aria-expanded')).toBe('false')
        wrapper.unmount()
    })

    it('reports a clipboard failure without displaying a success message', async () => {
        copyText.mockResolvedValue(false)
        const success = vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
        const error = vi.spyOn(ElMessage, 'error').mockReturnValue({ close: vi.fn() })
        const wrapper = render()
        await wrapper.get('button[aria-label]').trigger('click')
        await flushPromises()
        expect(error).toHaveBeenCalledOnce()
        expect(success).not.toHaveBeenCalled()
        wrapper.unmount()
    })
})
