import { lazy, Suspense, type ComponentProps } from 'react';
import type Editor from '@monaco-editor/react';
const Monaco = lazy(() => import('./Monaco'));
export default function CodeViewer(props: ComponentProps<typeof Editor>) {
  return (
    <Suspense fallback={<p>Loading local source editor…</p>}>
      <Monaco {...props} />
    </Suspense>
  );
}
