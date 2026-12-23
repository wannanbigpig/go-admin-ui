<template>
    <xl-drawer :model-value="true" :is-submitting="sending" :title="t('work.detail')" size="lg" @update:model-value="emit('close')">
        <div v-loading="loading" class="review">
            <template v-if="row">
                <div class="meta">
                    <el-tag :type="row.blocked ? 'danger' : row.status === 3 ? 'success' : row.status === 4 ? 'danger' : 'info'">{{ row.blocked ? t('work.blocked') : t(`work.orderState.${row.status}`) }}</el-tag
                    ><span>#{{ row.id }} · {{ row.template_name }} · {{ t('work.round', { n: row.round }) }}</span>
                </div>
                <h2>{{ row.title }}</h2>
                <dl class="facts">
                    <div v-for="item in facts" :key="item[0]">
                        <dt>{{ item[0] }}</dt>
                        <dd>{{ item[1] || '—' }}</dd>
                    </div>
                </dl>
                <el-tabs v-model="tab"
                    ><el-tab-pane name="request" :label="t('work.body')">
                        <dl class="values">
                            <div v-for="field in row.fields" :key="field.key">
                                <dt>{{ field.label }}</dt>
                                <dd>{{ row.form_data[field.key] ?? '—' }}</dd>
                            </div>
                        </dl>
                        <div v-if="row.attachments?.length">
                            <h3>{{ t('work.files') }}</h3>
                            <el-button v-for="f in row.attachments" :key="f.uuid" link type="primary" @click="download(f)">{{ f.name }}</el-button>
                        </div></el-tab-pane
                    >
                    <el-tab-pane name="events" :label="t('work.history')"
                        ><el-timeline v-if="row.history?.length" class="history"
                            ><el-timeline-item v-for="event in row.history" :key="event.id" :timestamp="event.created_at" placement="top"
                                ><strong>{{ t(`work.event.${event.action}`) }}</strong> · {{ event.actor_name || '—' }} · {{ t('work.round', { n: event.round }) }}
                                <p v-if="event.step_name">
                                    {{ event.step_name }}<span v-if="event.handling_dept_name"> · {{ event.handling_dept_name }}</span>
                                </p>
                                <p v-if="event.assignee_id">{{ t(event.action === 'transfer' ? 'work.responsible' : 'work.handler') }} · {{ event.assignee_name || '#' + event.assignee_id }}</p>
                                <p v-if="event.reason">{{ event.reason }}</p>
                                <details v-if="event.action === 'submit' || event.action === 'resubmit'">
                                    <summary>{{ t('work.historyForm') }}</summary>
                                    <h4>{{ event.title }}</h4>
                                    <dl class="values">
                                        <div v-for="(v, key) in event.form_data" :key="key">
                                            <dt>{{ row.fields.find((f) => f.key === key)?.label || key }}</dt>
                                            <dd>{{ v }}</dd>
                                        </div>
                                    </dl>
                                    <el-button v-for="f in event.attachments" :key="f.uuid" link type="primary" @click="download(f)">{{ f.name }}</el-button>
                                </details></el-timeline-item
                            ></el-timeline
                        ><el-empty v-else :description="t('work.noHistory')" /></el-tab-pane
                ></el-tabs>
                <section v-if="choice" ref="panelEnd" class="decision">
                    <h3>{{ t(`work.action.${choice}`) }}</h3>
                    <p v-if="choice === 'reject'">{{ row.reject_to_applicant ? t('work.rejectApply') : row.reject_to_node ? t('work.rejectNode', { name: row.reject_to_node }) : t('work.rejectEnd') }}</p>
                    <el-form label-position="top"
                        ><el-form-item v-if="candidateRequired" :label="t(choice === 'transfer' ? 'work.responsible' : 'work.handler')" required
                            ><el-select v-model="assignee" :disabled="sending" :loading="peopleLoading" :placeholder="t(choice === 'transfer' ? 'work.chooseResponsible' : 'work.chooseHandler')" :no-data-text="t('work.noCandidates')" filterable
                                ><el-option v-for="u in users" :key="u.id" :value="u.id" :label="u.name" /></el-select
                        ></el-form-item>
                        <el-form-item v-if="choice !== 'claim'" :label="t(choice === 'transfer' ? 'work.transferReason' : 'work.reason')" :required="reasonRequired"
                            ><el-input v-model.trim="reason" :disabled="sending" type="textarea" :rows="2" maxlength="1000" show-word-limit /></el-form-item
                    ></el-form>
                    <el-button :disabled="sending" @click="cancelChoice">{{ t('common.actions.cancel') }}</el-button
                    ><el-button type="primary" :loading="sending" :disabled="(reasonRequired && !reason) || (candidateRequired && !assignee)" @click="perform">{{ t('common.actions.confirm') }}</el-button>
                </section>
            </template>
        </div>
        <template #footer
            ><div class="actions">
                <el-button @click="emit('close')">{{ t('common.actions.close') }}</el-button
                ><el-button v-for="a in actions" v-show="!choice" :key="a" :type="a === 'reject' || a === 'return' ? 'warning' : 'primary'" :disabled="loading || sending" @click="choose(a)">{{
                    t(`work.action.${a}`)
                }}</el-button>
            </div></template
        ></xl-drawer
    >
</template>
<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, nextTick } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, type TabPaneName } from 'element-plus'
import xlDrawer from '@/components/drawer/index.vue'
import { actOnOrder, getOrder, orderCandidates, orderTransferOptions, readOrderFile, transferOrder, type OrderDetail, type OrderAction, type WorkFile } from '@/api/workOrder'
import type { WorkOption } from '@/api/workflow'
import { downloadFileBlob } from '@/modules/system/service'
import { usePermission } from '@/composables/usePermission'
import { useSubmitLock } from '@/composables/useSubmitLock'
const props = defineProps<{ id: number }>(),
    emit = defineEmits<{ close: []; changed: []; revise: [row: OrderDetail] }>()
