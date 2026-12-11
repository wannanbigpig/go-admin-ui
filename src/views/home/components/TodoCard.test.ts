import { flushPromises, shallowMount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ref } from 'vue'
import TodoCard from './TodoCard.vue'

const mocks = vi.hoisted(() => ({ list: vi.fn(), summary: vi.fn(), push: vi.fn() }))
vi.mock('@/modules/todo/service', () => ({
    fetchTodoList: mocks.list,
    fetchTodoSummary: mocks.summary,
    isTodoOverdue: (item: { is_overdue?: boolean }) => Boolean(item.is_overdue),
    sortActiveTodos: (items: Array<{ status: number; is_overdue?: boolean }>) => items.filter((item) => item.status === 1 || item.status === 2).sort((a, b) => Number(Boolean(b.is_overdue)) - Number(Boolean(a.is_overdue))),
}))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key, locale: ref('zh-CN') }) }))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

describe('TodoCard', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.summary.mockResolvedValue({ pending: 6, processing: 2, overdue: 1, due_today: 0 })
        mocks.list.mockImplementation(({ status }: { status: number }) =>
            Promise.resolve({
                list:
                    status === 1
                        ? Array.from({ length: 5 }, (_, index) => ({ id: index + 1, title: `todo-${index + 1}`, priority: 2, status: 1, is_overdue: index === 4 }))
                        : [{ id: 6, title: 'todo-6', priority: 2, status: 2 }],
                total: status === 1 ? 5 : 1,
            })
        )
    })

    it('shows at most three active todos with overdue first', async () => {
        const wrapper = shallowMount(TodoCard)
        await flushPromises()

        expect(wrapper.findAll('.todo-card__item')).toHaveLength(3)
        expect(wrapper.find('.todo-card__item').text()).toContain('todo-5')
    })

    it.each([
        [1, 1, 'low', 'pending'],
        [2, 1, 'normal', 'pending'],
        [3, 2, 'high', 'processing'],
        [4, 2, 'urgent', 'processing'],
    ])('shows the status and priority tags for priority %i', async (priority, expectedStatus, priorityKey, statusKey) => {
        mocks.list.mockImplementation(({ status }: { status: number }) => Promise.resolve({
            list: status === expectedStatus ? [{ id: priority, title: `todo-${priority}`, priority, status, due_at: '2026-12-05 15:20:14' }] : [],
        }))
        const wrapper = shallowMount(TodoCard)
        await flushPromises()
        const row = wrapper.get('.todo-card__item')
        expect(row.get('.todo-card__priority').text()).toBe(`todo.priorities.${priorityKey}`)
        expect(row.get('.todo-card__status').text()).toBe(`todo.statuses.${statusKey}`)
        expect(row.get('.todo-card__due').attributes('title')).toBe('2026-12-05 15:20:14')
        wrapper.unmount()
    })

    it('shows a retryable error instead of an empty state when loading fails', async () => {
        mocks.list.mockRejectedValueOnce(new Error('offline'))
        const wrapper = shallowMount(TodoCard)
        await flushPromises()

        expect(wrapper.find('.todo-card__error').exists()).toBe(true)
        expect(wrapper.find('.todo-card__empty').exists()).toBe(false)
    })

    it('keeps view all available when the compact empty row is shown', async () => {
        mocks.list.mockResolvedValue({ list: [], total: 0 })
        const wrapper = shallowMount(TodoCard)
        await flushPromises()

        expect(wrapper.get('.todo-card__empty').text()).toBe('todo.empty')
        await wrapper.get('.todo-card__view-all').trigger('click')
        expect(mocks.push).toHaveBeenCalledWith('/todo/list')
        wrapper.unmount()
    })

    it('opens the hidden todo route when an item has no business action', async () => {
        const wrapper = shallowMount(TodoCard)
        await flushPromises()

        await wrapper.find('.todo-card__item').trigger('click')

        expect(mocks.push).toHaveBeenCalledWith('/todo/list')
    })
})
