import { afterEach, describe, expect, it, vi } from 'vitest'
import { defineComponent, nextTick } from 'vue'
import { mount } from '@vue/test-utils'
import { ElPagination as PaginationControl, ElSelect } from 'element-plus'
import Pagination from './index.vue'

const ElPagination = defineComponent({
    props: ['currentPage', 'pageSize', 'total'],
    emits: ['update:current-page', 'update:page-size'],
    template: '<div />',
})

describe('pagination model and legacy callbacks', () => {
    it('默认每页 15 条的列表切换条数后仍可选回 15 条', async () => {
        const wrapper = mount(Pagination, {
            props: { pageSize: 15, total: 90 },
            global: { components: { ElPagination: PaginationControl } },
        })
        try {
            await nextTick()
            expect(wrapper.get('.el-pagination__sizes').text()).toMatch(/15\s*\/page/)
            expect(wrapper.emitted('update:pageSize')).toBeUndefined()
            const select = wrapper.getComponent(ElSelect)
            select.vm.$emit('change', 20)
            await wrapper.setProps({ pageSize: 20 })
            expect(wrapper.getComponent(PaginationControl).props('pageSizes')).toContain(15)
            select.vm.$emit('change', 15)
            expect(wrapper.emitted('update:pageSize')).toEqual([[20], [15]])
        } finally {
            wrapper.unmount()
        }
    })

    it('forwards model updates and public events once without duplicating function props', async () => {
        const sizeListener = vi.fn()
        const pageListener = vi.fn()
        const legacySize = vi.fn()
        const legacyPage = vi.fn()
        const wrapper = mount(Pagination, {
            props: { currentPage: 3, pageSize: 10, pageChange: legacyPage, pageSizeChange: legacySize, onSizeChange: sizeListener, onCurrentChange: pageListener },
            global: { components: { ElPagination } },
        })
        const control = wrapper.getComponent(ElPagination)
        control.vm.$emit('update:page-size', 20)
        control.vm.$emit('update:current-page', 1)
        expect(sizeListener).toHaveBeenCalledExactlyOnceWith(20)
        expect(pageListener).toHaveBeenCalledExactlyOnceWith(1)
        expect(legacySize).not.toHaveBeenCalled()
        expect(legacyPage).not.toHaveBeenCalled()
        expect(wrapper.emitted('update:pageSize')).toEqual([[20]])
        expect(wrapper.emitted('update:currentPage')).toEqual([[1]])
    })

    it('keeps legacy prop names and function callbacks', () => {
        const callback = vi.fn()
        const wrapper = mount(Pagination, { props: { page: 2, page_size: 50, pageChange: callback }, global: { components: { ElPagination } } })
        const control = wrapper.getComponent(ElPagination)
        expect(control.props()).toMatchObject({ currentPage: 2, pageSize: 50 })
        control.vm.$emit('update:current-page', 3)
        expect(callback).toHaveBeenCalledExactlyOnceWith(3)
    })

    it('按当前监听器独立分派条数和页码事件，切换监听器不影响双向绑定', async () => {
        const onSizeChange = vi.fn()
        const onCurrentChange = vi.fn()
        const pageSizeChange = vi.fn()
        const pageChange = vi.fn()
        const wrapper = mount(Pagination, {
            props: { pageSizeChange, pageChange, 'onSize-change': onSizeChange },
            global: { components: { ElPagination } },
        })
        try {
            const control = wrapper.getComponent(ElPagination)
            control.vm.$emit('update:page-size', 20)
            control.vm.$emit('update:current-page', 3)
            await wrapper.setProps({ 'onSize-change': undefined, 'onCurrent-change': onCurrentChange })
            control.vm.$emit('update:page-size', 50)
            control.vm.$emit('update:current-page', 4)
            expect(onSizeChange).toHaveBeenCalledExactlyOnceWith(20)
            expect(pageChange).toHaveBeenCalledExactlyOnceWith(3)
            expect(pageSizeChange).toHaveBeenCalledExactlyOnceWith(50)
            expect(onCurrentChange).toHaveBeenCalledExactlyOnceWith(4)
            expect(wrapper.emitted('update:pageSize')).toEqual([[20], [50]])
            expect(wrapper.emitted('update:currentPage')).toEqual([[3], [4]])
        } finally {
            wrapper.unmount()
        }
    })
})

describe('pagination container layout', () => {
    afterEach(() => {
        vi.unstubAllGlobals()
    })

    it('窄容器保留所有操作，切回桌面不重置页码或触发请求，卸载停止观察', async () => {
        const observers = new Map<Element, TestObserver>()
        class TestObserver {
            constructor(readonly callback: (entries: { contentRect: { width: number } }[]) => void) {}
            observe = (element: Element) => observers.set(element, this)
            unobserve = (element: Element) => observers.delete(element)
            disconnect = vi.fn()
        }
        vi.stubGlobal('ResizeObserver', TestObserver)
        const wrapper = mount(Pagination, {
            props: { currentPage: 25, pageSize: 20, total: 1000 },
            global: { components: { ElPagination: PaginationControl }, stubs: { ElSelect: true } },
        })
        await nextTick()
        const observer = observers.get(wrapper.element)
        const resize = async (width: number) => {
            observer?.callback([{ contentRect: { width } }])
            await new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))
            await nextTick()
        }
        try {
            expect(observer).toBeDefined()
            const control = wrapper.getComponent(PaginationControl)
            observer?.callback([{ contentRect: { width: 320 } }])
            await nextTick()
            // 同一帧内取消跨断点的变化，不能触发分页高度回写。
            expect(control.props('pagerCount')).toBe(7)
            await resize(1000)
            expect(control.props('pagerCount')).toBe(7)
            await resize(320)
            expect(control.props('pagerCount')).toBe(5)
            expect(wrapper.get('.el-pagination__total').text()).toContain('1000')
            expect(wrapper.getComponent(ElSelect).props('modelValue')).toBe(20)
            expect(wrapper.get<HTMLInputElement>('.el-pagination__jump input').element.value).toBe('25')
            expect(wrapper.get('.el-pager .is-active').text()).toBe('25')
            await resize(0)
            expect(control.props('pagerCount')).toBe(5)
            await resize(1000)
            expect(control.props('pagerCount')).toBe(7)
            expect(control.props('layout')).toBe('total, sizes, prev, pager, next, jumper')
            await resize(280)
            expect(control.props()).toMatchObject({ currentPage: 25, pageSize: 20, pagerCount: 5 })
            expect(wrapper.emitted('update:currentPage')).toBeUndefined()
            expect(wrapper.emitted('update:pageSize')).toBeUndefined()
            await wrapper.get('.btn-next').trigger('click')
            await wrapper.get('.btn-prev').trigger('click')
            await wrapper.get('.el-pagination__jump input').setValue('42')
            expect(wrapper.emitted('update:currentPage')).toEqual([[26], [24], [42]])
            wrapper.getComponent(ElSelect).vm.$emit('change', 50)
            expect(wrapper.emitted('update:pageSize')).toEqual([[50]])
        } finally {
            wrapper.unmount()
        }
        expect(observer?.disconnect).toHaveBeenCalledOnce()
    })
})
