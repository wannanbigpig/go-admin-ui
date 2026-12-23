/// <reference types="node" />
import { createRequire } from 'node:module'
import { defineComponent } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const mocks = vi.hoisted(() => ({
    fetchConfig: vi.fn(),
    fetchSecret: vi.fn(),
    updateConfig: vi.fn(),
    testConfig: vi.fn(),
    validateForm: vi.fn(),
}))

vi.mock('vue-i18n', async (importOriginal) => ({
    ...(await importOriginal<typeof import('vue-i18n')>()),
    useI18n: () => ({ t: (key: string) => key }),
}))
vi.mock('@/modules/shared/form', () => ({ validateFormSafely: mocks.validateForm }))
vi.mock('@/modules/system/service', () => ({
    fetchStorageConfig: mocks.fetchConfig,
    fetchStorageSecret: mocks.fetchSecret,
    updateStorageConfig: mocks.updateConfig,
    testStorageConnection: mocks.testConfig,
}))
vi.mock('@/utils/logger', () => ({ Logger: { error: vi.fn(), warn: vi.fn() } }))
vi.mock('@/utils/auth', () => ({ hasPermission: () => true }))
vi.mock('element-plus', () => ({ ElMessage: { success: vi.fn() } }))

import StorageConfigPanel from './StorageConfigPanel.vue'
import type { StorageConfig } from '@/types/system'
import { createRegisteredStorageProviderDefaults, registerStorageProviderForm } from './storageProviders/registry'

const ActionButtonStub = defineComponent({ name: 'XlActionButton', template: '<button />' })
const SlotStub = defineComponent({ template: '<div><slot /></div>' })
const InputStub = defineComponent({
    name: 'ElInput',
    props: { modelValue: String },
    emits: ['update:modelValue'],
    template: '<textarea :value="modelValue" @input="$emit(\'update:modelValue\', $event.target.value)" />',
})

const baseConfig: StorageConfig = {
    active_driver: 'aliyun_oss',
    config: {
        local: { base_path: '/data', public_base_path: '/data/public', private_base_path: '/data/private' },
        aliyun_oss: {
            endpoint: 'https://oss-cn-hangzhou.aliyuncs.com',
            region: 'cn-hangzhou',
            bucket: 'assets',
            access_key_id: 'key-id',
            access_key_secret: '******',
        },
        signed_url_ttl_seconds: 300,
        max_file_size_mb: 10,
        allowed_mime_types: [],
        allowed_extensions: ['.png'],
        export_temp_file_ttl_days: 7,
    },
}

const mountPanel = () =>
    mount(StorageConfigPanel, {
        global: {
            config: { warnHandler: vi.fn() },
            directives: { permission: () => undefined },
            stubs: {
                XlActionButton: ActionButtonStub,
                ElForm: SlotStub,
                ElFormItem: SlotStub,
                ElRow: SlotStub,
                ElCol: SlotStub,
                ElDivider: SlotStub,
                ElAlert: SlotStub,
                ElRadioGroup: { name: 'ElRadioGroup', props: ['modelValue'], emits: ['update:modelValue'], template: '<div><slot /></div>' },
                ElRadioButton: SlotStub,
                ElInput: InputStub,
                ElInputNumber: true,
                ElSwitch: true,
                ElSkeleton: true,
                ElIcon: SlotStub,
            },
        },
    })

const mountRealPanel = async () => {
    // Node 下使用 CJS 入口，让 Element Plus 能正确构造 async-validator。
    const { default: ElementPlus }: typeof import('element-plus') = createRequire(import.meta.url)('element-plus')
    const { validateFormSafely } = await vi.importActual<typeof import('@/modules/shared/form')>('@/modules/shared/form')
    mocks.validateForm.mockImplementation(validateFormSafely)
    return mount(StorageConfigPanel, {
        global: {
            plugins: [ElementPlus],
            directives: { permission: () => undefined },
            stubs: { XlActionButton: ActionButtonStub, IAntDesignEyeOutlined: true, IAntDesignEyeInvisibleOutlined: true, IEpLoading: true },
        },
    })
}

