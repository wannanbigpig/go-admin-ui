<template>
    <div>
        <PageHeading :title="t('article.center')" :description="t('article.centerHint')" />
        <section class="xl-container library">
            <form class="search" @submit.prevent="handleSearch()">
                <el-input v-model.trim="query.keyword" :aria-label="t('article.keyword')" :placeholder="t('article.keyword')" clearable />
                <el-input v-if="!categoryFilter" v-model.trim="query.category" :aria-label="t('article.category')" :placeholder="t('article.category')" clearable />
                <el-tag v-if="categoryFilter" class="filter" closable @close="setCategory()">{{ t('article.categoryFilter', { name: categoryFilter.name }) }}</el-tag>
                <el-tag v-if="tagFilter" class="filter" closable @close="setTag()">{{ t('article.tagFilter', { name: tagFilter.name }) }}</el-tag>
                <el-button native-type="submit" type="primary">{{ t('common.actions.search') }}</el-button>
            </form>
            <div v-loading="loading" class="articles">
                <ul v-if="items.length">
                    <li v-for="article in items" :key="article.id">
                        <div class="meta">
                            <el-button v-if="article.category_id" link type="primary" @click="setCategory({ id: article.category_id, name: article.category })">{{ article.category }}</el-button>
                            <span v-else-if="article.category">{{ article.category }}</span>
                            <time>{{ article.published_at }}</time>
                        </div>
                        <button type="button" class="headline" @click="open(article.id)">{{ article.title }}</button>
                        <p v-if="article.summary">{{ article.summary }}</p>
                        <div v-if="article.tags?.length" class="tags" :aria-label="t('article.tags')">
                            <el-button v-for="tag in article.tags" :key="tag.id" size="small" plain round @click="setTag(tag)">{{ tag.name }}</el-button>
                        </div>
                    </li>
                </ul>
                <el-empty v-else-if="!loading" :description="t('article.empty')" />
            </div>
            <el-pagination
                v-if="pagination.total"
                background
                layout="prev, pager, next"
                :current-page="pagination.page"
                :page-size="pagination.pageSize"
                :total="pagination.total"
                @current-change="pagination.pageChange"
            />
        </section>
        <xl-drawer v-if="selected" :model-value="true" :title="t('article.center')" size="lg" @update:model-value="close">
            <div v-loading="!detail" class="detail">
                <ArticleDocument
                    v-if="detail"
                    :title="detail.title"
                    :category="detail.category"
                    :tags="detail.tags"
                    :published-at="detail.published_at"
                    :summary="detail.summary"
                    :content="detail.content"
                    :attachments="detail.attachments"
                    :load-file="loadFile"
                />
            </div>
            <template #footer
                ><el-button @click="close">{{ t('common.actions.close') }}</el-button></template
            >
        </xl-drawer>
    </div>
</template>
<script setup lang="ts">
import { computed, onMounted, reactive, ref } from 'vue'
import { useI18n } from 'vue-i18n'
import PageHeading from '@/components/pageHeading/index.vue'
import xlDrawer from '@/components/drawer/index.vue'
import ArticleDocument from '../components/ArticleDocument.vue'
import { getPublishedArticles, getPublishedArticle, getArticleAttachment, type PublishedDetail, type TaxonomyOption } from '@/api/article'
import { useListPage } from '@/composables/useListPage'
const { t } = useI18n()
const query = reactive({ page: 1, per_page: 15, keyword: '', category: '', category_id: undefined as number | undefined, tag_id: undefined as number | undefined })
const { items, loading, pagination, getList, handleSearch } = useListPage({ query, fetcher: getPublishedArticles })
const categoryFilter = ref<TaxonomyOption>()
const tagFilter = ref<TaxonomyOption>()
function setCategory(item?: TaxonomyOption) {
    categoryFilter.value = item
    query.category = ''
    query.category_id = item?.id
    void handleSearch()
}
function setTag(item?: TaxonomyOption) {
    tagFilter.value = item
    query.tag_id = item?.id
    void handleSearch()
}
const selected = ref<number>(),
    detail = ref<PublishedDetail>()
let serial = 0
function close() {
    serial++
    selected.value = undefined
    detail.value = undefined
}
async function open(id: number) {
    const ticket = ++serial
    selected.value = id
    detail.value = undefined
    try {
        const result = await getPublishedArticle(id)
        if (ticket === serial) detail.value = result
    } catch {
        if (ticket === serial) {
            close()
            void getList()
        }
    }
}
const loadFile = computed(() => {
    const id = selected.value!
    return (uuid: string, signal: AbortSignal) => getArticleAttachment(id, uuid, true, undefined, signal)
})
onMounted(getList)
</script>
<style scoped lang="scss">
.library {
    padding: clamp(14px, 3vw, 32px);
}
.search {
    display: flex;
    flex-wrap: wrap;
    gap: 10px;
    padding-bottom: 20px;
    border-bottom: 1px solid var(--el-border-color);
}
.search .el-input {
    flex: 1 1 140px;
    max-width: 280px;
}
.articles,
.detail {
    min-height: 120px;
}
.articles ul {
    list-style: none;
    padding: 0;
    margin: 0;
}
.articles li {
    padding: 20px 0;
    border-bottom: 1px solid var(--el-border-color-lighter);
}
.tags {
    display: flex;
    gap: 6px;
    flex-wrap: wrap;
    margin-top: 8px;
}
.tags .el-button {
    margin: 0;
}
.filter {
    align-self: center;
}
.meta {
    align-items: center;
    display: flex;
    gap: 12px;
    font-size: var(--el-font-size-small);
    color: var(--el-text-color-secondary);
}
.headline {
    margin: 5px 0 0;
    display: block;
    border: none;
    background: transparent;
    padding: 0;
    text-align: start;
    font: inherit;
    font-size: var(--el-font-size-large);
    font-weight: 600;
    line-height: 1.5;
    color: var(--el-text-color-primary);
    cursor: pointer;
    overflow-wrap: anywhere;
}
.headline:hover,
.headline:focus-visible {
    color: var(--el-color-primary);
}
.articles p {
    margin: 5px 0 0;
    line-height: 1.6;
    color: var(--el-text-color-regular);
    overflow-wrap: anywhere;
}
.el-pagination {
    margin-top: 20px;
}
.articles {
    margin-bottom: 12px;
}
</style>
