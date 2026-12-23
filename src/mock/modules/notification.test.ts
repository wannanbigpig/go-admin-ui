import { createPinia, setActivePinia } from 'pinia'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { deleteNotification, getNotificationList, getNotificationUnreadCount, markAllNotificationsRead, markNotificationRead, sendSystemNotification } from '@/api/system'
import { Audience } from '@/constants/businessEnums'

describe('开发 Mock 通知', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
    })
    afterEach(() => vi.unstubAllEnvs())

    it('只投递到指定账号，未命中的接收人不计入成功数', async () => {
        const sent = await sendSystemNotification({ title: '定向消息', message: '内容', audience_type: Audience.user_ids, user_ids: [2, 999] })
        expect(sent).toMatchObject({ total: 2, success: 1, failed: 1 })
        expect((await getNotificationList()).total).toBe(0)
    })

    it('分页、已读筛选、单条已读、全部已读和删除维护同一份未读计数', async () => {
        const base = { title: '首条', message: '内容', category: 'system', audience_type: Audience.all }
        await sendSystemNotification(base)
        await sendSystemNotification({ ...base, title: '第二条', audience_type: Audience.user_ids, user_ids: [1] })
        const { list, total } = await getNotificationList({ category: 'system', is_read: 0, page: 2, per_page: 1 })
        expect(total).toBe(2)
        expect(list).toEqual([expect.objectContaining({ title: '首条', read: false })])
        expect((await getNotificationUnreadCount()).unread_count).toBe(2)
        const { id } = list[0]
        expect(await markNotificationRead({ id })).toEqual({ updated: true, unread_count: 1 })
        expect(await markNotificationRead({ id })).toEqual({ updated: false, unread_count: 1 })
        expect(list[0].read).toBe(false)
        expect((await getNotificationList({ is_read: 1 })).total).toBe(1)
        expect(await markAllNotificationsRead()).toEqual({ affected: 1, unread_count: 0 })
        expect(await deleteNotification({ id })).toEqual({ deleted: true, unread_count: 0 })
        expect(await deleteNotification({ id })).toEqual({ deleted: false, unread_count: 0 })
        const remaining = await getNotificationList()
        expect(remaining.total).toBe(1)
        await deleteNotification({ id: remaining.list[0].id })
    })
})
