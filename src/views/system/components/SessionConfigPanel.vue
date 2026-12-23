<template>
    <section v-loading="loading" class="session-config">
        <el-alert v-if="failed" type="error" :closable="false" :title="t('system.config.session.failed')">
            <el-button link type="primary" @click="load">{{ t('system.config.session.retry') }}</el-button>
        </el-alert>
        <el-form v-else-if="record" ref="formRef" :model="limits" :rules="rules" label-position="top" :disabled="!editable || isSubmitting">
            <div class="fields">
                <div v-for="field in fields" :key="field">
                    <el-form-item :prop="field" :label="t(`system.config.session.${field}`)">
                        <div class="duration">
                            <el-input-number v-model="limits[field]" :min="field === 'warning_minutes' ? 0 : 1" :max="71582788" :precision="0" controls-position="right" />
                            <span>{{ t('system.config.session.minutes') }}</span>
                        </div>
                        <div class="hint">{{ t(`system.config.session.${field}Hint`, { hours: Number(((limits[field] || 0) / 60).toFixed(2)) }) }}</div>
                    </el-form-item>
                </div>
            </div>
            <el-button v-if="editable" type="primary" :loading="isSubmitting" @click="save">{{ t('system.config.session.save') }}</el-button>
        </el-form>
    </section>
</template>

<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance, type FormRules } from 'element-plus'
import { usePermission } from '@/composables/usePermission'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { validateFormSafely } from '@/modules/shared/form'
import { fetchSystemConfigList, fetchSystemConfigDetail, modifySystemConfig } from '@/modules/system/service'
import type { SystemConfig } from '@/types/system'
import { Logger } from '@/utils/logger'

const key = 'auth.session_limits'
const fields = ['access_minutes', 'refresh_minutes', 'max_minutes', 'warning_minutes'] as const
type Limits = Record<(typeof fields)[number], number | undefined>
const { t } = useI18n()
const { checkPermission } = usePermission()
const editable = computed(() => checkPermission('sysConfig:update'))
const { isSubmitting, runWithSubmitLock } = useSubmitLock()
const loading = ref(false)
const failed = ref(false)
const record = ref<SystemConfig>()
const limits = reactive<Limits>({ access_minutes: 120, refresh_minutes: 1440, max_minutes: 4320, warning_minutes: 3 })
const formRef = ref<FormInstance>()
const rules = computed<FormRules<Limits>>(() => {
    const positive = { type: 'integer' as const, min: 1, required: true, message: t('system.config.session.positive') }
    return {
        access_minutes: [positive],
        max_minutes: [positive],
        refresh_minutes: [{ ...positive, min: limits.access_minutes, message: t('system.config.session.refreshError') }],
        warning_minutes: [{ ...positive, min: 0, max: Math.min(limits.access_minutes ?? 0, limits.max_minutes ?? 0) - 1, message: t('system.config.session.warningError') }],
    }
})

async function load() {
    loading.value = true
    failed.value = false
    try {
        const page = await fetchSystemConfigList({ config_key: key, group_code: 'auth', include_hidden: 1 })
        const row = page.list.find((entry) => entry.config_key === key && entry.is_system === 1)
        if (!row) throw new Error('Missing session configuration')
        const detail = editable.value ? await fetchSystemConfigDetail(row.id) : row
        const values = JSON.parse(detail.config_value)
        if (detail.config_key !== key || !fields.every((field) => Number.isInteger(values[field]))) throw new Error('Invalid session configuration')
        for (const field of fields) limits[field] = values[field]
        record.value = detail
    } catch (error) {
        failed.value = true
        Logger.error('读取登录安全配置失败', error)
    } finally {
        loading.value = false
    }
}

async function save() {
    const row = record.value
    if (!editable.value || !row || !(await validateFormSafely(formRef.value, 'session-limits'))) return
    await runWithSubmitLock(async () => {
        try {
            await modifySystemConfig({
                id: row.id,
                config_key: key,
                config_name_i18n: row.config_name_i18n || {},
                config_value: JSON.stringify(limits),
                group_code: row.group_code,
                value_type: row.value_type,
                sort: row.sort,
                remark: row.remark,
            })
            ElMessage.success(t('common.result.updateSuccess'))
        } catch (error) {
            Logger.error('保存登录安全配置失败', error)
        }
    })
}
onMounted(load)
</script>

<style scoped lang="scss">
.session-config {
    min-height: 120px;
    padding: 20px;
    border-radius: 12px;
    background-color: var(--xl-bg-color);
    border: 1px solid var(--el-border-color-lighter);
    color: var(--el-text-color-regular);
}
.fields {
    max-width: 780px;
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(min(100%, 310px), 1fr));
    column-gap: 24px;
}
.duration {
    color: var(--el-text-color-regular);
    display: flex;
    align-items: center;
    gap: 10px;
    width: 100%;

    .el-input-number {
        flex: 1;
    }
}
.hint {
    color: var(--el-text-color-secondary);
    font-size: 13px;
    line-height: 1.5;
    margin: 6px 0 10px;
}
</style>
