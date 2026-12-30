// @vitest-environment node

import { describe, expect, it } from 'vitest';

import { repositoryFiles } from './repository.mjs';

/*
 * What the workflows promise that only reading them can hold: every action pinned to the commit
 * it was reviewed at, no checkout that leaves the token in the repository, read access to the
 * repository by default, the whole history wherever the app is built, and the pull request's title
 * and body checked by the shared workflow, called pinned to a commit and handed no secret.
 */

/** Every workflow file git holds or would add, by its path. */
const workflows = repositoryFiles(import.meta.url, (path) =>
    /^\.github\/workflows\/[^/]+\.ya?ml$/.test(path)
);

/** The steps of a workflow, each as its text from its dash to the next step or job. */
const stepsOf = (text: string): string[] =>
    text
        .split(/\n(?= *- (?:name|uses|run):)/)
        .filter((step) => /^ *- (?:name|uses|run):/.test(step));

describe('the workflows', () => {
    it('are found', () => {
        expect([...workflows.keys()].sort()).toEqual([
            '.github/workflows/ci.yml',
            '.github/workflows/deploy.yml',
            '.github/workflows/message.yml',
        ]);
    });

    it('grant only read access to the repository by default, in every workflow', () => {
        expect(
            [...workflows]
                .filter(
                    ([, text]) => !/^permissions:\n {4}contents: read\n(?! {4}[\w-]+:)/m.test(text)
                )
                .map(([path]) => path)
        ).toEqual([]);
    });

    it('pin every action to a full commit, in every workflow', () => {
        const unpinned = [...workflows].flatMap(([path, text]) =>
            [...text.matchAll(/^\s+(?:- )?uses: (\S+)/gm)]
                .map((match) => match[1] ?? '')
                .filter((use) => !use.startsWith('./') && !/@[0-9a-f]{40}$/.test(use))
                .map((use) => `${path} ${use}`)
        );
        expect(unpinned).toEqual([]);
        for (const [path, text] of workflows) expect(text, path).toMatch(/uses: \S+@[0-9a-f]{40}/);
    });

    it('check out without keeping the token in the repository, in every workflow', () => {
        const keeping = [...workflows].flatMap(([path, text]) =>
            stepsOf(text)
                .filter((step) => /uses: actions\/checkout@/.test(step))
                .filter((step) => !/^\s+persist-credentials: false$/m.test(step))
                .map(() => path)
        );
        expect(keeping).toEqual([]);
        // A workflow whose jobs only call another workflow runs no steps of its own.
        for (const [path, text] of workflows)
            if (/^ {8}steps:/m.test(text)) expect(text, path).toMatch(/uses: actions\/checkout@/);
    });

    it('fetch the whole history wherever they build the app, which reads its version there', () => {
        const checkouts = [...workflows].flatMap(([path, text]) =>
            stepsOf(text)
                .filter((step) => /uses: actions\/checkout@/.test(step))
                .map((step) => ({ path, whole: /^\s+fetch-depth: 0$/m.test(step) }))
        );
        expect(checkouts.filter(({ whole }) => !whole)).toEqual([]);
        expect(checkouts).not.toEqual([]);
    });
});

/** How far a line is indented. */
const indentOf = (line: string): number => line.length - line.trimStart().length;

/** Where a step key sits: its indent, and two more past a dash that opens the step. */
const keyIndentOf = (line: string): number => indentOf(line) + (/^\s*- /.test(line) ? 2 : 0);

/** The lines after `start` that sit deeper than `base`, blank lines among them. */
const linesUnder = (lines: readonly string[], start: number, base: number): string[] => {
    const body: string[] = [];
    for (const line of lines.slice(start + 1)) {
        if (line.trim() !== '' && indentOf(line) <= base) break;
        body.push(line);
    }
    return body;
};

/**
 * Every `run:` value in a workflow, and every `script:` input, which an `actions/github-script`
 * step runs, so a test can read what reaches a shell or a script and nothing else. A block's lines,
 * and a plain or quoted value's continuation lines, sit deeper than its key, and the key of a
 * `- run:` step sits two places past the dash.
 */
const runsIn = (text: string): string[] => {
    const lines = text.split('\n');
    return lines.flatMap((line, at) => {
        const value = /^\s*(?:- )?(?:run|script):\s*(.*)$/.exec(line)?.[1];
        if (value === undefined) return [];
        const first = /^[|>][-+0-9]*\s*$/.test(value) ? '' : value;
        return [[first, ...linesUnder(lines, at, keyIndentOf(line))].join('\n').trim()];
    });
};

