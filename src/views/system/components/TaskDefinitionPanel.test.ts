import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises, mount } from '@vue/test-utils'
import { defineComponent, nextTick, ref } from 'vue'
import ElementPlus, { ElMessageBox } from 'element-plus'

const mocks = vi.hoisted(() => ({ fetchList: vi.fn(), save: vi.fn(), savePolicy: vi.fn(), trigger: vi.fn() }))
vi.mock('@/modules/system/service', () => ({ fetchTaskList: mocks.fetchList, modifyTaskOperationConfig: mocks.save, modifyTaskRecordPolicy: mocks.savePolicy, triggerTaskNow: mocks.trigger }))
vi.mock('@/composables/useDictOptions', () => ({ useDictOptions: () => ({ options: ref([]), tagMap: ref({}), load: vi.fn().mockResolvedValue(undefined) }) }))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ checkPermission: () => true, getButtonInfoFull: () => null }) }))
vi.mock('@/components/actionButton/index.vue', () => ({ default: { props: ['text'], template: '<button>{{ text }}</button>' } }))
vi.mock('@/locales', () => ({ translate: (key: string) => key }))
vi.mock('vue-i18n', async (original) => ({ ...await original<typeof import('vue-i18n')>(), useI18n: () => ({ t: (key: string) => key }) }))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))

import TaskDefinitionPanel from './TaskDefinitionPanel.vue'

