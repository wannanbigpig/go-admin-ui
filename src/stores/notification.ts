import { MessageTopic } from '@/constants/businessEnums'
import { computed, ref, watch } from 'vue'
import { defineStore } from 'pinia'
import { ElNotification } from 'element-plus'
import router from '@/router'
import * as systemApi from '@/api/system'
import { useAuthStore } from '@/stores/auth'
import { normalizeListData } from '@/modules/shared/response'
import type { AppNotification, ExportProgressRealtimeEvent, NotificationConnectionStatus, NotificationLevel, NotificationSocketMessage } from '@/types/notification'
import { Logger } from '@/utils/logger'
import { normalizeEnvValue, resolveBaseURL } from '@/utils/env'
import { translate } from '@/locales'
import { normalizeNotificationActionUrl } from '@/utils/notificationAction'

const NOTIFICATION_PERSIST_KEY = 'notification'
const NOTIFICATION_PANEL_LIMIT = 50
const RECONNECT_DELAYS_MS = [3000, 10000, 20000, 30000, 40000, 60000]
const HEARTBEAT_INTERVAL_MS = 30000
const HEARTBEAT_TIMEOUT_MS = 90000
// 4001 也可能由 access token 自然到期或轮换触发。4002 表示服务端主动终结会话。

// 通用频道处理器类型
export type ChannelHandler = (data: unknown) => void

// 频道订阅管理
const channelHandlers = new Map<string, Set<ChannelHandler>>()
const subscribedChannels = new Set<string>()

// 订阅频道
export function subscribeChannel(channel: string, handler: ChannelHandler) {
    if (!channel || !handler) return
    const shouldSubscribe = !subscribedChannels.has(channel)
    let handlers = channelHandlers.get(channel)
    if (!handlers) {
        handlers = new Set()
        channelHandlers.set(channel, handlers)
    }
    handlers.add(handler)
    subscribedChannels.add(channel)
    // 如果 socket 已连接，发送订阅消息
    if (shouldSubscribe && socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ action: 'subscribe', channel }))
    }
}

// 退订频道
export function unsubscribeChannel(channel: string, handler?: ChannelHandler) {
    if (!channel) return
    let shouldUnsubscribe = subscribedChannels.has(channel)
    if (handler) {
        const handlers = channelHandlers.get(channel)
        if (handlers) {
            handlers.delete(handler)
            if (handlers.size === 0) {
                channelHandlers.delete(channel)
                subscribedChannels.delete(channel)
            } else {
                shouldUnsubscribe = false
            }
        } else {
            shouldUnsubscribe = false
        }
    } else {
        channelHandlers.delete(channel)
        subscribedChannels.delete(channel)
    }
    // 如果 socket 已连接，发送退订消息
    if (shouldUnsubscribe && socket && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ action: 'unsubscribe', channel }))
    }
}

// 重新订阅所有频道（连接建立时调用）
function resubscribeAllChannels() {
    if (!socket || socket.readyState !== WebSocket.OPEN) return
    for (const channel of subscribedChannels) {
        socket.send(JSON.stringify({ action: 'subscribe', channel }))
    }
}

// 分发频道消息
function dispatchChannelMessage(channel: string, data: unknown) {
    const handlers = channelHandlers.get(channel)
    if (!handlers || handlers.size === 0) return
    for (const handler of handlers) {
        try {
            handler(data)
        } catch (error) {
            Logger.error(`频道 ${channel} 处理器执行失败:`, error)
        }
    }
}

// 全局 socket 引用，供频道订阅使用
let socket: WebSocket | null = null

function resolveWebSocketURL(ticket: string, locale: string) {
    const explicitURL = normalizeEnvValue(import.meta.env.VITE_NOTIFICATION_WS_URL)
    const baseURL = explicitURL ? normalizeEnvValue(import.meta.env.VITE_BASE_URL) : resolveBaseURL()
    const url = /^wss?:\/\//i.test(explicitURL) ? new URL(explicitURL) : new URL(explicitURL || 'v1/common/ws', new URL(`${baseURL.replace(/\/+$/, '')}/`, window.location.origin))
    if (url.protocol === 'https:') url.protocol = 'wss:'
    else if (url.protocol === 'http:') url.protocol = 'ws:'
    url.searchParams.set('ticket', ticket)
    url.searchParams.set('lang', locale)
    url.searchParams.set('client', 'admin-web')
    return url.toString()
}

