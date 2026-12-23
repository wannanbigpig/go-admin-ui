import { defineComponent, h, isRef } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createI18n } from 'vue-i18n'
import requestLogLocale from '@/locales/zh-CN/log'
import { formatJson } from '@/modules/log/helpers'

const mocks = vi.hoisted(() => ({
    mode: null as unknown,
    routeQuery: { detail: '12', operator_account: 'another-user' } as Record<string, string>,
    openDetailDrawer: vi.fn().mockResolvedValue(undefined),
    getList: vi.fn().mockResolvedValue(undefined),
    handleReset: vi.fn().mockResolvedValue(undefined),
    getAdminUserOptions: vi.fn().mockResolvedValue([]),
    formatJson: vi.fn<(value: string) => string>(),
    permissionBindings: [] as string[],
}))

vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({
        t: (key: string, params?: Record<string, unknown>) => {
            if (key === 'log.request.changeSummaryAt') return `${params?.time}，${params?.changes}`
            if (key === 'log.request.changeProtected') return requestLogLocale.request.changeProtected
            if (key === 'log.request.changeUnset') return requestLogLocale.request.changeUnset
            if (key === 'log.request.changeOmitted') return `另有 ${params?.count} 项变更未在个人日志中展示`
            if (key === 'log.request.changeCount') return `${params?.count} 项变更`
            if (key === 'log.request.changeSeparator') return '；'
            if (key === 'log.request.viewedOperation') return `查看了${params?.operation}`
            if (key === 'log.request.executedWithoutChange') return `执行了${params?.operation}，未记录字段变更`
            return key
        },
    }),
}))
vi.mock('vue-router', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-router')>()),
    useRoute: () => ({ query: mocks.routeQuery }),
    useRouter: () => ({ push: vi.fn() }),
}))
vi.mock('@/composables/usePermission', () => ({ usePermission: () => ({ getButtonInfoFull: () => null, checkPermission: () => false }) }))
vi.mock('@/composables/useClipboard', () => ({ useClipboard: () => ({ copyText: vi.fn() }) }))
vi.mock('@/api/adminUser', () => ({ getAdminUserOptions: mocks.getAdminUserOptions }))
vi.mock('@/modules/log/useRequestLogPage', async (original) => {
    const { useRequestLogPage } = await original<typeof import('@/modules/log/useRequestLogPage')>()
    return {
        useRequestLogPage: (options: Parameters<typeof useRequestLogPage>[0]) => {
            mocks.mode = options
            const page = useRequestLogPage(options)
            page.showDetailDrawer.value = true
            page.currentDetail.value = {
                id: 1,
                request_id: 'sample',
                method: 'GET',
                base_url: '/sample',
                operation_status: 0,
                operator_account: 'admin',
                operator_name: 'Admin',
                ip: '127.0.0.1',
                execution_time_us: 150,
                response_status: 200,
                operation_name: 'detail',
                jwt_id: 'private-jwt-id',
                request_body: '{"value":"request-sample"}',
                response_header: '{"Content-Type":"application/json"}',
                response_body: 'private-response-body',
                change_diff: '{"password":"raw-secret"}',
                created_at: '2026-09-16 20:30:00',
                change_summary: {
                    has_changes: true,
                    items: [
                        { label: '状态', change_type: 2, before_text: '禁用', after_text: '启用' },
                        { label: '密码', change_type: 4 },
                        { label: '已删除文件（ID 8）', change_type: 5 },
                        { label: '角色名称', change_type: 1, after_text: '但是' },
                        { label: '手机号', change_type: 1, after_text: '未设置****' },
                        { label: '手机号', change_type: 2, before_text: '138****8000', after_text: '未设置****' },
                        { label: '邮箱', change_type: 2, before_text: '未设***', after_text: 'z***@example.com' },
                        { label: '备用邮箱', change_type: 1 },
                        { label: '邮箱', change_type: 3, before_text: 'z***@example.com' },
                        { label: '昵称', change_type: 1, after_text: '未设***' },
                    ],
                    omitted_count: 1,
                },
            }
            return {
                ...page,
                formatJson: mocks.formatJson,
                handleReset: mocks.handleReset,
                getList: mocks.getList,
                openDetailDrawer: mocks.openDetailDrawer,
            }
        },
    }
})
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn() } }))

import { ElTabs, ElTabPane, ElTag } from 'element-plus'
import RequestLogPage from './index.vue'

const SlotStub = defineComponent({
    inheritAttrs: false,
    setup(_, { slots }) {
        return () => h('div', slots.default?.())
    },
})

