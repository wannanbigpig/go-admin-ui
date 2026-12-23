import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { normalizeNotificationActionUrl } from '@/utils/notificationAction'

const hoisted = vi.hoisted(() => {
    const mockGetNotificationList = vi.fn()
    const mockGetNotificationUnreadCount = vi.fn()
    const mockMarkNotificationRead = vi.fn()
    const mockDeleteNotification = vi.fn()
    const mockGetWsTicket = vi.fn()
    const mockRouter = {
        push: vi.fn(),
        currentRoute: { value: { fullPath: '/system/monitor' } },
    }
    return {
        mockLeaveSession: vi.fn(),
        mockNotify: vi.fn(),
        mockGetNotificationList,
        mockGetNotificationUnreadCount,
        mockMarkNotificationRead,
        mockDeleteNotification,
        mockGetWsTicket,
        mockRouter,
    }
})

vi.mock('@/api/system', () => ({
    getNotificationList: hoisted.mockGetNotificationList,
    getNotificationUnreadCount: hoisted.mockGetNotificationUnreadCount,
    markNotificationRead: hoisted.mockMarkNotificationRead,
    deleteNotification: hoisted.mockDeleteNotification,
    markAllNotificationsRead: vi.fn(),
    getWsTicket: hoisted.mockGetWsTicket,
}))

vi.mock('@/stores/auth', () => ({ useAuthStore: () => ({ leaveSession: hoisted.mockLeaveSession }) }))
vi.mock('element-plus', () => ({ ElNotification: hoisted.mockNotify }))

vi.mock('@/router', () => ({
    default: hoisted.mockRouter,
}))

vi.mock('@/locales', () => ({
    translate: (key: string) => key,
}))

vi.mock('@/utils/logger', () => ({
    Logger: {
        error: vi.fn(),
        warn: vi.fn(),
        info: vi.fn(),
    },
}))

const originalWebSocket = globalThis.WebSocket
const mockSockets: MockWebSocket[] = []

class MockWebSocket {
    static readonly OPEN = 1
    static readonly CLOSED = 3

    readyState = MockWebSocket.OPEN
    sent: string[] = []
    onopen: ((event: Event) => void) | null = null
    onmessage: ((event: MessageEvent<string>) => void) | null = null
    onclose: ((event: CloseEvent) => void) | null = null
    onerror: ((event: Event) => void) | null = null

    constructor(public url: string) {
        mockSockets.push(this)
        setTimeout(() => {
            this.onopen?.(new Event('open'))
        }, 0)
    }

    send(data: string) {
        this.sent.push(data)
    }

    close() {
        this.readyState = MockWebSocket.CLOSED
    }

    emitMessage(data: string) {
        this.onmessage?.({ data } as MessageEvent<string>)
    }
}

const sentActions = (socket: MockWebSocket, action: string) => socket.sent.map((item) => JSON.parse(item) as { action?: string; channel?: string }).filter((item) => item.action === action)

import { subscribeChannel, unsubscribeChannel, useNotificationStore } from '@/stores/notification'

