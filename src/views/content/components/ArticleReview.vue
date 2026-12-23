<template>
    <xl-drawer :model-value="true" :title="t('article.detail')" size="lg" @update:model-value="emit('close')">
        <div v-loading="loading" class="panel">
            <template v-if="detail">
                <div class="state">
                    <el-tag>{{ t(`article.status.${enumKey(ArticleState, detail.status)}`) }}</el-tag
                    ><span>{{ detail.dept_id === 0 ? t('article.unboundDepartment') : detail.dept_name }}</span
                    ><span>{{ audience }}</span>
                </div>
                <el-alert v-if="!selected && detail.published_revision_id && detail.published_revision_id !== detail.current_revision_id" :title="t('article.publishedHint')" type="info" :closable="false" />
                <el-tabs v-model="tab">
                    <el-tab-pane :label="t('article.current')" name="body">
                        <el-button v-if="selected" link type="primary" @click="load()">{{ t('article.returnCurrent') }}</el-button>
                        <ArticleDocument
                            :key="selected || 'current'"
                            :title="detail.title"
                            :category="detail.category"
                            :tags="detail.tags"
                            :summary="detail.summary"
                            :content="detail.content"
                            :attachments="detail.attachments"
                            :load-file="loadFile"
                        />
                    </el-tab-pane>
                    <el-tab-pane :label="t('article.versions')" name="history">
                        <el-timeline v-if="history.length">
                            <el-timeline-item v-for="event in history" :key="event.id" :timestamp="event.created_at" placement="top">
                                <strong>{{ t(`article.action.${enumKey(ArticleOperation, event.action)}`) }}</strong> · {{ event.actor_name || t('article.actor', { id: event.actor_id }) }}
                                <p v-if="event.reason" class="reason">{{ event.reason }}</p>
                                <div v-if="event.revision_id">
                                    <el-button link type="primary" @click="viewRevision(event.revision_id)">{{ t('article.revision') }}</el-button>
                                </div>
                            </el-timeline-item>
                        </el-timeline>
                        <el-empty v-else :description="t('article.noHistory')" />
                    </el-tab-pane>
                </el-tabs>
            </template>
        </div>
        <template #footer>
            <div class="actions">
                <el-button @click="emit('close')">{{ t('common.actions.close') }}</el-button>
                <el-button
                    v-for="action in available"
                    :key="action"
                    :type="action === ArticleOperation.reject || action === ArticleOperation.unpublish ? 'warning' : 'primary'"
                    :disabled="isSubmitting || loading"
                    @click="run(action)"
                    >{{ actionText(action) }}</el-button
                >
            </div>
        </template>
    </xl-drawer>
    <el-dialog v-model="publishOpen" append-to-body :title="t(publicationTitle)" width="min(520px, calc(100vw - 32px))">
        <template v-if="detail && publishAction">
            <article class="publication-summary">
                <h3>{{ detail.title }}</h3>
                <dl>
                    <dt>{{ t('article.dept') }}</dt>
                    <dd>{{ detail.dept_id === 0 ? t('article.unboundDepartment') : detail.dept_name }}</dd>
                    <dt>{{ t('article.visibility') }}</dt>
                    <dd>{{ audience }}</dd>
                    <template v-if="detail.category"
                        ><dt>{{ t('article.category') }}</dt>
                        <dd>{{ detail.category }}</dd></template
                    >
                    <template v-if="detail.tags.length"
                        ><dt>{{ t('article.tags') }}</dt>
                        <dd class="publication-tags">
                            <el-tag v-for="tag in detail.tags" :key="tag.id" size="small">{{ tag.name }}</el-tag>
                        </dd></template
                    >
                    <template v-if="detail.summary"
                        ><dt>{{ t('article.summary') }}</dt>
                        <dd>{{ detail.summary }}</dd></template
                    >
                    <template v-if="detail.attachments.length"
                        ><dt>{{ t('article.attachments') }}</dt>
                        <dd>
                            <div v-for="file in detail.attachments" :key="file.uuid">{{ file.name }}</div>
                        </dd></template
                    >
                </dl>
                <p>{{ t(detail.visibility === ArticleScope.public ? 'article.readerScope' : 'article.publishAudienceHint') }}</p>
                <p v-if="publishAction === ArticleOperation['publish-immediately']">{{ t('article.immediatePublicationHint') }}</p>
            </article>
        </template>
        <template #footer>
            <el-button @click="publishOpen = false">{{ t('common.actions.cancel') }}</el-button>
            <el-button type="primary" :loading="isSubmitting" @click="confirmPublication">{{ t(publicationConfirmation) }}</el-button>
        </template>
    </el-dialog>
