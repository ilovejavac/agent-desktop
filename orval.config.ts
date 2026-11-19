import { defineConfig } from 'orval';

/**
 * spec 地址来自 .env 的 OPENAPI_SPEC_URL（bun 会自动加载 .env* 到 process.env）。
 * 临时换地址不必改文件：
 *   OPENAPI_SPEC_URL=http://10.0.0.5:8080/v3/api-docs bun run api:gen
 */
const specUrl = process.env.OPENAPI_SPEC_URL?.trim();

if (!specUrl || specUrl.includes('your-backend.example.com')) {
    throw new Error(
        ['未配置 OpenAPI spec 地址，无法生成接口代码。', '请把 .env 里的 OPENAPI_SPEC_URL 改成后端提供的 openapi.json 地址。'].join('\n'),
    );
}

export default defineConfig({
    wali: {
        input: {
            target: specUrl,
        },
        output: {
            // tags-split: 按 OpenAPI tag 拆文件，避免生成一个几千行的巨型文件
            mode: 'tags-split',
            // 生成物全部由 orval 管理，不要手写 src/api 下的文件
            target: 'src/api/endpoints.ts',
            schemas: 'src/api/model',
            client: 'axios-functions',
            // 每次生成前清空输出目录，避免后端删掉接口后残留旧文件
            clean: true,
            override: {
                mutator: { path: 'src/lib/http.ts', name: 'http' },
            },
        },
    },
});
