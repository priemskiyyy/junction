import type { JunctionIdentity } from "src/types/JunctionIdentity";
import type { ObservableValue } from "src/types/ObservableValue";
import { callContained } from "src/utils/common/callContained";
import {
  ANONYMOUS_IDENTITY,
  RESTORING_IDENTITY,
} from "src/utils/constants/states";
import { getOwnIdentity } from "src/utils/internal/identity/getOwnIdentity";
import { isSameIdentity } from "src/utils/internal/identity/isSameIdentity";

export class IdentityBinding {
  #store: ObservableValue<JunctionIdentity> | null;
  #current: JunctionIdentity;
  #revision = 0;
  #release: () => void = () => {};
  #refresh: () => void = () => {};

  constructor(store: ObservableValue<JunctionIdentity> | undefined) {
    this.#store = store ?? null;
    this.#current =
      store === undefined ? ANONYMOUS_IDENTITY : RESTORING_IDENTITY;
  }

  current = () => this.#current;

  // Another number after each change, so ada, grace and ada again are three.
  revision = () => this.#revision;

  // A listener of the store that is older than Junction hears of a change first, and what it does belongs to who is there now.
  refresh = () => this.#refresh();

  // Subscribing before the first read means no change can fall between the two.
  start = (onChange: (previous: JunctionIdentity) => void) => {
    const store = this.#store;

    if (store === null) {
      return;
    }

    const refresh = () => {
      const previous = this.#current;

      if (this.#read(store)) {
        onChange(previous);
      }
    };

    try {
      this.#release = store.subscribe(refresh);
    } catch {
      return;
    }

    this.#read(store);
    this.#refresh = refresh;
  };

  dispose = () => {
    const release = this.#release;

    this.#release = () => {};

    this.#refresh = () => {};

    callContained(release, () => {});
  };

  #read(store: ObservableValue<JunctionIdentity>) {
    let next: JunctionIdentity;

    try {
      next = getOwnIdentity(store.get());
    } catch {
      next = RESTORING_IDENTITY;
    }

    if (isSameIdentity(this.#current, next)) {
      return false;
    }

    this.#current = next;
    this.#revision += 1;

    return true;
  }
}
