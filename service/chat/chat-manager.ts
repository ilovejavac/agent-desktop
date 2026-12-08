import { createManagerBuilder } from '@centlu/agent-core';
import { sessionStorageDirectory } from '../session/session-paths.ts';

export const chatManager = createManagerBuilder(sessionStorageDirectory())
    .prompt({
        append: { path: '/Users/lucheng/project/monorepo/wali/wali-client/service/chat/system.md' },
    })
    .skill({
        skillsPath: "/Users/lucheng/project/dev/agent-media-test/skills",
        allowSkills: [
            "rea-*"
        ]
    })
    .build();
