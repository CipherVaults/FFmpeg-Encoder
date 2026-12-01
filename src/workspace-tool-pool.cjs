'use strict';

const { runTool, ToolError } = require('./process-runner.cjs');

const OPERATIONS = new Set(['encode', 'remux']);
const LANE_CHILD_LIMIT = 2;
const SHARED_CHILD_LIMIT = 3;

function cancelled() { return new ToolError('CANCELLED', 'Operation cancelled before its media tool started.'); }
function closed() { return new ToolError('SHUTTING_DOWN', 'The application stopped media tool admission.'); }

class WorkspaceToolPool {
  #run;
  #running = new Set();
  #queued = [];
  #closed = false;
  #waiters = [];

  constructor(run = runTool) {
    if (typeof run !== 'function') throw new TypeError('A main-owned process runner is required.');
    this.#run = run;
  }

  runner(operation) {
    if (!OPERATIONS.has(operation)) throw new TypeError('An Encode or Remux tool owner is required.');
    return (executable, args, options = {}) => {
      if (this.#closed) return Promise.reject(closed());
      if (options.signal?.aborted) return Promise.reject(cancelled());
      return new Promise((resolve, reject) => {
        const task = { operation, executable, args, options, resolve, reject };
        task.abort = () => {
          const index = this.#queued.indexOf(task);
          if (index < 0) return;
          this.#queued.splice(index, 1);
          this.#removeListener(task);
          reject(cancelled());
          this.#drain();
        };
        this.#queued.push(task);
        options.signal?.addEventListener('abort', task.abort, { once: true });
        this.#drain();
      });
    };
  }

  #removeListener(task) { task.options.signal?.removeEventListener('abort', task.abort); }

  #next() {
    if (this.#running.size >= SHARED_CHILD_LIMIT) return undefined;
    const counts = { encode: 0, remux: 0 };
    for (const task of this.#running) counts[task.operation]++;
    const eligible = this.#queued.findIndex(task => counts[task.operation] < LANE_CHILD_LIMIT);
    if (eligible >= 0) return this.#queued.splice(eligible, 1)[0];
  }

  #drain() {
    if (!this.#closed) {
      for (let task = this.#next(); task; task = this.#next()) {
        this.#removeListener(task);
        if (task.options.signal?.aborted) { task.reject(cancelled()); continue; }
        this.#running.add(task);
        // Production runTool resolves after child close and asynchronous pipe
        // consumers finish. Keep the slot through that returned promise.
        Promise.resolve().then(() => {
          if (this.#closed) throw closed();
          if (task.options.signal?.aborted) throw cancelled();
          return this.#run(task.executable, task.args, task.options);
        }).then(task.resolve, task.reject).finally(() => {
          this.#running.delete(task);
          this.#drain();
        });
      }
    }
    if (!this.#running.size && !this.#queued.length) {
      for (const resolve of this.#waiters.splice(0)) resolve();
    }
  }

  closeAdmission() {
    this.#closed = true;
    for (const task of this.#queued.splice(0)) {
      this.#removeListener(task);
      task.reject(closed());
    }
    this.#drain();
  }

  close() {
    this.closeAdmission();
    if (!this.#running.size) return Promise.resolve();
    return new Promise(resolve => this.#waiters.push(resolve));
  }
}

module.exports = { WorkspaceToolPool };