describe('stores/notification.ts', () => {
    it('统一纯文本和嵌套通知，保留数字 ID 与空消息回退', async () => {
        const { normalizeNotification } = await import('./notification')
        expect(normalizeNotification({ id: 42, message: '正文' })).toMatchObject({ id: '42', message: '正文' })
        expect(normalizeNotification({ message: { subject: '标题', body: '详情' } })).toMatchObject({ title: '标题', message: '详情' })
        expect(normalizeNotification({ message: null, content: '备用正文' }).message).toBe('备用正文')
    })

    beforeEach(() => {
        setActivePinia(createPinia())
        Object.defineProperty(globalThis, 'WebSocket', {
            value: MockWebSocket,
            configurable: true,
        })
        mockSockets.length = 0
        hoisted.mockLeaveSession.mockReset()
        hoisted.mockGetNotificationList.mockReset()
        hoisted.mockGetNotificationUnreadCount.mockReset()
        hoisted.mockMarkNotificationRead.mockReset()
        hoisted.mockDeleteNotification.mockReset()
        hoisted.mockGetWsTicket.mockReset()
        hoisted.mockNotify.mockReset()
        hoisted.mockRouter.push.mockReset()
        hoisted.mockGetNotificationList.mockResolvedValue({ list: [], total: 0 })
        hoisted.mockGetNotificationUnreadCount.mockResolvedValue({ unread_count: 0 })
        hoisted.mockGetWsTicket.mockResolvedValue({ ticket: 'mock-ticket' })
    })

    it.each(['message_read', 'message_deleted'])('迟到的手工群发事件不会恢复 %s 通知', async (event) => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        socket.emitMessage(JSON.stringify({ event, message_id: 99, unread_count: 0 }))
        socket.emitMessage(JSON.stringify({ event: 'message_created', refresh_required: true, message_id: 99, message: { id: 99, title: '迟到推送' }, unread_count: 1 }))

        expect(store.notifications).toEqual([])
        await vi.waitFor(() => {
            expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(2)
            expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(2)
            expect(store.listLoading).toBe(false)
        })
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
        expect(hoisted.mockNotify).not.toHaveBeenCalled()
    })

    it.each(['message_read', 'message_deleted'])('忽略早于 %s 的手工群发刷新结果', async (event) => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        const staleRow = { id: 99, title: '已变化' }
        let finishList!: (value: { list: (typeof staleRow)[]; total: number }) => void
        let finishCount!: (value: { unread_count: number }) => void
        hoisted.mockGetNotificationList.mockReturnValueOnce(new Promise((resolve) => { finishList = resolve }))
        hoisted.mockGetNotificationUnreadCount.mockReturnValueOnce(new Promise((resolve) => { finishCount = resolve }))
        socket.emitMessage(JSON.stringify({ event: 'message_created', refresh_required: true, message_id: 99 }))
        socket.emitMessage(JSON.stringify({ event, message_id: 99, unread_count: 0 }))
        finishList({ list: [staleRow], total: 1 })
        finishCount({ unread_count: 1 })

        await vi.waitFor(() => expect(store.listLoading).toBe(false))
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
        expect(hoisted.mockNotify).not.toHaveBeenCalled()
    })

    it('手工群发仅以最新请求确认的未读通知提示，合并连续事件的提示对象', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        const notifications = [{ id: 99, title: '第一条' }, { id: 100, title: '第二条' }]
        let finishOldList!: (value: { list: typeof notifications; total: number }) => void
        hoisted.mockGetNotificationList.mockReturnValueOnce(new Promise((resolve) => { finishOldList = resolve }))
        hoisted.mockGetNotificationList.mockResolvedValueOnce({ list: notifications, total: 2 })
        hoisted.mockGetNotificationUnreadCount.mockResolvedValue({ unread_count: 2 })
        for (const item of notifications) {
            socket.emitMessage(JSON.stringify({ event: 'message_created', refresh_required: true, message_id: item.id, message: { title: '旧推送内容' } }))
        }
        await vi.waitFor(() => {
            expect(store.notifications.map((item) => item.id).sort()).toEqual(['100', '99'])
            expect(store.unreadCount).toBe(2)
        })
        finishOldList({ list: [notifications[0]], total: 1 })
        await Promise.resolve()
        expect(store.notifications).toHaveLength(2)
        expect(hoisted.mockNotify.mock.calls.map(([options]) => options.title).sort()).toEqual(['第一条', '第二条'])
    })

    it('单条已读失败时保留群发事件已回读的同一通知', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        const row = { id: 99, title: '仍未读' }
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: row }))
        let rejectRead!: (error: Error) => void
        hoisted.mockMarkNotificationRead.mockReturnValueOnce(new Promise((_, reject) => { rejectRead = reject }))
        const read = store.markRead('99')
        expect(store.notifications).toEqual([])
        hoisted.mockGetNotificationList.mockResolvedValueOnce({ list: [row], total: 1 })
        hoisted.mockGetNotificationUnreadCount.mockResolvedValueOnce({ unread_count: 1 })
        socket.emitMessage(JSON.stringify({ event: 'message_created', refresh_required: true, message_id: 99 }))
        await vi.waitFor(() => expect(store.notifications).toHaveLength(1))
        rejectRead(new Error('read rejected'))

        expect(await read).toBe(false)
        expect(store.notifications.map((item) => item.id)).toEqual(['99'])
        expect(store.unreadCount).toBe(1)
    })

    afterEach(() => {
        useNotificationStore().stop()
        unsubscribeChannel('monitor')
        vi.unstubAllEnvs()
        Object.defineProperty(globalThis, 'WebSocket', {
            value: originalWebSocket,
            configurable: true,
        })
    })

    it.each([
        ['development proxy', true, 'true', '', `ws://${window.location.host}/gateway/v1/common/ws`],
        ['development direct', true, 'false', '', 'wss://api.example.test/platform/gateway/v1/common/ws'],
        ['production direct', false, '', '', 'wss://api.example.test/platform/gateway/v1/common/ws'],
        ['explicit relative override', true, 'true', 'realtime?custom=keep', 'wss://api.example.test/platform/realtime?custom=keep'],
        ['explicit absolute override', true, 'true', 'wss://ws.example.net/app', 'wss://ws.example.net/app'],
    ])('resolves the notification WebSocket URL for %s', async (_name, dev, proxy, override, expected) => {
        vi.stubEnv('DEV', dev)
        vi.stubEnv('VITE_USE_PROXY', proxy)
        vi.stubEnv('VITE_BASE_URL', 'https://api.example.test/platform/')
        vi.stubEnv('VITE_BASE_API', '/gateway/')
        vi.stubEnv('VITE_NOTIFICATION_WS_URL', override)
        vi.stubEnv('VITE_ENABLE_MOCK', 'false')
        vi.stubEnv('VITE_ENABLE_MOCK_FALLBACK', 'false')
        useNotificationStore().start('valid-token', 'en-US')
        await vi.waitFor(() => expect(mockSockets).toHaveLength(1))

        const url = new URL(mockSockets[0].url)
        const target = new URL(expected)
        expect(url.origin + url.pathname).toBe(target.origin + target.pathname)
        expect(Object.fromEntries(url.searchParams)).toEqual({ ...Object.fromEntries(target.searchParams), ticket: 'mock-ticket', lang: 'en-US', client: 'admin-web' })
    })

    it('ignores an unread-count response that predates a realtime notification', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        let resolveCount!: (value: { unread_count: number }) => void
        hoisted.mockGetNotificationUnreadCount.mockReturnValueOnce(new Promise((resolve) => { resolveCount = resolve }))
        const pending = store.refreshUnreadCount()
        mockSockets[0].emitMessage(JSON.stringify({ type: 'message_created', message: { id: 99, title: 'new', content: 'new notification' }, unread_count: 1 }))
        resolveCount({ unread_count: 0 })
        await pending
        expect(store.unreadCount).toBe(1)
        expect(store.notifications.map((item) => item.id)).toEqual(['99'])
    })

    it('keeps the newest unread-count request when responses return out of order', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        let resolveOld!: (value: { unread_count: number }) => void
        hoisted.mockGetNotificationUnreadCount.mockReturnValueOnce(new Promise((resolve) => { resolveOld = resolve }))
        const oldRequest = store.refreshUnreadCount()
        hoisted.mockGetNotificationUnreadCount.mockResolvedValueOnce({ unread_count: 2 })
        await store.refreshUnreadCount()
        resolveOld({ unread_count: 0 })
        await oldRequest
        expect(store.unreadCount).toBe(2)
    })

    it('同一批缺少创建时间的通知跨毫秒处理时仍保持列表顺序，保留已知创建时间', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const originalTime = '2026-06-01T00:00:00.000Z'
        hoisted.mockGetNotificationList.mockResolvedValueOnce({ list: [{ id: 99 }, { id: 98 }, { id: 97, created_at: originalTime }], total: 3 })
        const timestamp = vi.spyOn(Date.prototype, 'toISOString').mockReturnValueOnce('2026-06-02T00:00:00.000Z').mockReturnValue('2026-06-02T00:00:00.001Z')
        try {
            await store.loadNotifications()
            expect(store.notifications.map(item => item.id)).toEqual(['99', '98', '97'])
            expect(store.notifications[0].created_at).toBe(store.notifications[1].created_at)
            expect(store.notifications[2].created_at).toBe(originalTime)
        } finally {
            timestamp.mockRestore()
        }
    })

    it('reloads notifications after the first registered socket and retries if a push invalidates its snapshot', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        expect(sentActions(socket, 'ping')).toEqual([{ action: 'ping' }])
        expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(1)
        const missed = { id: 98, title: 'before registration', message: 'missed' }
        const received = { id: 99, title: 'after registration', message: 'received' }
        let finishSnapshot!: (value: { list: (typeof missed)[]; total: number }) => void
        hoisted.mockGetNotificationList
            .mockResolvedValue({ list: [received, missed], total: 2 })
            .mockReturnValueOnce(new Promise((resolve) => {
                finishSnapshot = resolve
            }))
        hoisted.mockGetNotificationUnreadCount.mockResolvedValue({ unread_count: 2 })

        socket.emitMessage(JSON.stringify({ type: 'pong' }))
        expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(2)
        socket.emitMessage(JSON.stringify({ type: 'message_created', message: received, unread_count: 2 }))
        finishSnapshot({ list: [missed], total: 1 })

        await vi.waitFor(() => expect(store.notifications.map((item) => item.id)).toEqual(['99', '98']))
        expect(store.unreadCount).toBe(2)
        socket.emitMessage(JSON.stringify({ type: 'pong' }))
        expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(3)
        expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(3)
    })

    it.each(['manual', 'automatic'])('reloads missed notifications after %s reconnect', async (mode) => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('valid-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(0)
            expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(1)
            hoisted.mockGetNotificationList.mockResolvedValue({ list: [{ id: 99, title: 'missed', message: 'while offline' }], total: 1 })
            hoisted.mockGetNotificationUnreadCount.mockResolvedValue({ unread_count: 1 })
            if (mode === 'manual') store.reconnect()
            else mockSockets[0].onclose?.({ code: 1006 } as CloseEvent)
            await vi.advanceTimersByTimeAsync(mode === 'manual' ? 1 : 3001)
            expect(store.connectionStatus).toBe('connected')
            expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(1)
            mockSockets[1].emitMessage(JSON.stringify({ type: 'pong' }))
            await vi.advanceTimersByTimeAsync(0)
            expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(2)
            expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(2)
            expect(store.notifications.map((item) => item.id)).toEqual(['99'])
            expect(store.unreadCount).toBe(1)
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })

    it('loadNotifications 应当能把后端的文件下载 action_url 自动规一化为前端路由，以防止 404', async () => {
        const store = useNotificationStore()

        // 模拟后端返回的通知列表，带有文件下载链接的 action_url
        const mockResponse = {
            list: [
                {
                    id: '123',
                    title: '请求日志导出完成',
                    message: '请求日志导出已完成，可前往我的导出下载。',
                    level: 'success',
                    category: 'export',
                    topic: 1,
                    action_url: '/admin/v1/file/bca241ce21304189a63736138ce00527',
                    created_at: new Date().toISOString(),
                },
            ],
            total: 1,
        }

        hoisted.mockGetNotificationList.mockResolvedValue(mockResponse)

        // 启动并注入 token
        store.start('valid-token', 'zh-CN')

        await store.loadNotifications()

        expect(store.notifications.length).toBe(1)
        expect(hoisted.mockGetNotificationList).toHaveBeenCalledWith({ page: 1, per_page: 50, is_read: 0 })
        // 关键断言：action_url 必须已被清洗为前端路由
        expect(store.notifications[0].action_url).toBe('/my-exports')
    })

    it('normalizeNotificationActionUrl 应该能正确清洗和白名单验证 action_url', () => {
        expect(normalizeNotificationActionUrl('/task/center')).toBe('/task/center')
        expect(normalizeNotificationActionUrl('https://example.com')).toBeUndefined()
        expect(normalizeNotificationActionUrl('//example.com')).toBeUndefined()
        expect(normalizeNotificationActionUrl('javascript:alert(1)')).toBeUndefined()
        expect(normalizeNotificationActionUrl('/task\\center')).toBeUndefined()
        expect(normalizeNotificationActionUrl(undefined)).toBeUndefined()
    })

    it('markRead 在本地缓存未命中时仍应调用后端并同步未读数', async () => {
        const store = useNotificationStore()
        hoisted.mockMarkNotificationRead.mockResolvedValue({ updated: true, unread_count: 3 })

        const success = await store.markRead('123')

        expect(success).toBe(true)
        expect(hoisted.mockMarkNotificationRead).toHaveBeenCalledWith({ id: 123 })
        expect(store.unreadCount).toBe(3)
    })

    it('标记已读后立即从弹窗移除通知', async () => {
        const store = useNotificationStore()
        store.notifications.push({ id: '123', title: 'title', message: 'message', level: 'info', source: 'websocket', read: false, created_at: '2026-09-28' })
        store.unreadCount = 1
        hoisted.mockMarkNotificationRead.mockResolvedValue({ updated: true, unread_count: 0 })

        expect(await store.markRead('123')).toBe(true)
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })

    it('markRead 调用后端失败时应回滚本地缓存状态', async () => {
        const store = useNotificationStore()
        store.notifications.push({
            id: '123',
            title: 'title',
            message: 'message',
            level: 'info',
            source: 'websocket',
            read: false,
            created_at: new Date().toISOString(),
        })
        store.unreadCount = 1
        hoisted.mockMarkNotificationRead.mockRejectedValue(new Error('boom'))

        const success = await store.markRead('123')

        expect(success).toBe(false)
        expect(store.notifications[0].read).toBe(false)
        expect(store.unreadCount).toBe(1)
    })

    it.each(['markRead', 'deleteNotification'] as const)('%s 乱序返回时不回写旧未读数，最后重新同步一次', async (action) => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        for (const id of [1, 2]) {
            socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id, title: String(id) }, unread_count: id }))
        }
        const old = Promise.withResolvers<{ unread_count: number }>()
        const request = action === 'markRead' ? hoisted.mockMarkNotificationRead : hoisted.mockDeleteNotification
        request.mockReturnValueOnce(old.promise).mockResolvedValueOnce({ unread_count: 0 })
        const first = store[action]('1')
        expect(await store[action]('2')).toBe(true)
        old.resolve({ unread_count: 1 })

        expect(await first).toBe(true)
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
        expect(hoisted.mockGetNotificationList).toHaveBeenCalledTimes(2)
        expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(2)
    })

    it('已读失败不得恢复已被同一会话删除的通知', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        mockSockets[0].emitMessage(JSON.stringify({ event: 'message_created', message: { id: 1, title: '即将删除' }, unread_count: 1 }))
        const read = Promise.withResolvers<never>()
        hoisted.mockMarkNotificationRead.mockReturnValueOnce(read.promise)
        const pending = store.markRead('1')
        hoisted.mockDeleteNotification.mockResolvedValueOnce({ deleted: true, unread_count: 0 })
        expect(await store.deleteNotification('1')).toBe(true)
        read.reject(new Error('read failed'))

        expect(await pending).toBe(false)
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })

    it('较早的删除响应不能覆盖推送产生的新未读数，补读期间有新消息则重新同步', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const remove = Promise.withResolvers<{ unread_count: number }>()
        hoisted.mockDeleteNotification.mockReturnValueOnce(remove.promise)
        const pending = store.deleteNotification('1')
        const row = { id: 2, title: '新通知' }
        mockSockets[0].emitMessage(JSON.stringify({ event: 'message_created', message: row, unread_count: 1 }))
        const snapshot = Promise.withResolvers<{ unread_count: number }>()
        hoisted.mockGetNotificationUnreadCount.mockReturnValueOnce(snapshot.promise)
        hoisted.mockGetNotificationList.mockResolvedValueOnce({ list: [row], total: 1 })
        remove.resolve({ unread_count: 0 })
        await vi.waitFor(() => expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(2))
        expect(store.unreadCount).toBe(1)
        mockSockets[0].emitMessage(JSON.stringify({ event: 'message_read', message_id: 2, unread_count: 0 }))
        snapshot.resolve({ unread_count: 1 })

        expect(await pending).toBe(true)
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
        expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(3)
    })

    it('全部已读的旧响应不能清空期间打开通知面板回读的新未读项', async () => {
        const { markAllNotificationsRead } = await import('@/api/system')
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const old = Promise.withResolvers<{ affected: number; unread_count: number }>()
        vi.mocked(markAllNotificationsRead).mockReturnValueOnce(old.promise)
        const pending = store.markAllRead()
        hoisted.mockGetNotificationList.mockResolvedValue({ list: [{ id: 3, title: '稍后收到' }], total: 1 })
        hoisted.mockGetNotificationUnreadCount.mockResolvedValue({ unread_count: 1 })
        await Promise.all([store.loadNotifications(), store.refreshUnreadCount()])
        old.resolve({ affected: 1, unread_count: 0 })

        expect(await pending).toBe(true)
        expect(store.notifications.map((item) => item.id)).toEqual(['3'])
        expect(store.unreadCount).toBe(1)
    })

    it('切换账号后，旧账号尚未结束的操作不得阻塞新账号或启动同步', async () => {
        const store = useNotificationStore()
        store.start('old-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const read = Promise.withResolvers<{ unread_count: number }>()
        hoisted.mockMarkNotificationRead.mockReturnValueOnce(read.promise)
        const pending = store.markRead('1')
        store.stop()
        store.start('new-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        hoisted.mockDeleteNotification.mockResolvedValueOnce({ deleted: true, unread_count: 2 })
        expect(await store.deleteNotification('2')).toBe(true)
        read.resolve({ unread_count: 0 })

        expect(await pending).toBe(false)
        expect(store.unreadCount).toBe(2)
        expect(hoisted.mockGetNotificationUnreadCount).toHaveBeenCalledTimes(2)
    })

    it('message_read 事件不应被频道分发逻辑吞掉', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        store.notifications.push({
            id: '123',
            title: 'title',
            message: 'message',
            level: 'info',
            source: 'websocket',
            read: false,
            created_at: new Date().toISOString(),
        })
        store.unreadCount = 1

        mockSockets[0].emitMessage(
            JSON.stringify({
                type: 'message_read',
                message_id: '123',
                unread_count: 0,
            })
        )

        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })

    it('弹窗列表只保留未读通知，删除后同步移除并更新未读数', async () => {
        const store = useNotificationStore()
        hoisted.mockGetNotificationList.mockResolvedValue({
            list: [
                { id: 123, title: '未读', message: 'A', created_at: '2026-09-28', is_read: false },
                { id: 124, title: '已读', message: 'B', created_at: '2026-09-27', is_read: true },
            ],
            total: 2,
        })
        store.start('valid-token', 'zh-CN')
        await store.loadNotifications()
        expect(store.notifications.map((item) => item.id)).toEqual(['123'])

        hoisted.mockDeleteNotification.mockResolvedValue({ deleted: true, unread_count: 0 })
        expect(await store.deleteNotification('123')).toBe(true)
        expect(hoisted.mockDeleteNotification).toHaveBeenCalledWith({ id: 123 })
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })

    it('按分类标记已读保留其他类别的未读消息', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        for (const category of ['system', 'todo']) {
            mockSockets[0].emitMessage(JSON.stringify({ event: 'message_created', message: { id: category, category, title: category } }))
        }
        mockSockets[0].emitMessage(JSON.stringify({ event: 'message_read_all', category: 'system', unread_count: 1 }))
        expect(store.notifications.map((item) => item.category)).toEqual(['todo'])
        expect(store.unreadCount).toBe(1)
    })

    it('access token 自然到期后重新取 ticket', async () => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('valid-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(1)
            mockSockets[0].onclose?.(new CloseEvent('close', { code: 4001 }))
            await vi.advanceTimersByTimeAsync(3001)
            expect(hoisted.mockGetWsTicket).toHaveBeenCalledTimes(2)
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })

    it('强制下线立即清除当前会话且停止再取 ticket', async () => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('revoked-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(1)
            mockSockets[0].onclose?.(new CloseEvent('close', { code: 4002 }))
            expect(hoisted.mockLeaveSession).toHaveBeenCalledExactlyOnceWith('/system/monitor')
            await vi.advanceTimersByTimeAsync(3001)
            expect(hoisted.mockGetWsTicket).toHaveBeenCalledTimes(1)
            expect(store.connectionStatus).toBe('idle')
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })

    it('删除事件应从弹窗移除通知', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        store.notifications.push({ id: '123', title: 'title', message: 'message', level: 'info', source: 'websocket', read: false, created_at: '2026-09-28' })
        store.unreadCount = 1
        mockSockets[0].emitMessage(JSON.stringify({ type: 'message_deleted', message_id: '123', unread_count: 0 }))
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })

    it('同一频道仍有其它 handler 时不应向服务端退订', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        const socket = mockSockets[0]
        const firstHandler = vi.fn()
        const secondHandler = vi.fn()

        subscribeChannel('monitor', firstHandler)
        subscribeChannel('monitor', secondHandler)
        expect(sentActions(socket, 'subscribe')).toEqual([{ action: 'subscribe', channel: 'monitor' }])

        unsubscribeChannel('monitor', firstHandler)
        expect(sentActions(socket, 'unsubscribe')).toEqual([])

        unsubscribeChannel('monitor', secondHandler)
        expect(sentActions(socket, 'unsubscribe')).toEqual([{ action: 'unsubscribe', channel: 'monitor' }])
    })

    it('stop 应当彻底清理频道订阅和导出实时状态', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        // 订阅一个频道，改变 exportFinishedTime
        const handler = vi.fn()
        subscribeChannel('test-channel', handler)
        store.exportFinishedTime = 123456
        store.exportProgressEvent = {
            public_id: 'export-99',
            progress: 50,
            received_at: Date.now(),
        }

        store.stop()

        expect(store.exportFinishedTime).toBe(0)
        expect(store.exportProgressEvent).toBeNull()

        // 验证全局订阅列表是否被清空：如果被清空，那么再次登录时不会重新订阅 'test-channel'
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[1] // 新创建的 socket 应该是第二个了
        expect(sentActions(socket, 'subscribe')).toEqual([])
    })

    it('stop 后应丢弃尚未返回的 WebSocket ticket', async () => {
        let resolveTicket!: (value: { ticket: string }) => void
        hoisted.mockGetWsTicket.mockReturnValueOnce(
            new Promise((resolve) => {
                resolveTicket = resolve
            })
        )
        const store = useNotificationStore()

        store.start('old-token', 'zh-CN')
        store.stop()
        resolveTicket({ ticket: 'stale-ticket' })
        await Promise.resolve()
        await Promise.resolve()

        expect(mockSockets).toHaveLength(0)
        expect(store.connectionStatus).toBe('idle')
    })

    it('重新 start 后旧 ticket 不应覆盖新连接', async () => {
        let resolveOldTicket!: (value: { ticket: string }) => void
        hoisted.mockGetWsTicket
            .mockReturnValueOnce(
                new Promise((resolve) => {
                    resolveOldTicket = resolve
                })
            )
            .mockResolvedValueOnce({ ticket: 'new-ticket' })
        const store = useNotificationStore()

        store.start('old-token', 'zh-CN')
        store.start('new-token', 'en-US')
        await vi.waitFor(() => expect(mockSockets).toHaveLength(1))
        resolveOldTicket({ ticket: 'old-ticket' })
        await Promise.resolve()
        await Promise.resolve()

        expect(mockSockets).toHaveLength(1)
        expect(mockSockets[0].url).toContain('ticket=new-ticket')
        expect(mockSockets[0].url).toContain('lang=en-US')
    })

    it('接收到 topic 为 export.finished 时应当拦截并更新 exportFinishedTime', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        expect(store.exportFinishedTime).toBe(0)

        mockSockets[0].emitMessage(
            JSON.stringify({
                topic: 1,
                id: '999',
                title: 'Export success',
                message: 'Your export is done',
                level: 'success',
                category: 'export',
            })
        )

        expect(store.exportFinishedTime).toBeGreaterThan(0)
    })

    it('应识别服务端 message_created 内嵌的 export.finished topic', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        mockSockets[0].emitMessage(
            JSON.stringify({
                event: 'message_created',
                category: 'export',
                message: {
                    id: 999,
                    topic: 1,
                    title: '导出完成',
                    content: '可下载',
                },
            })
        )

        expect(store.exportFinishedTime).toBeGreaterThan(0)
    })

    it('接收到 export.progress 时应更新轻量进度事件且不生成通知', async () => {
        const store = useNotificationStore()
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

        mockSockets[0].emitMessage(
            JSON.stringify({
                event: 'export_progress',
                topic: 2,
                category: 'export',
                data: {
                    public_id: 'export-88',
                    status: 2,
                    progress: 45,
                    processed_count: 45,
                    total_count: 100,
                },
            })
        )

        expect(store.exportProgressEvent).toMatchObject({
            public_id: 'export-88',
            status: 2,
            progress: 45,
            processed_count: 45,
            total_count: 100,
        })
        expect(store.notifications).toEqual([])
    })

    it('连接建立后应定时发送 ping 保活', async () => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('valid-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(0)
            await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

            const socket = mockSockets[0]
            expect(sentActions(socket, 'ping')).toEqual([{ action: 'ping' }])
            await vi.advanceTimersByTimeAsync(30000)

            expect(sentActions(socket, 'ping')).toEqual([{ action: 'ping' }, { action: 'ping' }])
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })

    it('收到 pong 后应刷新心跳时间，避免空闲连接被误断开', async () => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('valid-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(0)
            await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

            const socket = mockSockets[0]
            await vi.advanceTimersByTimeAsync(60000)
            socket.emitMessage(JSON.stringify({ type: 'pong' }))
            await vi.advanceTimersByTimeAsync(60000)

            expect(socket.readyState).toBe(MockWebSocket.OPEN)
            expect(store.notifications).toEqual([])
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })

    it('心跳超时时应主动关闭半开连接以触发重连', async () => {
        vi.useFakeTimers()
        try {
            const store = useNotificationStore()
            store.start('valid-token', 'zh-CN')
            await vi.advanceTimersByTimeAsync(0)
            await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))

            const socket = mockSockets[0]
            await vi.advanceTimersByTimeAsync(120000)

            expect(socket.readyState).toBe(MockWebSocket.CLOSED)
        } finally {
            useNotificationStore().stop()
            vi.useRealTimers()
        }
    })
    it('全部已读失败返回 false 并保留未读状态，成功返回 true', async () => {
        const store = useNotificationStore()
        const { markAllNotificationsRead } = await import('@/api/system')
        store.unreadCount = 1
        vi.mocked(markAllNotificationsRead).mockRejectedValueOnce(new Error('unavailable'))
        await expect(store.markAllRead()).resolves.toBe(false)
        expect(store.unreadCount).toBe(1)
        vi.mocked(markAllNotificationsRead).mockResolvedValueOnce({ affected: 1, unread_count: 0 })
        await expect(store.markAllRead()).resolves.toBe(true)
        expect(store.unreadCount).toBe(0)
    })

    it('全部已读失败时保留期间的新消息和其他标签页已读结果', async () => {
        const store = useNotificationStore()
        const { markAllNotificationsRead } = await import('@/api/system')
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id: 1, title: 'old', content: 'old notification' }, unread_count: 1 }))
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id: 2, title: 'read', content: 'another notification' }, unread_count: 2 }))
        let rejectReadAll!: (error: Error) => void
        vi.mocked(markAllNotificationsRead).mockReturnValueOnce(new Promise((_, reject) => {
            rejectReadAll = reject
        }))

        const pending = store.markAllRead()
        socket.emitMessage(JSON.stringify({ event: 'message_read', message_id: 2, unread_count: 1 }))
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id: 99, title: 'new', content: 'new notification' }, unread_count: 2 }))
        rejectReadAll(new Error('unavailable'))

        await expect(pending).resolves.toBe(false)
        expect(store.notifications.map((item) => item.id)).toEqual(['99', '1'])
        expect(store.unreadCount).toBe(2)
    })

    it('全部已读成功后遇到并发消息时以服务端当前未读列表为准', async () => {
        const store = useNotificationStore()
        const { markAllNotificationsRead } = await import('@/api/system')
        store.start('valid-token', 'zh-CN')
        await vi.waitFor(() => expect(store.connectionStatus).toBe('connected'))
        const socket = mockSockets[0]
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id: 1, title: 'old', content: 'old notification' }, unread_count: 1 }))
        let resolveReadAll!: (value: { affected: number; unread_count: number }) => void
        vi.mocked(markAllNotificationsRead).mockReturnValueOnce(new Promise((resolve) => {
            resolveReadAll = resolve
        }))

        const pending = store.markAllRead()
        socket.emitMessage(JSON.stringify({ event: 'message_created', message: { id: 99, title: 'new', content: 'new notification' }, unread_count: 2 }))
        hoisted.mockGetNotificationList.mockResolvedValueOnce({ list: [{ id: 99, title: 'new', content: 'new notification' }], total: 1 })
        hoisted.mockGetNotificationUnreadCount.mockResolvedValueOnce({ unread_count: 1 })
        resolveReadAll({ affected: 1, unread_count: 0 })

        await expect(pending).resolves.toBe(true)
        expect(store.notifications.map((item) => item.id)).toEqual(['99'])
        expect(store.unreadCount).toBe(1)
    })

    it('stop 清除私有通知，旧的全部已读失败不得恢复上一账号列表', async () => {
        const store = useNotificationStore()
        hoisted.mockGetNotificationList.mockResolvedValue({ list: [{ id: 1, title: 'account A private', message: 'secret', created_at: '2026-09-16' }], total: 1 })
        store.start('account-a', 'zh-CN')
        await store.loadNotifications()
        expect(store.notifications).toHaveLength(1)
        const { markAllNotificationsRead } = await import('@/api/system')
        let rejectMark!: (error: Error) => void
        vi.mocked(markAllNotificationsRead).mockReturnValue(
            new Promise((_, reject) => {
                rejectMark = reject
            })
        )
        const pending = store.markAllRead()
        store.stop()
        expect(store.notifications).toEqual([])
        rejectMark(new Error('old account request failed'))
        await pending
        expect(store.notifications).toEqual([])
        expect(store.unreadCount).toBe(0)
    })
})
