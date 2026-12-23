<template>
    <el-dialog v-if="warning" :model-value="true" :title="t('login.timeout.title')" width="min(420px, 92vw)" :show-close="false" :close-on-click-modal="false" :close-on-press-escape="false" append-to-body>
        <p>{{ t(absolute ? 'login.timeout.absolute' : 'login.timeout.idle', { time: countdown }) }}</p>
        <template #footer>
            <el-button @click="logout">{{ t('login.timeout.logout') }}</el-button>
            <el-button type="primary" :loading="pending" @click="resume">{{ t(absolute ? 'login.timeout.dismiss' : 'login.timeout.resume') }}</el-button>
        </template>
    </el-dialog>
</template>

<script setup lang="ts">
import { computed } from 'vue'
import { useI18n } from 'vue-i18n'
import { useSessionTimeout } from '@/modules/auth/useSessionTimeout'

const { t } = useI18n()
const { remaining, warning, absolute, pending, resume, logout } = useSessionTimeout()
const countdown = computed(() => [Math.floor(remaining.value / 60), remaining.value % 60].map((v) => String(v).padStart(2, '0')).join(':'))
</script>
