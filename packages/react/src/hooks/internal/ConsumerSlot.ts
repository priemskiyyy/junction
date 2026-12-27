type Consumer = { dispose: () => void };

/**
 * The one consumer of a component. React runs an insertion cleanup only when
 * the component unmounts or its options changed, and never when it only hides
 * the component, so `end` tells the cleanups that follow which of them it is.
 */
export class ConsumerSlot {
  #consumer: Consumer | null = null;
  #isEnding = false;

  open = (subscribe: () => Consumer) => {
    this.settle();

    if (this.#consumer === null) {
      this.#consumer = subscribe();
    }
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

  close = () => {
    const consumer = this.#consumer;

    this.#consumer = null;
    this.#isEnding = false;
    consumer?.dispose();
  };
}