</template>
<script setup lang="ts">
import { computed, onMounted, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { ElMessage, ElMessageBox, type TabPaneName } from 'element-plus'
import xlDrawer from '@/components/drawer/index.vue'
import { getArticle, getArticleAttachment, transitionArticle, type ArticleAction, type ArticleDetail, type ArticleDepartment, type ArticleEvent } from '@/api/article'
import { ArticleActionPermission, ArticleOperation, ArticleScope, ArticleState, enumKey } from '@/constants/businessEnums'
import { usePermission } from '@/composables/usePermission'
import { useSubmitLock } from '@/composables/useSubmitLock'
import ArticleDocument from './ArticleDocument.vue'
const props = defineProps<{ id: number; departments: ArticleDepartment[] }>()
const emit = defineEmits<{ close: []; changed: []; edit: [] }>()
const { t } = useI18n()
const { checkPermission } = usePermission()
const { runWithSubmitLock, isSubmitting } = useSubmitLock()
const tab = ref<TabPaneName>('body'),
    selected = ref<number>(),
    detail = ref<ArticleDetail>(),
    history = ref<ArticleEvent[]>([]),
    loading = ref(true)
let serial = 0
const publishOpen = ref(false)
const publicationActions = {
    [ArticleOperation.approve]: { title: 'article.approvalReview', confirm: 'article.approveAndPublish' },
    [ArticleOperation.publish]: { title: 'article.publicationReview', confirm: 'article.confirmPublication' },
    [ArticleOperation['publish-public']]: { title: 'article.publicationReview', confirm: 'article.confirmPublication' },
    [ArticleOperation['publish-immediately']]: { title: 'article.immediatePublicationReview', confirm: 'article.confirmImmediatePublication' },
} as const
type PublicationAction = keyof typeof publicationActions
const publishAction = ref<PublicationAction>()
const publicationTitle = computed(() => publicationActions[publishAction.value ?? ArticleOperation.publish].title)
const publicationConfirmation = computed(() => publicationActions[publishAction.value ?? ArticleOperation.publish].confirm)
const audience = computed(() => {
    if (!detail.value) return ''
    if (detail.value.visibility !== ArticleScope.selected) return t(`article.scope.${enumKey(ArticleScope, detail.value.visibility)}`)
    const departments = detail.value.reader_dept_ids.map((id) => props.departments.find((dept) => dept.id === id)?.name || '#' + id)
    if (!departments.length) return t('article.noReaderDepartments')
    return t('article.readers') + ' · ' + departments.join(', ')
})
const available = computed(() => {
    if (selected.value) return []
    return (detail.value?.allowed_actions ?? []).filter((action) => {
        const permission = ArticleActionPermission[action]
        return permission && checkPermission(permission, true)
    })
})
function actionText(action: ArticleAction) {
    if (action === ArticleOperation.approve) return t('article.approveAndPublish')
    return t(`article.action.${enumKey(ArticleOperation, action)}`)
}
function isPublicationAction(action: ArticleAction): action is PublicationAction {
    return Object.hasOwn(publicationActions, action)
}
async function load(revision?: number) {
    const request = ++serial
    loading.value = true
    try {
        const result = await getArticle(props.id, revision)
        if (request !== serial) return
        selected.value = revision
        detail.value = result
        if (!revision) history.value = result.history
    } catch {
        if (request === serial) {
            detail.value = undefined
            emit('changed')
            emit('close')
        }
    } finally {
        if (request === serial) loading.value = false
    }
}
function viewRevision(id: number) {
    tab.value = 'body'
    void load(id)
}
const loadFile = computed(() => {
    const revision = selected.value ?? detail.value?.current_revision_id
    return (uuid: string, signal: AbortSignal) => getArticleAttachment(props.id, uuid, false, revision, signal)
})
async function confirmPublication() {
    const action = publishAction.value
    const row = detail.value
    if (!action || !row || !publishOpen.value || !available.value.includes(action)) return
    await runWithSubmitLock(async () => {
        publishOpen.value = false
        await applyTransition(action, row, undefined, 'article.published')
    })
}
async function applyTransition(action: Exclude<ArticleAction, typeof ArticleOperation.update>, row: ArticleDetail, reason?: string, success = 'article.done') {
    try {
        await transitionArticle(action, row.id, row.version, reason)
        ElMessage.success(t(success))
    } catch {
        // 请求层已显示错误，重新读取稿件版本及当前岗位可用操作。
    } finally {
        await load()
        emit('changed')
    }
}
async function run(action: ArticleAction) {
    if (!detail.value || selected.value || !available.value.includes(action)) return
    if (action === ArticleOperation.update) {
        emit('edit')
        return
    }
    if (isPublicationAction(action)) {
        publishAction.value = action
        publishOpen.value = true
        return
    }
    const row = detail.value
    await runWithSubmitLock(async () => {
        let reason: string | undefined
        try {
            if (action === ArticleOperation.reject) {
                const { value } = await ElMessageBox.prompt(t('article.reasonHint'), t('article.reason'), { inputType: 'textarea', inputValidator: (v) => !!v?.trim() || t('article.reasonHint') })
                reason = value.trim()
            } else {
                const message = action === ArticleOperation.unpublish ? 'article.confirmOffline' : 'article.confirmPublishDraft'
                await ElMessageBox.confirm(t(message, { title: row.title }), actionText(action), { type: 'warning' })
            }
        } catch {
            return
        }
        await applyTransition(action, row, reason, action === ArticleOperation.submit ? 'article.submitted' : 'article.done')
    })
}
onMounted(() => load())
</script>
<style scoped>
.panel {
    min-height: 120px;
}
.panel .el-alert {
    margin-top: 12px;
}
.state,
.actions {
    display: flex;
    align-items: center;
    gap: 10px;
    flex-wrap: wrap;
}
.actions {
    justify-content: flex-end;
}
.actions .el-button {
    margin: 0;
}
.state {
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
}
.reason {
    white-space: pre-wrap;
    overflow-wrap: anywhere;
}
.publication-summary {
    max-height: 60dvh;
    overflow: auto;
    overflow-wrap: anywhere;
}
.publication-summary h3 {
    margin: 0 0 18px;
    color: var(--el-text-color-primary);
    font-size: var(--el-font-size-extra-large);
}
.publication-summary dl {
    display: grid;
    grid-template-columns: auto 1fr;
    gap: 12px 24px;
    line-height: 1.6;
}
.publication-summary dt,
.publication-summary p {
    color: var(--el-text-color-secondary);
}
.publication-summary dd {
    margin: 0;
    white-space: pre-line;
}
.publication-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 4px;
}
.publication-summary p {
    margin: 16px 0 0;
    padding-top: 14px;
    border-top: 1px solid var(--el-border-color-lighter);
}
</style>
