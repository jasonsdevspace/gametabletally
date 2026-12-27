import { Component, type ReactNode } from 'react';

import { forgetFailedLoads, NotLoaded } from '../loader.js';

/**
 * Holds a failure inside one part of a screen, such as the panel of a game's rules, so the screen
 * around it stays as it was. A file that did not load is forgotten, so the next try fetches it
 * again.
 */
export class Contained extends Component<
    {
        readonly children: ReactNode;
        /**
         * What shows in the part's place, given a way to draw the part again and whether its file
         * did not load with no connection.
         */
        readonly failed: (again: () => void, offline: boolean) => ReactNode;
    },
    { readonly failed: boolean; readonly offline: boolean }
> {
    override state = { failed: false, offline: false };

    static getDerivedStateFromError(error: unknown) {
        return { failed: true, offline: error instanceof NotLoaded && !navigator.onLine };
    }

    override componentDidCatch(error: unknown): void {
        if (error instanceof NotLoaded) forgetFailedLoads();
    }

    override render(): ReactNode {
        const { failed, offline } = this.state;
        return failed ? this.props.failed(this.again, offline) : this.props.children;
    }

    private readonly again = (): void => {
        this.setState({ failed: false, offline: false });
    };
}
