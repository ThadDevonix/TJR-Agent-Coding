import { EventEmitter } from 'node:events';
import type { StudioEvent } from '../../shared/src/types.js';
import type { Store } from '../../../apps/server/src/store.js';
export class EventBus extends EventEmitter {
  constructor(private store: Store) {
    super();
    this.setMaxListeners(100);
  }
  publish(event: Omit<StudioEvent, 'seq' | 'id' | 'timestamp'>) {
    const saved = this.store.append(event);
    this.emit('event', saved);
    return saved;
  }
}
