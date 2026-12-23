<template>
    <xl-drawer :model-value="true" :is-submitting="busy" :title="row?.name || t('work.newFlow')" size="min(1180px, 100%)" :before-close="close">
        <div v-loading="loading" class="work-body">
            <el-steps v-if="!row" :active="step" finish-status="success" simple class="wizard">
                <el-step v-for="key in steps" :key="key" :title="t(`work.${key}`)" />
            </el-steps>
            <el-tabs v-model="tab" :class="{ creating: !row }">
                <el-tab-pane name="config" :label="t('work.config')">
                    <el-form label-position="top" :disabled="editorDisabled">
                        <div class="pair">
                            <el-form-item :label="t('work.name')" required><el-input v-model.trim="name" maxlength="100" /></el-form-item>
                            <el-form-item :label="t('work.code')" required><el-input v-model.trim="code" :disabled="editorDisabled || !!row" :placeholder="t('work.fieldKeyHint')" maxlength="60" /></el-form-item>
                        </div>
                        <el-form-item :label="t('work.deptFilter')"
                            ><el-select v-bind="panelSelectProps" v-model="draft.department_ids" multiple filterable clearable :placeholder="t('work.allDepts')">
                                <el-option v-for="d in options.departments" :key="d.id" :value="d.id" :label="d.name" /> </el-select
                        ></el-form-item>
                    </el-form>
                </el-tab-pane>
                <el-tab-pane name="fields" :label="t('work.fields')">
                    <el-form label-position="top" :disabled="editorDisabled">
                        <section class="group">
                            <div class="section-head">
                                <h3>{{ t('work.fields') }}</h3>
                                <el-button v-if="mayEdit" link type="primary" @click="addField">{{ t('work.addField') }}</el-button>
                            </div>
                            <div v-for="(field, i) in draft.fields" :key="i" class="entry" @dragover.prevent @drop.prevent="dropField(i)">
                                <div class="entry-head">
                                    <strong :draggable="mayEdit && !editorDisabled" :title="t('work.dropField')" class="field-grip" @dragstart="draggingField = i" @dragend="draggingField = undefined"
                                        >{{ mayEdit ? '⠿ ' : '' }}{{ t('work.fieldIndex', { n: i + 1 }) }}</strong
                                    >
                                    <div v-if="mayEdit">
                                        <el-button link :disabled="editorDisabled || i === 0" @click="move(draft.fields, i, -1)">{{ t('work.moveUp') }}</el-button
                                        ><el-button link :disabled="editorDisabled || i === draft.fields.length - 1" @click="move(draft.fields, i, 1)">{{ t('work.moveDown') }}</el-button
                                        ><el-button link type="danger" @click="draft.fields.splice(i, 1)">{{ t('work.remove') }}</el-button>
                                    </div>
                                </div>
                                <div class="pair">
                                    <el-form-item :label="t('work.fieldLabel')" required><el-input v-model.trim="field.label" /></el-form-item>
                                    <el-form-item :label="t('work.fieldKey')" required><el-input v-model.trim="field.key" /></el-form-item>
                                    <el-form-item :label="t('work.fieldType')"
                                        ><el-select v-bind="panelSelectProps" v-model="field.type"><el-option v-for="type in fieldTypes" :key="type" :value="type" :label="t(`work.types.${type}`)" /></el-select
                                    ></el-form-item>
                                    <el-form-item :label="t('work.mandatory')">
                                        <el-switch :model-value="field.required" :aria-label="t('work.mandatory')" @update:model-value="field.required = $event === true" />
                                    </el-form-item>
                                </div>
                                <el-form-item v-if="field.type === 'select'" :label="t('work.fieldOptions')"
                                    ><el-input type="textarea" :model-value="(field.options || []).join('\n')" @update:model-value="(value: string) => (field.options = value.split('\n'))"
                                /></el-form-item>
                            </div>
                        </section>
                    </el-form>
                </el-tab-pane>
                <el-tab-pane name="design" :label="t('work.design')">
                    <el-form label-position="top" :disabled="editorDisabled">
                        <FlowCanvas v-if="!loading && tab === 'design'" v-model="draft" :editable="!editorDisabled" @form="tab = 'fields'">
                            <template #default="{ selected, keys }">
                                <div v-for="(node, i) in draft.nodes" v-show="keys[i] === selected" :key="keys[i]">
                                    <el-form-item :label="t('work.nodeName')" required><el-input v-model.trim="node.name" /></el-form-item>
                                    <div>
                                        <el-form-item :label="t('work.deptMode')"
                                            ><el-select v-bind="panelSelectProps" v-model="node.dept_mode" @change="resetDepartment(node)"
                                                ><el-option v-for="kind in ['applicant', 'fixed']" :key="kind" :value="kind" :label="t(`work.deptTypes.${kind}`)" /></el-select
                                        ></el-form-item>
                                        <el-form-item v-if="node.dept_mode === 'fixed'" :label="t('work.handlerDept')"
                                            ><el-select
                                                v-bind="panelSelectProps"
                                                :model-value="node.dept_id || undefined"
                                                filterable
                                                clearable
                                                @update:model-value="
                                                    (v: number) => {
                                                        node.dept_id = v || 0
                                                        node.user_id = 0
                                                    }
                                                "
                                                ><el-option v-for="d in options.departments" :key="d.id" :value="d.id" :label="d.name" /></el-select
                                        ></el-form-item>
                                        <el-form-item :label="t('work.mode')"
                                            ><el-select v-bind="panelSelectProps" v-model="node.assignee_mode" @change="resetAssignee(node)"
                                                ><el-option v-for="mode in ['department', 'person', 'position']" :key="mode" :value="mode" :label="t(`work.modes.${mode}`)" /></el-select
                                        ></el-form-item>
                                        <el-form-item v-if="node.assignee_mode === 'position'" :label="t('work.position')"
                                            ><el-select v-bind="panelSelectProps" :model-value="node.position_id || undefined" filterable clearable @update:model-value="(v: number) => (node.position_id = v || 0)"
                                                ><el-option v-for="p in options.positions" :key="p.id" :value="p.id" :label="p.name" /></el-select
                                        ></el-form-item>
                                        <el-form-item v-if="node.assignee_mode === 'person'" :label="t('work.person')"
                                            ><el-select v-bind="panelSelectProps" :model-value="node.user_id || undefined" filterable clearable @update:model-value="(v: number) => (node.user_id = v || 0)"
                                                ><el-option v-for="u in eligibleUsers(node)" :key="u.id" :value="u.id" :label="u.name" /></el-select
                                        ></el-form-item>
                                        <el-form-item v-if="node.assignee_mode === 'person'" :label="t('work.backupPosition')">
                                            <el-select
                                                v-bind="panelSelectProps"
                                                :model-value="node.backup_position_id || undefined"
                                                clearable
                                                filterable
                                                @update:model-value="(v: number) => (node.backup_position_id = v || 0)"
                                            >
                                                <el-option v-for="p in options.positions" :key="p.id" :value="p.id" :label="p.name" />
                                            </el-select>
                                            <small>{{ t('work.backupHint') }}</small>
                                        </el-form-item>
                                    </div>
                                </div>
                            </template>
                        </FlowCanvas>
                    </el-form>
                </el-tab-pane>
                <el-tab-pane v-if="row" name="preview" :label="t('work.preview')"
                    ><div class="tools">
                        <el-select v-bind="panelSelectProps" v-model="simDept" :aria-label="t('work.chooseOrigin')" :placeholder="t('work.chooseOrigin')" filterable @change="preview = undefined"
                            ><el-option v-for="d in simulatedDepts" :key="d.id" :label="d.name" :value="d.id"
                        /></el-select>
                        <el-button :disabled="dirty || !simDept" :loading="previewBusy" @click="simulate">{{ t('work.preview') }}</el-button>
                    </div>
                    <p v-if="dirty">{{ t('work.unsaved') }}</p>
                    <template v-if="preview && !dirty"
                        ><el-alert :title="t(preview.ready ? 'work.previewReady' : 'work.previewBlocked')" :type="preview.ready ? 'success' : 'warning'" :closable="false" />
                        <ul v-if="preview.issues?.length">
                            <li v-for="issue in preview.issues" :key="issue">{{ issue }}</li>
                        </ul>
                        <el-timeline class="time"
                            ><el-timeline-item v-for="(node, i) in preview.nodes" :key="i"
                                ><b>{{ node.name }}</b> · {{ node.department_name || t('work.deptInactive') }}
                                <p>{{ rejectionLabel(draft, i, t) }}</p>
                                <p>{{ node.candidates?.map((c) => c.name).join(', ') || t('work.noCandidates') }}</p>
                                <p v-if="node.backup_candidates?.length">{{ t('work.backupCandidates', { names: node.backup_candidates.map((c) => c.name).join(', ') }) }}</p></el-timeline-item
                            ></el-timeline
                        ></template
                    >
                </el-tab-pane>
                <el-tab-pane v-if="row" name="versions" :label="t('work.versions')"
                    ><el-collapse v-if="versions.length"
                        ><el-collapse-item v-for="v in versions" :key="v.id" :title="t('work.versionsLabel', { n: v.number }) + ' · ' + v.created_at" :name="v.id"
                            ><b>{{ v.name }}</b>
                            <ol>
                                <li v-for="(n, i) in v.definition.nodes" :key="i">{{ n.name }} · {{ t(`work.modes.${n.assignee_mode}`) }} · {{ rejectionLabel(v.definition, i, t) }}</li>
                            </ol>
                            <p>{{ v.definition.fields.map((f) => f.label).join('、') }}</p></el-collapse-item
                        ></el-collapse
                    ><el-empty v-else :description="t('work.emptyVersion')"
                /></el-tab-pane>
            </el-tabs>
        </div>
        <template #footer
            ><div class="foot">
                <el-button @click="close">{{ t('common.actions.close') }}</el-button
                ><el-button v-if="!row && step > 0" :disabled="busy" @click="tab = steps[step - 1]">{{ t('common.actions.prevStep') }}</el-button>
                <el-button v-if="row?.enabled && mayDisable" :disabled="busy || dirty" type="warning" plain @click="status('disable')">{{ t('work.action.disable') }}</el-button>
                <el-button v-if="row && mayPublish" :disabled="dirty || busy" @click="status('publish')">{{ t('work.action.publish') }}</el-button
                ><el-button v-if="!row && tab !== 'design'" type="primary" :disabled="editorDisabled" @click="nextStep">{{ t('common.actions.nextStep') }}</el-button>
                <el-button v-else-if="mayEdit" type="primary" :disabled="loading || !dirty || busy" @click="save">{{ t('work.action.save') }}</el-button>
            </div></template
        >
    </xl-drawer>
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type TabPaneName } from 'element-plus'
import FlowCanvas from './FlowCanvas.vue'
import { graphIssue, rejectionLabel } from '@/modules/work/flowGraph'
import xlDrawer from '@/components/drawer/index.vue'
import {
    fieldTypes,
    flowOptions,
    flowVersions,
    getFlow,
    previewFlow,
    saveFlow,
    setFlowStatus,
    type FlowDefinition,
    type FlowNode,
    type FlowOptions,
    type FlowPreview,
    type FlowRow,
    type FlowVersion,
    type UserOption,
} from '@/api/workflow'
import { usePermission } from '@/composables/usePermission'
import { useSubmitLock } from '@/composables/useSubmitLock'
import { panelSelectProps } from '@/modules/shared/form'
const props = defineProps<{ id: number }>()
const emit = defineEmits<{ close: []; changed: [] }>()
const { t } = useI18n()
const { checkPermission } = usePermission()
const mayEdit = computed(() => checkPermission('workFlow:save', true)),
    mayPublish = computed(() => checkPermission('workFlow:publish', true)),
    mayDisable = computed(() => checkPermission('workFlow:disable', true))
