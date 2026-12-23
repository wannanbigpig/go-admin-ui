/// <reference types="node" />
import { createRequire } from 'node:module'
import { SmsScene } from '@/constants/businessEnums'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    fetchConfig: vi.fn(),
    updateConfig: vi.fn(),
    testConfig: vi.fn(),
    validateForm: vi.fn(),
    prompt: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/modules/shared/form', () => ({ validateFormSafely: mocks.validateForm }))
vi.mock('@/modules/system/service', () => ({
    fetchSmsConfig: mocks.fetchConfig,
    updateSmsConfig: mocks.updateConfig,
    testSmsConnection: mocks.testConfig,
}))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn() }, ElMessageBox: { prompt: mocks.prompt } }))

import SmsConfigPanel from './SmsConfigPanel.vue'
import { registerSmsProviderForm } from './smsProviders/registry'

const ActionButtonStub = defineComponent({
    name: 'XlActionButton',
    props: ['code'],
    template: '<button />',
})

const InputStub = defineComponent({
    name: 'ElInput',
    props: ['modelValue', 'readonly'],
    template: '<input :value="modelValue" :readonly="readonly" />',
})

const SelectStub = defineComponent({
    name: 'ElSelect',
    props: ['modelValue'],
    template: '<select><slot /></select>',
})

const ExampleProviderForm = defineComponent({
    name: 'ExampleSmsProviderForm',
    props: ['modelValue'],
    emits: ['update:modelValue'],
    template: '<div data-testid="example-provider" />',
})

const config = {
    enabled: true,
    providers: {
        aliyun: {
            enabled: true,
            access_key_id: 'key-id',
            access_key_secret: '********',
            endpoint: 'https://dysmsapi.aliyuncs.com',
        },
    },
    templates: {
        aliyun: {
            login_otp: { sign_name: '示例签名', template_code: 'SMS_123', variables: ['code'] },
            todo_due: { sign_name: '待办签名', template_code: 'SMS_456', variables: ['title', 'due_at'] },
        },
    },
    routes: {
        [SmsScene.login_otp]: { provider: 'aliyun', template: 'login_otp' },
        [SmsScene.todo_due]: { provider: 'aliyun', template: 'todo_due' },
    },
    otp: { ttl_seconds: 300, resend_interval_seconds: 60, max_attempts: 5, ip_limit_per_10_minutes: 10, phone_daily_limit: 8, global_daily_limit: 1000 },
}

const mountPanel = () =>
    mount(SmsConfigPanel, {
        global: {
            config: { warnHandler: vi.fn() },
            directives: { permission: () => undefined },
            stubs: {
                XlActionButton: ActionButtonStub,
                ElForm: { template: '<form><slot /></form>' },
                ElInput: InputStub,
                ElSelect: SelectStub,
                ElSwitch: { name: 'ElSwitch', emits: ['update:modelValue'], template: '<div />' },
                ElInputNumber: { name: 'ElInputNumber', emits: ['update:modelValue'], template: '<div />' },
            },
        },
    })

const mountRealPanel = async () => {
    // Node 下使用 CJS 入口，让 Element Plus 能正确构造 async-validator。
    const { default: ElementPlus }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const { validateFormSafely } = await vi.importActual<typeof import('@/modules/shared/form')>('@/modules/shared/form')
    mocks.validateForm.mockImplementation(validateFormSafely)
    return mount(SmsConfigPanel, {
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: { XlActionButton: ActionButtonStub },
        },
    })
}

