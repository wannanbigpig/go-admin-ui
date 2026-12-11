<template>
    <dl class="detail-metrics">
        <div v-for="item in items" :key="item.label" class="detail-metrics__item">
            <dt>{{ item.label }}</dt>
            <dd :class="{ 'is-compact': String(item.value).length > 14 }">{{ item.value ?? '-' }}</dd>
        </div>
    </dl>
</template>

<script setup lang="ts">
interface DetailMetric {
    label: string
    value: string | number | null | undefined
}

defineProps<{ items: DetailMetric[] }>()
</script>

<style scoped lang="scss">
.detail-metrics {
    display: flex;
    margin: 26px 0 0;
    gap: 0;

    &__item {
        min-width: 0;
        flex: 1 1 0;
        display: flex;
        flex-direction: column-reverse;
        padding: 0 18px;
        border-left: 1px solid var(--el-border-color-lighter);

        &:first-child {
            padding-left: 0;
            border-left: 0;
        }

        &:last-child {
            padding-right: 0;
        }
    }

    dt {
        margin-top: 5px;
        font-size: 12px;
        line-height: 1.5;
        color: var(--el-text-color-secondary);
        overflow-wrap: anywhere;
    }

    dd {
        margin: 0;
        color: var(--el-text-color-primary);
        font-size: 24px;
        font-weight: 600;
        line-height: 1.4;
        font-variant-numeric: tabular-nums;
        overflow-wrap: anywhere;

        &.is-compact {
            font-size: 18px;
        }
    }
}
@media (max-width: 480px) {
    .detail-metrics dd {
        font-size: 20px;

        &.is-compact {
            font-size: 16px;
        }
    }
}
</style>