const { runWithSubmitLock, isSubmitting: busy } = useSubmitLock()
const loading = ref(true),
    tab = ref<TabPaneName>(props.id ? 'design' : 'config'),
    row = ref<FlowRow>(),
    options = ref<FlowOptions>({ departments: [], positions: [], users: [] })
const steps = ['config', 'fields', 'design']
const step = computed(() => steps.indexOf(String(tab.value)))
const editorDisabled = computed(() => !mayEdit.value || loading.value || busy.value)
const blank = (): FlowDefinition => ({ department_ids: [], fields: [], nodes: [] })
const draft = ref<FlowDefinition>(blank()),
    code = ref(''),
    name = ref('')
const snapshot = computed(() => JSON.stringify([code.value, name.value, draft.value]))
const initial = ref(snapshot.value),
    dirty = computed(() => snapshot.value !== initial.value)
const simDept = ref<number>(),
    preview = ref<FlowPreview>(),
    previewBusy = ref(false),
    versions = ref<FlowVersion[]>([])
const simulatedDepts = computed(() => options.value.departments.filter((d) => !draft.value.department_ids.length || draft.value.department_ids.includes(d.id)))
let previewRequest = 0
let versionsRequest = 0
function populate(v: FlowRow) {
    row.value = v
    name.value = v.name
    code.value = v.code
    draft.value = JSON.parse(JSON.stringify(v.draft))
    initial.value = snapshot.value
    // 同一部门也可能已换用新版本，旧模拟结果不能再写回。
    previewRequest++
    versionsRequest++
    previewBusy.value = false
    preview.value = undefined
    if (!simulatedDepts.value.some((d) => d.id === simDept.value)) simDept.value = simulatedDepts.value[0]?.id
}
async function load() {
    try {
        const [org, flow] = await Promise.all([flowOptions(), props.id ? getFlow(props.id) : undefined])
        options.value = org
        if (flow) populate(flow)
    } catch {
        emit('close')
    } finally {
        loading.value = false
    }
}
function resetDepartment(node: FlowNode) {
    node.dept_id = 0
    node.user_id = 0
}
function resetAssignee(node: FlowNode) {
    node.backup_position_id = 0
    node.position_id = 0
    node.user_id = 0
}
function addField() {
    draft.value.fields.push({ key: '', label: '', type: 'text', required: true })
}
const draggingField = ref<number>()
function dropField(index: number) {
    if (editorDisabled.value || draggingField.value === undefined) return
    move(draft.value.fields, draggingField.value, index - draggingField.value)
    draggingField.value = undefined
}
function move<T>(items: T[], index: number, delta: number) {
    items.splice(index + delta, 0, ...items.splice(index, 1))
}

