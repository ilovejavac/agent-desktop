import Axios, { type AxiosError, type AxiosRequestConfig, isAxiosError } from 'axios';
import i18n from '@/shared/lib/i18n/index.ts';
import { getApiBaseUrl } from '@/shared/lib/env.ts';

/**
 * 全局唯一的 axios 实例。orval 生成的接口函数最终都会走这里。
 *
 * baseURL 故意不写死在 create() 里，而是在请求拦截器里每次现取：
 * 这样运行时切换后台地址（见 @/lib/env）不需要重建实例。
 */
export const AXIOS_INSTANCE = Axios.create({
    timeout: 15_000,
});

AXIOS_INSTANCE.interceptors.request.use((config) => {
    config.baseURL = getApiBaseUrl();
    return config;
});

/**
 * orval 的 mutator —— 生成代码里每个接口函数都会调用它。
 * 要统一加鉴权头、重试、埋点、错误上报，只改这一个地方。
 */
export const http = async <T>(config: AxiosRequestConfig, options?: AxiosRequestConfig): Promise<T> => {
    const response = await AXIOS_INSTANCE({ ...config, ...options });
    return response.data as T;
};

export default http;

// ↓↓↓ orval 约定使用的类型名，别改名 ↓↓↓
export type ErrorType<Error> = AxiosError<Error>;
export type BodyType<BodyData> = BodyData;

/** 把 axios 错误转成可直接展示给用户的文案 */
export function getApiErrorMessage(error: unknown): string {
    if (!isAxiosError(error)) {
        return error instanceof Error ? error.message : i18n.t('http.unknownError');
    }
    if (error.code === 'ECONNABORTED') return i18n.t('http.timeout');
    const status = error.response?.status;
    if (status === undefined) return i18n.t('http.networkError');
    const payload = error.response?.data as { message?: string } | undefined;
    return payload?.message ?? i18n.t('http.requestFailed', { status });
}