describe('sms config panel', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.fetchConfig.mockResolvedValue(structuredClone(config))
        mocks.updateConfig.mockResolvedValue(undefined)
        mocks.testConfig.mockResolvedValue({ success: true, message: 'ok' })
        mocks.validateForm.mockResolvedValue(true)
        mocks.prompt.mockResolvedValue({ value: '+86 13800138000' })
    })

    it('checks all OTP integers before testing and saving and revalidates the resend interval after TTL changes', async () => {
        const wrapper = await mountRealPanel()
        try {
            await flushPromises()
            const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void> }
            const inputs = wrapper.findAll<HTMLInputElement>('.el-input-number input')
            const setFields = async (values: string[]) => {
                for (const [i, value] of values.entries()) await inputs[i].setValue(value)
                await flushPromises()
            }
            wrapper.findAll<HTMLElement>('.el-form-item').forEach(({ element }) => (element.scrollIntoView = vi.fn()))
            await setFields(['901', '29', '11', '', '0', '1.5'])
            await vm.handleTest()
            await vm.handleSave()
            expect(mocks.prompt).not.toHaveBeenCalled()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(6)

            const overflow = '9007199254740992'
            await setFields(['60', '30', '1', overflow, overflow, overflow])
            for (const input of inputs.slice(3)) await input.trigger('change')
            await vm.handleSave()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(3)
            await setFields(['59', '30', '0', '1', '1', '1'])
            await vm.handleTest()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(2)
            await setFields(['60', '30', '1'])
            const prompt = Promise.withResolvers<{ value: string }>()
            mocks.prompt.mockReturnValueOnce(prompt.promise)
            const test = vm.handleTest()
            await flushPromises()
            expect(mocks.prompt).toHaveBeenCalledOnce()
            await inputs[1].setValue('900')
            prompt.resolve({ value: '+86 13800138000' })
            await test
            expect(mocks.testConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ otp: expect.objectContaining({ ttl_seconds: 60, resend_interval_seconds: 30 }) }) }))
            await vm.handleSave()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(1)
            await inputs[0].setValue('900')
            await flushPromises()
            expect(wrapper.find('.el-form-item.is-error').exists()).toBe(false)
            await inputs[2].setValue('10')
            await vm.handleSave()
            expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ otp: expect.objectContaining({ ttl_seconds: 900, resend_interval_seconds: 900, max_attempts: 10 }) }))
        } finally {
            wrapper.unmount()
        }
    })

    it('can turn SMS off with an incomplete OTP draft and cannot send a disabled test', async () => {
        const wrapper = await mountRealPanel()
        try {
            await flushPromises()
            const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void> }
            const inputs = wrapper.findAll('.el-input-number input')
            await inputs[0].setValue('')
            await inputs[1].setValue('5')
            await inputs[1].trigger('blur')
            await flushPromises()
            expect(wrapper.find('.el-form-item.is-error').exists()).toBe(true)
            await wrapper.get('.el-switch').trigger('click')
            await flushPromises()
            expect(wrapper.find('.el-form-item.is-error').exists()).toBe(false)
            await vm.handleTest()
            expect(mocks.prompt).not.toHaveBeenCalled()
            await inputs[0].setValue('9007199254740992')
            await inputs[0].trigger('change')
            await vm.handleSave()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            await inputs[0].setValue('')
            await vm.handleSave()
            expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ enabled: false, otp: expect.objectContaining({ ttl_seconds: 0, resend_interval_seconds: 5 }) }))
        } finally {
            wrapper.unmount()
        }
    })

    it('locks the panel including provider fields from validation through save and releases it after failure', async () => {
        const validation = Promise.withResolvers<boolean>()
        const save = Promise.withResolvers<never>()
        mocks.validateForm.mockReturnValueOnce(validation.promise)
        mocks.updateConfig.mockReturnValueOnce(save.promise)
        const wrapper = await mountRealPanel()
        try {
            await flushPromises()
            const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void> }
            const field = wrapper.get<HTMLInputElement>('input[type="password"]')
            const first = vm.handleSave()
            await flushPromises()
            expect(field.element.disabled).toBe(true)
            await vm.handleTest()
            await vm.handleSave()
            expect(mocks.validateForm).toHaveBeenCalledOnce()
            validation.resolve(true)
            await flushPromises()
            expect(mocks.updateConfig).toHaveBeenCalledOnce()
            expect(wrapper.get<HTMLInputElement>('.el-input-number input').element.disabled).toBe(true)
            save.reject(new Error('save failed'))
            await first
            expect(field.element.disabled).toBe(false)
            expect(mocks.fetchConfig).toHaveBeenCalledOnce()
        } finally {
            wrapper.unmount()
        }
    })

    it('blocks save and test after initial load failure until retry succeeds', async () => {
        mocks.fetchConfig.mockRejectedValueOnce(new Error('temporary load failure'))
        const wrapper = mountPanel()
        await flushPromises()
        const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void>; loadConfig: () => Promise<void> }
        expect(wrapper.findComponent({ name: 'ElForm' }).exists()).toBe(false)
        await vm.handleSave()
        await vm.handleTest()
        expect(mocks.updateConfig).not.toHaveBeenCalled()
        expect(mocks.testConfig).not.toHaveBeenCalled()
        expect(mocks.validateForm).not.toHaveBeenCalled()
        await vm.loadConfig()
        await flushPromises()
        await vm.handleSave()
        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ enabled: config.enabled }))
        wrapper.unmount()
    })

    it('binds test and save actions to their dedicated permissions', async () => {
        const wrapper = mountPanel()
        await flushPromises()

        expect(wrapper.findAllComponents(ActionButtonStub).map((button) => button.props('code'))).toEqual(['sms:test', 'sms:update'])
    })

    it('preserves the masked secret placeholder when saving unchanged config', async () => {
        const wrapper = mountPanel()
        await flushPromises()

        expect(wrapper.text()).toContain('code')
        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(config)
    })

    it('keeps the boolean switch values and normalizes a cleared numeric field on save', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        wrapper.getComponent({ name: 'ElSwitch' }).vm.$emit('update:modelValue', false)
        wrapper.getComponent({ name: 'ElInputNumber' }).vm.$emit('update:modelValue', null)
        await wrapper.findAllComponents(ActionButtonStub)[1].trigger('click')
        await flushPromises()
        expect(mocks.updateConfig).toHaveBeenCalledWith({ ...config, enabled: false, otp: { ...config.otp, ttl_seconds: 0 } })
        wrapper.unmount()
    })

    it('submits an explicitly cleared secret instead of restoring the mask', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        const vm = wrapper.vm as unknown as { formData: typeof config; handleSave: () => Promise<void> }
        vm.formData.enabled = false
        vm.formData.providers.aliyun.access_key_secret = ''

        await vm.handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                enabled: false,
                providers: expect.objectContaining({ aliyun: expect.objectContaining({ access_key_secret: '' }) }),
            })
        )
    })

    it('preserves provider, template, and route data that the current UI does not recognize', async () => {
        const extendedConfig = structuredClone(config) as typeof config & {
            providers: typeof config.providers & { custom: Record<string, unknown> }
            templates: typeof config.templates & { custom: Record<string, unknown> }
            routes: typeof config.routes & { custom_notice: { provider: string; template: string } }
        }
        extendedConfig.providers.custom = { enabled: true, api_token: '********', region: 'cn-test' }
        extendedConfig.templates.custom = { notice: { sign_name: 'Custom', template_code: 'NOTICE', variables: ['name'] } }
        extendedConfig.routes.custom_notice = { provider: 'custom', template: 'notice' }
        mocks.fetchConfig.mockResolvedValue(extendedConfig)
        const wrapper = mountPanel()
        await flushPromises()

        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                providers: expect.objectContaining({ custom: extendedConfig.providers.custom }),
                templates: expect.objectContaining({ custom: extendedConfig.templates.custom }),
                routes: expect.objectContaining({ custom_notice: extendedConfig.routes.custom_notice }),
            })
        )
    })

    it('edits templates through a registered provider without adding provider branches to the panel', async () => {
        const unregister = registerSmsProviderForm({
            key: 'example',
            label: 'Example SMS',
            component: ExampleProviderForm,
            createDefaultConfig: () => ({ enabled: false, api_token: '' }),
            createDefaultTemplates: () => ({
                login_otp: { sign_name: '', template_code: '', variables: ['code'] },
                todo_due: { sign_name: '', template_code: '', variables: ['title', 'due_at'] },
            }),
        })
        try {
            const exampleConfig = structuredClone(config) as typeof config & {
                providers: typeof config.providers & { example: { enabled: boolean; api_token: string } }
            }
            exampleConfig.providers.example = { enabled: true, api_token: '********' }
            mocks.fetchConfig.mockResolvedValue(exampleConfig)
            const wrapper = mountPanel()
            await flushPromises()
            const vm = wrapper.vm as unknown as {
                formData: typeof config
                todoDueRoute: { provider: string; template: string }
                loginTemplateSignName: string
                loginTemplateCode: string
                todoTemplateSignName: string
                todoTemplateCode: string
                handleSceneProviderChange: (scene: (typeof SmsScene)[keyof typeof SmsScene]) => void
                handleSave: () => Promise<void>
            }

            expect(wrapper.find('[data-testid="example-provider"]').exists()).toBe(true)
            vm.formData.routes[SmsScene.login_otp].provider = 'example'
            vm.handleSceneProviderChange(SmsScene.login_otp)
            vm.todoDueRoute.provider = 'example'
            vm.handleSceneProviderChange(SmsScene.todo_due)
            vm.loginTemplateSignName = '新登录签名'
            vm.loginTemplateCode = 'EXAMPLE_LOGIN_V2'
            vm.todoTemplateSignName = '新待办签名'
            vm.todoTemplateCode = 'EXAMPLE_TODO_V2'
            await vm.handleSave()

            expect(mocks.updateConfig).toHaveBeenCalledWith(
                expect.objectContaining({
                    routes: expect.objectContaining({
                        [SmsScene.login_otp]: { provider: 'example', template: 'login_otp' },
                        [SmsScene.todo_due]: { provider: 'example', template: 'todo_due' },
                    }),
                    templates: expect.objectContaining({
                        example: {
                            login_otp: { sign_name: '新登录签名', template_code: 'EXAMPLE_LOGIN_V2', variables: ['code'] },
                            todo_due: { sign_name: '新待办签名', template_code: 'EXAMPLE_TODO_V2', variables: ['title', 'due_at'] },
                        },
                    }),
                })
            )
        } finally {
            unregister()
        }
    })

    it('keeps the optional todo route disabled until the administrator enables the scene', async () => {
        const configWithoutTodoRoute = structuredClone(config)
        delete (configWithoutTodoRoute.routes as Partial<typeof config.routes>)[SmsScene.todo_due]
        mocks.fetchConfig.mockResolvedValue(configWithoutTodoRoute)
        const wrapper = mountPanel()
        await flushPromises()

        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                templates: expect.objectContaining({ aliyun: expect.objectContaining({ todo_due: expect.objectContaining({ variables: ['title', 'due_at'] }) }) }),
                routes: { [SmsScene.login_otp]: { provider: 'aliyun', template: 'login_otp' } },
            })
        )
    })

    it('submits the fixed todo_due route after enabling the optional scene', async () => {
        const configWithoutTodoRoute = structuredClone(config)
        delete (configWithoutTodoRoute.routes as Partial<typeof config.routes>)[SmsScene.todo_due]
        mocks.fetchConfig.mockResolvedValue(configWithoutTodoRoute)
        const wrapper = mountPanel()
        await flushPromises()

        ;(wrapper.vm as unknown as { todoDueEnabled: boolean }).todoDueEnabled = true
        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ routes: expect.objectContaining({ [SmsScene.todo_due]: { provider: 'aliyun', template: 'todo_due' } }) }))
    })

    it('tests the current draft without saving or clearing its dirty state', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        const vm = wrapper.vm as unknown as {
            formData: typeof config
            hasUnsavedChanges: boolean
            handleTest: () => Promise<void>
        }

        vm.formData.templates.aliyun.login_otp.sign_name = '草稿签名'
        await flushPromises()

        await vm.handleTest()

        expect(mocks.prompt).toHaveBeenCalledWith('system.sms.testPrompt', 'system.sms.testTitle', expect.objectContaining({ inputValue: '+86 ' }))
        expect(mocks.testConfig).toHaveBeenCalledWith({
            country_code: '86',
            phone_number: '13800138000',
            config: {
                ...config,
                templates: {
                    ...config.templates,
                    aliyun: {
                        ...config.templates.aliyun,
                        login_otp: { ...config.templates.aliyun.login_otp, sign_name: '草稿签名' },
                    },
                },
            },
        })
        expect(mocks.updateConfig).not.toHaveBeenCalled()
        expect(mocks.fetchConfig).toHaveBeenCalledTimes(1)
        expect(vm.hasUnsavedChanges).toBe(true)
    })

    it('does not prompt or request when local draft validation fails', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        mocks.validateForm.mockResolvedValueOnce(false)

        await (wrapper.vm as unknown as { handleTest: () => Promise<void> }).handleTest()

        expect(mocks.prompt).not.toHaveBeenCalled()
        expect(mocks.testConfig).not.toHaveBeenCalled()
    })

    it('shows that Endpoint is the fixed official API URL', async () => {
        const wrapper = mountPanel()
        await flushPromises()

        const endpoint = wrapper.find('input[readonly]')
        expect(endpoint.attributes('value')).toBe('https://dysmsapi.aliyuncs.com')
        expect(wrapper.text()).toContain('system.sms.endpointHint')
    })

    it('shows both SMS scenes and uses selectors for routing', async () => {
        const wrapper = mountPanel()
        await flushPromises()

        expect(wrapper.text()).toContain('system.sms.loginScene')
        expect(wrapper.text()).toContain('system.sms.todoScene')
        expect(wrapper.text()).toContain('title')
        expect(wrapper.text()).toContain('due_at')
        expect(wrapper.findAllComponents({ name: 'ElSelect' }).length).toBeGreaterThanOrEqual(4)
    })
})