const userOptions = computed(() => {
    const allUsers = new Map<number, UserOption>()
    const usersByDepartment = new Map<number, Map<number, UserOption>>()

    for (const user of options.value.users) {
        const { id, dept_id: departmentId } = user
        // 同一 ID 保留首次出现的位置，显示信息取其最后一条记录。
        allUsers.set(id, user)

        let departmentUsers = usersByDepartment.get(departmentId)
        if (!departmentUsers) {
            departmentUsers = new Map()
            usersByDepartment.set(departmentId, departmentUsers)
        }
        departmentUsers.set(id, user)
    }

    return {
        all: Array.from(allUsers.values()),
        byDepartment: new Map<number, UserOption[]>(Array.from(usersByDepartment, ([id, users]) => [id, Array.from(users.values())])),
    }
})

function eligibleUsers(node: FlowNode) {
    return node.dept_mode === 'fixed' ? (userOptions.value.byDepartment.get(node.dept_id) ?? []) : userOptions.value.all
}
function invalid(until = 'design') {
    const { fields, nodes } = draft.value
    const validKey = (key: string) => /^[a-z][a-z0-9_]{0,59}$/.test(key) && key !== 'constructor' && key !== 'prototype'
    if (!code.value || !name.value) return 'missingConfig'
    if (!validKey(code.value)) return 'invalidKey'
    if (until === 'config') return
    if (fields.some((f) => !f.key || !f.label)) return 'missingField'
    if (fields.some((f) => !validKey(f.key))) return 'invalidKey'
    if (new Set(fields.map((f) => f.key)).size !== fields.length) return 'duplicate'
    if (fields.some((f) => f.type === 'select' && (!f.options?.length || f.options.some((s) => !s.trim()) || new Set(f.options.map((s) => s.trim())).size !== f.options.length))) return 'emptyOptions'
    if (until === 'fields') return
    if (!nodes.length) return 'needNodes'
    if (nodes.some((n) => !n.name)) return 'missingNode'
    return graphIssue(draft.value)
}
function nextStep() {
    const problem = invalid(steps[step.value])
    if (problem) {
        ElMessage.warning(t(`work.${problem}`))
        return
    }
    tab.value = steps[step.value + 1]
}
async function save() {
    const problem = invalid()
    if (problem) {
        ElMessage.warning(t(`work.${problem}`))
        return
    }
    await runWithSubmitLock(async () => {
        const definition = { ...draft.value, fields: draft.value.fields.map((f) => ({ ...f, options: f.type === 'select' ? f.options?.map((v) => v.trim()) : undefined })) }
        const result = await saveFlow({ id: row.value?.id, version: row.value?.version, code: code.value, name: name.value, draft: definition })
        populate(result)
        emit('changed')
        ElMessage.success(t('work.saved'))
    })
}
async function status(action: 'publish' | 'disable') {
    const current = row.value
    if (!current || dirty.value) return
    try {
        await ElMessageBox.confirm(t(`work.${action}Confirm`, { name: current.name }), t(`work.action.${action}`), { type: 'warning' })
    } catch {
        return
    }
    await runWithSubmitLock(async () => {
        try {
            populate(await setFlowStatus(action, current))
            if (tab.value === 'versions') await loadVersions()
            ElMessage.success(t('work.completed'))
        } catch {
            populate(await getFlow(current.id))
        } finally {
            emit('changed')
        }
    })
}
async function simulate() {
    if (!row.value || !simDept.value || dirty.value) return
    const dept = simDept.value,
        ticket = ++previewRequest
    preview.value = undefined
    previewBusy.value = true
    try {
        const result = await previewFlow(row.value.id, dept)
        if (ticket === previewRequest && dept === simDept.value) preview.value = result
    } finally {
        if (ticket === previewRequest) previewBusy.value = false
    }
}
async function loadVersions() {
    if (!row.value) return
    const request = ++versionsRequest
    try {
        const result = await flowVersions(row.value.id)
        if (request === versionsRequest) versions.value = result.versions
    } catch {
        // 请求层已提示错误，版本查询失败不应进入发布失败分支。
        if (request === versionsRequest) versions.value = []
    }
}
onBeforeUnmount(() => {
    versionsRequest++
    previewRequest++
})
watch(tab, (tab) => {
    if (tab === 'versions') void loadVersions()
})
async function close() {
    if (dirty.value) {
        try {
            await ElMessageBox.confirm(t('work.undo'), t('common.actions.close'), { type: 'warning' })
        } catch {
            return
        }
    }
    emit('close')
}
onMounted(load)
</script>
<style scoped>
.wizard {
    margin-bottom: 16px;
}
.creating > :deep(.el-tabs__header) {
    display: none;
}
@media (max-width: 600px) {
    .wizard {
        padding: 12px 8px;
    }
    .wizard :deep(.el-step__title) {
        font-size: 12px;
        max-width: none;
    }
}
.field-grip[draggable='true'] {
    cursor: grab;
}
.work-body {
    min-height: 180px;
}
.pair {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 0 16px;
}
.section-head,
.entry-head,
.foot,
.tools {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
    flex-wrap: wrap;
}
.group {
    margin: 12px 0 25px;
}
.group h3 {
    margin: 0;
    font-size: var(--el-font-size-base);
}
.entry {
    padding: 14px 16px 0;
    margin: 10px 0;
    border: 1px solid var(--el-border-color-lighter);
    border-radius: var(--el-border-radius-base);
}
.entry-head {
    margin-bottom: 12px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
}
.tools {
    justify-content: flex-start;
    margin: 12px 0 20px;
}
.tools .el-select {
    width: min(100%, 260px);
}
.time {
    margin: 24px 0;
}
.foot {
    justify-content: flex-end;
}
.foot .el-button {
    margin: 0;
}
@media (max-width: 600px) {
    .pair {
        grid-template-columns: 1fr;
    }
}
</style>
