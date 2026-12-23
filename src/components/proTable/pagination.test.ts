import { mount } from '@vue/test-utils'
import ElementPlus from 'element-plus'
import { defineComponent, nextTick, shallowRef } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import ProTable from './index.vue'

vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))

const ElPagination = defineComponent({
    props: ['currentPage', 'pageSize', 'total'],
    emits: ['update:current-page', 'update:page-size'],
    template: '<div />',
})

type Listeners = {
    'size-change'?: (size: number) => void
    'current-change'?: (page: number) => void
}

function mountTable(initialListeners: Listeners = {}) {
    const listeners = shallowRef(initialListeners)
    const pagination = shallowRef({
        total: 120,
        page: 2,
        currentPage: 3 as number | undefined,
        pageSize: 10,
        pageChange: vi.fn(),
        pageSizeChange: vi.fn(),
    })
    const wrapper = mount(
        {
            components: { ProTable },
            setup: () => ({ pagination, listeners }),
            template: '<ProTable :data="[]" :pagination="pagination" v-on="listeners" />',
        },
        {
            global: {
                plugins: [ElementPlus],
                stubs: { ElPagination, ElTable: true, IEpView: true, IEpWarning: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        }
    )
    return { wrapper, control: wrapper.getComponent(ElPagination), pagination, listeners }
}

describe('ProTable → TableList → Pagination', () => {
    it('未传事件时各调用一次旧回调，优先读取 currentPage 并兼容 page', async () => {
        const { wrapper, control, pagination } = mountTable()
        try {
            const original = pagination.value
            expect(control.props()).toMatchObject({ currentPage: 3, pageSize: 10, total: 120 })
            control.vm.$emit('update:page-size', 20)
            control.vm.$emit('update:current-page', 4)
            expect(original.pageSizeChange).toHaveBeenCalledExactlyOnceWith(20)
            expect(original.pageChange).toHaveBeenCalledExactlyOnceWith(4)

            pagination.value = { ...original, currentPage: undefined, pageSize: 20, pageChange: vi.fn(), pageSizeChange: vi.fn() }
            await nextTick()
            expect(control.props()).toMatchObject({ currentPage: 2, pageSize: 20 })
            control.vm.$emit('update:page-size', 50)
            control.vm.$emit('update:current-page', 1)
            expect(pagination.value.pageSizeChange).toHaveBeenCalledExactlyOnceWith(50)
            expect(pagination.value.pageChange).toHaveBeenCalledExactlyOnceWith(1)
            expect(original.pageSizeChange).toHaveBeenCalledTimes(1)
            expect(original.pageChange).toHaveBeenCalledTimes(1)
        } finally {
            wrapper.unmount()
        }
    })

    it('两个事件分别优先于旧回调，动态移除、替换和重新绑定后不漏调或重复调用', async () => {
        const size = vi.fn()
        const page = vi.fn()
        const { wrapper, control, pagination, listeners } = mountTable({ 'size-change': size, 'current-change': page })
        try {
            control.vm.$emit('update:page-size', 20)
            control.vm.$emit('update:current-page', 4)
            expect(size).toHaveBeenCalledExactlyOnceWith(20)
            expect(page).toHaveBeenCalledExactlyOnceWith(4)
            expect(pagination.value.pageSizeChange).not.toHaveBeenCalled()
            expect(pagination.value.pageChange).not.toHaveBeenCalled()

            const nextPage = vi.fn()
            listeners.value = { 'current-change': nextPage }
            await nextTick()
            control.vm.$emit('update:page-size', 50)
            control.vm.$emit('update:current-page', 2)
            expect(nextPage).toHaveBeenCalledExactlyOnceWith(2)
            expect(pagination.value.pageSizeChange).toHaveBeenCalledExactlyOnceWith(50)
            expect(pagination.value.pageChange).not.toHaveBeenCalled()

            listeners.value = { 'size-change': size }
            await nextTick()
            control.vm.$emit('update:page-size', 10)
            control.vm.$emit('update:current-page', 1)
            expect(size.mock.calls).toEqual([[20], [10]])
            expect(page).toHaveBeenCalledTimes(1)
            expect(nextPage).toHaveBeenCalledTimes(1)
            expect(pagination.value.pageSizeChange).toHaveBeenCalledTimes(1)
            expect(pagination.value.pageChange).toHaveBeenCalledExactlyOnceWith(1)
        } finally {
            wrapper.unmount()
        }
    })
})
