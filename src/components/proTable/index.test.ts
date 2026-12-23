import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount, type VueWrapper } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import ProTable from './index.vue'
import { applyDateRangeToQuery } from '@/modules/log/helpers'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

describe('ProTable search', () => {
    let wrapper: VueWrapper | undefined
    afterEach(() => {
        wrapper?.unmount()
        document.body.innerHTML = ''
    })

    it('只在提交表单时查询，展开和重置按钮可以独立操作', async () => {
        wrapper = mount(ProTable<object, { keyword: string; note: string }>, {
            attachTo: document.body,
            props: { data: [], searchModel: { keyword: 'demo', note: '' }, searchSchema: [{ prop: 'keyword' }, { prop: 'note' }], searchMaxShow: 1 },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true } },
        })
        await flushPromises()
        expect(wrapper.vm).toHaveProperty('searchBtnRef', wrapper.get('.xl-search-btn').element)
        const [search, reset, expand] = wrapper.findAll('.xl-search-btn > *')
        await expand.trigger('keydown.enter')
        expect(wrapper.emitted('search')).toBeUndefined()
        expect(expand.element.tagName).toBe('BUTTON')
        expect(expand.attributes('aria-expanded')).toBe('false')
        await expand.trigger('click')
        expect(expand.attributes('aria-expanded')).toBe('true')
        expect(wrapper.findAll('.el-col')[1].isVisible()).toBe(true)
        expect(search.attributes('type')).toBe('submit')
        await search.trigger('click')
        await reset.trigger('keydown.enter')
        await reset.trigger('click')
        expect(wrapper.emitted('reset')).toHaveLength(1)
        expect(wrapper.emitted('search')).toEqual([[{ keyword: 'demo', note: '' }]])
    })

    it('重置只恢复已注册的搜索字段，保留查询范围、分页和默认值', async () => {
        const searchModel = { keyword: null as string | null, enabled: 0, page: 1, per_page: 15, include_hidden: 1, extra: false }
        wrapper = mount(ProTable<object, typeof searchModel>, {
            attachTo: document.body,
            props: {
                data: [],
                searchModel,
                searchSchema: [{ prop: 'keyword' }, { prop: 'enabled', type: 'select', options: [{ label: '全部', value: 0 }] }],
            },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true } },
        })
        const [search, reset] = wrapper.findAll('.xl-search-btn > *')
        const input = wrapper.get<HTMLInputElement>('.el-input__inner')
        await input.setValue('old')
        await reset.trigger('click')
        await flushPromises()
        expect(input.element.value).toBe('')
        expect(wrapper.get('.el-select').text()).toContain('全部')
        expect(wrapper.emitted('update:searchModel')?.at(-1)).toEqual([searchModel])
        await input.setValue('review.hidden')
        await search.trigger('click')
        expect(wrapper.emitted('search')).toEqual([[{ ...searchModel, keyword: 'review.hidden' }]])
    })

    it('翻页只同步分页，保留未提交的搜索草稿，重置仍可清空', async () => {
        const searchModel = { keyword: '', page: 1, per_page: 10 }
        const table = mount(ProTable<object, typeof searchModel>, {
            global: { plugins: [ElementPlus] },
            props: { data: [], searchModel, searchSchema: [{ prop: 'keyword' }] },
        })
        wrapper = table
        const input = table.get('form input')
        await input.setValue('draft')
        await table.setProps({ searchModel: { ...searchModel, page: 2, per_page: 20 } })
        expect(input.element).toHaveProperty('value', 'draft')
        expect(table.emitted('search')).toBeUndefined()
        await table.get('form').trigger('submit')
        expect(table.emitted('search')).toEqual([[{ keyword: 'draft', page: 2, per_page: 20 }]])
        await table.findAll('.xl-search-btn > *')[1].trigger('click')
        expect(input.element).toHaveProperty('value', '')
    })

    it('未设置的数字下拉字段保持缺省', async () => {
        wrapper = mount(ProTable<object, { status?: number }>, {
            attachTo: document.body,
            props: { data: [], searchModel: {}, searchSchema: [{ prop: 'status', type: 'select', options: [{ label: '停用', value: 0 }] }] },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true } },
        })
        await wrapper.get('form').trigger('submit')
        expect(wrapper.emitted('search')).toEqual([[{}]])
    })

    it('保留数值零、布尔筛选和输入框的去空格行为', async () => {
        wrapper = mount(ProTable<object, { keyword: string | number; enabled: boolean }>, {
            attachTo: document.body,
            props: {
                data: [],
                searchModel: { keyword: 0, enabled: false },
                searchSchema: [{ prop: 'keyword' }, { prop: 'enabled', type: 'select', options: [{ label: '停用', value: false }] }],
            },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true } },
        })
        await flushPromises()
        const input = wrapper.get<HTMLInputElement>('.el-input__inner')
        expect(input.element.value).toBe('0')
        expect(wrapper.get('.el-select').text()).toContain('停用')
        input.element.focus()
        input.element.value = ''
        for (const char of '  blue sky  ') {
            input.element.value += char
            await input.trigger('input')
        }
        await wrapper.findAll('button').find((button) => button.text() === 'common.actions.search')!.trigger('click')
        expect(wrapper.emitted('search')?.at(-1)?.[0]).toEqual({ keyword: 'blue sky', enabled: false })
    })

    it('searches the whole local day when the user selects today', async () => {
        wrapper = mount(ProTable<object, { dateRange: string[] }>, {
            attachTo: document.body,
            props: { data: [], searchModel: { dateRange: [] }, searchSchema: [{ prop: 'dateRange', type: 'daterange' }] },
            global: { plugins: [ElementPlus], stubs: { XlTableList: true, IEpArrowDown: true, IEpArrowUp: true, IEpView: true } },
        })
        await wrapper.get('.el-range-input').trigger('click')
        await flushPromises()
        const today = [...document.querySelectorAll<HTMLButtonElement>('.el-picker-panel__shortcut')].find((button) => button.textContent?.trim() === 'common.date.today')
        expect(today).toBeDefined()
        today!.click()
        await flushPromises()
        await wrapper.findAll('button').find((button) => button.text() === 'common.actions.search')!.trigger('click')

        const payload = wrapper.emitted('search')?.at(-1)?.[0] as { dateRange: [string, string] }
        const query: Record<string, unknown> = {}
        applyDateRangeToQuery(query, payload.dateRange)
        const now = new Date()
        expect(query).toEqual({
            start_time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 0, 0, 0).toISOString(),
            end_time: new Date(now.getFullYear(), now.getMonth(), now.getDate(), 23, 59, 59).toISOString(),
        })
    })
})