function toNotificationLevel(value: unknown): NotificationLevel {
    switch (String(value || '').toLowerCase()) {
        case 'success':
        case 'ok':
        case 'done':
            return 'success'
        case 'warning':
        case 'warn':
        case 'retrying':
        case 'pending':
            return 'warning'
        case 'error':
        case 'danger':
        case 'failed':
            return 'error'
        default:
            return 'info'
    }
}

function toPositiveInteger(value: unknown) {
    const normalized = typeof value === 'string' ? value.trim() : value
    const numeric = Number(normalized)
    if (!Number.isInteger(numeric) || numeric <= 0) {
        return null
    }
    return numeric
}

function isExportMessage(input: Record<string, unknown>) {
    const type = String(input.type || input.event || '').toLowerCase()
    if (type.includes('export')) return true
    if (String(input.category || '').toLowerCase() === 'export') return true
    if (input.topic === MessageTopic['export.finished']) return true
    const actionURL = String(input.action_url || '')
    if (actionURL.includes('/my-exports')) return true
    const meta = input.meta
    if (meta && typeof meta === 'object' && !Array.isArray(meta)) {
        const scene = String((meta as Record<string, unknown>).scene || '')
        if (scene) return true
    }
    return false
}

export function normalizeNotification(input: Partial<AppNotification> & Record<string, unknown>): AppNotification {
    const exportMessage = isExportMessage(input)

    let msg = ''
    if (typeof input.message === 'string') {
        msg = input.message
    } else if (typeof input.content === 'string') {
        msg = input.content
    } else if (typeof input.body === 'string') {
        msg = input.body
    } else if (input.message && typeof input.message === 'object') {
        const nested = input.message as Record<string, unknown>
        msg = String(nested.message || nested.content || nested.body || '')
    }

    let titleStr = ''
    if (typeof input.title === 'string') {
        titleStr = input.title
    } else if (typeof input.subject === 'string') {
        titleStr = input.subject
    } else if (input.message && typeof input.message === 'object') {
        const nested = input.message as Record<string, unknown>
        titleStr = String(nested.title || nested.subject || '')
    }
    if (!titleStr) {
        titleStr = translate('layout.notification.defaultTitle')
    }

    let actionURL = typeof input.action_url === 'string' ? input.action_url : undefined
    if (actionURL && (actionURL.includes('/v1/file/') || actionURL.includes('/admin/v1/file/') || (actionURL.includes('/task/center') && actionURL.includes('tab=export')))) {
        actionURL = '/my-exports'
    }
    actionURL = normalizeNotificationActionUrl(actionURL)

    return {
        id: String(input.id || input.message_id || `${exportMessage ? 'export' : 'ws'}:${titleStr}:${input.created_at || Date.now()}`),
        title: titleStr,
        message: msg,
        level: toNotificationLevel(input.level || input.severity || input.status),
        source: exportMessage || input.source === 'export' ? 'export' : 'websocket',
        read: Boolean(input.read || input.is_read),
        created_at: String(input.created_at || new Date().toISOString()),
        action_url: actionURL || (exportMessage ? '/my-exports' : undefined),
        action_label: typeof input.action_label === 'string' ? input.action_label : exportMessage ? translate('layout.notification.viewExportCenter') : undefined,
        meta: typeof input.meta === 'object' && input.meta && !Array.isArray(input.meta) ? (input.meta as Record<string, unknown>) : undefined,
        category: typeof input.category === 'string' ? input.category : undefined,
        topic: typeof input.topic === 'number' ? input.topic : undefined,
        read_at: typeof input.read_at === 'string' ? input.read_at : null,
        updated_at: typeof input.updated_at === 'string' ? input.updated_at : undefined,
        payload: input.payload && typeof input.payload === 'object' && !Array.isArray(input.payload) ? (input.payload as Record<string, unknown>) : undefined,
    }
}

