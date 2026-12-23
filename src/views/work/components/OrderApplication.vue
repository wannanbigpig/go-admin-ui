<template>
    <xl-drawer :model-value="true" :is-submitting="sending" :title="t(existing ? 'work.action.resubmit' : 'work.newOrder')" size="lg" @update:model-value="emit('close')"
        ><div v-loading="loading" class="body">
            <el-empty v-if="!loading && !existing && !templates.length" :description="t('work.noTemplate')" />
            <el-form v-else ref="formRef" :model="form" label-position="top" :disabled="sending || loading">
                <div class="pair">
                    <el-form-item :label="t('work.template')" prop="template_id" :rules="[required('work.template')]"
                        ><el-select v-model="form.template_id" filterable :disabled="sending || loading || !!existing" @change="chooseTemplate"
                            ><el-option v-for="item in templates" :key="item.id" :value="item.id" :label="item.name" /></el-select
                    ></el-form-item>
                    <el-form-item :label="t('work.origin')" prop="dept_id" :rules="[required('work.origin')]"
                        ><el-select v-model="form.dept_id" filterable :disabled="sending || loading || !!existing"><el-option v-for="d in departments" :key="d.id" :value="d.id" :label="d.name" /></el-select
                    ></el-form-item>
                </div>
                <el-alert v-if="form.template_id && !departments.length" type="warning" :closable="false" :title="t('work.noDept')" />
                <el-alert v-if="checking" type="info" :closable="false" :title="t('work.checkingApplication')" />
                <el-alert v-else-if="application && !application.ready" type="warning" :closable="false" :title="application.reason || t('work.applicationUnavailable')">
                    <el-button v-if="checkFailed" link type="primary" @click="checkAttempt++">{{ t('work.recheckApplication') }}</el-button>
                </el-alert>
                <template v-if="applicationReady">
                    <el-form-item :label="t('work.title')" prop="title" :rules="[required('work.title')]"><el-input v-model.trim="form.title" maxlength="200" show-word-limit /></el-form-item>
                    <el-form-item
                        v-for="f in fields"
                        :key="f.key"
                        :label="f.label"
                        :prop="['values', f.key]"
                        :rules="f.required ? [{ required: true, message: t('work.required', { label: f.label }), trigger: ['blur', 'change'] }] : []"
                    >
                        <el-select v-if="f.type === 'select'" v-model="form.values[f.key]" clearable><el-option v-for="v in f.options" :key="v" :value="v" :label="v" /></el-select>
                        <el-input-number
                            v-else-if="f.type === 'number' || f.type === 'money'"
                            :model-value="numberValue(f.key)"
                            :precision="f.type === 'money' ? 2 : undefined"
                            :min="f.type === 'money' ? 0 : undefined"
                            :controls="false"
                            @update:model-value="(v?: number | null) => setNumber(f.key, v)"
                        />
                        <el-date-picker v-else-if="f.type === 'date' || f.type === 'datetime'" v-model="form.values[f.key]" :type="f.type" :value-format="f.type === 'date' ? 'YYYY-MM-DD' : 'YYYY-MM-DD HH:mm:ss'" />
                        <el-input v-else v-model="form.values[f.key]" :type="f.type === 'textarea' ? 'textarea' : 'text'" :rows="3" />
                    </el-form-item>
                    <el-form-item :label="t('work.files')"
                        ><div class="files">
                            <div v-for="f in files" :key="f.uuid" class="file">
                                <span>{{ f.name }}</span
                                ><el-button link type="danger" @click="files = files.filter((item) => item.uuid !== f.uuid)">{{ t('work.remove') }}</el-button>
                            </div>
                            <div v-for="u in failed" :key="u" class="file" role="alert">
                                <span>{{ t('work.uploadFail', { name: u }) }}</span
                                ><el-button link @click="failed = failed.filter((v) => v !== u)">{{ t('work.remove') }}</el-button>
                            </div>
                            <input ref="uploadInput" type="file" multiple hidden @change="upload" /><el-button :loading="uploading" @click="uploadInput?.click()">{{ t('work.upload') }}</el-button>
                        </div></el-form-item
                    >
                    <section v-if="template?.definition.nodes.length">
                        <h3>{{ t('work.summary') }}</h3>
                        <ol>
                            <li v-for="(n, i) in template.definition.nodes" :key="i">{{ n.name }} · {{ t(`work.modes.${n.assignee_mode}`) }}</li>
                        </ol>
                    </section>
                </template></el-form
            >
        </div>
        <template #footer
            ><el-button @click="emit('close')">{{ t('common.actions.cancel') }}</el-button
            ><el-button type="primary" :loading="sending" :disabled="loading || uploading || !applicationReady || !!failed.length" @click="save">{{
                t(existing ? 'work.action.resubmit' : 'work.action.submit')
            }}</el-button></template
        ></xl-drawer
    >
</template>
<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, reactive, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type FormInstance } from 'element-plus'
import xlDrawer from '@/components/drawer/index.vue'
import {
    checkOrderApplication,
    orderOptions,
    resubmitOrder,
    submitOrder,
    uploadOrderFile,
    getOrder,
    type OrderApplicationReadiness,
    type OrderDetail,
    type WorkFile,
    type WorkValues,
    type OrderOptions,
} from '@/api/workOrder'
import { validateFormSafely } from '@/modules/shared/form'
import { useSubmitLock } from '@/composables/useSubmitLock'
const props = defineProps<{ existing?: OrderDetail }>(),
    emit = defineEmits<{ close: []; saved: [id: number]; refresh: [] }>()
const { t } = useI18n(),
    { runWithSubmitLock, isSubmitting: sending } = useSubmitLock()
const formRef = ref<FormInstance>(),
    loading = ref(!props.existing)
