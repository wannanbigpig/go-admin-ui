import { Audience } from '@/constants/businessEnums'
import type { AppNotification, NotificationSendPayload, NotificationSendResult } from '@/types/notification'
import { mockPage, mockParams } from '../helpers'
import type { MockRoute } from '../index'
import { adminUserList } from './adminUser'
import { mockProfile } from './auth'

// 只保留当前演示账号的站内信，不发起外部投递。
const messages: AppNotification[] = []
let nextId = 1
const countUnread = () => messages.filter((item) => !item.read).length

function send(input: unknown): NotificationSendResult {
    const { title, message, action_url, action_label, category, audience_type, user_ids } = input as NotificationSendPayload
    const requested = audience_type === Audience.all ? undefined : new Set(user_ids)
    const recipients = adminUserList.filter((user) => !requested || requested.has(user.id))
    if (recipients.some((user) => user.id === mockProfile.id)) {
        messages.unshift({
            id: String(nextId++),
            title,
            message,
            category,
            action_url,
            action_label,
            level: 'info',
            source: 'websocket',
            read: false,
            created_at: new Date().toISOString(),
        })
    }
    const total = requested?.size ?? recipients.length
    return { total, success: recipients.length, failed: total - recipients.length }
}

function markRead(item: AppNotification) {
    item.read = true
    item.read_at = new Date().toISOString()
}

export const notificationMock: MockRoute[] = [
    { pattern: /^\/v1\/system\/notification\/send$/, method: 'POST', handler: send },
    { pattern: /^\/v1\/system\/notification\/unread-count$/, method: 'GET', handler: () => ({ unread_count: countUnread() }) },
    {
        pattern: /^\/v1\/system\/notification\/list$/,
        method: 'GET',
        handler: (input) => {
            const query = mockParams(input)
            const rows = messages.filter((item) => (!query.category || item.category === query.category) && (query.is_read == null || Number(item.read) === Number(query.is_read)))
            return mockPage(rows, query)
        },
    },
    {
        pattern: /^\/v1\/system\/notification\/read$/,
        method: 'POST',
        handler: (input) => {
            const item = messages.find((row) => row.id === String(mockParams(input).id))
            const updated = Boolean(item && !item.read)
            if (item && !item.read) markRead(item)
            return { updated, unread_count: countUnread() }
        },
    },
    {
        pattern: /^\/v1\/system\/notification\/delete$/,
        method: 'POST',
        handler: (input) => {
            const index = messages.findIndex((row) => row.id === String(mockParams(input).id))
            if (index >= 0) messages.splice(index, 1)
            return { deleted: index >= 0, unread_count: countUnread() }
        },
    },
    {
        pattern: /^\/v1\/system\/notification\/read-all$/,
        method: 'POST',
        handler: () => {
            const unread = messages.filter((item) => !item.read)
            unread.forEach(markRead)
            return { affected: unread.length, unread_count: 0 }
        },
    },
]