const { t } = useI18n(),
    { checkPermission } = usePermission(),
    { isSubmitting: sending, runWithSubmitLock } = useSubmitLock()
const row = ref<OrderDetail>(),
    loading = ref(true),
    tab = ref<TabPaneName>('request'),
    choice = ref<Exclude<OrderAction, 'resubmit'>>(),
    assignee = ref<number>(),
    reason = ref(''),
    users = ref<WorkOption[]>([]),
    peopleLoading = ref(false)
let candidateVersion = 0
const actions = computed(() => (row.value?.allowed_actions || []).filter((a) => checkPermission('workOrder:' + (a === 'resubmit' ? 'submit' : a), true)))
const facts = computed(() =>
    !row.value
        ? []
        : [
              [t('work.applicant'), row.value.applicant_name],
              [t('work.responsible'), row.value.responsible_name || (row.value.responsible_id ? '#' + row.value.responsible_id : row.value.applicant_name)],
              [t('work.origin'), row.value.dept_name],
              [t('work.step'), row.value.step_name],
              [t('work.handlerDept'), row.value.handling_dept_name],
              [t('work.handler'), row.value.assignee_name || (row.value.status === 1 && !row.value.blocked ? t('work.awaitClaim') : '—')],
          ]
)
const candidateRequired = computed(() => choice.value === 'assign' || choice.value === 'transfer')
const reasonRequired = computed(() => choice.value === 'reject' || choice.value === 'return' || candidateRequired.value)
let detailVersion = 0
let disposed = false
async function load() {
    if (disposed) return
    const request = ++detailVersion
    loading.value = true
    try {
        const detail = await getOrder(props.id)
        if (request === detailVersion) row.value = detail
    } catch {
        if (request !== detailVersion) return
        row.value = undefined
        emit('changed')
        emit('close')
    } finally {
        if (request === detailVersion) loading.value = false
    }
}
function cancelChoice() {
    candidateVersion++
    peopleLoading.value = false
    choice.value = undefined
}
async function choose(a: OrderAction) {
    if (!actions.value.includes(a) || !row.value) return
    if (a === 'resubmit') {
        emit('revise', row.value)
        return
    }
    choice.value = a
    reason.value = ''
    assignee.value = undefined
    if (a === 'assign' || a === 'transfer') {
        const version = ++candidateVersion
        users.value = []
        peopleLoading.value = true
        try {
            const { users: candidates } = await (a === 'transfer' ? orderTransferOptions(props.id) : orderCandidates(props.id))
            if (version !== candidateVersion) return
            users.value = candidates
        } catch {
            if (version !== candidateVersion) return
            cancelChoice()
            await load()
        } finally {
            if (version === candidateVersion) peopleLoading.value = false
        }
    }
    await nextTick()
    panelEnd.value?.scrollIntoView({ block: 'nearest' })
}
const panelEnd = ref<HTMLElement>()
async function perform() {
    const a = choice.value
    const current = row.value
    const recipient = assignee.value ?? 0
    const comment = reason.value
    if (!a || !current || !actions.value.includes(a) || (reasonRequired.value && !comment) || (candidateRequired.value && !recipient)) return
    await runWithSubmitLock(async () => {
        try {
            if (a === 'transfer') await transferOrder({ id: current.id, version: current.version, reason: comment, responsible_id: recipient })
            else await actOnOrder(a, current.id, current.version, comment || undefined, a === 'assign' ? recipient : undefined)
            ElMessage.success(t('work.completed'))
        } catch {
            /* 统一请求层已显示错误。 */
        } finally {
            choice.value = undefined
            await load()
            emit('changed')
        }
    })
}
async function download(f: WorkFile) {
    try {
        downloadFileBlob(await readOrderFile(props.id, f.uuid), f.name)
    } catch {
        // 办理结束时必定重新读取，避免下载失败触发提交前的快照。
        if (!sending.value) await load()
    }
}
onMounted(load)
onBeforeUnmount(() => {
    disposed = true
    detailVersion++
    candidateVersion++
})
</script>
<style scoped>
.review {
    min-height: 190px;
    overflow-wrap: anywhere;
}
.review h2 {
    font-size: var(--el-font-size-extra-large);
    line-height: 1.4;
    margin: 12px 0 20px;
}
.review h3 {
    font-size: var(--el-font-size-base);
}
.meta,
.actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
}
.meta span,
dt {
    color: var(--el-text-color-secondary);
    font-size: var(--el-font-size-small);
}
.facts,
.values {
    display: grid;
    grid-template-columns: repeat(2, minmax(0, 1fr));
    gap: 12px 24px;
    margin: 8px 0 18px;
}
.facts {
    padding: 14px;
    border-radius: var(--el-border-radius-base);
    background: var(--el-fill-color-lighter);
}
dd {
    margin: 4px 0 0;
    white-space: pre-wrap;
}
.history {
    padding: 12px 0 0 4px;
}
.history p {
    white-space: pre-wrap;
}
.actions {
    justify-content: flex-end;
}
.actions .el-button {
    margin: 0;
}
.decision {
    padding: 14px;
    border: 1px solid var(--el-border-color);
    border-radius: var(--el-border-radius-base);
    margin-top: 18px;
}
.decision h3 {
    margin: 0 0 12px;
}
.history summary {
    cursor: pointer;
    color: var(--el-color-primary);
}
@media (max-width: 480px) {
    .values {
        grid-template-columns: 1fr;
    }
}
</style>
