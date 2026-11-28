// @vitest-environment node
import { fileURLToPath } from 'node:url';

import { ESLint } from 'eslint';
import { describe, expect, it } from 'vitest';

const root = new URL('../', import.meta.url);

describe('the boundary between packages', () => {
    const eslint = new ESLint({ cwd: fileURLToPath(root) });

    /** The rules that report on a module written at a path in the repository. */
    const rulesOf = async (path: string, code: string) => {
        const [result] = await eslint.lintText(code, {
            filePath: fileURLToPath(new URL(path, root)),
        });
        const messages = result?.messages ?? [];
        // A module the parser cannot read, or one the lint ignores, reports a message with no rule, so
        // a pass there would prove nothing.
        expect(messages.filter((message) => message.ruleId === null)).toEqual([]);
        return messages.map((message) => message.ruleId);
    };

    // The scoring package declares nothing, and the app declares scoring. A TypeScript module is
    // read as one of each package's own files, so the type-aware parser finds it in its project.
    const RULE = 'import-x/no-extraneous-dependencies';
    const TYPESCRIPT = { 'packages/scoring': 'index.ts', 'apps/web': 'analytics.ts' };
    for (const extension of ['mjs', 'ts']) {
        const file = (dir: keyof typeof TYPESCRIPT) =>
            `${dir}/src/${extension === 'ts' ? TYPESCRIPT[dir] : 'boundary.mjs'}`;
        it(
            `fails the lint on an import a package does not declare, and passes one it does, in a .${extension} file`,
            { timeout: 30_000 },
            async () => {
                expect(
                    await rulesOf(
                        file('packages/scoring'),
                        "import { useState } from 'react';\n\nexport const a = useState;\n"
                    )
                ).toContain(RULE);
                expect(
                    await rulesOf(
                        file('apps/web'),
                        "import * as scoring from '@gametabletally/scoring';\n\nexport const a = scoring;\n"
                    )
                ).not.toContain(RULE);
            }
        );
    }
});
