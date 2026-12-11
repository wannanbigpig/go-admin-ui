import { AxiosError } from 'axios'

const uploadIdleTimeoutMs = 120_000

/** 将外部取消转发给直传请求，返回一个可清理的监听器。 */
export function linkUploadAbort(source: AbortSignal | undefined, controller: AbortController) {
    const abort = () => controller.abort()
    if (source?.aborted) abort()
    else source?.addEventListener('abort', abort, { once: true })
    return () => source?.removeEventListener('abort', abort)
}

/** 限制直传长期无进度的时间，同时允许持续传输的大文件完成。 */
export async function withStorageUploadTimeout<T>(signal: AbortSignal | undefined, send: (signal: AbortSignal, onProgress: () => void) => Promise<T>): Promise<T> {
    const controller = new AbortController()
    const unlink = linkUploadAbort(signal, controller)
    let timedOut = false
    let timer: ReturnType<typeof setTimeout> | undefined
    const onProgress = () => {
        clearTimeout(timer)
        if (controller.signal.aborted) return
        timer = setTimeout(() => {
            timedOut = true
            controller.abort()
        }, uploadIdleTimeoutMs)
    }
    onProgress()
    try {
        return await send(controller.signal, onProgress)
    } catch (error) {
        if (timedOut) throw new AxiosError('Object storage upload timed out', 'ECONNABORTED')
        throw error
    } finally {
        clearTimeout(timer)
        unlink()
    }
}