function normalizeSocketPayload(rawPayload: NotificationSocketMessage): AppNotification | null {
    let payload = typeof rawPayload.data === 'object' && rawPayload.data && !Array.isArray(rawPayload.data) ? (rawPayload.data as NotificationSocketMessage) : rawPayload

    if (payload.message && typeof payload.message === 'object' && !Array.isArray(payload.message)) {
        payload = {
            ...payload,
            ...(payload.message as Record<string, unknown>),
            message_id: payload.message_id ?? String((payload.message as Record<string, unknown>).id || ''),
        }
    }

    const eventType = String(payload.type || payload.event || '').toLowerCase()
    if (eventType === 'ping' || eventType === 'pong' || eventType === 'message_read' || eventType === 'message_read_all' || eventType === 'message_deleted') {
        return null
    }

    const notification = normalizeNotification(payload as Record<string, unknown>)
    if (!notification.message && eventType && eventType !== 'message_created') {
        return null
    }
    if (!notification.title && !notification.message) {
        return null
    }
    return notification
}

function applyRealtimeReadState(payload: NotificationSocketMessage, list: AppNotification[]) {
    const eventType = String(payload.type || payload.event || '').toLowerCase()
    if (eventType === 'message_read') {
        const messageID = toPositiveInteger(payload.message_id ?? payload.id)
        if (!messageID) {
            return false
        }
        const index = list.findIndex((item) => item.id === String(messageID))
        if (index >= 0) list.splice(index, 1)
        return true
    }
    if (eventType === 'message_read_all') {
        const category = payload.category
        if (category) {
            for (let index = list.length - 1; index >= 0; index--) {
                if (list[index].category === category) {
                    list.splice(index, 1)
                }
            }
        } else {
            list.splice(0)
        }
        return true
    }
    return false
}

function getSocketTopic(payload: NotificationSocketMessage) {
    if (typeof payload.topic === 'number') return payload.topic
    if (payload.message && typeof payload.message === 'object' && !Array.isArray(payload.message)) {
        return payload.message.topic
    }
    return ''
}

function normalizeExportProgressEvent(payload: NotificationSocketMessage): ExportProgressRealtimeEvent | null {
    const data = payload.data
    if (!data || typeof data !== 'object' || Array.isArray(data)) return null
    const value = data as Record<string, unknown>
    const publicID = value.public_id
    if (typeof publicID !== 'string' || !publicID.trim()) return null
    return {
        public_id: publicID,
        scene: typeof value.scene === 'number' ? value.scene : undefined,
        status: typeof value.status === 'number' ? value.status : undefined,
        progress: Number.isFinite(Number(value.progress)) ? Number(value.progress) : undefined,
        processed_count: Number.isFinite(Number(value.processed_count)) ? Number(value.processed_count) : undefined,
        total_count: Number.isFinite(Number(value.total_count)) ? Number(value.total_count) : undefined,
        stage: typeof value.stage === 'number' ? value.stage : undefined,
        received_at: Date.now(),
    }
}