/** A workflow's text without its comment lines, so a word in a comment is not taken for a key. */
const uncommented = (text: string): string => text.replace(/^\s*#.*$/gm, '');

describe('the message workflow', () => {
    const message = workflows.get('.github/workflows/message.yml') ?? '';

    it('calls the shared check pinned to a commit, with the version it was tagged beside it', () => {
        expect(message).toMatch(
            /^ {8}uses: jasonsdevspace\/tooling\/\.github\/workflows\/pr-message\.yml@[0-9a-f]{40} # pr-message\/v\d+\.\d+\.\d+\s*$/m
        );
        expect(message).not.toMatch(/^ {8}steps:/m);
    });

    it('hands the shared check no secret', () => {
        expect(uncommented(message)).not.toMatch(/\bsecrets\b/);
    });

    it('grants the shared check read access to the repository alone', () => {
        expect(message).toMatch(/^permissions:\n {4}contents: read\n(?! {4}[\w-]+:)/m);
        expect(message).not.toMatch(/^ {8}permissions:/m);
    });

    it('runs on pull requests alone, and again on an edit to the title or body', () => {
        expect(uncommented(message)).toMatch(
            /^on:\n {4}pull_request:\n {8}types: \[opened, edited, reopened, synchronize\]\n(?! {4}\w)/m
        );
    });
});

/**
 * An expression in a script. GitHub fills it in as text before the script runs, so a value someone
 * else wrote could run a command. A script takes every value through env, whatever it holds.
 */
const EXPRESSION = '${{';

/** A trigger that hands a run started by a pull request a privileged token. */
const PRIVILEGED_TRIGGER =
    /^on:.*\b(?:pull_request_target|workflow_run)\b|^\s+(?:- *)?(?:pull_request_target|workflow_run)\s*(?::|$)/m;

/**
 * The scripts of a workflow that hold an expression. A script's own comments are read too, since
 * GitHub fills text into them before the shell runs, and a new line ends the comment.
 * The text is read again without its comment lines, since one of YAML's own can cut a script short.
 */
const pastedIn = (text: string): string[] =>
    [text, uncommented(text)].flatMap(runsIn).filter((run) => run.includes(EXPRESSION));

/** Whether a workflow runs on a privileged trigger. */
const isPrivileged = (text: string): boolean => PRIVILEGED_TRIGGER.test(uncommented(text));

describe('what reaches a script', () => {
    /** ci.yml's text. */
    const ci = () => workflows.get('.github/workflows/ci.yml') ?? '';

    it('holds no expression in a script, which takes each value through env', () => {
        const pasted = [...workflows].flatMap(([path, text]) => pastedIn(text).map(() => path));
        expect(pasted).toEqual([]);
        expect(runsIn(ci()).length).toBeGreaterThan(0);
    });

    it('runs on no trigger that hands a pull request a privileged token', () => {
        expect(
            [...workflows].filter(([, text]) => isPrivileged(text)).map(([path]) => path)
        ).toEqual([]);
    });

    it('finds an expression in a script on one line or several, and a privileged trigger however it is named', () => {
        const pasted = (yaml: string) => pastedIn(yaml).length > 0;
        expect(pasted('      - run: echo "${{ github.event.pull_request.title }}"\n')).toBe(true);
        expect(pasted('      - run: |\n          printf %s "${{ toJSON(github.event) }}"\n')).toBe(
            true
        );
        for (const value of ["github['event'].issue.title", 'toJSON(github)', 'matrix.shard'])
            expect(pasted(`      - run: echo "\${{ ${value} }}"\n`), value).toBe(true);
        expect(pasted('      - run: |\n          # ${{ github.event.pull_request.body }}\n')).toBe(
            true
        );
        // YAML lets a comment stand between a key and its value, however little it is indented.
        expect(
            pasted('      - run:\n        # note\n          echo "${{ github.head_ref }}"\n')
        ).toBe(true);
        expect(
            pasted('      - run: echo start &&\n          echo "${{ github.head_ref }}"\n')
        ).toBe(true);
        expect(
            pasted(
                "      - uses: actions/github-script@v8\n        with:\n          script: |\n            core.info('${{ format('{0}', github.event.issue.title) }}')\n"
            )
        ).toBe(true);
        expect(
            pasted(
                '      - run: echo "$TITLE"\n        env:\n          TITLE: ${{ github.event.pull_request.title }}\n'
            )
        ).toBe(false);
        for (const on of [
            'on: pull_request_target\n',
            'on: [push, workflow_run]\n',
            'on:\n    - pull_request_target\n',
            'on:\n    workflow_run:\n        workflows: [CI]\n',
        ])
            expect(isPrivileged(on), on).toBe(true);
    });
});

/** A workflow's jobs, by id, each with its lines. */
const jobsIn = (text: string): [string, string][] => {
    const start = /^jobs:\n/m.exec(text);
    if (!start) return [];
    return [
        ...text
            .slice(start.index + start[0].length)
            .matchAll(/^ {4}([\w-]+):\n((?: {8}.*\n|[ \t]*\n)*)/gm),
    ].map((match) => [match[1] ?? '', match[2] ?? '']);
};

describe('the jobs and what they run', () => {
    it('give every job a name of its own, a named image and a time limit', () => {
        for (const [path, text] of workflows) expect(jobsIn(text).length, path).toBeGreaterThan(0);
        const jobs = [...workflows].flatMap(([path, text]) =>
            jobsIn(text).map(([id, body]) => ({ path, id, body }))
        );
        const problems = jobs.flatMap(({ path, id, body }) => {
            const name = /^ {8}name: *(.+?) *$/m.exec(body)?.[1] ?? '';
            const image = /^ {8}runs-on: *(\S+)/m.exec(body)?.[1] ?? '';
            const calls = /^ {8}uses:/m.test(body);
            return [
                ...(name === '' || name === id || !/\s/.test(name)
                    ? [`${path} ${id}: no name of its own`]
                    : []),
                // A job that calls another workflow takes the image and the time limits of the
                // jobs in it.
                ...(calls || /^ubuntu-\d+\.\d+$/.test(image)
                    ? []
                    : [`${path} ${id}: image ${image}`]),
                ...(calls || /^ {8}timeout-minutes: *\d+/m.test(body)
                    ? []
                    : [`${path} ${id}: no time limit`]),
            ];
        });
        expect(problems).toEqual([]);
    });
});

describe('the browser test jobs', () => {
    const jobs = new Map(jobsIn(uncommented(workflows.get('.github/workflows/ci.yml') ?? '')));

    it('run every part the tests are split into', () => {
        const browser = jobs.get('browser') ?? '';
        const parts = /^ +shard: \[([\d, ]+)\]$/m.exec(browser)?.[1]?.split(', ') ?? [];
        const total = /--shard="\$SHARD\/(\d+)"$/m.exec(browser)?.[1];
        expect(parts.length).toBeGreaterThan(1);
        expect(parts).toEqual(parts.map((_, at) => String(at + 1)));
        expect(total).toBe(String(parts.length));
    });

    it('answer to one check that runs whatever they did, and passes only when all of them passed', () => {
        const check = jobs.get('browser-tests') ?? '';
        expect(check).toMatch(/^ {8}name: Browser tests$/m);
        expect(check).toMatch(/^ {8}needs: browser$/m);
        // A job GitHub skips counts as passed to the rule on main, so this one is never skipped.
        expect(check).toMatch(/^ {8}if: always\(\)$/m);
        expect(check).toMatch(/^ +RESULT: \$\{\{ needs\.browser\.result \}\}$/m);
        expect(check).toMatch(/^ +if \[ "\$RESULT" != success \]; then\n.*\n +exit 1$/m);
    });
});

/** A head check's script, line by line, failing loudly on a step that has no `run: |` block. */
const headBlockOf = (step: string): string => {
    const at = step.indexOf('run: |');
    if (at < 0) throw new Error(`a head check with no run block: ${step.split('\n')[0] ?? ''}`);
    return step
        .slice(at + 'run: |'.length)
        .split('\n')
        .map((line) => line.trim())
        .filter((line) => line !== '')
        .join('\n');
};

describe('the deploy workflow', () => {
    const deployJobs = jobsIn(workflows.get('.github/workflows/deploy.yml') ?? '');
    /** A job of the deploy workflow, by its id. */
    const deployJob = (id: string) => deployJobs.find(([job]) => job === id)?.[1] ?? '';
    const HEAD_NEEDS = /^ {8}needs: checks\s*$/m;
    const DEPLOY_NEEDS = /^ {8}needs: \[site, head\]\s*$/m;
    const DEPLOY_PERMISSIONS =
        /^ {8}permissions:\n {12}contents: read\n {12}pages: write\n {12}id-token: write\n(?! {12})/m;
    const DEPLOY_TRIGGERS = ['push'];
    const DEPLOY_CHAIN: [string, RegExp][] = [
        ['deploy', DEPLOY_NEEDS],
        ['head', HEAD_NEEDS],
        ['site', /^ {8}needs: checks\s*$/m],
    ];

    it('deploy only the commit at the head of main, checked before the deploy job and again in it', () => {
        const gate = deployJob('head');
        const deploy = deployJob('deploy');
        /** A job's steps, each from its dash to the next, without comments. */
        const stepsIn = (body: string) =>
            `${body}\n`
                .replace(/^[ \t]*#.*\n/gm, '')
                .split(/\n(?= {12}- )/)
                .slice(1)
                .map((step) => step.trim());
        // A job of its own with no environment, so a commit left out records no deployment.
        expect(/^ {8}name: (.+)$/m.exec(gate)?.[1]).toBe('Check the commit is the head of main');
        expect(gate).not.toMatch(/^ {8}environment:/m);
        expect(gate).toMatch(/^ {8}permissions:\n {12}contents: read\n(?! {12})/m);
        expect(gate).toMatch(/^ {12}head: \$\{\{ steps\.head\.outputs\.head \}\}\s*$/m);
        expect(gate).toMatch(HEAD_NEEDS);
        expect(deploy).toMatch(DEPLOY_NEEDS);
        expect(deploy).toMatch(/^ {8}if: needs\.head\.outputs\.head == 'true'\s*$/m);
        expect(deploy).toMatch(DEPLOY_PERMISSIONS);
        const check = stepsIn(gate).find((step) => /^ *id: head$/m.test(step)) ?? '';
        expect(headBlockOf(check)).toMatch(
            /gh api "repos\/\$GITHUB_REPOSITORY\/commits\/main" -q \.sha/
        );
        // The same block again as the deploy job's first step, since "Re-run failed jobs" keeps the
        // check job's first output and a merge can land after that job has run. The two read
        // exactly alike, so they cannot drift apart, and every step after it waits on its output.
        const steps = stepsIn(deploy);
        expect(steps[0]).toMatch(/^ *id: head$/m);
        expect(headBlockOf(steps[0] ?? '')).toBe(headBlockOf(check));
        for (const step of [check, steps[0] ?? '']) expect(step).not.toMatch(/\bexit 1\b/);
        expect(
            steps.findIndex((step) => /uses: actions\/deploy-pages@/.test(step))
        ).toBeGreaterThan(0);
        for (const step of steps.slice(1))
            expect(step).toContain("if: steps.head.outputs.head == 'true'\n");
        // The job that holds the token that deploys checks nothing out.
        expect(deploy).not.toMatch(/uses: actions\/checkout@/);
        expect(() => headBlockOf('- name: No script\n  uses: actions/checkout@v7')).toThrow();
    });

    it('run the deploy on a push to main after the checks ci.yml runs when called, and ci.yml on no push', () => {
        const deployText = workflows.get('.github/workflows/deploy.yml') ?? '';
        const ciText = workflows.get('.github/workflows/ci.yml') ?? '';
        /** A workflow's triggers, by name. */
        const triggersOf = (text: string) =>
            (/^on:\n((?: {4}.*\n|[ \t]*\n)*)/m.exec(text.replace(/^[ \t]*#.*\n/gm, ''))?.[1] ?? '')
                .match(/^ {4}[a-z_]+(?=:)/gm)
                ?.map((name) => name.trim());
        expect(triggersOf(deployText)).toEqual(DEPLOY_TRIGGERS);
        expect(deployText).toMatch(/^ {4}push:\n {8}branches: \[main\]\n/m);
        expect(triggersOf(ciText)).toEqual(['pull_request', 'workflow_call']);
        expect(deployJob('checks')).toMatch(/^ {8}uses: \.\/\.github\/workflows\/ci\.yml\s*$/m);
        for (const [id, needs] of DEPLOY_CHAIN) expect(deployJob(id), id).toMatch(needs);
    });
});