describe('storage config panel', () => {
    beforeEach(() => {
        vi.clearAllMocks()
        mocks.fetchConfig.mockResolvedValue(structuredClone(baseConfig))
        mocks.updateConfig.mockResolvedValue(undefined)
        mocks.testConfig.mockResolvedValue({ success: true })
        mocks.validateForm.mockResolvedValue(true)
    })

    it('validates storage integers before testing or saving and keeps explicit zeroes', async () => {
        const wrapper = await mountRealPanel()
        try {
            await flushPromises()
            const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void> }
            const [ttl, size, days] = wrapper.findAll('.el-input-number input')
            await ttl.setValue('4294967296')
            await size.setValue('0.5')
            await days.setValue('')
            await vm.handleTest()
            await vm.handleSave()
            expect(mocks.testConfig).not.toHaveBeenCalled()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(3)
            await ttl.setValue('')
            await size.setValue('4294967296')
            await days.setValue('1.5')
            await vm.handleSave()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(3)
            await ttl.setValue('-1')
            await size.setValue('-1')
            await days.setValue('-1')
            await vm.handleSave()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(3)
            await ttl.setValue('4294967295')
            await size.setValue('4294967295')
            await days.setValue('9007199254740992')
            await days.trigger('change')
            await vm.handleSave()
            expect(mocks.updateConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(1)
            await days.setValue('3000000')
            await vm.handleTest()
            expect(mocks.testConfig).not.toHaveBeenCalled()
            expect(wrapper.findAll('.el-form-item.is-error')).toHaveLength(1)
            await days.setValue('7')
            await vm.handleTest()
            expect(mocks.testConfig).toHaveBeenCalledOnce()
            await ttl.setValue('0')
            await size.setValue('0')
            await days.setValue('0')
            await vm.handleSave()
            expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ signed_url_ttl_seconds: 0, max_file_size_mb: 0, export_temp_file_ttl_days: 0 }) }))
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
            const vm = wrapper.vm as unknown as { handleSave: () => Promise<void>; handleTest: () => Promise<void>; toggleActiveProviderSecret: () => void }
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
            vm.toggleActiveProviderSecret()
            expect(mocks.fetchSecret).not.toHaveBeenCalled()
            save.reject(new Error('save failed'))
            await first
            expect(field.element.disabled).toBe(false)
            expect(mocks.fetchConfig).toHaveBeenCalledOnce()
        } finally {
            wrapper.unmount()
        }
    })

    it('rejects a late provider field response after the user edits the field or saves and reloads', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        const vm = wrapper.vm as unknown as { formData: StorageConfig; handleSave: () => Promise<void>; toggleActiveProviderSecret: () => void }
        const first = Promise.withResolvers<string>()
        mocks.fetchSecret.mockReturnValueOnce(first.promise)
        vm.toggleActiveProviderSecret()
        vm.formData.config.aliyun_oss.access_key_secret = 'edited'
        first.resolve('stale')
        await flushPromises()
        expect(vm.formData.config.aliyun_oss.access_key_secret).toBe('edited')

        const next = Promise.withResolvers<string>()
        mocks.fetchSecret.mockReturnValueOnce(next.promise)
        vm.toggleActiveProviderSecret()
        await vm.handleSave()
        expect(mocks.fetchConfig).toHaveBeenCalledTimes(2)
        next.resolve('late')
        await flushPromises()
        expect(vm.formData.config.aliyun_oss.access_key_secret).toBe(baseConfig.config.aliyun_oss.access_key_secret)
        wrapper.unmount()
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
        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ active_driver: baseConfig.active_driver }))
        wrapper.unmount()
    })

    it('accepts a driver from the available options and ignores unrelated radio values', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        const radios = wrapper.getComponent({ name: 'ElRadioGroup' })
        expect(radios.props('modelValue')).toBe('aliyun_oss')
        radios.vm.$emit('update:modelValue', 'local')
        await flushPromises()
        expect(radios.props('modelValue')).toBe('local')
        radios.vm.$emit('update:modelValue', false)
        await flushPromises()
        expect(radios.props('modelValue')).toBe('local')
        wrapper.unmount()
    })

    it('preserves unknown provider configuration while showing the fallback state', async () => {
        const customConfig = structuredClone(baseConfig)
        customConfig.active_driver = 'custom_s3'
        customConfig.config.custom_s3 = { endpoint: 'https://s3.example.com', secret_key: '******' }
        mocks.fetchConfig.mockResolvedValue(customConfig)
        const wrapper = mountPanel()
        await flushPromises()

        const vm = wrapper.vm as unknown as { activeProviderDefinition: { key: string } | null; handleSave: () => Promise<void> }
        expect(vm.activeProviderDefinition).toBeNull()
        await vm.handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(
            expect.objectContaining({
                active_driver: 'custom_s3',
                config: expect.objectContaining({ custom_s3: customConfig.config.custom_s3 }),
            })
        )
    })

    it('renders a registered example provider and preserves its configuration when saving', async () => {
        const ExampleProviderForm = defineComponent({ props: { modelValue: Object }, emits: ['update:modelValue'], template: '<div data-test="example-storage-provider" />' })
        const unregister = registerStorageProviderForm({
            key: 'example_s3',
            label: 'Example S3',
            component: ExampleProviderForm,
            createDefaultConfig: () => ({ endpoint: '', region: '' }),
        })
        try {
            const defaults = createRegisteredStorageProviderDefaults()
            expect(defaults.local.base_path).toBe('')
            expect(defaults.aliyun_oss.force_path_style).toBe(false)
            expect(defaults.example_s3).toEqual({ endpoint: '', region: '' })
            const customConfig = structuredClone(baseConfig)
            customConfig.active_driver = 'example_s3'
            customConfig.config.example_s3 = { endpoint: 'https://s3.example.com', region: 'test-1', custom_option: true }
            mocks.fetchConfig.mockResolvedValue(customConfig)
            const wrapper = mountPanel()
            await flushPromises()

            const vm = wrapper.vm as unknown as { activeProviderDefinition: { key: string } | null; handleSave: () => Promise<void> }
            expect(vm.activeProviderDefinition?.key).toBe('example_s3')
            expect(wrapper.find('[data-test="example-storage-provider"]').exists()).toBe(true)
            await vm.handleSave()

            expect(mocks.updateConfig).toHaveBeenCalledWith(
                expect.objectContaining({
                    active_driver: 'example_s3',
                    config: expect.objectContaining({ example_s3: customConfig.config.example_s3 }),
                })
            )
        } finally {
            unregister()
        }
    })

    it('submits an explicitly cleared OSS secret instead of restoring the mask', async () => {
        const wrapper = mountPanel()
        await flushPromises()
        const vm = wrapper.vm as unknown as { formData: StorageConfig; handleSave: () => Promise<void> }
        vm.formData.active_driver = 'local'
        vm.formData.config.aliyun_oss.access_key_secret = ''

        await vm.handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ aliyun_oss: expect.objectContaining({ access_key_secret: '' }) }) }))
    })

    it('loads the MIME whitelist and submits an empty array when cleared without changing extensions', async () => {
        const config = structuredClone(baseConfig)
        config.config.allowed_mime_types = ['image/png', 'text/csv']
        config.config.allowed_extensions = ['.png', '.csv']
        mocks.fetchConfig.mockResolvedValue(config)
        const wrapper = mountPanel()
        await flushPromises()

        const mimeInput = wrapper.get<HTMLTextAreaElement>('[data-test="storage-allowed-mime-types"]')
        expect(mimeInput.element.value).toBe('image/png\ntext/csv')
        expect(wrapper.get<HTMLTextAreaElement>('[data-test="storage-allowed-extensions"]').element.value).toBe('.png\n.csv')
        await mimeInput.setValue('')
        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ allowed_mime_types: [], allowed_extensions: ['.png', '.csv'] }) }))
        wrapper.unmount()
    })

    it('parses edited MIME entries independently of the wildcard extension', async () => {
        const config = structuredClone(baseConfig)
        config.config.allowed_mime_types = 'image/png,text/csv'
        config.config.allowed_extensions = '*'
        mocks.fetchConfig.mockResolvedValue(config)
        const wrapper = mountPanel()
        await flushPromises()

        expect(wrapper.get<HTMLTextAreaElement>('[data-test="storage-allowed-mime-types"]').element.value).toBe('image/png,text/csv')
        await wrapper.get('[data-test="storage-allowed-mime-types"]').setValue(' image/png, text/csv\n application/zip\n ')
        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ allowed_mime_types: ['image/png', 'text/csv', 'application/zip'], allowed_extensions: ['*'] }) }))
        wrapper.unmount()
    })

    it('clears extensions without clearing the MIME whitelist', async () => {
        const config = structuredClone(baseConfig)
        config.config.allowed_mime_types = ['image/png']
        mocks.fetchConfig.mockResolvedValue(config)
        const wrapper = mountPanel()
        await flushPromises()

        await wrapper.get('[data-test="storage-allowed-extensions"]').setValue('')
        await (wrapper.vm as unknown as { handleSave: () => Promise<void> }).handleSave()

        expect(mocks.updateConfig).toHaveBeenCalledWith(expect.objectContaining({ config: expect.objectContaining({ allowed_mime_types: ['image/png'], allowed_extensions: [] }) }))
        wrapper.unmount()
    })
})
