<template>
    <div class="detail-hero">
        <div class="detail-hero__icon">
            <slot name="icon" />
        </div>
        <div class="detail-hero__content">
            <div class="detail-hero__heading">
                <h3>{{ title || '-' }}</h3>
                <slot name="status" />
            </div>
            <div v-if="$slots.default || subtitle" class="detail-hero__subtitle">
                <slot>{{ subtitle }}</slot>
            </div>
            <div v-if="$slots.actions" class="detail-hero__actions">
                <slot name="actions" />
            </div>
        </div>
    </div>
</template>

<script setup lang="ts">
defineProps<{
    title?: string
    subtitle?: string
}>()
</script>

<style scoped lang="scss">
.detail-hero {
    display: flex;
    align-items: flex-start;
    gap: 16px;

    &__icon {
        display: flex;
        align-items: center;
        justify-content: center;
        flex: 0 0 52px;
        height: 52px;
        border-radius: 14px;
        overflow: hidden;
        background: var(--el-color-primary-light-9);
        color: var(--el-color-primary);
        font-size: 26px;
        font-weight: 600;
    }

    &__content {
        min-width: 0;
        flex: 1;
    }

    &__heading {
        display: flex;
        align-items: center;
        gap: 8px 10px;
        flex-wrap: wrap;

        h3 {
            min-width: 0;
            margin: 0;
            font-size: 20px;
            font-weight: 600;
            line-height: 1.5;
            color: var(--el-text-color-primary);
            overflow-wrap: anywhere;
        }
    }

    &__subtitle {
        margin-top: 5px;
        color: var(--el-text-color-secondary);
        font-size: 13px;
        line-height: 1.65;
        overflow-wrap: anywhere;
    }

    &__actions {
        margin-top: 8px;
    }
}
</style>