describe('TaskDefinitionPanel high-risk cron retry policy', () => {
    afterEach(() => vi.unstubAllGlobals())

    it('取消另一行的确认后，仍在触发中的任务保持禁用', async () => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => callback(0))
        const list = ['a', 'b'].map((code, id) => ({ id: id + 1, code, kind: 1, status: 1, allow_manual: 1 }))
        mocks.fetchList.mockResolvedValue({ list, total: 2 })
        const pending = Promise.withResolvers<void>()
        mocks.trigger.mockReturnValueOnce(pending.promise)
        const confirm = vi.spyOn(ElMessageBox, 'confirm').mockResolvedValueOnce('confirm' as Awaited<ReturnType<typeof ElMessageBox.confirm>>).mockRejectedValueOnce('cancel')
        const wrapper = mount(TaskDefinitionPanel, {
            global: {
                plugins: [ElementPlus],
                directives: { permission: () => undefined },
                stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        })
        try {
            await flushPromises()
            const [a, b] = wrapper.findAll('button').filter((button) => button.text() === 'system.task.triggerNow')
            await a.trigger('click')
            await b.trigger('click')
            await flushPromises()
            expect(a.element.disabled).toBe(true)
            expect(b.element.disabled).toBe(false)
            expect(mocks.trigger).toHaveBeenCalledExactlyOnceWith({ task_code: 'a' })
            pending.resolve()
            await flushPromises()
            expect(a.element.disabled).toBe(false)
        } finally {
            pending.resolve()
            confirm.mockRestore()
            wrapper.unmount()
        }
    })

    it('fetches once on initial KeepAlive mount and again on reactivation', async () => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        mocks.fetchList.mockClear().mockResolvedValue({ list: [], total: 0 })
        const active = ref(true)
        const host = defineComponent({
            components: { TaskDefinitionPanel },
            setup: () => ({ active }),
            template: '<KeepAlive><TaskDefinitionPanel v-if="active" /></KeepAlive>',
        })
        const wrapper = mount(host, {
            global: {
                plugins: [ElementPlus],
                directives: { permission: () => undefined },
                stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        })
        try {
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenCalledTimes(1)
            const keyword = wrapper.get<HTMLInputElement>('#taskSearchForm input')
            await keyword.setValue('applied')
            await wrapper.get('.xl-search-form').trigger('submit')
            await flushPromises()
            await keyword.setValue('draft')
            active.value = false
            await nextTick()
            active.value = true
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenCalledTimes(3)
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ code: 'applied' }))
            expect(keyword.element.value).toBe('draft')
            await wrapper.findAll('.xl-search-btn button')[1].trigger('click')
            await flushPromises()
            expect(mocks.fetchList).toHaveBeenLastCalledWith(expect.objectContaining({ code: null }))
            expect(keyword.element.value).toBe('')
        } finally {
            wrapper.unmount()
        }
    })

    it.each([
        { code: 'export:request-log', hint: 'system.task.businessExportTriggerHint' },
        { code: 'export:file-list', hint: 'system.task.businessExportTriggerHint' },
        { code: 'report:generate', business_submit_only: true, hint: 'system.task.businessSubmitOnlyHint' },
        { code: 'legacy:async', hint: '' },
    ])('applies manual trigger restrictions to $code in the list and configuration', async ({ hint, ...definition }) => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        mocks.fetchList.mockResolvedValue({ list: [{ id: 1, ...definition, kind: 1, status: 1, allow_retry: 1, allow_manual: 1 }], total: 1 })
        const wrapper = mount(TaskDefinitionPanel, {
            props: { active: false },
            global: {
                plugins: [ElementPlus],
                directives: { permission: () => undefined },
                stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        })
        try {
            await flushPromises()
            expect(wrapper.findAll('button').find((button) => button.text() === 'system.task.triggerNow')!.element.disabled).toBe(Boolean(hint))
            await wrapper
                .findAll('button')
                .find((button) => button.text() === 'system.task.operationConfig')!
                .trigger('click')
            await flushPromises()
            const item = wrapper.findAll('.el-form-item').find((item) => item.text().includes('system.task.allowManual'))!
            const input = item.get<HTMLInputElement>('input').element
            expect(input.disabled).toBe(Boolean(hint))
            expect(input.checked).toBe(!hint)
            if (hint) expect(item.text()).toContain(hint)
            const saving = Promise.withResolvers<void>()
            mocks.save.mockReturnValueOnce(saving.promise)
            await wrapper
                .findAll('button')
                .find((button) => button.text() === 'system.task.saveOperationConfig')!
                .trigger('click')
            await flushPromises()
            expect(input.disabled).toBe(true)
            expect(wrapper.findAll<HTMLInputElement>('.el-drawer .el-switch input').every((el) => el.element.disabled)).toBe(true)
            saving.resolve()
            await flushPromises()
            expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ task_code: definition.code, allow_manual: hint ? 0 : 1, allow_retry: 1 }))
            expect(mocks.save.mock.lastCall?.[0]).not.toHaveProperty('business_submit_only')
        } finally {
            wrapper.unmount()
        }
    })

    it.each([
        { mode: 1, rate: 100, interval: 0 },
        { mode: 2, rate: 0, interval: 0 },
        { mode: 3, rate: 0, interval: 60 },
        { mode: 3, rate: 0, interval: 4_294_967_295 },
        { mode: 4, rate: 0, interval: 0 },
    ])('saves numeric record policy values for mode $mode', async ({ mode, rate, interval }) => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => {
            callback(0)
            return 0
        })
        const row = { id: 1, code: 'cron:demo', kind: 2, record_success_mode: mode, record_success_rate: 75, record_success_interval_seconds: 60 }
        mocks.fetchList.mockResolvedValue({ list: [row], total: 1 })
        mocks.savePolicy.mockClear()
        const wrapper = mount(TaskDefinitionPanel, {
            props: { active: false },
            global: {
                plugins: [ElementPlus],
                directives: { permission: () => undefined },
                stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        })
        try {
            await flushPromises()
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.recordPolicy')!.trigger('click')
            await flushPromises()
            if (interval === 4_294_967_295) {
                const input = wrapper.get<HTMLInputElement>('.el-input-number input')
                await input.setValue('4294967296')
                await input.trigger('change')
                expect(input.element.value).toBe('4294967295')
            }
            if (mode === 2) {
                const input = wrapper.get('.el-input-number input')
                await input.setValue('')
                await input.trigger('change')
            }
            await wrapper.get('.el-drawer .el-switch').trigger('click')
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.saveRecordPolicy')!.trigger('click')
            await flushPromises()
            expect(mocks.savePolicy).toHaveBeenCalledExactlyOnceWith({
                task_code: row.code,
                record_success_mode: mode,
                record_success_rate: rate,
                record_success_interval_seconds: interval,
                record_detail_on_manual: 0,
                record_detail_on_failure: 1,
            })
        } finally {
            wrapper.unmount()
        }
    })

    it.each([
        { spec: '0 */60 * * * *', field: 'cronAdvancedSpec', clear: false },
        { spec: '0 */5 * * * *', field: 'cronIntervalMinutes', clear: true },
        { spec: '0 30 5 * * *', field: 'cronExecuteTime', clear: true },
    ])('preserves or validates the schedule before submitting $spec', async ({ spec, field, clear }) => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 0 })
        mocks.fetchList.mockResolvedValue({ list: [{ id: 1, code: 'cron:demo', kind: 2, cron_spec: spec }], total: 1 })
        mocks.save.mockClear()
        const wrapper = mount(TaskDefinitionPanel, {
            global: {
                plugins: [ElementPlus],
                directives: { permission: () => undefined },
                stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true },
            },
        })
        try {
            await flushPromises()
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.operationConfig')!.trigger('click')
            await flushPromises()
            const item = wrapper.findAll('.el-form-item').find((item) => item.text().includes(`system.task.${field}`))!
            if (field === 'cronExecuteTime') {
                item.getComponent({ name: 'ElTimePicker' }).vm.$emit('update:modelValue', null)
                await nextTick()
            } else if (clear) {
                await item.get('input').setValue('')
                await item.get('input').trigger('change')
            } else {
                expect(item.get<HTMLInputElement>('input').element.value).toBe(spec)
            }
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.saveOperationConfig')!.trigger('click')
            await flushPromises()
            if (clear) expect(mocks.save).not.toHaveBeenCalled()
            else expect(mocks.save).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ cron_spec: spec }))
        } finally {
            wrapper.unmount()
        }
    })

    it.each([1, 0])('normalizes legacy retry configuration only for high-risk cron=%i', async (highRisk) => {
        vi.stubGlobal('requestAnimationFrame', (callback: FrameRequestCallback) => { callback(0); return 0 })
        mocks.fetchList.mockResolvedValue({ list: [{ id: 1, code: 'cron:demo', kind: 2, is_high_risk: highRisk, status: 1, allow_retry: 1, allow_manual: 1, cron_spec: '0 * * * * *' }], total: 1 })
        mocks.save.mockResolvedValue({})
        const wrapper = mount(TaskDefinitionPanel, {
            props: { active: false },
            global: { plugins: [ElementPlus], directives: { permission: () => { /* Test rows are authorized. */ } }, stubs: { teleport: true, ElSelect: true, ElOption: true, IEpArrowDown: true, IEpArrowUp: true } },
        })
        try {
            await flushPromises()
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.operationConfig')!.trigger('click')
            await flushPromises()
            const item = wrapper.findAll('.el-form-item').find((item) => item.text().includes('system.task.allowRetry'))!
            expect(item.get('input').attributes('disabled') !== undefined).toBe(Boolean(highRisk))
            expect(item.get<HTMLInputElement>('input').element.checked).toBe(!highRisk)
            expect(item.text().includes('system.task.highRiskCronRetryHint')).toBe(Boolean(highRisk))
            await wrapper.findAll('button').find((button) => button.text() === 'system.task.saveOperationConfig')!.trigger('click')
            await flushPromises()
            expect(mocks.save).toHaveBeenLastCalledWith(expect.objectContaining({ task_code: 'cron:demo', allow_manual: 1, allow_retry: highRisk ? 0 : 1 }))
        } finally {
            wrapper.unmount()
        }
    })
})
