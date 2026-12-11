<template>
    <div>
        <PageHeading :title="t('article.management')" :description="t('article.managementHint')" />
        <el-alert v-if="deptFailed" type="warning" :closable="false"
            ><span>{{ t('article.departmentsFailed') }}</span> <el-button link type="primary" @click="loadDepartments">{{ t('article.reload') }}</el-button></el-alert
        >
        <el-alert v-if="taxonomyFailed" type="warning" :closable="false">
            {{ t('article.taxonomyFailed') }} <el-button link type="primary" @click="loadTaxonomy">{{ t('article.reload') }}</el-button>
        </el-alert>
        <xl-pro-table :search-model="query" :search-schema="schema" :columns="columns" :loading="loading" :data="items" :pagination="pagination" @search="search" @reset="reset">
            <template #actions><xl-action-button v-permission="'article:create'" code="article:create" :text="t('article.create')" :disabled="!departments" type="primary" @click="openWriter()" /></template>
            <template #operation
                ><el-table-column fixed="right" align="center" width="165" :label="t('common.labels.operation')"
                    ><template #default="scope"><xl-action-buttons :buttons="actions" :scope="scope" /></template></el-table-column
            ></template>
        </xl-pro-table>
        <ArticleReview
            v-if="detailId"
            :id="detailId"
            :departments="departments?.reader_departments ?? []"
            @close="detailId = undefined"
            @changed="getList"
            @edit="openWriter(detailId)"
        />
    </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRoute, useRouter } from 'vue-router'
import PageHeading from '@/components/pageHeading/index.vue'
import xlProTable from '@/components/proTable/index.vue'
import xlActionButton from '@/components/actionButton/index.vue'
import xlActionButtons, { type ActionButtonConfig } from '@/components/actionButtons/index.vue'
import type { ProTableColumns, ProTableSearchSchema } from '@/components/proTable/types'
import { ArticleOperation, ArticleScope, ArticleState, enumKey } from '@/constants/businessEnums'
import { getArticles, getArticleDepartments, getArticleTaxonomy, type ArticleStatus, type ArticleTaxonomy, type ArticleRow, type ArticleDepartments } from '@/api/article'
import { useListPage } from '@/composables/useListPage'
import ArticleReview from '../components/ArticleReview.vue'
const { t } = useI18n()
const route = useRoute()
const router = useRouter()
const query = reactive({ keyword: '', category: '', category_id: '' as number | '', tag_id: '' as number | '', status: '' as ArticleStatus | '', dept_id: '' as number | string, page: 1, per_page: 15 })
const { items, loading, pagination, getList, handleSearch, handleReset } = useListPage({ query, fetcher: getArticles })
const detailId = ref<number>()
const departments = ref<ArticleDepartments>()
const taxonomy = ref<ArticleTaxonomy>({ categories: [], tags: [] })
const taxonomyFailed = ref(false)
async function loadTaxonomy() {
    try {
        taxonomy.value = await getArticleTaxonomy()
        taxonomyFailed.value = false
    } catch {
        taxonomyFailed.value = true
    }
}
const schema = computed<ProTableSearchSchema>(() => [
    { prop: 'keyword', label: t('article.keyword'), type: 'input' },
    { prop: 'category_id', label: t('article.category'), type: 'select', options: taxonomy.value.categories.map((item) => ({ value: item.id, label: item.name })) },
    { prop: 'tag_id', label: t('article.tags'), type: 'select', options: taxonomy.value.tags.map((item) => ({ value: item.id, label: item.name })) },
    { prop: 'status', label: t('article.stage'), type: 'select', options: Object.values(ArticleState).map((value) => ({ value, label: t(`article.status.${enumKey(ArticleState, value)}`) })) },
    { prop: 'dept_id', label: t('article.dept'), type: 'select', options: (departments.value?.reader_departments || []).map((d) => ({ value: d.id, label: d.name })) },
    { prop: 'category', label: t('article.categoryName'), type: 'input' },
])
const columns = computed<ProTableColumns<ArticleRow>>(() => [
    { prop: 'title', h_label: t('article.title'), minWidth: 185, overflow: true },
    { prop: 'category', h_label: t('article.category'), minWidth: 100, overflow: true },
    { prop: 'tags', h_label: t('article.tags'), minWidth: 125, overflow: true, formatter: (row) => row.tags?.map((item) => item.name).join(' · ') || '—' },
    { prop: 'dept_name', h_label: t('article.dept'), minWidth: 115, formatter: (row) => (row.dept_id === 0 ? t('article.unboundDepartment') : row.dept_name) },
    { prop: 'status', h_label: t('article.stage'), minWidth: 95, formatter: (row) => (row.status ? t(`article.status.${enumKey(ArticleState, row.status)}`) : '') },
    { prop: 'published_revision_id', h_label: t('article.publishedVersion'), minWidth: 85, formatter: (row) => t(row.published_revision_id ? 'article.live' : 'article.notPublished') },
    { prop: 'visibility', h_label: t('article.visibility'), minWidth: 100, formatter: (row) => (row.visibility ? t(`article.scope.${enumKey(ArticleScope, row.visibility)}`) : '') },
    { prop: 'updated_at', h_label: t('common.labels.updatedAt'), minWidth: 165 },
])
const actions = computed<ActionButtonConfig<ArticleRow>[]>(() => [
    {
        permission: null,
        text: t('common.actions.detail'),
        click: (row) => {
            detailId.value = row.id
        },
    },
    {
        permission: 'article:update',
        text: t('common.actions.edit'),
        visible: (row) => !!departments.value && row.allowed_actions.includes(ArticleOperation.update),
        click: (row) => openWriter(row.id),
    },
])
function search(values: Record<string, unknown>) {
    Object.assign(query, values)
    void handleSearch()
}
function reset() {
    void handleReset()
}
function openWriter(id?: number) {
    void router.push({ name: `${String(route.name || route.path)}:writer`, params: { id } })
}
const deptFailed = ref(false)
async function loadDepartments() {
    try {
        departments.value = await getArticleDepartments()
        deptFailed.value = false
    } catch {
        deptFailed.value = true
    }
}
onMounted(() => {
    void getList()
    void loadDepartments()
    void loadTaxonomy()
})
</script>
