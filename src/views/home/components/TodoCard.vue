<template>
    <section class="todo-card" :aria-label="t('todo.title')">
        <header class="todo-card__header">
            <div class="todo-card__heading">
                <h3 class="todo-card__heading-title">{{ t('todo.title') }}</h3>
                <span v-if="summary" class="todo-card__count">{{ t('home.dashboard.pendingCount', { count: summary.pending + summary.processing }) }}</span>
            </div>
            <el-button class="todo-card__view-all" link type="primary" @click="router.push('/todo/list')">{{ t('todo.viewAll') }}</el-button>
        </header>

        <el-skeleton v-if="loading" class="todo-card__body todo-card__loading" aria-busy="true" :rows="1" animated />
        <div v-else-if="failed" class="todo-card__body todo-card__error" role="status">
            <el-alert :title="t('todo.loadFailed')" type="error" :closable="false" show-icon />
            <el-button link type="primary" @click="load">{{ t('todo.retry') }}</el-button>
        </div>
        <div v-else-if="todos.length" ref="todoList" class="todo-card__body">
            <button v-for="item in todos" :key="item.id" type="button" class="todo-card__item" @click="openTodo(item)">
                <span class="todo-card__title" :title="item.title">{{ item.title }}</span>
                <span class="todo-card__tags">
                    <el-tag class="todo-card__status" size="small" :type="item.status === TodoState.processing ? 'primary' : 'warning'">
                        {{ t(`todo.statuses.${enumKey(TodoState, item.status)}`) }}
                    </el-tag>
                    <el-tag class="todo-card__priority" size="small" :type="priorityTagTypes[item.priority]">
                        {{ t(`todo.priorities.${enumKey(Priority, item.priority)}`) }}
                    </el-tag>
                    <el-tag v-if="isTodoOverdue(item)" size="small" type="danger">{{ t('todo.overdue') }}</el-tag>
                </span>
                <span class="todo-card__due" :title="item.due_at || undefined">{{ item.due_at || '-' }}</span>
            </button>
        </div>
        <p v-else class="todo-card__body todo-card__empty" role="status">
            <i-ep-circle-check aria-hidden="true" />
            {{ t('todo.empty') }}
        </p>
    </section>
</template>

<script setup lang="ts">
import { Priority, TodoState, enumKey } from '@/constants/businessEnums'
import { onMounted, ref, watch } from 'vue'
import { useI18n } from 'vue-i18n'
import { useRouter } from 'vue-router'
import { fetchTodoList, fetchTodoSummary, isTodoOverdue, sortActiveTodos } from '@/modules/todo/service'
import { Logger } from '@/utils/logger'
import { normalizeInternalActionUrl } from '@/utils/notificationAction'
import type { TodoItem, TodoSummary } from '@/types/todo'

const { t, locale } = useI18n()
const router = useRouter()
const loading = ref(false)
const failed = ref(false)
const todos = ref<TodoItem[]>([])
const summary = ref<TodoSummary | null>(null)
const todoList = ref<HTMLElement>()
const priorityTagTypes = {
    [Priority.low]: 'info',
    [Priority.normal]: 'primary',
    [Priority.high]: 'warning',
    [Priority.urgent]: 'danger',
} as const

const load = async () => {
    loading.value = true
    failed.value = false
    try {
        const [pending, processing, summaryResult] = await Promise.all([
            fetchTodoList({ page: 1, per_page: 5, status: TodoState.pending }),
            fetchTodoList({ page: 1, per_page: 5, status: TodoState.processing }),
            fetchTodoSummary(),
        ])
        const unique = new Map([...pending.list, ...processing.list].map((item) => [item.id, item]))
        todos.value = sortActiveTodos([...unique.values()]).slice(0, 3)
        summary.value = summaryResult
    } catch (error) {
        Logger.error('获取首页待办失败:', error)
        todos.value = []
        failed.value = true
    } finally {
        loading.value = false
    }
}

const openTodo = (item: TodoItem) => {
    const target = normalizeInternalActionUrl(item.action_url)
    if (target) {
        router.push(target)
        return
    }
    router.push('/todo/list')
}

