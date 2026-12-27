type Consumer = { dispose: () => void };

/**
 * The one consumer of a component. React runs an insertion cleanup only when
 * the component unmounts or its options changed, and never when it only hides
 * the component, so `end` tells the cleanups that follow which of them it is.
 */
export class ConsumerSlot {
  #consumer: Consumer | null = null;
  #signal: AbortSignal | null = null;
  #isEnding = false;
  #isHidden = false;

  /** Whether an attempt may run here. One that already runs goes on until the consumer is closed. */
  get isOpen() {
    const isRunning = this.#signal !== null && !this.#signal.aborted;

    return isRunning || (!this.#isEnding && !this.#isHidden);
  }

  open = (subscribe: () => Consumer) => {
    this.#isHidden = false;
    this.settle();

    if (this.#consumer === null) {
      this.#consumer = subscribe();
    }
  };

  // Junction aborts the signal when the handler has answered, too.
  run = (signal: AbortSignal) => {
    this.#signal = signal;
  };

  // React forbids updates in an insertion effect, and disposing can cause one. No layout cleanup follows for a component that is hidden already, so the microtask settles it before the next event.
  end = () => {
    this.#isEnding = true;
    queueMicrotask(this.settle);
  };

  settle = () => {
    if (this.#isEnding) {
      this.close();
    }
  };

  // Strict Mode simulates an unmount whenever it shows a component, and opens the slot again before the microtask.
  hide = () => {
    this.#isHidden = true;
    queueMicrotask(() => {
      if (this.#isHidden) {
        this.close();
      }
    });
  };

  close = () => {
    const consumer = this.#consumer;

    this.#consumer = null;
    this.#isEnding = false;
    consumer?.dispose();
  };
}
