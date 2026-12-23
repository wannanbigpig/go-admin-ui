import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus, { ElMessage } from 'element-plus'
import { afterEach, expect, it, vi } from 'vitest'
import { i18n } from '@/locales'
import TableList from './index.vue'

const { copyText } = vi.hoisted(() => ({ copyText: vi.fn<(value: string) => Promise<boolean>>() }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyText }) }))

afterEach(() => {
    vi.restoreAllMocks()
    copyText.mockReset()
})

const code = 'menu:permission:viewListWithLongName'
const render = async () => {
    const wrapper = mount(TableList<{ id: number; code: string; path: string | null }>, {
        props: {
            data: [{ id: 0, code, path: null }],
            tableTitle: [
                { prop: 'path', h_label: '权限标识', copy: true, overflow: true, formatter: (row) => row.code },
                { prop: 'id', h_label: 'ID', copy: true },
                { prop: 'code', h_label: '自定义列', copy: true, customRow: true },
            ],
        },
        slots: { td: '<span>自定义内容</span>' },
        global: { plugins: [ElementPlus, i18n], stubs: { IEpWarning: true } },
    })
    await flushPromises()
    return wrapper
}

it('表格使用原生按钮复制完整格式化值，等待结果且重复点击只复制一次', async () => {
    const pending = Promise.withResolvers<boolean>()
    copyText.mockReturnValueOnce(pending.promise)
    const success = vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
    const wrapper = await render()
    try {
        const button = wrapper.get<HTMLButtonElement>('button.copy-cell')
        expect(button.element.type).toBe('button')
        expect(button.element.tabIndex).toBe(0)
        expect(button.attributes('aria-label')).toBe(`复制权限标识 ${code}`)
        await button.trigger('click')
        await button.trigger('click')
        expect(button.attributes('aria-busy')).toBe('true')
        expect(copyText).toHaveBeenCalledExactlyOnceWith(code)
        expect(success).not.toHaveBeenCalled()
        pending.resolve(true)
        await flushPromises()
        expect(success).toHaveBeenCalledExactlyOnceWith('复制成功')
        expect(button.attributes('aria-busy')).toBe('false')
    } finally {
        wrapper.unmount()
    }
})

it('保留自定义插槽和数字零，占位符不复制，失败时能重试', async () => {
    copyText.mockResolvedValueOnce(false).mockResolvedValueOnce(true)
    const success = vi.spyOn(ElMessage, 'success').mockReturnValue({ close: vi.fn() })
    const error = vi.spyOn(ElMessage, 'error').mockReturnValue({ close: vi.fn() })
    const wrapper = await render()
    try {
        await wrapper.setProps({ data: [{ id: 0, code: '-', path: null }] })
        const cells = wrapper.findAll('tbody td')
        expect(cells[0].text()).toBe('-')
        expect(cells[0].find('button').exists()).toBe(false)
        expect(cells[2].text()).toBe('自定义内容')
        const button = cells[1].get('button')
        await button.trigger('click')
        await flushPromises()
        expect(copyText).toHaveBeenCalledExactlyOnceWith('0')
        expect(error).toHaveBeenCalledExactlyOnceWith('复制失败，请重试')
        expect(success).not.toHaveBeenCalled()
        await button.trigger('click')
        await flushPromises()
        expect(success).toHaveBeenCalledOnce()
        expect(error).toHaveBeenCalledOnce()
    } finally {
        wrapper.unmount()
    }
})
