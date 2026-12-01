import { expect, test } from 'bun:test';
import { activityPhrases, toolActivityLabel } from '../src/features/chat/model/activity.ts';
import type { ChatActivity } from '../src/features/chat/model/types.ts';

test('phase phrases stay relevant to their current event and include Chinese alternatives', () => {
    expect(activityPhrases({ phase: 'thinking' })).toContain('思考中');
    expect(activityPhrases({ phase: 'thinking' }).length).toBeGreaterThan(1);
    expect(activityPhrases({ phase: 'answering' })).toContain('正在回答');
    expect(activityPhrases({ phase: 'tool', toolName: 'web_search' })).not.toContain('编辑文件中');
    expect(activityPhrases({ phase: 'tool', toolName: 'unknown_tool' })[0]).toBe('正在调用 unknown_tool');
});

test('tool activity distinguishes tests, builds, memory, database, network and agent tools', () => {
    for (const [name, label] of [
        ['run_tests', '运行测试中'],
        ['build_project', '构建项目中'],
        ['install_package', '安装依赖中'],
        ['memory_search', '检索记忆中'],
        ['query_database', '查询数据中'],
        ['git_status', '检查版本状态'],
        ['generate_image', '生成图像中'],
        ['spawn_agent', '启动子任务中'],
        ['download_file', '下载文件中'],
        ['mcp__web__search', '搜索中'],
    ]) {
        expect(toolActivityLabel(name)).toBe(label);
        expect(activityPhrases({ phase: 'tool', toolName: name }).length).toBeGreaterThan(1);
    }
});

test('execution phases offer varied short and long phrases except during compaction', () => {
    const activities: ChatActivity[] = [
        ...(['preparing', 'thinking', 'tool-pending', 'preparing-answer', 'answering', 'finishing'] as const).map((phase) => ({
            phase,
        })),
        ...[
            'memory_search',
            'run_tests',
            'build_project',
            'install_package',
            'query_database',
            'git_status',
            'generate_image',
            'spawn_agent',
            'download_file',
            'upload_file',
            'web_search',
            'web_fetch',
            'write_file',
            'read_file',
            'bash',
            'unknown_tool',
        ].map((toolName) => ({ phase: 'tool' as const, toolName })),
    ];
    for (const activity of activities) {
        const phrases = activityPhrases(activity);
        expect(new Set(phrases).size).toBeGreaterThanOrEqual(5);
        expect(
            Math.max(...phrases.map((phrase) => phrase.length)) - Math.min(...phrases.map((phrase) => phrase.length)),
        ).toBeGreaterThanOrEqual(4);
    }
});

test('compaction phrases vary without changing length', () => {
    const phrases = activityPhrases({ phase: 'compacting' });
    expect(new Set(phrases).size).toBeGreaterThanOrEqual(5);
    expect(new Set(phrases.map((phrase) => phrase.length))).toEqual(new Set([8]));
});
