import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createPinia, setActivePinia } from 'pinia'
import { reactive } from 'vue'
import {
    createSystemConfig,
    deleteSystemConfig,
    refreshSystemConfigCache,
    getSmsConfig,
    getStorageConfig,
    getSystemConfigDetail,
    getSystemConfigList,
    saveSmsConfig,
    saveStorageConfig,
    testStorageConfig,
    updateSystemConfig,
} from '@/api/system'
import { getTodoReminderPreference, updateTodoReminderPreference } from '@/api/todo'

describe('开发 Mock 配置读写', () => {
    beforeEach(() => {
        setActivePinia(createPinia())
        vi.stubEnv('VITE_ENABLE_MOCK', 'true')
    })
    afterEach(() => vi.unstubAllEnvs())

    it('读取详情不共享可变数据，测试草稿不写入，保存保留显式零与空列表', async () => {
        const initial = await getStorageConfig()
        expect(initial).toMatchObject({ active_driver: 'local', config: { local: {}, aliyun_oss: {}, export_temp_file_ttl_days: 7 } })
        const draft = await getStorageConfig()
        draft.config.allowed_extensions = []
        draft.config.export_temp_file_ttl_days = 0
        expect(await testStorageConfig(draft)).toMatchObject({ success: true })
        expect(await getStorageConfig()).toEqual(initial)
        await saveStorageConfig(draft)
        draft.config.export_temp_file_ttl_days = 5
        expect((await getStorageConfig()).config).toMatchObject({ allowed_extensions: [], export_temp_file_ttl_days: 0 })
    })

    it('短信配置按保存值重载，敏感项保持掩码', async () => {
        const draft = await getSmsConfig()
        draft.otp.max_attempts = 9
        draft.providers.aliyun.access_key_secret = 'sample-value'
        await saveSmsConfig(draft)
        expect((await getSmsConfig()).otp.max_attempts).toBe(9)
        expect((await getSmsConfig()).providers.aliyun.access_key_secret).toBe('******')
        expect(draft.providers.aliyun.access_key_secret).toBe('sample-value')
    })

    it('保存配置允许包含扩展供应商的响应式草稿，专属存储配置不能被普通编辑覆盖', async () => {
        const storage = reactive(await getStorageConfig())
        storage.active_driver = 'custom_s3'
        storage.config.custom_s3 = { region: 'test' }
        await saveStorageConfig(storage)
        storage.config.custom_s3 = {}
        expect((await getStorageConfig()).config.custom_s3).toEqual({ region: 'test' })
        const { list } = await getSystemConfigList({ config_key: 'storage.active_driver' })
        expect(list).toMatchObject([{ is_system: 1, manage_tab: 'storage', config_value: 'custom_s3' }])
        await expect(updateSystemConfig({ id: list[0].id, config_name_i18n: {}, config_key: list[0].config_key, value_type: 1, config_value: 'local' })).rejects.toBeDefined()
        expect((await getSystemConfigDetail({ id: list[0].id })).config_value).toBe('custom_s3')
        const sms = reactive(await getSmsConfig())
        sms.providers.example = { enabled: false }
        await saveSmsConfig(sms)
        sms.providers.example.enabled = true
        expect((await getSmsConfig()).providers.example.enabled).toBe(false)
    })

    it('新增普通参数后可刷新、删除，系统内置项不可删除', async () => {
        const draft = { config_key: 'demo.extra', config_name_i18n: { 'zh-CN': '演示项' }, value_type: 1, config_value: '1' }
        await createSystemConfig(draft)
        await refreshSystemConfigCache()
        const { list } = await getSystemConfigList({ config_key: draft.config_key })
        expect(list).toMatchObject([{ config_name: '演示项', is_system: 0 }])
        await deleteSystemConfig({ id: list[0].id })
        expect((await getSystemConfigList({ config_key: draft.config_key })).total).toBe(0)
        await expect(deleteSystemConfig({ id: 1 })).rejects.toBeDefined()
    })

    it('更新提醒偏好后重新读取保留结果', async () => {
        const data = { in_app_enabled: true, sms_enabled: false, lead_minutes: 30 }
        const saved = await updateTodoReminderPreference(data)
        expect(saved).toEqual({ ...data, sms_available: true })
        expect(await getTodoReminderPreference()).toEqual(saved)
    })

    it('列表、详情和更新按同一个 ID 处理，支持隐藏项筛选', async () => {
        const { list } = await getSystemConfigList({ config_key: 'sys.name' })
        expect(list).toHaveLength(1)
        const original = await getSystemConfigDetail({ id: list[0].id })
        expect(original.config_name_i18n?.['zh-CN']).toBe(original.config_name)
        await updateSystemConfig({ id: String(original.id), config_key: original.config_key, config_name_i18n: { 'zh-CN': '演示' }, value_type: 1, is_visible: 0 })
        expect((await getSystemConfigList({ config_key: original.config_key })).total).toBe(0)
        const hidden = await getSystemConfigList({ include_hidden: 1, is_visible: 0 })
        expect(hidden.list).toEqual([
            expect.objectContaining({ config_key: 'auth.session_limits', is_system: 1, is_visible: 0 }),
            expect.objectContaining({ id: original.id, config_name: '演示' }),
        ])
        expect((await getSystemConfigDetail({ id: original.id })).is_visible).toBe(0)
        expect(original.is_visible).toBe(1)
    })
})
