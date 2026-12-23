import { beforeEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, shallowMount } from '@vue/test-utils'
import ElementPlus, { ElMessageBox } from 'element-plus'

const mocks = vi.hoisted(() => ({ status: vi.fn(), remove: vi.fn(), push: vi.fn(), log: vi.fn() }))
vi.mock('@/modules/todo/service', () => ({
    fetchTodoListWithSummary: vi.fn().mockResolvedValue({ list: [], total: 0, summary: {} }),
    fetchTodoGroups: vi.fn().mockResolvedValue([]),
    isManualTodo: () => true,
    isTodoOverdue: () => false,
    isTodoPriority: () => true,
    isTodoStatus: () => true,
    submitTodoCreate: vi.fn(),
    submitTodoDelete: mocks.remove,
    submitTodoGroupCreate: vi.fn(),
    submitTodoGroupDelete: vi.fn(),
    submitTodoGroupMove: vi.fn(),
    submitTodoGroupRename: vi.fn(),
    submitTodoStatus: mocks.status,
    submitTodoUpdate: vi.fn(),
}))
vi.mock('vue-router', () => ({ useRouter: () => ({ push: mocks.push }) }))
vi.mock('@/modules/shared/form', () => ({ validateFormSafely: vi.fn().mockResolvedValue(true) }))
vi.mock('vue-i18n', () => ({ useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: mocks.log, warn: vi.fn() } }))
vi.mock('@/composables/useSubmitLock', async (importOriginal) => {
    const actual = await importOriginal<typeof import('@/composables/useSubmitLock')>()
    return { useSubmitLock: () => actual.useSubmitLock(0) }
})
vi.mock('@/components/actionButtons/index.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/proTable/index.vue', () => ({ default: { render: () => null } }))
vi.mock('@/components/drawer/index.vue', () => ({ default: { render: () => null } }))
vi.mock('./components/TodoReminderPreferenceDialog.vue', () => ({ default: { render: () => null } }))
import Todo from './index.vue'
import { fetchTodoGroups, submitTodoGroupCreate, submitTodoGroupDelete, submitTodoUpdate } from '@/modules/todo/service'
import type { TodoItem, TodoStatus } from '@/types/todo'

interface PageVM {
    createGroup: () => Promise<void>
    selectGroup: (id: number) => Promise<void>
    deleteGroup: () => Promise<void>
    groups: { id: number; name: string }[]
    queryWhere: { group_id: number | '' }
    openEdit: (item: TodoItem) => void
    form: { due_at: string | null }
    save: () => Promise<void>
    changeStatus: (item: TodoItem, status: TodoStatus) => Promise<void>
    remove: (item: TodoItem) => Promise<void>
    openAction: (item: TodoItem) => Promise<void>
}
const item: TodoItem = { id: 1, title: 'Reminder', priority: 2, status: 1, action_url: '/todo/list' }
const mountPage = () => shallowMount(Todo, { global: { plugins: [ElementPlus] } })

describe('todo actions', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.remove.mockResolvedValue(undefined)
    })
    it('serializes group reads and writes, preserving a later user selection', async () => {
        const initial = Promise.withResolvers<{ id: number; name: string }[]>()
        vi.mocked(fetchTodoGroups).mockReturnValueOnce(initial.promise)
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        await vm.createGroup()
        expect(submitTodoGroupCreate).not.toHaveBeenCalled()
        initial.resolve([{ id: 1, name: 'A' }, { id: 2, name: 'B' }])
        await flushPromises()
        await vm.selectGroup(1)
        const deleting = Promise.withResolvers<void>()
        vi.mocked(submitTodoGroupDelete).mockReturnValueOnce(deleting.promise)
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValue('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        try {
            const request = vm.deleteGroup()
            await flushPromises()
            await vm.selectGroup(2)
            await vm.deleteGroup()
            expect(submitTodoGroupDelete).toHaveBeenCalledExactlyOnceWith(1)
            deleting.resolve()
            await request
            expect(vm.groups.map(({ id }) => id)).toEqual([2])
            expect(vm.queryWhere.group_id).toBe(2)
        } finally {
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it('sends an explicit empty due date after the date picker is cleared', async () => {
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        vm.openEdit({ ...item, due_at: '2026-12-01 17:00:00' })
        vm.form.due_at = null
        await vm.save()
        expect(submitTodoUpdate).toHaveBeenCalledWith(expect.objectContaining({ id: item.id, due_at: '' }))
        wrapper.unmount()
    })

    it('uses calendar dates for today and tomorrow', () => {
        vi.useFakeTimers()
        vi.setSystemTime(new Date(2026, 11, 1, 9))
        const wrapper = mountPage()
        try {
            const vm = wrapper.vm as unknown as { getDueHint(row: TodoItem): string }
            expect(vm.getDueHint({ ...item, due_at: '2026-12-01T17:00:00' })).toBe('todo.summary.dueToday')
            expect(vm.getDueHint({ ...item, due_at: '2026-12-02T17:00:00' })).toBe('todo.dueTomorrow')
        } finally {
            wrapper.unmount()
            vi.useRealTimers()
        }
    })

    it('does not repeat a status update while the previous one is pending', async () => {
        let finish!: () => void
        mocks.status.mockImplementationOnce(
            () =>
                new Promise<void>((resolve) => {
                    finish = resolve
                })
        )
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        const first = vm.changeStatus(item, 3)
        await vm.changeStatus(item, 3)
        expect(mocks.status).toHaveBeenCalledOnce()
        finish()
        await first
        wrapper.unmount()
    })
    it('keeps one delete confirmation while repeatedly clicked', async () => {
        let confirm!: (value: Awaited<ReturnType<typeof ElMessageBox.confirm>>) => void
        const confirmation = new Promise<Awaited<ReturnType<typeof ElMessageBox.confirm>>>((resolve) => {
            confirm = resolve
        })
        const spy = vi.spyOn(ElMessageBox, 'confirm').mockReturnValue(confirmation)
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        const first = vm.remove(item)
        await vm.remove(item)
        expect(spy).toHaveBeenCalledOnce()
        expect(mocks.remove).not.toHaveBeenCalled()
        confirm('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>)
        await first
        expect(mocks.remove).toHaveBeenCalledOnce()
        wrapper.unmount()
        spy.mockRestore()
    })
    it('handles action navigation failures without an unhandled rejection', async () => {
        const error = new Error('navigation blocked')
        mocks.push.mockRejectedValue(error)
        const wrapper = mountPage()
        const vm = wrapper.vm as unknown as PageVM
        await expect(vm.openAction(item)).resolves.toBeUndefined()
        expect(mocks.log).toHaveBeenCalledWith('打开待办关联页面失败:', error)
        await flushPromises()
        wrapper.unmount()
    })
})
