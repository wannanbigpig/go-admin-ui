import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import { ElButton, ElMessageBox, ElPagination } from 'element-plus'
import NotificationPage from './index.vue'

const mocks = vi.hoisted(() => ({ list: vi.fn(), markRead: vi.fn().mockResolvedValue(true), remove: vi.fn() }))
const hasGlobalUnread = ref(false)
const sendVisible = ref(false)
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('@/api/system', () => ({ getNotificationList: mocks.list }))
vi.mock('@/stores/notification', () => ({
    normalizeNotificationList: (items: unknown[]) => items,
    useNotificationStore: () => ({
        markRead: mocks.markRead,
        deleteNotification: mocks.remove,
        get hasUnread() {
            return hasGlobalUnread.value
        },
    }),
}))
vi.mock('@/router', () => ({ default: { push: vi.fn() } }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: (code: string, checkShow = false) => code === 'notification:send' && (!checkShow || sendVisible.value) }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

const SlotStub = defineComponent({
    inheritAttrs: false,
    setup:
        (_, { slots }) =>
        () =>
            h('div', slots.default?.()),
})
const DrawerStub = defineComponent({
    props: ['modelValue', 'title'],
    setup:
        (props, { slots }) =>
        () =>
            props.modelValue ? h('section', { role: 'dialog', 'aria-label': props.title }, slots.default?.()) : null,
})

describe('notification keyboard navigation', () => {
    it.each(['Enter', ' '])('opens a named mobile detail drawer using %j and can close it with Space', async (key) => {
        vi.stubGlobal('innerWidth', 600)
        mocks.list.mockResolvedValue({ list: [{ id: '1', title: '通知标题', message: '通知全文', read: true, category: 'system' }], total: 1 })
        const wrapper = mount(NotificationPage, {
            global: {
                stubs: {
                    XlCollapsibleSearchBtn: SlotStub,
                    ElForm: SlotStub,
                    ElFormItem: SlotStub,
                    ElRow: SlotStub,
                    ElCol: SlotStub,
                    ElSelect: true,
                    ElOption: true,
                    ElButton: SlotStub,
                    ElScrollbar: SlotStub,
                    ElTag: SlotStub,
                    ElPagination: true,
                    ElSkeleton: true,
                    ElEmpty: true,
                    ElIcon: true,
                    ElDrawer: DrawerStub,
                    IEpCheck: true,
                    IEpSetting: true,
                    IEpClock: true,
                    IEpArrowRight: true,
                    IEpClose: true,
                    ILucideMailOpen: true,
                },
            },
        })
        await flushPromises()
        const item = wrapper.get('.notification-item')
        expect(item.attributes('role')).toBe('button')
        expect(item.attributes('tabindex')).toBe('0')
        await item.trigger('keydown', { key })
        expect(item.attributes('aria-pressed')).toBe('true')
        expect(wrapper.get('[role="dialog"]').attributes('aria-label')).toBe('通知标题')
        await wrapper.get('.drawer-close-btn').trigger('keydown', { key: ' ' })
        expect(wrapper.find('[role="dialog"]').exists()).toBe(false)
        wrapper.unmount()
        vi.unstubAllGlobals()
    })
})

describe('notification request ordering', () => {
    const mountPagedNotifications = () => mount(NotificationPage, {
        global: { components: { ElButton, ElPagination }, stubs: { ElSelect: true, ElOption: true, ElDrawer: DrawerStub, ElScrollbar: SlotStub } },
    })

    it('发送入口跟随按钮可见性，隐藏时仍可浏览通知', async () => {
        mocks.list.mockResolvedValue({ list: [{ id: '1', title: '通知', read: true }], total: 1 })
        const wrapper = mountPagedNotifications()
        try {
            await flushPromises()
            expect(wrapper.get('.notification-item').text()).toContain('通知')
            expect(wrapper.text()).not.toContain('system.notification.manageEntry')
            sendVisible.value = true
            await nextTick()
            expect(wrapper.text()).toContain('system.notification.manageEntry')
        } finally {
            sendVisible.value = false
            wrapper.unmount()
        }
    })

    it('删除第 3 页唯一通知期间切到第 2 页，翻页请求未完成也不会退回首页', async () => {
        const rows = Array.from({ length: 31 }, (_, i) => ({ id: String(i + 1), title: '通知' + (i + 1), category: 'system', read: true }))
        const removal = Promise.withResolvers<boolean>()
        const pageTwo = Promise.withResolvers<unknown>()
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        mocks.remove.mockReturnValueOnce(removal.promise)
        mocks.list.mockResolvedValueOnce({ list: rows.slice(0, 15), total: 31 })
            .mockResolvedValueOnce({ list: rows.slice(30), total: 31 })
            .mockReturnValueOnce(pageTwo.promise)
            .mockResolvedValue({ list: rows.slice(15, 30), total: 30 })
        const wrapper = mountPagedNotifications()
        try {
            await flushPromises()
            await wrapper.get('.el-pager li:last-child').trigger('click')
            await flushPromises()
            expect(wrapper.get('.detail-title').text()).toBe('通知31')
            await wrapper.get('.detail-meta .el-button--danger').trigger('click')
            await flushPromises()
            await wrapper.get('.btn-prev').trigger('click')
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
            removal.resolve(true)
            await flushPromises()
            pageTwo.resolve({ list: rows.slice(15, 30), total: 31 })
            await flushPromises()
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
            expect(wrapper.get('.el-pager .is-active').text()).toBe('2')
        } finally {
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it.each([16, 17])('上一页删除导致当前阅读的通知前移时保留详情，共 %i 条', async (total) => {
        const rows = Array.from({ length: total }, (_, i) => ({ id: String(i + 1), title: '通知' + (i + 1), category: 'system', read: total !== 16 || i !== 15 }))
        const removal = Promise.withResolvers<boolean>()
        const refreshing = Promise.withResolvers<unknown>()
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        mocks.remove.mockReturnValueOnce(removal.promise)
        mocks.list.mockResolvedValueOnce({ list: rows.slice(0, 15), total })
            .mockResolvedValueOnce({ list: rows.slice(15), total })
            .mockReturnValueOnce(refreshing.promise)
            .mockResolvedValue({ list: rows.slice(1, 16).map((item) => ({ ...item })), total: total - 1 })
        const wrapper = mountPagedNotifications()
        try {
            await flushPromises()
            await wrapper.get('.detail-meta .el-button--danger').trigger('click')
            await flushPromises()
            await wrapper.get('.btn-next').trigger('click')
            await flushPromises()
            if (total === 17) await wrapper.findAll('.notification-item')[1].trigger('click')
            removal.resolve(true)
            await flushPromises()
            if (total === 17) await wrapper.findAll('.notification-item')[0].trigger('click')
            expect(wrapper.get('.detail-title').text()).toBe('通知16')
            refreshing.resolve({ list: rows.slice(16), total: total - 1 })
            await flushPromises()
            expect(wrapper.get('.detail-title').text()).toBe('通知16')
            expect(wrapper.get('.el-pager .is-active').text()).toBe(total === 16 ? '1' : '2')
            if (total === 16) {
                await wrapper.get('.mark-read-btn').trigger('click')
                await flushPromises()
                expect(wrapper.findAll('.notification-item.is-unread')).toHaveLength(0)
            }
        } finally {
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it('末页唯一未读通知自动标记已读后，分页器回退仍保留正在看的正文', async () => {
        const rows = Array.from({ length: 16 }, (_, i) => ({ id: String(i + 1), title: '通知' + (i + 1), category: 'system', read: false }))
        mocks.list.mockResolvedValue({ list: rows.slice(0, 15), total: 16 })
        const wrapper = mountPagedNotifications()
        try {
            await flushPromises()
            const state = (wrapper.vm.$ as unknown as { setupState: { queryParams: { is_read: number }; handleSearch: () => Promise<void> } }).setupState
            state.queryParams.is_read = 0
            await state.handleSearch()
            mocks.list.mockResolvedValueOnce({ list: rows.slice(15), total: 16 })
                .mockResolvedValueOnce({ list: [], total: 15 })
                .mockResolvedValue({ list: rows.slice(0, 15), total: 15 })
            await wrapper.get('.btn-next').trigger('click')
            await flushPromises()
            await wrapper.get('.notification-item').trigger('click')
            await flushPromises()
            expect(wrapper.get('.el-pager .is-active').text()).toBe('1')
            expect(wrapper.get('.detail-title').text()).toBe('通知16')
            await state.handleSearch()
            expect(wrapper.get('.detail-title').text()).toBe('通知1')
        } finally {
            wrapper.unmount()
        }
    })

    it.each([1400, 700])('删除上一条通知的响应不能关掉后来打开的详情，宽度 %i', async (width) => {
        vi.stubGlobal('innerWidth', width)
        const narrow = width <= 768
        const first = { id: '1', title: '第一条', message: '第一条正文', read: narrow, category: 'system' }
        const second = { ...first, id: '2', title: '第二条', message: '第二条正文' }
        const removal = Promise.withResolvers<boolean>()
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        mocks.remove.mockReturnValueOnce(removal.promise)
        mocks.list.mockResolvedValue(narrow ? { list: Array.from({ length: 15 }, (_, i) => ({ ...first, id: String(2 * i + 1) })), total: 17 } : { list: [first, second], total: 2 })
        const wrapper = mountPagedNotifications()
        try {
            await flushPromises()
            if (!narrow) {
                const state = (wrapper.vm.$ as unknown as { setupState: { queryParams: { is_read: number }; handleSearch: () => Promise<void> } }).setupState
                state.queryParams.is_read = 0
                await state.handleSearch()
                mocks.list.mockResolvedValue({ list: [second], total: 1 })
            }
            const detail = narrow ? '.mobile-detail' : '.notification-detail-container'
            await wrapper.findAll('.notification-item')[0].trigger('click')
            await flushPromises()
            await wrapper.get(detail + ' .el-button--danger').trigger('click')
            await flushPromises()
            expect(mocks.remove).toHaveBeenCalledWith('1')
            if (narrow) {
                await wrapper.get('.drawer-close-btn').trigger('click')
                mocks.list.mockResolvedValueOnce({ list: [{ ...first, id: '30' }, second], total: 17 })
                await wrapper.get('.btn-next').trigger('click')
                await flushPromises()
                mocks.list.mockResolvedValue({ list: [second], total: 16 })
            } else {
                mocks.list.mockResolvedValue({ list: [], total: 0 })
            }
            await wrapper.findAll('.notification-item').at(-1)!.trigger('click')
            await flushPromises()
            expect(wrapper.get(detail + ' .detail-body').text()).toBe('第二条正文')
            removal.resolve(true)
            await flushPromises()
            expect(wrapper.get(detail + ' .detail-body').text()).toBe('第二条正文')
            if (narrow) expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2 }))
            mocks.remove.mockResolvedValueOnce(true)
            mocks.list.mockResolvedValue({ list: [], total: 0 })
            await wrapper.get(detail + ' .el-button--danger').trigger('click')
            await flushPromises()
            expect(mocks.remove).toHaveBeenLastCalledWith('2')
            expect(wrapper.find(detail + ' .detail-body').exists()).toBe(false)
            if (narrow) expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1 }))
        } finally {
            confirm.mockRestore()
            wrapper.unmount()
            vi.unstubAllGlobals()
        }
    })

    it.each([390, 1400])('未读列表自动标记已读后仍显示用户点开的详情，宽度 %i', async (width) => {
        vi.stubGlobal('innerWidth', width)
        const first = { id: '1', title: '第一条', message: '第一条正文', read: false, category: 'system' }
        const second = { ...first, id: '2', title: '第二条', message: '第二条正文' }
        mocks.list.mockResolvedValue({ list: [first, second], total: 2 })
        const wrapper = mount(NotificationPage, { global: { stubs: { ElSelect: true, ElOption: true, ElPagination: true, ElDrawer: DrawerStub, ElScrollbar: SlotStub } } })
        try {
            await flushPromises()
            const state = (wrapper.vm.$ as unknown as { setupState: { queryParams: { is_read: number }; handleSearch: () => Promise<void> } }).setupState
            state.queryParams.is_read = 0
            await state.handleSearch()
            state.queryParams.is_read = 1 // 未提交的筛选不能改变自动已读后的刷新与详情保留策略。
            mocks.list.mockResolvedValue({ list: [first], total: 1 })
            await wrapper.findAll('.notification-item')[1].trigger('click')
            await flushPromises()
            expect(mocks.markRead).toHaveBeenCalledWith('2')
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ is_read: 0 }))
            expect(wrapper.findAll('.notification-item')).toHaveLength(1)
            const selector = width === 390 ? '.mobile-detail' : '.notification-detail-container'
            expect(wrapper.get(selector + ' .detail-body').text()).toBe('第二条正文')
            if (width === 390) await wrapper.get('.drawer-close-btn').trigger('click')
            mocks.list.mockResolvedValue({ list: [], total: 0 })
            await wrapper.get('.notification-item').trigger('click')
            await flushPromises()
            expect(wrapper.findAll('.notification-item')).toHaveLength(0)
            expect(wrapper.get(selector + ' .detail-body').text()).toBe('第一条正文')
            if (width === 390) await wrapper.get('.drawer-close-btn').trigger('click')
            await state.handleSearch()
            expect(wrapper.find('.detail-body').exists()).toBe(false)
        } finally {
            wrapper.unmount()
            vi.unstubAllGlobals()
        }
    })

    it('uses the global unread status for mark all even when the current list is empty', async () => {
        mocks.list.mockResolvedValue({ list: [], total: 0 })
        hasGlobalUnread.value = true
        const wrapper = mount(NotificationPage, { global: { components: { ElButton }, stubs: { ElSelect: true, ElOption: true, ElPagination: true, ElDrawer: true } } })
        try {
            await flushPromises()
            const button = wrapper.get('.header-actions button')
            expect(button.text()).toBe('layout.notification.markAllRead')
            expect(button.attributes('disabled')).toBeUndefined()

            hasGlobalUnread.value = false
            await nextTick()
            expect(button.attributes('disabled')).toBeDefined()
        } finally {
            wrapper.unmount()
            hasGlobalUnread.value = false
        }
    })

    it('keeps mark all available when the current list detects unread items before the global count', async () => {
        hasGlobalUnread.value = false
        mocks.list.mockResolvedValue({ list: [{ id: 'unread', title: 'Unread notification', read: false }], total: 1 })
        const wrapper = mount(NotificationPage, { global: { components: { ElButton }, stubs: { ElSelect: true, ElOption: true, ElPagination: true, ElDrawer: true } } })
        try {
            await flushPromises()
            expect(wrapper.get('.header-actions button').attributes('disabled')).toBeUndefined()
        } finally {
            wrapper.unmount()
        }
    })

    it('分页与重新查询使用统一页码，标记已读失败可恢复未读展示', async () => {
        const record = { id: 'unread', title: 'Unread notification', category: 'system', read: false }
        mocks.list.mockResolvedValue({ list: [{ ...record }], total: 20 })
        mocks.markRead.mockResolvedValueOnce(false)
        const wrapper = mount(NotificationPage, { global: { stubs: { ElSelect: true, ElOption: true, ElPagination: true, ElDrawer: true } } })
        try {
            await flushPromises()
            await wrapper.get('.notification-item').trigger('click')
            await flushPromises()
            expect(wrapper.get('.notification-item').classes()).toContain('is-unread')
            const state = (wrapper.vm.$ as unknown as { setupState: { handlePageChange: (page: number) => Promise<void>; handleSearch: () => Promise<void> } }).setupState
            await state.handlePageChange(2)
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 2, per_page: 15 }))
            await state.handleSearch()
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ page: 1, per_page: 15 }))
        } finally {
            wrapper.unmount()
        }
    })
    it.each(['success', 'failure'])('ignores a stale %s after a newer filter has completed', async (outcome) => {
        mocks.list.mockResolvedValue({ list: [], total: 0 })
        const wrapper = mount(NotificationPage, { global: { stubs: { ElSelect: true, ElOption: true, ElPagination: true, ElDrawer: true } } })
        try {
            await flushPromises()
            const state = (wrapper.vm.$ as unknown as { setupState: { queryParams: { category: string }; handleSearch: () => Promise<void> } }).setupState
            let resolveOld!: (value: unknown) => void
            let rejectOld!: (reason: Error) => void
            mocks.list.mockImplementationOnce(
                () =>
                    new Promise((resolve, reject) => {
                        resolveOld = resolve
                        rejectOld = reject
                    })
            )
            state.queryParams.category = 'system'
            const old = state.handleSearch()
            mocks.list.mockResolvedValueOnce({ list: [{ id: 'new', title: 'Newest export result', category: 'export', read: true }], total: 1 })
            state.queryParams.category = 'export'
            await state.handleSearch()
            expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ category: 'export' }))
            if (outcome === 'success') resolveOld({ list: [{ id: 'old', title: 'Stale system result', category: 'system', read: true }], total: 1 })
            else rejectOld(new Error('Stale failure'))
            await old
            await flushPromises()
            expect(state.queryParams.category).toBe('export')
            expect(wrapper.text()).toContain('Newest export result')
            expect(wrapper.text()).not.toContain('Stale system result')
        } finally {
            wrapper.unmount()
        }
    })
})