const ProTableStub = defineComponent({
    inheritAttrs: false,
    props: ['tableTitle'],
    setup(_, { slots }) {
        return () =>
            h('div', [
                slots.search?.(),
                slots.actions?.(),
                slots.td?.({
                    item: { prop: 'change_summary' },
                    val: null,
                    row: {
                        id: 1,
                        method: 'POST',
                        operation_name: '新增角色',
                        operation_status: 0,
                        created_at: '2026-09-16 20:30:00',
                        change_summary: {
                            has_changes: true,
                            items: [
                                { label: '角色ID', change_type: 1, after_text: '2' },
                                { label: '角色名称', change_type: 1, after_text: '但是' },
                            ],
                            omitted_count: 0,
                        },
                    },
                }),
                slots.td?.({
                    item: { prop: 'change_summary' },
                    val: null,
                    row: {
                        id: 2,
                        method: 'POST',
                        operation_name: '刷新菜单权限缓存',
                        change_summary: {
                            has_changes: true,
                            items: [{ label: '已刷新菜单权限缓存', change_type: 5 }],
                            omitted_count: 0,
                        },
                    },
                }),
                slots.operation?.(),
            ])
    },
})

const FormItemStub = defineComponent({
    inheritAttrs: false,
    props: ['prop'],
    setup(props, { slots }) {
        return () => h('div', { 'data-field': props.prop }, slots.default?.())
    },
})

const SelectStub = defineComponent({
    inheritAttrs: false,
    props: ['loading', 'remoteMethod'],
    template: '<div :aria-busy="loading"><input v-if="remoteMethod" @input="remoteMethod($event.target.value)" /><slot /></div>',
})

const TableColumnStub = defineComponent({
    inheritAttrs: false,
    setup(_, { slots }) {
        return () => h('div', slots.default?.({ row: { id: 1 } }))
    },
})

const EmptyStub = defineComponent({
    inheritAttrs: false,
    setup() {
        return () => h('div')
    },
})