const form = reactive({ template_id: props.existing?.template_id, dept_id: props.existing?.dept_id, title: props.existing?.title ?? '', values: { ...props.existing?.form_data } as WorkValues })
const files = ref<WorkFile[]>([...(props.existing?.attachments ?? [])]),
    options = ref<OrderOptions>({ templates: [], departments: [] })
const templates = computed(() =>
    props.existing ? [{ id: props.existing.template_id, name: props.existing.template_name, definition: { fields: props.existing.fields, nodes: [], department_ids: [] } }] : options.value.templates
)
const template = computed(() => templates.value.find((x) => x.id === form.template_id))
const fields = computed(() => template.value?.definition.fields || [])
const departments = computed(() =>
    props.existing
        ? [{ id: props.existing.dept_id, name: props.existing.dept_name }]
        : options.value.departments.filter((d) => !template.value?.definition.department_ids?.length || template.value.definition.department_ids.includes(d.id))
)
const application = ref<OrderApplicationReadiness>()
const checking = ref(false)
const checkFailed = ref(false)
const checkAttempt = ref(0)
const applicationReady = computed(() => !!props.existing || application.value?.ready === true)
watch(
    [() => form.template_id, () => form.dept_id, checkAttempt],
    async ([templateID, deptID], _previous, onCleanup) => {
        application.value = undefined
        checkFailed.value = false
        checking.value = false
        if (props.existing || !templateID || !deptID) return

        const controller = new AbortController()
        onCleanup(() => controller.abort())
        checking.value = true
        try {
            const readiness = await checkOrderApplication(templateID, deptID, controller.signal)
            if (controller.signal.aborted) return
            // 兼容仍返回基础选项的旧后端，正式提交仍由后端校验。
            application.value = { ...readiness, ready: readiness.ready !== false }
        } catch {
            if (controller.signal.aborted) return
            checkFailed.value = true
            application.value = { ready: false, reason: t('work.applicationCheckFailed') }
        } finally {
            if (!controller.signal.aborted) checking.value = false
        }
    }
)
function chooseTemplate() {
    form.values = {}
    if (!departments.value.some((d) => d.id === form.dept_id)) form.dept_id = departments.value.length === 1 ? departments.value[0].id : undefined
    formRef.value?.clearValidate()
}
function required(name: string) {
    return { required: true, message: t('work.required', { label: t(name) }), trigger: ['change', 'blur'] }
}
function numberValue(k: string) {
    const value = form.values[k]
    if (value === undefined || value === '') return undefined
    const amount = Number(value)
    return Number.isFinite(amount) ? amount : undefined
}
function setNumber(k: string, n?: number | null) {
    if (n == null) {
        delete form.values[k]
    } else form.values[k] = n
}
const failed = ref<string[]>([]),
    uploadInput = ref<HTMLInputElement>(),
    uploading = ref(false),
    controller = new AbortController()
onUnmounted(() => controller.abort())
async function upload(e: Event) {
    const input = e.target as HTMLInputElement,
        selected = Array.from(input.files || [])
    input.value = ''
    if (!selected.length || uploading.value) return
    uploading.value = true
    try {
        for (const file of selected) {
            if (controller.signal.aborted) return
            try {
                const result = await uploadOrderFile(file, controller.signal)
                failed.value = failed.value.filter((s) => s !== file.name)
                if (!files.value.some((f) => f.uuid === result.uuid)) files.value.push(result)
            } catch {
                if (!controller.signal.aborted && !failed.value.includes(file.name)) failed.value.push(file.name)
            }
        }
    } finally {
        uploading.value = false
    }
}
onMounted(async () => {
    if (props.existing) return
    try {
        options.value = await orderOptions()
        if (templates.value.length === 1) {
            form.template_id = templates.value[0].id
            chooseTemplate()
        }
        if (departments.value.length === 1) form.dept_id = departments.value[0].id
    } catch {
        emit('close')
    } finally {
        loading.value = false
    }
})
async function save() {
    if (sending.value || !applicationReady.value || !form.dept_id || !form.template_id || uploading.value || failed.value.length || !(await validateFormSafely(formRef.value, 'WorkOrder'))) return
    const data = { title: form.title, form_data: Object.fromEntries(Object.entries(form.values).filter(([, v]) => v !== '' && v != null)), attachment_uuids: files.value.map((f) => f.uuid) }
    const template_id = form.template_id,
        dept_id = form.dept_id
    await runWithSubmitLock(async () => {
        try {
            const result = props.existing ? await resubmitOrder({ ...data, id: props.existing.id, version: props.existing.version }) : await submitOrder({ ...data, dept_id, template_id })
            ElMessage.success(t('work.completed'))
            emit('saved', result.id)
        } catch {
            if (props.existing) {
                try {
                    const latest = await getOrder(props.existing.id)
                    if (latest.version !== props.existing.version || !latest.allowed_actions.includes('resubmit')) emit('close')
                } catch {
                    emit('close')
                }
            }
            emit('refresh')
        }
    })
}
</script>
<style scoped>
.body {
    min-height: 160px;
}
.pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 16px;
}
.files {
    width: 100%;
}
.file {
    display: flex;
    justify-content: space-between;
    gap: 12px;
    align-items: center;
    border-bottom: 1px solid var(--el-border-color-lighter);
    margin-bottom: 6px;
}
.file span {
    overflow-wrap: anywhere;
    min-width: 0;
}
.body :deep(.el-date-editor),
.body .el-input-number {
    width: 100%;
}
section h3 {
    font-size: var(--el-font-size-base);
}
li {
    padding: 3px;
    color: var(--el-text-color-secondary);
}
@media (max-width: 600px) {
    .pair {
        grid-template-columns: 1fr;
    }
}
</style>
