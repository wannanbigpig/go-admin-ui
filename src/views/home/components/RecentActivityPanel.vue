<template>
    <section class="recent-activity-card" :aria-label="t('home.dashboard.activityTitle')">
        <header class="activity-card-header">
            <h3 class="activity-card-title">{{ t('home.dashboard.activityTitle') }}</h3>
            <el-button v-if="canViewList" class="activity-view-all" data-testid="activity-view-all" link type="primary" @click="emit('view-all')">
                {{ t('home.dashboard.activity.viewAll') }}
            </el-button>
        </header>

        <div v-if="loading" class="activity-card-body activity-loading" aria-live="polite" aria-busy="true">
            <el-skeleton v-for="index in 2" :key="index" animated class="activity-skeleton">
                <template #template>
                    <div class="activity-skeleton-row">
                        <el-skeleton-item variant="circle" class="activity-skeleton-dot" />
                        <div class="activity-skeleton-content">
                            <el-skeleton-item variant="text" style="width: 42%" />
                            <el-skeleton-item variant="text" style="width: 68%" />
                        </div>
                    </div>
                </template>
            </el-skeleton>
        </div>

        <div v-else-if="error" class="activity-card-body activity-error" role="status">
            <el-alert :title="t('home.dashboard.activity.loadFailed')" type="error" :closable="false" show-icon />
            <el-button link type="primary" @click="emit('retry')">{{ t('home.dashboard.activity.retry') }}</el-button>
        </div>

        <ol v-else-if="activityViews.length" class="activity-card-body activity-list" aria-live="polite">
            <li v-for="item in activityViews" :key="item.key" class="activity-list-item">
                <component
                    :is="canOpenActivity(item) ? 'button' : 'div'"
                    class="activity-entry"
                    :class="{ 'is-clickable': canOpenActivity(item), 'is-failed': item.statusType === 'danger' }"
                    :type="canOpenActivity(item) ? 'button' : undefined"
                    :tabindex="canOpenActivity(item) ? 0 : undefined"
                    :aria-label="canOpenActivity(item) ? t('home.dashboard.activity.openDetail', { title: item.title }) : undefined"
                    @click="openActivity(item)"
                    @keydown.enter.prevent="openActivity(item)"
                    @keydown.space.prevent="openActivity(item)"
                >
                    <span class="activity-status-dot" :class="`is-${item.statusType}`" aria-hidden="true"></span>
                    <span class="activity-main">
                        <span class="activity-title-row">
                            <span class="activity-title">{{ item.title }}</span>
                            <el-tag size="small" effect="light" :type="item.statusType">{{ item.statusLabel }}</el-tag>
                            <el-tag v-if="item.isHighRisk" size="small" effect="plain" type="danger">{{ t('home.dashboard.activity.highRisk') }}</el-tag>
                            <el-tag v-if="item.hasChangeDiff" size="small" effect="plain" type="warning">{{ t('home.dashboard.activity.dataChange') }}</el-tag>
                        </span>
                    </span>
                    <time class="activity-time" :datetime="item.created_at || item.time" :title="item.fullTime">
                        {{ item.relativeTime }}
                    </time>
                    <i-ep-arrow-right v-if="canOpenActivity(item)" class="activity-arrow" aria-hidden="true" />
                </component>
            </li>
        </ol>

        <p v-else class="activity-card-body activity-empty" role="status">
            <i-lucide-inbox aria-hidden="true" />
            {{ t('home.dashboard.activity.empty') }}
        </p>
    </section>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { buildDashboardActivityViews, type DashboardActivityView } from '@/modules/dashboard/activity'
import type { DashboardActivityItem } from '@/modules/dashboard/service'

const props = defineProps<{
    items: DashboardActivityItem[]
    loading: boolean
    error?: boolean
    canViewList: boolean
    canViewDetail: boolean
}>()

const emit = defineEmits<{
    view: [item: DashboardActivityItem]
    'view-all': []
    retry: []
}>()

const { t, locale } = useI18n()
const activityViews = computed(() => buildDashboardActivityViews(props.items, locale.value, t))
const canOpenActivity = (item: DashboardActivityView) => {
    const detailId = Number(item.requestLogId)
    return props.canViewList || (props.canViewDetail && Number.isInteger(detailId) && detailId > 0)
}

const openActivity = (item: DashboardActivityView) => {
    if (!canOpenActivity(item)) return
    emit('view', item)
}
</script>

<style scoped lang="scss">
.recent-activity-card {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.activity-card-header,
.activity-title-row,
.activity-entry,
.activity-skeleton-row,
.activity-error,
.activity-empty {
    display: flex;
    align-items: center;
}

.activity-card-header {
    flex: none;
    justify-content: space-between;
    gap: var(--xl-space-2);
    margin-bottom: var(--xl-space-1);
}

.activity-card-body {
    min-block-size: 0;
    overflow-y: auto;
    scrollbar-width: thin;
}

.activity-card-title {
    margin: 0;
    color: var(--el-text-color-primary);
    font-size: var(--xl-font-sm);
    font-weight: 600;
}

.activity-view-all {
    flex: 0 0 auto;
}

.activity-empty {
    gap: var(--xl-space-2);
    margin: 0;
    padding-block: var(--xl-space-2);
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
}

.activity-list {
    margin: 0;
    padding: 0;
    list-style: none;
}

.activity-list-item + .activity-list-item {
    border-top: 1px solid var(--el-border-color-lighter);
}

.activity-entry {
    width: 100%;
    min-height: 48px;
    gap: var(--xl-space-2);
    padding: var(--xl-space-2) 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;

    &.is-clickable {
        cursor: pointer;
        transition: background-color 0.2s ease;

        &:hover,
        &:focus-visible {
            outline: none;
            background: var(--el-fill-color-light);
        }

        &:focus-visible {
            box-shadow: inset 0 0 0 2px var(--el-color-primary-light-5);
        }
    }
}

.activity-status-dot {
    flex: 0 0 auto;
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: var(--el-color-info);

    &.is-success {
        background: var(--el-color-success);
    }

    &.is-danger {
        background: var(--el-color-danger);
    }
}

.activity-main {
    min-width: 0;
    flex: 1;
}

.activity-title-row {
    flex-wrap: wrap;
    gap: var(--xl-space-1) var(--xl-space-2);
}

.activity-title {
    min-width: 0;
    overflow-wrap: anywhere;
    color: var(--el-text-color-primary);
    font-size: var(--xl-font-sm);
    font-weight: 600;
    line-height: 1.5;
}

.activity-time {
    flex: 0 0 auto;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
    white-space: nowrap;
}

.activity-arrow {
    flex: 0 0 auto;
    color: var(--el-text-color-placeholder);
}

.activity-skeleton {
    padding: var(--xl-space-2) 0;
}

.activity-skeleton-row {
    gap: var(--xl-space-3);
}

.activity-skeleton-dot {
    width: 10px;
    height: 10px;
}

.activity-skeleton-content {
    display: flex;
    flex: 1;
    flex-direction: column;
    gap: var(--xl-space-2);
}

.activity-error {
    justify-content: space-between;
    gap: var(--xl-space-2);
    padding-block: var(--xl-space-2);
}

@media (max-width: 767px) {
    .activity-card-header {
        align-items: flex-start;
    }

    .activity-entry {
        align-items: flex-start;
        flex-wrap: wrap;
        padding-block: var(--xl-space-2);
    }

    .activity-main {
        width: calc(100% - 28px);
    }

    .activity-time {
        margin-left: 22px;
    }

    .activity-arrow {
        margin-left: auto;
    }
}
</style>