export const useNotificationStore = defineStore(
    'notification',
    () => {
        const authStore = useAuthStore()
        const notifications = ref<AppNotification[]>([])
        const unreadCount = ref(0)
        const exportFinishedTime = ref<number>(0)
        const exportProgressEvent = ref<ExportProgressRealtimeEvent | null>(null)
        const connectionStatus = ref<NotificationConnectionStatus>('idle')
        const listLoading = ref(false)
        const lastError = ref('')
        const initialized = ref(false)
        const reconnectAttempt = ref(0)
        const latestAnnouncement = ref('')

        let reconnectTimer: ReturnType<typeof setTimeout> | null = null
        let heartbeatTimer: ReturnType<typeof setInterval> | null = null
        let lastSocketMessageAt = 0
        let currentToken = ''
        let currentLocale = 'zh-CN'
        let isStopping = false
        let connectionGeneration = 0
        let listVersion = 0
        let listRequestVersion = 0
        let unreadCountRequestVersion = 0
        let createdRefreshVersion = 0
        const pendingCreatedNotifications = new Set<string>()

        const hasUnread = computed(() => unreadCount.value > 0)

        const resetReconnectTimer = () => {
            if (!reconnectTimer) return
            clearTimeout(reconnectTimer)
            reconnectTimer = null
        }

        const resetHeartbeatTimer = () => {
            if (!heartbeatTimer) return
            clearInterval(heartbeatTimer)
            heartbeatTimer = null
        }

        const startHeartbeat = () => {
            resetHeartbeatTimer()
            lastSocketMessageAt = Date.now()
            heartbeatTimer = setInterval(() => {
                if (!socket || socket.readyState !== WebSocket.OPEN) return
                if (Date.now() - lastSocketMessageAt > HEARTBEAT_TIMEOUT_MS) {
                    Logger.warn('通知 WebSocket 心跳超时，主动断开并等待重连')
                    socket.close()
                    return
                }
                socket.send(JSON.stringify({ action: 'ping' }))
            }, HEARTBEAT_INTERVAL_MS)
        }

        const showNotificationToast = (notification: AppNotification) => {
            ElNotification({
                title: notification.title,
                message: notification.message,
                type: notification.level,
                duration: 5000,
                customClass: 'xl-notification-toast',
                onClick: () => {
                    const target = normalizeNotificationActionUrl(notification.action_url)
                    if (target) {
                        router.push(target)
                    }
                },
            })
        }

        const upsertNotification = (notification: AppNotification, showToast = false) => {
            listVersion++
            latestAnnouncement.value = `${notification.title}。${notification.message}`
            const existingIndex = notifications.value.findIndex((item) => item.id === notification.id)
            if (notification.read) {
                if (existingIndex >= 0) {
                    notifications.value.splice(existingIndex, 1)
                    unreadCount.value = Math.max(0, unreadCount.value - 1)
                }
                return
            }
            if (existingIndex >= 0) {
                const existing = notifications.value[existingIndex]
                notifications.value.splice(existingIndex, 1, {
                    ...existing,
                    ...notification,
                })
            } else {
                notifications.value.unshift(notification)
                unreadCount.value += 1
                if (notifications.value.length > NOTIFICATION_PANEL_LIMIT) {
                    notifications.value = notifications.value.slice(0, NOTIFICATION_PANEL_LIMIT)
                }
            }

            notifications.value.sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())

            if (showToast) showNotificationToast(notification)
        }

        const refreshUnreadCount = async (requestGeneration = connectionGeneration) => {
            if (!currentToken) return
            const requestVersion = ++unreadCountRequestVersion
            const notificationVersion = listVersion
            try {
                const result = await systemApi.getNotificationUnreadCount()
                if (requestGeneration !== connectionGeneration || requestVersion !== unreadCountRequestVersion || notificationVersion !== listVersion || isStopping) return
                unreadCount.value = Math.max(0, Number(result?.unread_count ?? result?.count ?? 0))
            } catch (error) {
                Logger.error('获取通知未读数失败:', error)
            }
        }

        const loadNotifications = async (requestGeneration = connectionGeneration) => {
            if (!currentToken) return
            const requestVersion = ++listRequestVersion
            const notificationVersion = listVersion
            listLoading.value = true
            try {
                const response = await systemApi.getNotificationList({ page: 1, per_page: NOTIFICATION_PANEL_LIMIT, is_read: 0 })
                if (requestGeneration !== connectionGeneration || requestVersion !== listRequestVersion || notificationVersion !== listVersion || isStopping) return
                const normalized = normalizeListData<AppNotification>(response)
                notifications.value = normalized.list
                    .map((item) => normalizeNotification(item as unknown as Record<string, unknown>))
                    .filter((item) => !item.read)
                    .slice(0, NOTIFICATION_PANEL_LIMIT)
                    .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
                if (pendingCreatedNotifications.size > 0) {
                    for (const notification of notifications.value) {
                        if (!pendingCreatedNotifications.has(notification.id)) continue
                        latestAnnouncement.value = `${notification.title}。${notification.message}`
                        showNotificationToast(notification)
                    }
                    pendingCreatedNotifications.clear()
                }
            } catch (error) {
                Logger.error('获取通知列表失败:', error)
            } finally {
                if (requestGeneration === connectionGeneration && requestVersion === listRequestVersion) {
                    listLoading.value = false
                }
            }
        }

        const refreshUnreadSnapshot = async (requestGeneration: number, isCurrent: () => boolean) => {
            // 并发推送、已读或删除会使快照过期，仍有效时重新读取。
            while (requestGeneration === connectionGeneration && !isStopping && isCurrent()) {
                const notificationVersion = listVersion
                await Promise.all([loadNotifications(requestGeneration), refreshUnreadCount(requestGeneration)])
                if (notificationVersion === listVersion) return
            }
        }

        const refreshCreatedNotification = (payload: NotificationSocketMessage) => {
            const messageID = toPositiveInteger(payload.message_id ?? payload.message?.id ?? payload.id)
            if (messageID && !notifications.value.some((item) => item.id === String(messageID))) {
                pendingCreatedNotifications.add(String(messageID))
                if (pendingCreatedNotifications.size > NOTIFICATION_PANEL_LIMIT) {
                    const oldestID = pendingCreatedNotifications.values().next().value
                    if (oldestID) pendingCreatedNotifications.delete(oldestID)
                }
            }
            listVersion++
            const requestVersion = ++createdRefreshVersion
            return refreshUnreadSnapshot(connectionGeneration, () => requestVersion === createdRefreshVersion)
        }

        const markRead = async (id: string) => {
            const requestGeneration = connectionGeneration
            const targetIndex = notifications.value.findIndex((item) => item.id === id)
            const target = notifications.value[targetIndex]
            const persistedID = toPositiveInteger(id)
            if (!persistedID) {
                if (!target) return false
                listVersion++
                notifications.value.splice(targetIndex, 1)
                unreadCount.value = Math.max(0, unreadCount.value - 1)
                return true
            }
            if (target) {
                listVersion++
                notifications.value.splice(targetIndex, 1)
                unreadCount.value = Math.max(0, unreadCount.value - 1)
            }
            pendingCreatedNotifications.delete(id)
            try {
                const result = await systemApi.markNotificationRead({ id: persistedID })
                if (requestGeneration !== connectionGeneration || isStopping) return false
                listVersion++
                notifications.value = notifications.value.filter((item) => item.id !== id)
                const nextUnreadCount = Number(result?.unread_count ?? result?.count)
                if (Number.isFinite(nextUnreadCount)) {
                    unreadCount.value = Math.max(0, nextUnreadCount)
                }
                return true
            } catch (error) {
                if (requestGeneration !== connectionGeneration || isStopping) return false
                Logger.error('标记通知已读失败:', error)
                if (target && !notifications.value.some((item) => item.id === id)) {
                    listVersion++
                    notifications.value.splice(targetIndex, 0, target)
                    unreadCount.value += 1
                }
                return false
            }
        }

        const deleteNotification = async (id: string) => {
            const persistedID = toPositiveInteger(id)
            if (!persistedID) return false
            const requestGeneration = connectionGeneration
            try {
                const result = await systemApi.deleteNotification({ id: persistedID })
                if (requestGeneration !== connectionGeneration || isStopping) return false
                listVersion++
                pendingCreatedNotifications.delete(id)
                notifications.value = notifications.value.filter((item) => item.id !== id)
                const nextUnread = Number(result.unread_count)
                if (Number.isFinite(nextUnread)) unreadCount.value = Math.max(0, nextUnread)
                return true
            } catch (error) {
                Logger.error('删除通知失败:', error)
                return false
            }
        }

        const markAllRead = async (): Promise<boolean> => {
            const requestGeneration = connectionGeneration
            const requestVersion = listVersion
            try {
                const result = await systemApi.markAllNotificationsRead()
                if (requestGeneration !== connectionGeneration || isStopping) return false
                const remaining = result?.unread_count ?? 0
                // 等服务器确认后再清空，失败时无需恢复旧快照，也不会覆盖期间的 WebSocket 消息。
                if (requestVersion === listVersion) {
                    listVersion++
                    notifications.value = []
                    unreadCount.value = remaining
                    if (remaining > 0) await loadNotifications(requestGeneration)
                } else if (notifications.value.length > 0 || unreadCount.value > 0 || remaining > 0) {
                    await Promise.all([loadNotifications(requestGeneration), refreshUnreadCount(requestGeneration)])
                }
                return requestGeneration === connectionGeneration && !isStopping
            } catch (error) {
                if (requestGeneration !== connectionGeneration || isStopping) return false
                Logger.error('全部标记已读失败:', error)
                return false
            }
        }

        const handleSocketMessage = (event: MessageEvent<string>, onPong: () => void) => {
            try {
                lastSocketMessageAt = Date.now()
                const payload = JSON.parse(event.data) as NotificationSocketMessage
                if (payload.type === 'pong' || payload.event === 'pong') {
                    onPong()
                    return
                }

                const topic = getSocketTopic(payload)
                if (topic === MessageTopic['export.finished']) {
                    exportFinishedTime.value = Date.now()
                }

                const eventType = String(payload.event || '').toLowerCase()
                if (eventType === 'export_progress' || topic === MessageTopic['export.progress']) {
                    const progressEvent = normalizeExportProgressEvent(payload)
                    if (progressEvent) exportProgressEvent.value = progressEvent
                    return
                }

                // 检查是否是已订阅的频道消息（type 字段），未订阅的 type 继续走通知事件处理。
                const messageType = String(payload.type || '').toLowerCase()
                if (messageType && messageType !== 'notification' && channelHandlers.has(messageType)) {
                    // 分发到频道处理器
                    dispatchChannelMessage(messageType, payload.data || payload)
                    return
                }

                if ((eventType === 'message_created' || messageType === 'message_created') && payload.refresh_required === true) {
                    void refreshCreatedNotification(payload)
                    return
                }

                const list = Array.isArray(payload.list) ? payload.list : Array.isArray(payload.data) ? payload.data : null
                if (list) {
                    list.forEach((item) => {
                        if (!item || typeof item !== 'object' || Array.isArray(item)) return
                        const normalized = normalizeSocketPayload(item as NotificationSocketMessage)
                        if (!normalized) return
                        upsertNotification(normalized, !normalized.read)
                    })
                    if (payload.unread_count != null) {
                        const lastUnreadCount = Number(payload.unread_count)
                        if (!Number.isNaN(lastUnreadCount) && lastUnreadCount >= 0) {
                            unreadCount.value = lastUnreadCount
                        }
                    }
                    return
                }

                if (applyRealtimeReadState(payload, notifications.value)) {
                    listVersion++
                    const messageID = toPositiveInteger(payload.message_id ?? payload.id)
                    if (messageID) pendingCreatedNotifications.delete(String(messageID))
                    if (payload.unread_count != null) {
                        const unread = Number(payload.unread_count)
                        if (!Number.isNaN(unread) && unread >= 0) {
                            unreadCount.value = unread
                        }
                    }
                    return
                }

                if (messageType === 'message_deleted' || eventType === 'message_deleted') {
                    listVersion++
                    const messageID = toPositiveInteger(payload.message_id ?? payload.id)
                    if (messageID) {
                        pendingCreatedNotifications.delete(String(messageID))
                        notifications.value = notifications.value.filter((item) => item.id !== String(messageID))
                    }
                    const nextUnread = Number(payload.unread_count)
                    if (payload.unread_count != null && Number.isFinite(nextUnread)) unreadCount.value = Math.max(0, nextUnread)
                    return
                }

                const normalized = normalizeSocketPayload(payload)
                if (!normalized) return
                upsertNotification(normalized, !normalized.read)
                if (payload.unread_count != null) {
                    const unread = Number(payload.unread_count)
                    if (!Number.isNaN(unread) && unread >= 0) {
                        unreadCount.value = unread
                    }
                }
            } catch (error) {
                Logger.error('解析通知 WebSocket 消息失败:', error)
            }
        }

        const disconnect = (targetSocket = socket) => {
            if (!targetSocket) return
            targetSocket.onopen = null
            targetSocket.onmessage = null
            targetSocket.onclose = null
            targetSocket.onerror = null
            targetSocket.close()
            if (socket === targetSocket) {
                socket = null
                resetHeartbeatTimer()
            }
        }

        const scheduleReconnect = () => {
            if (isStopping || !currentToken) return
            resetReconnectTimer()
            reconnectAttempt.value += 1
            connectionStatus.value = 'reconnecting'
            const delay = RECONNECT_DELAYS_MS[reconnectAttempt.value - 1] ?? 60000
            reconnectTimer = setTimeout(() => {
                reconnectTimer = null
                connectSocket()
            }, delay)
        }

        const connectSocket = async () => {
            if (!currentToken) {
                connectionStatus.value = 'disabled'
                return
            }

            resetReconnectTimer()
            disconnect()
            const requestGeneration = connectionGeneration
            const requestToken = currentToken
            const requestLocale = currentLocale

            if (import.meta.env.DEV && (import.meta.env.VITE_ENABLE_MOCK === 'true' || import.meta.env.VITE_ENABLE_MOCK_FALLBACK === 'true')) {
                connectionStatus.value = 'connected'
                return
            }

            try {
                connectionStatus.value = reconnectAttempt.value > 0 ? 'reconnecting' : 'connecting'
                const ticketResult = await systemApi.getWsTicket()
                if (requestGeneration !== connectionGeneration || isStopping || requestToken !== currentToken) return
                const ticket = ticketResult?.ticket || ''
                if (!ticket) {
                    throw new Error('Get ws ticket failed')
                }

                const nextSocket = new WebSocket(resolveWebSocketURL(ticket, requestLocale))
                socket = nextSocket
                let catchUpStarted = false
                const catchUpAfterRegistration = () => {
                    if (catchUpStarted) return
                    catchUpStarted = true
                    void refreshUnreadSnapshot(requestGeneration, () => socket === nextSocket)
                }
                nextSocket.onopen = () => {
                    if (socket !== nextSocket || requestGeneration !== connectionGeneration || isStopping) {
                        disconnect(nextSocket)
                        return
                    }
                    connectionStatus.value = 'connected'
                    lastError.value = ''
                    reconnectAttempt.value = 0
                    startHeartbeat()
                    // 重新订阅所有频道
                    resubscribeAllChannels()
                    // 服务端先注册连接再处理应用层 ping，收到 pong 后补齐注册前的消息。
                    nextSocket.send(JSON.stringify({ action: 'ping' }))
                    latestAnnouncement.value = translate('layout.notification.connected') || '通知服务已连接'
                }
                nextSocket.onmessage = (event) => {
                    if (socket === nextSocket && requestGeneration === connectionGeneration) {
                        handleSocketMessage(event, catchUpAfterRegistration)
                    }
                }
                nextSocket.onerror = () => {
                    if (socket !== nextSocket || requestGeneration !== connectionGeneration) return
                    connectionStatus.value = 'error'
                    lastError.value = translate('layout.notification.connectionError')
                    latestAnnouncement.value = translate('layout.notification.disconnected') || '通知服务连接已断开'
                }
                nextSocket.onclose = (event: CloseEvent) => {
                    if (socket !== nextSocket || requestGeneration !== connectionGeneration) return
                    disconnect(nextSocket)
                    if (isStopping) {
                        connectionStatus.value = 'idle'
                        return
                    }
                    // 强踢只清本地状态；自然到期由重新取 ticket 的请求触发统一续期。
                    if (event.code === 4002) {
                        const redirectUrl = router.currentRoute.value.fullPath
                        stop()
                        authStore.leaveSession(redirectUrl)
                        return
                    }
                    scheduleReconnect()
                }
            } catch (error) {
                if (requestGeneration !== connectionGeneration || isStopping) return
                Logger.error('创建通知 WebSocket 连接失败:', error)
                connectionStatus.value = 'error'
                lastError.value = translate('layout.notification.connectionError')
                scheduleReconnect()
            }
        }

        const start = (token: string, locale: string) => {
            connectionGeneration++
            pendingCreatedNotifications.clear()
            currentToken = token
            currentLocale = locale
            initialized.value = true
            isStopping = false

            if (!token) {
                stop()
                return
            }

            const requestGeneration = connectionGeneration
            void Promise.all([loadNotifications(requestGeneration), refreshUnreadCount(requestGeneration)])
            connectSocket()
        }

        const stop = () => {
            connectionGeneration++
            listVersion++
            isStopping = true
            currentToken = ''
            disconnect()
            resetReconnectTimer()
            resetHeartbeatTimer()
            reconnectAttempt.value = 0
            connectionStatus.value = 'idle'
            listLoading.value = false
            lastError.value = ''
            unreadCount.value = 0
            notifications.value = []
            pendingCreatedNotifications.clear()
            latestAnnouncement.value = ''
            initialized.value = false
            channelHandlers.clear()
            subscribedChannels.clear()
            exportFinishedTime.value = 0
            exportProgressEvent.value = null
        }

        // 会话版本更新时立即清理，避免旧账号的通知进入下一次会话。
        watch(() => authStore.sessionVersion, stop, { flush: 'sync' })

        const reconnect = () => {
            if (!currentToken) return
            reconnectAttempt.value = 0
            connectSocket()
        }

        return {
            notifications,
            unreadCount,
            exportFinishedTime,
            exportProgressEvent,
            hasUnread,
            connectionStatus,
            listLoading,
            lastError,
            initialized,
            loadNotifications,
            refreshUnreadCount,
            markRead,
            deleteNotification,
            markAllRead,
            latestAnnouncement,
            start,
            stop,
            reconnect,
            subscribeChannel,
            unsubscribeChannel,
        }
    },
    {
        persist: {
            key: NOTIFICATION_PERSIST_KEY,
            storage: localStorage,
            pick: ['unreadCount'],
        },
    }
)