describe('personal request-log page', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.formatJson.mockImplementation(formatJson)
        mocks.mode = null
        mocks.routeQuery = { detail: '12', operator_account: 'another-user' }
        mocks.permissionBindings = []
    })

    it('uses self mode without admin filters, exports or permission-gated detail', async () => {
        const wrapper = mount(RequestLogPage, {
            props: { mode: 'self' },
            global: {
                plugins: [createI18n({ legacy: false, locale: 'zh-CN', messages: { 'zh-CN': { log: requestLogLocale } } })],
                config: { warnHandler: vi.fn() },
                components: { ElTabs, ElTabPane, ElTag },
                directives: {
                    permission: { mounted: (_el, binding) => mocks.permissionBindings.push(binding.value) },
                    loading: () => undefined,
                },
                stubs: {
                    XlProTable: ProTableStub,
                    XlCollapsibleSearchBtn: EmptyStub,
                    XlDateRangePicker: EmptyStub,
                    XlActionButton: { props: ['text'], template: '<button>{{ text }}</button>' },
                    ElForm: SlotStub,
                    ElRow: SlotStub,
                    ElCol: SlotStub,
                    ElFormItem: FormItemStub,
                    ElInput: true,
                    ElSelect: SlotStub,
                    ElOption: true,
                    ElTableColumn: TableColumnStub,
                    ElDrawer: SlotStub,
                    ElDivider: SlotStub,
                    ElCollapse: SlotStub,
                    ElCollapseItem: SlotStub,
                },
            },
        })
        await flushPromises()

        expect(isRef((mocks.mode as { mode: unknown }).mode)).toBe(true)
        expect((mocks.mode as { mode: { value: string } }).mode.value).toBe('self')
        expect(wrapper.find('[data-field="operator_account"]').exists()).toBe(false)
        expect(wrapper.find('[data-field="operator_id"]').exists()).toBe(false)
        expect(wrapper.find('[data-field="operation_name"]').exists()).toBe(true)
        expect(wrapper.find('[data-field="operation_status"]').exists()).toBe(true)
        expect(wrapper.find('[data-field="dateRange"]').exists()).toBe(true)
        for (const field of ['request_id', 'base_url', 'is_high_risk', 'has_change_diff', 'method', 'request_kind', 'execution_time_scope']) {
            expect(wrapper.find(`[data-field="${field}"]`).exists()).toBe(false)
        }
        expect(wrapper.find('[data-field="ip"]').exists()).toBe(true)
        expect(wrapper.find('[data-field="scope"]').exists()).toBe(true)
        expect(
            wrapper
                .findComponent(ProTableStub)
                .props('tableTitle')
                .map((column: { prop: string }) => column.prop)
        ).toEqual(['operation_name', 'change_summary', 'operation_status', 'self_terminal', 'self_tags', 'created_at'])
        for (const label of [
            'log.request.requestId',
            'log.request.operationApi',
            'log.request.requestKind',
            'log.request.executionTimeScope',
            'log.request.responseCode',
            'log.request.operatorAccount',
            'log.request.operatorName',
            'log.request.jwtId',
            'log.request.userAgent',
        ]) {
            expect(wrapper.findAll('dt').some((item) => item.text() === label)).toBe(false)
        }
        for (const label of ['log.request.duration', 'common.labels.ipAddress', 'log.login.os', 'log.login.browser', 'log.request.createdAt']) {
            expect(wrapper.findAll('dt').some((item) => item.text() === label)).toBe(true)
        }
        expect(wrapper.get('.detail-hero h3').text()).toBe('detail')
        expect(wrapper.find('[aria-label="log.request.operationStatus"]').exists()).toBe(true)
        expect(wrapper.text()).not.toContain('log.request.export')
        expect(wrapper.text()).not.toContain('log.request.maskConfig')
        expect(wrapper.text()).not.toContain('private-jwt-id')
        expect(wrapper.text()).not.toContain('private-response-body')
        expect(wrapper.text()).not.toContain('raw-secret')
        expect(wrapper.findAll('[data-testid="self-list-summary"]').map((item) => item.text())).toEqual(['2 项变更', '已刷新菜单权限缓存'])
        expect(wrapper.findAll('[data-testid="self-change-summary"] li').map(({ element }) => Array.from(element.children, (child) => child.textContent?.trim()))).toEqual([
            ['状态', '从 禁用 改为 启用'],
            ['密码', '已更新'],
            ['已删除文件（ID 8）'],
            ['角色名称', '但是'],
            ['手机号', '未设置'],
            ['手机号', '从 138****8000 改为 未设置'],
            ['邮箱', '从 未设置 改为 z***@example.com'],
            ['备用邮箱', '未设置'],
            ['邮箱', '已移除（原值 z***@example.com）'],
            ['昵称', '未设***'],
        ])
        expect(wrapper.text()).toContain('另有 1 项变更未在个人日志中展示')
        expect(mocks.getAdminUserOptions).not.toHaveBeenCalled()
        expect(mocks.openDetailDrawer).toHaveBeenCalledWith(expect.objectContaining({ id: 12 }))
    })

    const mountAdminPage = () => {
        mocks.routeQuery = {}
        return mount(RequestLogPage, {
            props: { mode: 'admin' },
            global: {
                config: { warnHandler: vi.fn() },
                components: { ElTabs, ElTabPane, ElTag },
                directives: {
                    permission: { mounted: (_el, binding) => mocks.permissionBindings.push(binding.value) },
                    loading: () => undefined,
                },
                stubs: {
                    XlProTable: ProTableStub,
                    XlCollapsibleSearchBtn: EmptyStub,
                    XlDateRangePicker: EmptyStub,
                    XlActionButton: { props: ['text'], template: '<button>{{ text }}</button>' },
                    ElForm: SlotStub,
                    ElRow: SlotStub,
                    ElCol: SlotStub,
                    ElFormItem: FormItemStub,
                    ElInput: true,
                    ElSelect: SelectStub,
                    ElOption: { props: ['label'], template: '<span>{{ label }}</span>' },
                    ElTableColumn: TableColumnStub,
                    ElDrawer: SlotStub,
                    ElDivider: SlotStub,
                    ElCollapse: SlotStub,
                    ElCollapseItem: SlotStub,
                },
            },
        })
    }

    it('操作人搜索只展示最后一次结果，旧请求不能提前结束加载或清空新结果', async () => {
        const initial = Promise.withResolvers<unknown[]>()
        const first = Promise.withResolvers<unknown[]>()
        const latest = Promise.withResolvers<unknown[]>()
        mocks.getAdminUserOptions.mockReturnValueOnce(initial.promise).mockReturnValueOnce(first.promise).mockReturnValueOnce(latest.promise)
        const wrapper = mountAdminPage()
        try {
            const select = wrapper.get('[data-field="operator_id"]')
            const input = select.get('input')
            await input.setValue('a')
            await input.setValue('ab')
            expect(mocks.getAdminUserOptions.mock.calls).toEqual([[''], ['a'], ['ab']])
            initial.resolve([{ id: 1, username: 'initial' }])
            await flushPromises()
            expect(select.get('[aria-busy]').attributes('aria-busy')).toBe('true')
            expect(select.text()).not.toContain('initial')
            latest.resolve([{ id: 2, username: 'ab', nickname: '新结果' }])
            await flushPromises()
            expect(select.get('[aria-busy]').attributes('aria-busy')).toBe('false')
            first.reject(new Error('stale'))
            await flushPromises()
            expect(select.text()).toBe('ab (新结果)')
            mocks.getAdminUserOptions.mockRejectedValueOnce(new Error('offline'))
            await input.setValue('')
            await flushPromises()
            expect(mocks.getAdminUserOptions).toHaveBeenLastCalledWith('')
            expect(select.text()).toBe('')
            expect(select.get('[aria-busy]').attributes('aria-busy')).toBe('false')
        } finally {
            first.resolve([])
            latest.resolve([])
            wrapper.unmount()
        }
    })

    it('切到个人日志后旧操作人响应失效，返回管理日志后新输入优先于初始化', async () => {
        const initial = Promise.withResolvers<unknown[]>()
        const reset = Promise.withResolvers<void>()
        mocks.getAdminUserOptions.mockReturnValueOnce(initial.promise)
        const wrapper = mountAdminPage()
        try {
            await wrapper.setProps({ mode: 'self' })
            await flushPromises()
            expect(mocks.getAdminUserOptions).toHaveBeenCalledOnce()
            mocks.handleReset.mockReturnValueOnce(reset.promise)
            await wrapper.setProps({ mode: 'admin' })
            const select = wrapper.get('[data-field="operator_id"]')
            expect(select.get('[aria-busy]').attributes('aria-busy')).toBe('false')
            initial.resolve([{ id: 1, username: 'previous' }])
            await flushPromises()
            expect(select.text()).toBe('')
            mocks.getAdminUserOptions.mockResolvedValueOnce([{ id: 3, username: 'current' }])
            await select.get('input').setValue('current')
            await flushPromises()
            reset.resolve()
            await flushPromises()
            expect(mocks.getAdminUserOptions).toHaveBeenLastCalledWith('current')
            expect(select.text()).toBe('current')
        } finally {
            initial.resolve([])
            reset.resolve()
            wrapper.unmount()
        }
    })

    it('formats admin details as tabs are opened and keeps controls in sync when mode changes', async () => {
        const wrapper = mountAdminPage()
        await flushPromises()

        expect(wrapper.find('[data-field="operator_account"]').exists()).toBe(true)
        expect(wrapper.find('[data-field="request_id"]').exists()).toBe(true)
        expect(wrapper.find('[data-field="base_url"]').exists()).toBe(true)
        expect(wrapper.findAll('dt').some((item) => item.text() === 'log.request.requestId')).toBe(true)
        expect(wrapper.find('[aria-label="log.request.operationApi"]').exists()).toBe(true)
        expect((mocks.mode as { mode: { value: string } }).mode.value).toBe('admin')
        expect(mocks.permissionBindings).toEqual(expect.arrayContaining(['requestLog:export', 'requestLog:maskConfig', 'requestLog:detail']))

        const requestTab = wrapper.get('[role="tab"][id$="-request"]')
        const responseTab = wrapper.get('[role="tab"][id$="-response"]')
        const auditTab = wrapper.get('[role="tab"][id$="-audit"]')
        expect(requestTab.attributes('aria-selected')).toBe('true')
        expect(mocks.formatJson.mock.calls).toEqual([['{"value":"request-sample"}']])
        await responseTab.trigger('click')
        const response = wrapper.get('[role="tabpanel"][id$="-response"]')
        expect(response.isVisible()).toBe(true)
        expect(response.findAll('pre').map((item) => item.text())).toEqual(['{\n  "Content-Type": "application/json"\n}', 'private-response-body'])
        expect(mocks.formatJson).not.toHaveBeenCalledWith('{"password":"raw-secret"}')
        await auditTab.trigger('click')
        expect(wrapper.get('[role="tabpanel"][id$="-audit"]').text()).toContain('raw-secret')
        await responseTab.trigger('click')
        expect(response.isVisible()).toBe(true)
        expect(response.text()).toContain('private-response-body')

        await wrapper.setProps({ mode: 'self' })
        await flushPromises()

        expect(wrapper.find('[data-field="operator_account"]').exists()).toBe(false)
        expect((mocks.mode as { mode: { value: string } }).mode.value).toBe('self')
        expect(wrapper.text()).not.toContain('private-jwt-id')
        expect(wrapper.text()).not.toContain('private-response-body')
        expect(wrapper.text()).not.toContain('raw-secret')
        expect(wrapper.find('[data-testid="self-change-summary"]').exists()).toBe(false)
        expect(mocks.handleReset).toHaveBeenCalledTimes(1)
    })
})