watch([todoList, locale], ([list], _, onCleanup) => {
    if (!list) return

    const alignRows = () => {
        const rows = Array.from(list.querySelectorAll<HTMLButtonElement>('.todo-card__item'))
        // 统一按时间同行的宽度测量，避免移开时间后标题变短而反复切换布局。
        rows.forEach((row) => row.removeAttribute('data-title-wrapped'))
        const wrapped = rows.filter((row) => {
            const title = row.querySelector<HTMLElement>('.todo-card__title')
            return title && title.offsetHeight > Number.parseFloat(window.getComputedStyle(title).lineHeight)
        })
        wrapped.forEach((row) => row.setAttribute('data-title-wrapped', ''))
    }

    alignRows()
    if (typeof ResizeObserver === 'undefined') return

    let frame = 0
    const observer = new ResizeObserver(() => {
        window.cancelAnimationFrame(frame)
        frame = window.requestAnimationFrame(alignRows)
    })
    observer.observe(list)
    onCleanup(() => {
        observer.disconnect()
        window.cancelAnimationFrame(frame)
    })
}, { flush: 'post' })

onMounted(load)
</script>

<style scoped lang="scss">
.todo-card {
    display: flex;
    flex-direction: column;
    min-width: 0;
}

.todo-card__header,
.todo-card__heading,
.todo-card__tags,
.todo-card__empty {
    display: flex;
    align-items: center;
}

.todo-card__header {
    flex: none;
    justify-content: space-between;
    gap: var(--xl-space-2);
    margin-bottom: var(--xl-space-1);
}

.todo-card__body {
    min-block-size: 0;
    overflow-y: auto;
    scrollbar-width: thin;
}

.todo-card__heading {
    flex-wrap: wrap;
    gap: var(--xl-space-1) var(--xl-space-2);
}

.todo-card__heading-title {
    margin: 0;
    color: var(--el-text-color-primary);
    font-size: var(--xl-font-sm);
    font-weight: 600;
}

.todo-card__count {
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-xs);
}

.todo-card__view-all {
    flex: 0 0 auto;
}

.todo-card__empty {
    gap: var(--xl-space-2);
    margin: 0;
    padding-block: var(--xl-space-2);
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-sm);
}

.todo-card__loading {
    padding-block: var(--xl-space-2);
}

.todo-card__error {
    display: flex;
    flex-direction: column;
    align-items: flex-start;
    gap: var(--xl-space-2);
    padding-block: var(--xl-space-2);
}

.todo-card__item {
    display: flex;
    align-items: flex-start;
    width: 100%;
    gap: var(--xl-space-2);
    padding: var(--xl-space-2) 0;
    border: 0;
    background: transparent;
    color: inherit;
    font: inherit;
    text-align: left;
    cursor: pointer;

    & + & {
        border-top: 1px solid var(--el-border-color-lighter);
    }

    &:hover {
        background: var(--el-fill-color-light);
    }

    &:focus-visible {
        outline: 2px solid var(--el-color-primary);
        outline-offset: -2px;
    }
}

.todo-card__tags {
    flex: 0 0 auto;
    gap: var(--xl-space-1);
}

.todo-card__title {
    display: -webkit-box;
    flex: 1 0 min(7ch, 24%);
    min-width: 0;
    overflow: hidden;
    overflow-wrap: anywhere;
    font-size: var(--xl-font-sm);
    line-height: 20px;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
}

.todo-card__due {
    align-self: flex-end;
    min-width: 0;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
    color: var(--el-text-color-secondary);
    font-size: var(--xl-font-xs);
    line-height: 20px;
}

.todo-card__item[data-title-wrapped] {
    display: grid;
    grid-template-columns: minmax(0, 1fr) minmax(0, max-content);
    row-gap: 0;

    .todo-card__title {
        grid-column: 1;
        grid-row: 1 / span 2;
    }

    .todo-card__tags {
        grid-column: 2;
        grid-row: 1;
        justify-self: end;
    }

    .todo-card__due {
        grid-column: 2;
        grid-row: 2;
        justify-self: end;
    }
}
</style>
