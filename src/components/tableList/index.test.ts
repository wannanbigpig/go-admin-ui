import { flushPromises, mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { expect, expectTypeOf, it, vi } from 'vitest'
import type { TableColumn } from '@/types/common'
import Pagination from '@/components/pagination/index.vue'
import TableList from './index.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

it('空表重新查询时保留表头排序，首次加载和取消排序后仍显示骨架屏', async () => {
    const wrapper = mount(TableList<{ id: number }>, {
        props: { loading: true, data: [], tableTitle: [{ prop: 'id', h_label: 'ID', sortable: 'custom' }] },
        global: { plugins: [ElementPlus], stubs: { IEpWarning: true } },
    })
    try {
        expect(wrapper.find('.el-skeleton').exists()).toBe(true)
        await wrapper.setProps({ loading: false })
        await flushPromises()
        const header = () => wrapper.get('th.is-sortable')
        await header().trigger('click')
        expect(header().classes()).toContain('ascending')
        await wrapper.setProps({ loading: true })
        await flushPromises()
        await wrapper.setProps({ loading: false, data: [{ id: 1 }] })
        await flushPromises()
        expect(header().classes()).toContain('ascending')
        expect(wrapper.emitted('sort-change')).toHaveLength(1)
        await header().trigger('click')
        await header().trigger('click')
        expect(wrapper.emitted('sort-change')?.at(-1)).toEqual([expect.objectContaining({ order: null })])
        await wrapper.setProps({ loading: true, data: [] })
        await flushPromises()
        expect(wrapper.find('.el-skeleton').exists()).toBe(true)
    } finally {
        wrapper.unmount()
    }
})

it('表格按最新分页配置和监听器分派操作，未传分页时不渲染分页器', async () => {
    const pageChange = vi.fn()
    const pageSizeChange = vi.fn()
    const currentListener = vi.fn()
    const sizeListener = vi.fn()
    const wrapper = mount(TableList, {
        props: { data: [], tableTitle: [] },
        global: {
            directives: { loading: () => undefined },
            stubs: { ElSkeleton: { template: '<slot />' }, ElSkeletonItem: true, ElTable: true, ElTableColumn: true, ElIcon: true, IEpWarning: true, ElTooltip: true, ElTag: true, ElEmpty: true, ElPagination: true },
        },
    })
    try {
        expect(wrapper.findComponent(Pagination).exists()).toBe(false)
        await wrapper.setProps({ pagination: { total: 50, page: 2, pageSize: 20, pageChange, pageSizeChange } })
        const pager = wrapper.getComponent(Pagination)
        expect(pager.props()).toMatchObject({ currentPage: 2, pageSize: 20 })
        pager.vm.$emit('current-change', 3)
        pager.vm.$emit('size-change', 10)
        expect(pageChange).toHaveBeenCalledExactlyOnceWith(3)
        expect(pageSizeChange).toHaveBeenCalledExactlyOnceWith(10)

        await wrapper.setProps({ 'onCurrent-change': currentListener, 'onSize-change': sizeListener })
        pager.vm.$emit('current-change', 1)
        pager.vm.$emit('size-change', 50)
        expect(currentListener).toHaveBeenCalledExactlyOnceWith(1)
        expect(sizeListener).toHaveBeenCalledExactlyOnceWith(50)
        expect(pageChange).toHaveBeenCalledOnce()
        expect(pageSizeChange).toHaveBeenCalledOnce()

        const newPageChange = vi.fn()
        await wrapper.setProps({ pagination: { total: 100, page: 2, currentPage: 3, pageChange: newPageChange }, 'onCurrent-change': undefined })
        expect(pager.props()).toMatchObject({ currentPage: 3, pageSize: 10 })
        pager.vm.$emit('current-change', 4)
        expect(newPageChange).toHaveBeenCalledExactlyOnceWith(4)
    } finally {
        wrapper.unmount()
    }
})

it('列名约束保留嵌套字段，虚拟列必须显式使用自定义单元格', () => {
    type Column = TableColumn<{ username: string; profile?: { name: string }; [key: string]: unknown }>
    expectTypeOf<{ prop: 'profile.name'; h_label: string }>().toExtend<Column>()
    expectTypeOf<{ prop: 'usernaem'; h_label: string }>().not.toExtend<Column>()
    expectTypeOf<{ prop: 'profile.nmae'; h_label: string }>().not.toExtend<Column>()
    expectTypeOf<{ prop: 'username'; tagKey: 'statsu'; h_label: string }>().not.toExtend<Column>()
    expectTypeOf<{ prop: 'summary'; virtual: true; customRow: true; h_label: string }>().toExtend<Column>()
    expectTypeOf<{ prop: 'summary'; virtual: true; h_label: string }>().not.toExtend<Column>()
})
